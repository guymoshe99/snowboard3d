export type Level = "easy" | "kids" | "pro";

export interface LevelCfg {
  gustMin: number;
  gustMax: number;
  /** How hard the player's input pushes the dot back. */
  control: number;
  /** How fast the dot runs away as it leaves the center. */
  instability: number;
  damping: number;
  /** Tilt mode: degrees of edge tilt that mean a fall. */
  edgeMax: number;
  /** Tilt mode: degrees of nose/tail lean that mean a fall. */
  noseMax: number;
  /** Jump check: largest input that still counts as steady. */
  steadyInput: number;
  /** Jump check: largest nose lean (degrees) that still counts as steady. */
  steadyNose: number;
  /** Seconds the dot must stay at an end of the bar before it counts as a fall. */
  edgeDwell: number;
  /** Seconds a too-far tilt must last before it counts as a fall. */
  tiltDwell: number;
  /** Jump check: seconds of wobble allowed. */
  jumpWobble: number;
}

export const LEVELS: Record<Level, LevelCfg> = {
  easy: {
    gustMin: 0.06,
    gustMax: 0.14,
    control: 4.2,
    instability: 0.15,
    damping: 2.6,
    edgeMax: 180,
    noseMax: 180,
    steadyInput: 0.85,
    steadyNose: 45,
    edgeDwell: 1.0,
    tiltDwell: 99,
    jumpWobble: 2.0,
  },
  kids: {
    gustMin: 0.11,
    gustMax: 0.22,
    control: 3.8,
    instability: 0.4,
    damping: 2.2,
    edgeMax: 75,
    noseMax: 60,
    steadyInput: 0.7,
    steadyNose: 30,
    edgeDwell: 0.6,
    tiltDwell: 0.4,
    jumpWobble: 1.5,
  },
  pro: {
    gustMin: 0.32,
    gustMax: 0.58,
    control: 2.8,
    instability: 1.1,
    damping: 1.6,
    edgeMax: 60,
    noseMax: 45,
    steadyInput: 0.45,
    steadyNose: 16,
    edgeDwell: 0.35,
    tiltDwell: 0.4,
    jumpWobble: 0.6,
  },
};
/** Seconds without gusts or falls at the start of each balance section. */
export const GRACE_SECONDS = 3;
/** Edge tilt (degrees) ignored as hand tremor. */
export const TILT_DEAD_ZONE = 4;

export const GUST_MIN_GAP = 1.5;
export const GUST_MAX_GAP = 3;
/** Degrees of edge tilt that count as full steering input. */
export const TILT_FULL_INPUT = 25;
/** Seconds of wobble allowed during the jump check. */
export const JUMP_WOBBLE_ALLOWED = 0.3;

export type FallReason = "heel" | "toe" | "forward" | "back" | "landing";

export const FALL_TEXT: Record<FallReason, string> = {
  heel: "נפלת על העקב",
  toe: "נפלת על הבהונות",
  forward: "נשענת יותר מדי קדימה",
  back: "נשענת יותר מדי אחורה",
  landing: "נחיתה לא מאוזנת",
};

export interface BalanceState {
  /** -1 (heel end) … 0 (center) … 1 (toe end) */
  pos: number;
  vel: number;
  nextGust: number;
  /** Seconds left without gusts or falls. */
  grace: number;
  /** Seconds the dot has been pinned at an end. */
  edgeT: number;
  /** Seconds the board has been tilted too far. */
  leanT: number;
}

export function createBalance(grace = GRACE_SECONDS): BalanceState {
  return { pos: 0, vel: 0, nextGust: 1, grace, edgeT: 0, leanT: 0 };
}

/** Advances the dot by dt seconds. Returns the side it fell off, if any. */
export function stepBalance(
  s: BalanceState,
  input: number,
  dt: number,
  cfg: LevelCfg,
  rand: () => number,
): "heel" | "toe" | null {
  const inGrace = s.grace > 0;
  if (inGrace) s.grace -= dt;
  else s.nextGust -= dt;
  if (!inGrace && s.nextGust <= 0) {
    const mag = cfg.gustMin + rand() * (cfg.gustMax - cfg.gustMin);
    s.vel += (rand() < 0.5 ? -1 : 1) * mag;
    s.nextGust = GUST_MIN_GAP + rand() * (GUST_MAX_GAP - GUST_MIN_GAP);
  }
  s.vel += (cfg.instability * s.pos + cfg.control * input) * dt;
  s.vel *= Math.exp(-cfg.damping * dt);
  s.pos += s.vel * dt;
  if (Math.abs(s.pos) >= 1) {
    s.pos = Math.sign(s.pos);
    // pinned at the end: wait before it counts, so a quick correction saves it
    if (s.vel * s.pos > 0) s.vel = 0;
    if (inGrace) {
      s.pos *= 0.95;
      return null;
    }
    s.edgeT += dt;
    if (s.edgeT >= cfg.edgeDwell) return s.pos < 0 ? "heel" : "toe";
  } else {
    s.edgeT = 0;
  }
  return null;
}

/** Tilt fall that must last cfg.tiltDwell seconds, and never during grace. */
export function tiltFallDwell(
  s: BalanceState,
  edgeDeg: number,
  noseDeg: number,
  cfg: LevelCfg,
  dt: number,
): FallReason | null {
  const r = tiltFall(edgeDeg, noseDeg, cfg);
  if (!r || s.grace > 0) {
    s.leanT = 0;
    return null;
  }
  s.leanT += dt;
  return s.leanT >= cfg.tiltDwell ? r : null;
}

/** Tilt mode: leaning the board too far is a fall on its own. */
export function tiltFall(edgeDeg: number, noseDeg: number, cfg: LevelCfg): FallReason | null {
  if (noseDeg < -cfg.noseMax) return "forward";
  if (noseDeg > cfg.noseMax) return "back";
  if (edgeDeg > cfg.edgeMax) return "toe";
  if (edgeDeg < -cfg.edgeMax) return "heel";
  return null;
}

export function isWobbling(input: number, noseDeg: number, cfg: LevelCfg): boolean {
  return Math.abs(input) > cfg.steadyInput || Math.abs(noseDeg) > cfg.steadyNose;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
