import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RotateCw, Volume2 } from "lucide-react";
import type { Level } from "@/game/balance";
import { GameEngine, INITIAL_UI, type UiState } from "@/game/engine";
import { formatTime, resultMessage } from "@/game/plan";
import { useClipPreload } from "@/game/use-clip-preload";
import { cn } from "@/lib/utils";

const videoClass =
  "pointer-events-none absolute inset-0 h-full w-full bg-background object-cover";

export function SnowGame() {
  const videoA = useRef<HTMLVideoElement>(null);
  const videoB = useRef<HTMLVideoElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const forkBar = useRef<HTMLDivElement>(null);
  const jumpBar = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);

  const [ui, setUi] = useState<UiState>(INITIAL_UI);
  const [level, setLevel] = useState<Level>("easy");
  const [tilt, setTilt] = useState(false);
  const [touch, setTouch] = useState(false);
  const preload = useClipPreload();

  useEffect(() => {
    const a = videoA.current;
    const b = videoB.current;
    if (!a || !b) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    setTouch(coarse);
    setTilt(coarse && typeof DeviceOrientationEvent !== "undefined");
    const game = new GameEngine(
      [a, b],
      () => ({
        dot: dot.current,
        time: time.current,
        forkBar: forkBar.current,
        jumpBar: jumpBar.current,
      }),
      (patch) => setUi((prev) => ({ ...prev, ...patch })),
    );
    engine.current = game;
    return () => {
      game.destroy();
      engine.current = null;
    };
  }, []);

  // Toasts disappear on their own.
  const toastId = ui.toast?.id;
  useEffect(() => {
    if (toastId == null) return;
    const t = setTimeout(
      () => setUi((prev) => (prev.toast?.id === toastId ? { ...prev, toast: null } : prev)),
      2400,
    );
    return () => clearTimeout(t);
  }, [toastId]);

  const start = useCallback(() => {
    engine.current?.start(level, tilt);
  }, [level, tilt]);

  const press = (dir: -1 | 0 | 1) => () => engine.current?.setTouch(dir);
  const showPads = ui.screen === "play" && touch && !ui.tiltActive;

  return (
    <main
      className="fixed inset-0 touch-none overflow-hidden bg-background text-foreground select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={videoA}
        className={videoClass}
        style={{ opacity: 1, zIndex: 2 }}
        playsInline
        webkit-playsinline="true"
        preload="auto"
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden="true"
      />
      <video
        ref={videoB}
        className={videoClass}
        style={{ opacity: 0, zIndex: 1 }}
        playsInline
        webkit-playsinline="true"
        preload="auto"
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className="absolute inset-0 z-10">
        {ui.screen === "start" && (
          <StartScreen
            level={level}
            onLevel={setLevel}
            tilt={tilt}
            onTilt={setTilt}
            loaded={preload.loaded}
            total={preload.total}
            canStart={preload.canStart}
            onStart={start}
          />
        )}

        {ui.screen === "play" && (
          <>
            {/* HUD */}
            <div
              className="glass absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] flex items-center gap-4 rounded-2xl px-4 py-2 text-sm font-medium"
              aria-label="מצב הירידה"
            >
              <Stat label="זמן">
                <span ref={time} dir="ltr" className="tabular-nums">
                  0:00.0
                </span>
              </Stat>
              <Stat label="נפילות">
                <span className="tabular-nums">{ui.falls}</span>
              </Stat>
              <Stat label="שערים">
                <span className="tabular-nums">{ui.gates}</span>
              </Stat>
            </div>

            <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] flex flex-col items-start gap-2">
              {ui.tiltActive && (
                <button
                  type="button"
                  onClick={() => engine.current?.calibrate()}
                  className="glass min-h-12 rounded-2xl px-5 text-base font-bold active:scale-95"
                >
                  כיול
                </button>
              )}
              {ui.muted && (
                <button
                  type="button"
                  onClick={() => engine.current?.enableSound()}
                  className="glass flex min-h-12 items-center gap-2 rounded-2xl px-4 text-sm font-bold active:scale-95"
                >
                  <Volume2 className="size-5 text-primary" aria-hidden="true" />
                  הקישו לשמע
                </button>
              )}
              <div className="glass hidden items-center gap-2 rounded-2xl px-3 py-2 text-xs text-muted-foreground portrait:flex">
                <RotateCw className="size-4" aria-hidden="true" />
                כדאי לסובב את הטלפון לרוחב
              </div>
            </div>

            {ui.toast && (
              <div className="pointer-events-none absolute inset-x-0 top-[max(4.25rem,calc(env(safe-area-inset-top)+3.5rem))] flex justify-center px-4">
                <div
                  key={ui.toast.id}
                  role="status"
                  className="glass-strong animate-toast-in rounded-full px-6 py-3 text-center text-lg font-bold shadow-lg"
                >
                  {ui.toast.text}
                </div>
              </div>
            )}

            {ui.buffering && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="glass rounded-full p-3" role="status" aria-label="טוען">
                  <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
                </div>
              </div>
            )}

            {ui.overlay === "fork" && (
              <div className="absolute inset-0 flex items-center justify-center bg-scrim p-4">
                <div className="glass-strong animate-pop-in w-full max-w-xl rounded-3xl p-5 text-center sm:p-7">
                  <h2 className="text-4xl font-black text-primary sm:text-5xl">פיצול!</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    בוחרים בכפתור, או נשענים לצד אחד
                  </p>
                  <div dir="ltr" className="mt-4 grid grid-cols-2 gap-3">
                    <ChoiceButton onClick={() => engine.current?.chooseFork("left")}>
                      <span aria-hidden="true">◀</span>
                      <span dir="rtl">שמאלה, ליער</span>
                    </ChoiceButton>
                    <ChoiceButton onClick={() => engine.current?.chooseFork("right")}>
                      <span dir="rtl">ימינה, לנוף</span>
                      <span aria-hidden="true">▶</span>
                    </ChoiceButton>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
                    <div ref={forkBar} className="h-full origin-right rounded-full bg-primary" />
                  </div>
                </div>
              </div>
            )}

            {ui.overlay === "jump" && (
              <div className="absolute inset-0 flex items-center justify-center bg-scrim p-4">
                <div className="glass-strong animate-pop-in w-full max-w-xl rounded-3xl p-5 text-center sm:p-7">
                  <h2 className="text-4xl font-black text-primary sm:text-5xl">קפיצה!</h2>
                  <p className="mt-2 text-lg font-medium">החזיקו את הלוח ישר ויציב</p>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-secondary">
                    <div
                      ref={jumpBar}
                      className="h-full origin-right rounded-full bg-success"
                      style={{ transform: "scaleX(0)" }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Balance bar + touch pads */}
            <div
              dir="ltr"
              className="absolute inset-x-0 bottom-0 flex items-end gap-3 px-[max(0.75rem,env(safe-area-inset-left))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              {showPads && (
                <PadButton label="שמאלה" onDown={press(-1)} onUp={press(0)}>
                  ◀
                </PadButton>
              )}
              <div className="flex min-w-0 flex-1 justify-center">
                {ui.balance && (
                  <div className="glass w-full max-w-xl rounded-3xl px-5 pt-3 pb-4">
                    <div className="mb-2 flex justify-between text-xs font-medium text-muted-foreground">
                      <span>עקב</span>
                      <span>שיווי משקל</span>
                      <span>בהונות</span>
                    </div>
                    <div
                      className="relative h-5 rounded-full"
                      style={{ backgroundImage: "var(--gradient-balance)" }}
                    >
                      <div className="absolute top-1/2 left-1/2 h-7 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/60" />
                      <div
                        ref={dot}
                        className="absolute top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-background bg-foreground shadow-lg"
                        style={{ left: "50%" }}
                      />
                    </div>
                  </div>
                )}
              </div>
              {showPads && (
                <PadButton label="ימינה" onDown={press(1)} onUp={press(0)}>
                  ▶
                </PadButton>
              )}
            </div>
          </>
        )}

        {ui.screen === "results" && ui.result && (
          <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-scrim p-4">
            <div className="glass-strong animate-pop-in w-full max-w-md rounded-3xl p-6 text-center">
              <p className="text-sm font-medium text-muted-foreground">Banderishka Polyana</p>
              <h2 className="mt-1 text-3xl font-black">הגעתם לקו הסיום!</h2>
              <p className="mt-2 text-xl font-bold text-primary">{resultMessage(ui.result.falls)}</p>
              <dl className="mt-5 grid grid-cols-3 gap-2">
                <ResultStat label="זמן" value={formatTime(ui.result.timeMs)} />
                <ResultStat label="נפילות" value={String(ui.result.falls)} />
                <ResultStat label="שערים" value={String(ui.result.gates)} />
              </dl>
              <button
                type="button"
                onClick={start}
                className="mt-6 min-h-16 w-full rounded-2xl bg-primary text-2xl font-black text-primary-foreground shadow-[var(--shadow-glow)] active:scale-[0.98]"
              >
                עוד ירידה
              </button>
              <p dir="ltr" className="mt-4 text-[11px] text-muted-foreground">
                Video: AI generated (Seedance) · not real footage
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function StartScreen(props: {
  level: Level;
  onLevel: (l: Level) => void;
  tilt: boolean;
  onTilt: (on: boolean) => void;
  loaded: number;
  total: number;
  canStart: boolean;
  onStart: () => void;
}) {
  const { level, onLevel, tilt, onTilt, loaded, total, canStart, onStart } = props;
  const pct = Math.round((loaded / total) * 100);
  return (
    <div className="absolute inset-0 touch-pan-y overflow-y-auto bg-scrim">
      <div className="mx-auto grid min-h-full w-full max-w-5xl items-center gap-5 p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] md:grid-cols-2 md:gap-10 landscape:grid-cols-2 landscape:gap-8">
        <div className="text-center md:text-start landscape:text-start">
          <h1 dir="ltr" className="text-6xl leading-[0.9] font-black tracking-tight sm:text-7xl lg:text-8xl">
            Kolarski
            <span className="block text-primary">Bansko</span>
          </h1>
          <p className="mt-4 text-lg text-foreground/90">
            יורדים את המסלול על הסנובורד! שומרים על הנקודה הלבנה באמצע, בוחרים מסלול בפיצול
            ונוחתים יציב בקפיצה.
          </p>
          <p className="mt-3 hidden items-center justify-center gap-2 text-sm text-muted-foreground portrait:flex">
            <RotateCw className="size-4" aria-hidden="true" />
            הכי כיף לרוחב. סובבו את הטלפון
          </p>
        </div>

        <div className="glass-strong rounded-3xl p-5">
          <div role="radiogroup" aria-label="רמה" className="grid grid-cols-3 gap-2">
            <LevelButton active={level === "easy"} onClick={() => onLevel("easy")} hint="הכי קל">
              מתחילים
            </LevelButton>
            <LevelButton active={level === "kids"} onClick={() => onLevel("kids")} hint="סלחני">
              ילדים
            </LevelButton>
            <LevelButton active={level === "pro"} onClick={() => onLevel("pro")} hint="מאתגר">
              מתקדמים
            </LevelButton>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={tilt}
            onClick={() => onTilt(!tilt)}
            className="mt-3 flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-secondary px-4 text-start"
          >
            <span>
              <span className="block text-base font-bold">הטיית טלפון</span>
              <span className="block text-xs text-muted-foreground">
                {tilt
                  ? "מניחים את הטלפון שטוח, מסך למעלה, לאורך הלוח"
                  : "משחקים עם החצים או עם הכפתורים ◀ ▶"}
              </span>
            </span>
            <span
              dir="ltr"
              className={cn(
                "flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors",
                tilt ? "bg-primary" : "bg-accent",
              )}
            >
              <span
                className={cn(
                  "size-6 rounded-full bg-foreground transition-transform",
                  tilt && "translate-x-6",
                )}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={onStart}
            disabled={!canStart}
            className="mt-4 min-h-20 w-full rounded-2xl text-3xl font-black text-primary-foreground shadow-[var(--shadow-glow)] transition-transform active:scale-[0.98] disabled:opacity-50 disabled:shadow-none"
            style={{ backgroundImage: "var(--gradient-primary)" }}
          >
            גולשים
          </button>

          <div className="mt-4" aria-live="polite">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{loaded >= total ? "הכול מוכן" : canStart ? "אפשר להתחיל" : "טוען סרטונים…"}</span>
              <span dir="ltr" className="tabular-nums">
                {loaded}/{total}
              </span>
            </div>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-label="טעינת סרטונים"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={loaded}
            >
              <div
                className="h-full origin-right rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <p dir="ltr" className="mt-4 text-center text-[11px] text-muted-foreground">
            Video: AI generated (Seedance) · not real footage
          </p>
        </div>
      </div>
    </div>
  );
}

function LevelButton(props: {
  active: boolean;
  onClick: () => void;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.active}
      onClick={props.onClick}
      className={cn(
        "min-h-16 rounded-2xl border-2 px-3 text-lg font-bold transition-colors",
        props.active
          ? "border-primary bg-primary/20 text-foreground"
          : "border-transparent bg-secondary text-muted-foreground",
      )}
    >
      {props.children}
      <span className="block text-xs font-normal text-muted-foreground">{props.hint}</span>
    </button>
  );
}

function Stat(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center leading-tight">
      <span className="text-[11px] text-muted-foreground">{props.label}</span>
      <span className="text-lg font-bold">{props.children}</span>
    </div>
  );
}

function ResultStat(props: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-secondary px-2 py-3">
      <dt className="text-xs text-muted-foreground">{props.label}</dt>
      <dd dir="ltr" className="text-2xl font-black tabular-nums">
        {props.value}
      </dd>
    </div>
  );
}

function ChoiceButton(props: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="flex min-h-20 items-center justify-center gap-2 rounded-2xl bg-primary px-3 text-lg font-black text-primary-foreground active:scale-[0.97] sm:text-xl"
    >
      {props.children}
    </button>
  );
}

function PadButton(props: {
  label: string;
  onDown: () => void;
  onUp: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        props.onDown();
      }}
      onPointerUp={props.onUp}
      onPointerCancel={props.onUp}
      onLostPointerCapture={props.onUp}
      className="glass flex size-20 shrink-0 touch-none items-center justify-center rounded-full text-3xl text-foreground active:bg-primary active:text-primary-foreground sm:size-24"
    >
      {props.children}
    </button>
  );
}
