import { useRef, useState } from 'preact/hooks';
import type { Vec2 } from '@fstg/schemas';

const fit = { zoom: 1, pan: 0 };
export function useSideZoom(tap: (offset: number) => void) {
  const [frame, set] = useState(fit);
  const current = useRef(fit);
  const fingers = useRef(new Map<number, Vec2>()).current;
  const start = useRef<Vec2 | null>(null);
  function show(next: typeof fit) {
    current.current = next;
    set(next);
  }
  function change(ratio: number, from = 0, to = 0) {
    const old = current.current;
    const zoom = Math.min(6, Math.max(1, old.zoom * ratio));
    const limit = (zoom - 1) / 2;
    const pan = to - ((from - old.pan) * zoom) / old.zoom;
    show({ zoom, pan: Math.min(limit, Math.max(-limit, pan)) });
  }
  function pair() {
    const [a, b] = [...fingers.values()];
    const [x, y] = a!;
    return b ? { x: (x + b[0]) / 2, d: Math.max(1, Math.hypot(x - b[0], y - b[1])) } : { x, d: 1 };
  }
  const events = {
    onPointerDown(e: PointerEvent) {
      if (fingers.size >= 2) return;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      const at: Vec2 = [e.clientX, e.clientY];
      start.current = fingers.size ? null : at;
      fingers.set(e.pointerId, at);
    },
    onPointerMove(e: PointerEvent) {
      if (!fingers.has(e.pointerId)) return;
      const before = pair();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const after = pair();
      if (
        start.current &&
        Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) < 5
      )
        return;
      start.current = null;
      const rect = (e.currentTarget as Element).getBoundingClientRect();
      const fraction = (x: number) => (x - rect.left - 18) / (rect.width - 36) - 0.5;
      change(after.d / before.d, fraction(before.x), fraction(after.x));
    },
    onPointerUp(e: PointerEvent) {
      if (!fingers.delete(e.pointerId)) return;
      if (start.current) tap(e.clientX - (e.currentTarget as Element).getBoundingClientRect().left);
      start.current = null;
    },
    onPointerCancel(e: PointerEvent) {
      fingers.delete(e.pointerId);
      start.current = null;
    },
  };
  return {
    frame,
    events,
    change,
    reset: () => show(fit),
    open: (zoom: number) => show({ zoom, pan: (zoom - 1) / 2 }),
  };
}
