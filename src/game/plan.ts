import type { ClipKey } from "./clips";

export type Branch = "left" | "right";

export type Step =
  | { kind: "clip"; clip: ClipKey; balance: boolean; gate: boolean }
  | { kind: "fork" }
  | { kind: "branch" }
  | { kind: "jump" };

/** intro → run1 → fork → left/right → steady → gates → jump check → finish */
export const PLAN: readonly Step[] = [
  { kind: "clip", clip: "intro", balance: false, gate: false },
  { kind: "clip", clip: "run1", balance: true, gate: false },
  { kind: "fork" },
  { kind: "branch" },
  { kind: "clip", clip: "steady", balance: true, gate: false },
  { kind: "clip", clip: "gates", balance: true, gate: true },
  { kind: "jump" },
  { kind: "clip", clip: "finish", balance: false, gate: false },
];

export const DEFAULT_BRANCH: Branch = "right";
export const FORK_SECONDS = 7;
export const FORK_HOLD_SECONDS = 0.5;
export const JUMP_SECONDS = 2.5;

/** The clip most likely to follow step `index`, used to buffer it early. */
export function clipAfter(index: number, branch: Branch): ClipKey | null {
  const next = PLAN[index + 1];
  if (!next) return null;
  if (next.kind === "clip") return next.clip;
  if (next.kind === "branch") return branch;
  if (next.kind === "fork") return DEFAULT_BRANCH;
  return "jump";
}

export function resultMessage(falls: number): string {
  if (falls === 0) return "בלי אף נפילה. אלופים!";
  if (falls === 1) return "רק נפילה אחת. כל הכבוד!";
  if (falls <= 3) return "נפלתם וקמתם. ככה לומדים לגלוש!";
  return "העיקר שנהנים. עוד ירידה ותשתפרו!";
}

export function formatTime(ms: number): string {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
