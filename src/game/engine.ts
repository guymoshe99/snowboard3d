import {
  FALL_TEXT,
  TILT_DEAD_ZONE,
  LEVELS,
  TILT_FULL_INPUT,
  clamp,
  createBalance,
  isWobbling,
  stepBalance,
  tiltFallDwell,
  type BalanceState,
  type FallReason,
  type Level,
  type LevelCfg,
} from "./balance";
import { CLIPS, type ClipKey } from "./clips";
import {
  DEFAULT_BRANCH,
  FORK_HOLD_SECONDS,
  FORK_SECONDS,
  JUMP_SECONDS,
  PLAN,
  clipAfter,
  formatTime,
  type Branch,
} from "./plan";

export interface RunResult {
  timeMs: number;
  falls: number;
  gates: number;
}

export interface UiState {
  screen: "start" | "play" | "results";
  overlay: "none" | "fork" | "jump";
  balance: boolean;
  falls: number;
  gates: number;
  toast: { id: number; text: string } | null;
  buffering: boolean;
  muted: boolean;
  tiltActive: boolean;
  result: RunResult | null;
}

export const INITIAL_UI: UiState = {
  screen: "start",
  overlay: "none",
  balance: false,
  falls: 0,
  gates: 0,
  toast: null,
  buffering: false,
  muted: false,
  tiltActive: false,
  result: null,
};

/** Elements the engine updates every frame, bypassing React. */
export interface EngineEls {
  dot: HTMLElement | null;
  time: HTMLElement | null;
  forkBar: HTMLElement | null;
  jumpBar: HTMLElement | null;
}

type Mode = "idle" | "balance" | "fork" | "jump";

const FADE_MS = 350;
const STUCK_MS = 10_000;

type OrientationPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

export class GameEngine {
  private active = 1;
  private clipAbort: AbortController | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private finishFade: (() => void) | null = null;
  private spinnerTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private tiltTimer: ReturnType<typeof setTimeout> | null = null;
  private unlockEl: HTMLVideoElement | null = null;
  private raf = 0;
  private lastFrame = 0;
  private runId = 0;

  private mode: Mode = "idle";
  private cfg: LevelCfg = LEVELS.kids;
  private bal: BalanceState = createBalance();
  private stepIdx = 0;
  private branch: Branch = DEFAULT_BRANCH;
  private falls = 0;
  private gates = 0;
  private muted = false;
  private buffering = false;
  private toastId = 0;

  private running = false;
  private timing = false;
  private elapsedMs = 0;
  private lastTimeText = "";

  private forkLeft = 0;
  private forkHold = 0;
  private forkHoldDir = 0;
  private jumpLeft = 0;
  private jumpWobble = 0;

  private keyLeft = false;
  private keyRight = false;
  private touchDir = 0;

  private wantTilt = false;
  private gotOrient = false;
  private needCal = true;
  private zeroBeta = 0;
  private zeroGamma = 0;
  private rawBeta = 0;
  private rawGamma = 0;
  private edge = 0;
  private nose = 0;

  private readonly reducedMotion: boolean;

