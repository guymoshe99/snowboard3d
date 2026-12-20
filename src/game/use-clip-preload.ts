import { useEffect, useState } from "react";
import { CLIPS, CLIP_ORDER, type ClipKey } from "./clips";

const PARALLEL = 3;
const SLOW_CLIP_MS = 12_000;
/** Some phones refuse to buffer before a tap; let the player start anyway. */
const START_ANYWAY_MS = 6_000;

/** Buffers every clip and reports how many can play through. */
export function useClipPreload() {
  const [ready, setReady] = useState<ReadonlySet<ClipKey>>(() => new Set());
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const queue = [...CLIP_ORDER];
    const els: HTMLVideoElement[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    const pump = () => {
      const key = queue.shift();
      if (!key || cancelled) return;
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      els.push(v);
      let movedOn = false;
      let settled = false;
      const moveOn = () => {
        if (movedOn) return;
        movedOn = true;
        pump();
      };
      const settle = (ok: boolean) => {
        if (settled || cancelled) return;
        settled = true;
        if (ok) setReady((prev) => new Set(prev).add(key));
        v.removeAttribute("src");
        v.load();
        moveOn();
      };
      v.addEventListener("canplaythrough", () => settle(true));
      v.addEventListener("error", () => settle(false));
      timers.push(setTimeout(moveOn, SLOW_CLIP_MS));
      v.src = CLIPS[key];
      v.load();
    };
    for (let i = 0; i < PARALLEL; i++) pump();
    timers.push(setTimeout(() => setWaitedLongEnough(true), START_ANYWAY_MS));

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      for (const v of els) {
        v.removeAttribute("src");
        v.load();
      }
    };
  }, []);

  const total = CLIP_ORDER.length;
  const canStart = (ready.has("intro") && ready.has("run1")) || waitedLongEnough;
  return { loaded: ready.size, total, canStart };
}