  constructor(
    private readonly videos: readonly [HTMLVideoElement, HTMLVideoElement],
    private readonly els: () => EngineEls,
    private readonly ui: (patch: Partial<UiState>) => void,
  ) {
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVisibility);
    // Show the first frame of the intro behind the start screen.
    const first = videos[0];
    first.src = CLIPS.intro;
    first.dataset["clip"] = "intro";
    first.load();
  }

  destroy(): void {
    this.runId++;
    this.stopClipWatch();
    cancelAnimationFrame(this.raf);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    if (this.tiltTimer) clearTimeout(this.tiltTimer);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("deviceorientation", this.onOrient);
    document.removeEventListener("visibilitychange", this.onVisibility);
    for (const v of this.videos) v.pause();
  }

  // ───────────────────────── public controls ─────────────────────────

  /** Must be called synchronously from a tap so the first play() is allowed. */
  start(level: Level, wantTilt: boolean): void {
    this.runId++;
    this.cfg = LEVELS[level];
    this.falls = 0;
    this.gates = 0;
    this.branch = DEFAULT_BRANCH;
    this.elapsedMs = 0;
    this.timing = true;
    this.running = true;
    this.mode = "idle";
    this.muted = false;
    this.wantTilt = wantTilt;
    this.needCal = true;

    this.ui({
      screen: "play",
      overlay: "none",
      balance: false,
      falls: 0,
      gates: 0,
      toast: null,
      result: null,
      muted: false,
      tiltActive: wantTilt && this.gotOrient,
    });

    // Play the hidden element once inside this tap too, so iOS lets it play later.
    const other = this.current();
    if (other && !other.dataset["unlocked"]) {
      other.dataset["unlocked"] = "1";
      other.muted = true;
      other.src = CLIPS.run1;
      other.dataset["clip"] = "run1";
      this.unlockEl = other;
      other
        .play()
        .then(() => {
          if (this.unlockEl === other) {
            other.pause();
            other.currentTime = 0;
            this.unlockEl = null;
          }
        })
        .catch(() => {
          this.unlockEl = null;
        });
    }

    this.runStep(0);
    this.setupTilt();
    this.goFullscreen();

    cancelAnimationFrame(this.raf);
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  setTouch(dir: -1 | 0 | 1): void {
    this.touchDir = dir;
  }

  calibrate(): void {
    this.zeroBeta = this.rawBeta;
    this.zeroGamma = this.rawGamma;
    this.edge = 0;
    this.nose = 0;
    this.toast("כיול בוצע");
  }

  chooseFork(side: Branch): void {
    if (this.mode !== "fork") return;
    this.mode = "idle";
    this.branch = side;
    this.ui({ overlay: "none" });
    this.toast(side === "left" ? "שמאלה, ליער!" : "ימינה, לנוף!");
    this.runStep(this.stepIdx + 1);
  }

  enableSound(): void {
    this.muted = false;
    for (const v of this.videos) v.muted = false;
    this.ui({ muted: false });
  }

  // ───────────────────────── flow ─────────────────────────

  private runStep(index: number): void {
    this.stepIdx = index;
    const step = PLAN[index];
    if (!step) {
      this.showResults();
      return;
    }
    if (step.kind === "fork") {
      this.startFork();
      return;
    }
    if (step.kind === "jump") {
      this.startJump();
      return;
    }
    const clip = step.kind === "branch" ? this.branch : step.clip;
    const balance = step.kind === "branch" ? true : step.balance;
    const gate = step.kind === "clip" && step.gate;
    if (clip === "finish") this.timing = false;
    this.playClip(clip, {
      hint: clipAfter(index, this.branch),
      onStart: () => {
        if (balance) this.startBalance();
      },
      onDone: () => {
        this.stopBalance();
        if (gate) {
          this.gates++;
          this.ui({ gates: this.gates });
          this.toast("עברתם את השערים! +1");
        }
        this.runStep(index + 1);
      },
    });
  }

  private startBalance(): void {
    this.bal = createBalance();
    this.mode = "balance";
    this.ui({ balance: true });
  }

  private stopBalance(): void {
    if (this.mode === "balance") this.mode = "idle";
    this.ui({ balance: false });
  }

  private fall(reason: FallReason): void {
    const after = this.stepIdx + 1;
    this.mode = "idle";
    this.current().pause();
    this.falls++;
    this.ui({ balance: false, overlay: "none", falls: this.falls });
    this.toast(FALL_TEXT[reason]);
    this.playClip("fall", {
      hint: "getup",
      onDone: () => {
        this.playClip("getup", {
          hint: clipAfter(after - 1, this.branch),
          onDone: () => this.runStep(after),
        });
      },
    });
  }

  private startFork(): void {
    this.mode = "fork";
    this.forkLeft = FORK_SECONDS;
    this.forkHold = 0;
    this.forkHoldDir = 0;
    this.preload(DEFAULT_BRANCH);
    this.ui({ overlay: "fork", balance: false });
  }

  private startJump(): void {
    this.mode = "jump";
    this.jumpLeft = JUMP_SECONDS;
    this.jumpWobble = 0;
    this.preload("jump");
    this.ui({ overlay: "jump", balance: false });
  }

  private endJump(steady: boolean): void {
    this.mode = "idle";
    this.ui({ overlay: "none" });
    if (!steady) {
      this.fall("landing");
      return;
    }
    const index = this.stepIdx;
    this.toast("קפיצה נקייה!");
    this.playClip("jump", {
      hint: clipAfter(index, this.branch),
      onDone: () => this.runStep(index + 1),
    });
  }

  private showResults(): void {
    this.running = false;
    this.timing = false;
    this.mode = "idle";
    cancelAnimationFrame(this.raf);
    this.ui({
      screen: "results",
      overlay: "none",
      balance: false,
      buffering: false,
      result: { timeMs: this.elapsedMs, falls: this.falls, gates: this.gates },
    });
  }

  private toast(text: string): void {
    this.ui({ toast: { id: ++this.toastId, text } });
  }

  // ───────────────────────── video playback ─────────────────────────

  private current(): HTMLVideoElement {
    return this.videos[this.active === 0 ? 0 : 1];
  }

  private hidden(): HTMLVideoElement {
    return this.videos[this.active === 0 ? 1 : 0];
  }

  private setBuffering(on: boolean): void {
    if (this.buffering === on) return;
    this.buffering = on;
    this.ui({ buffering: on });
  }

  private stopClipWatch(): void {
    this.clipAbort?.abort();
    this.clipAbort = null;
    if (this.spinnerTimer) clearTimeout(this.spinnerTimer);
    if (this.watchdog) clearInterval(this.watchdog);
    this.spinnerTimer = null;
    this.watchdog = null;
  }

  private preload(key: ClipKey | null): void {
    if (!key || this.finishFade) return;
    const el = this.hidden();
    if (el.dataset["clip"] === key) return;
    el.dataset["clip"] = key;
    el.preload = "auto";
    el.src = CLIPS[key];
    el.load();
  }

  /**
   * Plays a clip in the hidden element and crossfades to it once it is really
   * playing. onDone always runs: when the clip ends, errors or gets stuck.
   */
  private playClip(
    key: ClipKey,
    opts: { onDone: () => void; onStart?: () => void; hint: ClipKey | null },
  ): void {
    this.stopClipWatch();
    this.finishFade?.();
    this.unlockEl = null;

    const run = this.runId;
    const incoming = this.hidden();
    const outgoing = this.current();
    const ac = new AbortController();
    this.clipAbort = ac;
    const signal = ac.signal;

    if (incoming.dataset["clip"] !== key) {
      incoming.dataset["clip"] = key;
      incoming.src = CLIPS[key];
      incoming.load();
    } else if (incoming.readyState > 0 && incoming.currentTime > 0) {
      incoming.currentTime = 0;
    }
    incoming.muted = this.muted;

    let started = false;
    let done = false;

    const finish = () => {
      if (done || run !== this.runId) return;
      done = true;
      this.stopClipWatch();
      this.setBuffering(false);
      opts.onDone();
    };

    const onPlaying = () => {
      this.setBuffering(false);
      if (started || done) return;
      started = true;
      if (this.spinnerTimer) clearTimeout(this.spinnerTimer);
      this.crossfade(incoming, outgoing, opts.hint);
      opts.onStart?.();
    };

    incoming.addEventListener("playing", onPlaying, { signal });
    incoming.addEventListener("timeupdate", onPlaying, { signal });
    incoming.addEventListener("ended", finish, { signal });
    incoming.addEventListener("error", finish, { signal });
    incoming.addEventListener("waiting", () => this.setBuffering(true), { signal });
    incoming.addEventListener(
      "stalled",
      () => {
        if (incoming.readyState < 3) this.setBuffering(true);
      },
      { signal },
    );

    this.spinnerTimer = setTimeout(() => {
      if (!started && !done) this.setBuffering(true);
    }, 500);

    // Never get stuck: a clip that makes no progress for a while is skipped.
    let lastTime = -1;
    let lastMove = performance.now();
    this.watchdog = setInterval(() => {
      const now = performance.now();
      if (document.hidden) {
        lastMove = now;
        return;
      }
      if (incoming.currentTime !== lastTime) {
        lastTime = incoming.currentTime;
        lastMove = now;
        return;
      }
      if (incoming.paused && !incoming.ended) void incoming.play().catch(() => {});
      if (now - lastMove > STUCK_MS) finish();
    }, 1000);

    const attempt = incoming.play();
    attempt?.catch((err: unknown) => {
      if (signal.aborted || done) return;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "AbortError") return;
      if (name === "NotAllowedError" && !incoming.muted) {
        // Sound is blocked: keep going muted and offer a "tap for sound" button.
        this.muted = true;
        for (const v of this.videos) v.muted = true;
        this.ui({ muted: true });
        incoming.play().catch(() => finish());
        return;
      }
      finish();
    });
  }

  private crossfade(
    incoming: HTMLVideoElement,
    outgoing: HTMLVideoElement,
    hint: ClipKey | null,
  ): void {
    const fade = this.reducedMotion ? 0 : FADE_MS;
    this.active = incoming === this.videos[0] ? 0 : 1;
    incoming.style.transition = fade ? `opacity ${fade}ms linear` : "none";
    incoming.style.zIndex = "2";
    outgoing.style.zIndex = "1";
    incoming.style.opacity = "1";

    const finishFade = () => {
      if (this.fadeTimer) clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
      this.finishFade = null;
      outgoing.style.transition = "none";
      outgoing.style.opacity = "0";
      outgoing.pause();
      this.preload(hint);
    };
    this.finishFade = finishFade;
    this.fadeTimer = setTimeout(finishFade, fade);
  }

  // ───────────────────────── input ─────────────────────────

  private readInput(): number {
    const keys = (this.keyRight ? 1 : 0) - (this.keyLeft ? 1 : 0) + this.touchDir;
    const e = Math.abs(this.edge) < TILT_DEAD_ZONE ? 0 : this.edge - Math.sign(this.edge) * TILT_DEAD_ZONE;
    const tilt = this.tiltOn() ? e / (TILT_FULL_INPUT - TILT_DEAD_ZONE) : 0;
    return clamp(keys + tilt, -1, 1);
  }

  private tiltOn(): boolean {
    return this.wantTilt && this.gotOrient;
  }

  private setupTilt(): void {
    if (this.tiltTimer) clearTimeout(this.tiltTimer);
    window.removeEventListener("deviceorientation", this.onOrient);
    if (!this.wantTilt) return;
    const run = this.runId;
    const noTilt = (text: string) => {
      if (run !== this.runId) return;
      this.wantTilt = false;
      this.ui({ tiltActive: false });
      this.toast(text);
    };
    if (typeof DeviceOrientationEvent === "undefined") {
      noTilt("אין חיישן הטיה. משחקים עם הכפתורים");
      return;
    }
    const attach = () => {
      if (run !== this.runId) return;
      window.addEventListener("deviceorientation", this.onOrient);
      this.tiltTimer = setTimeout(() => {
        if (!this.gotOrient) noTilt("אין חיישן הטיה. משחקים עם הכפתורים");
      }, 2500);
    };
    const request = (DeviceOrientationEvent as unknown as OrientationPermission).requestPermission;
    if (typeof request === "function") {
      request()
        .then((state) => (state === "granted" ? attach() : noTilt("אין הרשאה לחיישן. משחקים עם הכפתורים")))
        .catch(() => noTilt("אין הרשאה לחיישן. משחקים עם הכפתורים"));
    } else {
      attach();
    }
  }

  private readonly onOrient = (e: DeviceOrientationEvent): void => {
    if (e.gamma == null || e.beta == null) return;
    this.rawBeta = e.beta;
    this.rawGamma = e.gamma;
    if (this.needCal) {
      this.needCal = false;
      this.zeroBeta = e.beta;
      this.zeroGamma = e.gamma;
      this.edge = 0;
      this.nose = 0;
    }
    // gamma = heel/toe edge, beta = nose/tail lean; lightly smoothed.
    this.edge += (e.gamma - this.zeroGamma - this.edge) * 0.15;
    this.nose += (e.beta - this.zeroBeta - this.nose) * 0.15;
    if (!this.gotOrient) {
      this.gotOrient = true;
      if (this.wantTilt) this.ui({ tiltActive: true });
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") this.keyLeft = true;
    else if (e.code === "ArrowRight" || e.code === "KeyD") this.keyRight = true;
    else return;
    if (this.running) e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") this.keyLeft = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") this.keyRight = false;
  };

  private readonly onBlur = (): void => {
    this.keyLeft = false;
    this.keyRight = false;
    this.touchDir = 0;
  };

  private readonly onVisibility = (): void => {
    if (document.hidden || !this.running) return;
    this.lastFrame = performance.now();
    const v = this.current();
    if (this.mode !== "fork" && this.mode !== "jump" && v.paused && !v.ended) {
      void v.play().catch(() => {});
    }
  };

  private goFullscreen(): void {
    const root = document.documentElement;
    if (document.fullscreenElement || typeof root.requestFullscreen !== "function") return;
    root
      .requestFullscreen()
      .then(() => {
        const orientation = screen.orientation as unknown as {
          lock?: (o: string) => Promise<void>;
        };
        return orientation.lock?.("landscape");
      })
      .catch(() => {});
  }

  // ───────────────────────── frame loop ─────────────────────────

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    const els = this.els();
    const input = this.readInput();

    if (this.timing) this.elapsedMs += dt * 1000;
    const text = formatTime(this.elapsedMs);
    if (els.time && text !== this.lastTimeText) {
      this.lastTimeText = text;
      els.time.textContent = text;
    }

    if (this.mode === "balance") {
      if (!this.buffering) {
        const side = stepBalance(this.bal, input, dt, this.cfg, Math.random);
        const leaned = this.tiltOn() ? tiltFallDwell(this.bal, this.edge, this.nose, this.cfg, dt) : null;
        if (this.bal.edgeT > 0 && this.bal.edgeT <= dt * 1.5) navigator.vibrate?.(80);
        const reason = side ?? leaned;
        if (reason) this.fall(reason);
      }
      if (els.dot) els.dot.style.left = `${50 + this.bal.pos * 50}%`;
    } else if (this.mode === "fork") {
      this.forkLeft -= dt;
      const dir = input < -0.5 ? -1 : input > 0.5 ? 1 : 0;
      if (dir !== 0 && dir === this.forkHoldDir) this.forkHold += dt;
      else this.forkHold = 0;
      this.forkHoldDir = dir;
      if (els.forkBar) {
        els.forkBar.style.transform = `scaleX(${clamp(this.forkLeft / FORK_SECONDS, 0, 1)})`;
      }
      if (dir !== 0 && this.forkHold >= FORK_HOLD_SECONDS) {
        this.chooseFork(dir < 0 ? "left" : "right");
      } else if (this.forkLeft <= 0) {
        this.chooseFork(DEFAULT_BRANCH);
      }
    } else if (this.mode === "jump") {
      this.jumpLeft -= dt;
      const nose = this.tiltOn() ? this.nose : 0;
      if (isWobbling(input, nose, this.cfg)) this.jumpWobble += dt;
      if (els.jumpBar) {
        els.jumpBar.style.transform = `scaleX(${clamp(1 - this.jumpLeft / JUMP_SECONDS, 0, 1)})`;
      }
      if (this.jumpWobble > this.cfg.jumpWobble) this.endJump(false);
      else if (this.jumpLeft <= 0) this.endJump(true);
    }
  };
}
