import { useEffect, useRef, useState } from 'preact/hooks';
import type { Vec2 } from '@fstg/schemas';
import { fromMercator, groundPerMercator, toMercator } from '../aerial';

type Point = { lat: number; lon: number };
export function shifted(at: Point, side: number, p: Vec2) {
  const [x, y] = toMercator(at.lat, at.lon);
  const k = groundPerMercator(at.lat);
  return fromMercator(x + (p[0] - side / 2) / k, y - (p[1] - side / 2) / k);
}

/** All positions are in the unrotated photo's ground metres. Defer a tap until
 * release: neither the first finger of a pinch nor a pan should plant a bed. */
export function usePhoto(side: number, tap: (p: Vec2) => void, depth = side) {
  const full = { x: 0, y: 0, w: side, h: depth };
  const [view, set] = useState(full);
  const current = useRef(view);
  const fingers = useRef(new Map<number, Vec2>());
  const start = useRef<Vec2 | null>(null);
  function show(x: number, y: number, w: number) {
    const h = (depth * w) / side;
    current.current = {
      x: Math.max(0, Math.min(x, side - w)),
      y: Math.max(0, Math.min(y, depth - h)),
      w,
      h,
    };
    set(current.current);
  }
  const frame = useRef(0);
  const stop = () => cancelAnimationFrame(frame.current);
  useEffect(() => stop, []);
  function focus(x: number, y: number, w: number) {
    stop();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(x, y, w);
    const from = current.current,
      start = performance.now();
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 260));
      const mix = (a: number, b: number) => b + (a - b) * (1 - t) ** 3;
      show(mix(from.x, x), mix(from.y, y), mix(from.w, w));
      if (t < 1) frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
  }
  function point(e: MouseEvent): Vec2 {
    const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  function change(before: Vec2, after: Vec2, ratio: number) {
    const v = current.current;
    const w = Math.max(side / 16, Math.min(side, v.w * ratio));
    show(
      v.x + before[0] * v.w - after[0] * w,
      v.y + before[1] * v.h - (after[1] * w * depth) / side,
      w,
    );
  }
  const points = fingers.current;
  function pair() {
    const [a, b] = Array.from(points.values());
    const mid: Vec2 = b ? [(a![0] + b[0]) / 2, (a![1] + b[1]) / 2] : a!;
    return {
      mid,
      d: b ? Math.max(0.01, Math.hypot(a![0] - b[0], ((a![1] - b[1]) * depth) / side)) : 1,
    };
  }
  const events = {
    onWheel(e: WheelEvent) {
      stop();
      e.preventDefault();
      change(point(e), point(e), Math.exp(e.deltaY * 0.002));
    },
    onPointerDown(e: PointerEvent) {
      stop();
      if (e.button !== 0 || points.size >= 2) return;
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      points.set(e.pointerId, point(e));
      start.current = points.size === 1 ? [e.clientX, e.clientY] : null;
    },
    onPointerMove(e: PointerEvent) {
      if (!points.has(e.pointerId)) return;
      const s = start.current;
      if (s && Math.hypot(s[0] - e.clientX, s[1] - e.clientY) < 5) return;
      start.current = null;
      const before = pair();
      points.set(e.pointerId, point(e));
      const after = pair();
      change(before.mid, after.mid, before.d / after.d);
    },
    onPointerUp(e: PointerEvent) {
      if (!points.delete(e.pointerId) || !start.current) return;
      start.current = null;
      const p = point(e),
        v = current.current;
      tap([v.x + p[0] * v.w, v.y + p[1] * v.h]);
    },
    onPointerCancel(e: PointerEvent) {
      points.delete(e.pointerId);
      start.current = null;
    },
  };
  return {
    view,
    events,
    stop,
    focus,
    gesturing: () => points.size > 0,
    reset: () => focus(0, 0, side),
  };
}
export function Pin({ at, r }: { at: Vec2; r: number }) {
  return (
    <g
      data-testid="address-pin"
      transform={`translate(${at.join(' ')}) scale(${r / 6})`}
      pointer-events="none"
      aria-hidden="true"
    >
      <path
        d="M0 -11 11 -2H9V9H-9V-2H-11Z"
        fill="var(--ink)"
        stroke="white"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <path d="M-2 8V1H2V8Z" fill="white" />
    </g>
  );
}

export function CheckHouse({
  side,
  url,
  onPick,
  onCancel,
}: {
  side: number;
  url: string;
  onCancel?: () => void;
  onPick: (p: Vec2) => void;
}) {
  const [moving, move] = useState(!!onCancel);
  const [pin, setPin] = useState<Vec2>([side / 2, side / 2]);
  const map = usePhoto(side, setPin);
  const drag = useRef<number | null>(null);
  const v = map.view;
  return moving ? (
    <div>
      <p>Drag the pin to your house or tap the roof.</p>
      <svg
        viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
        style={{
          width: '100%',
          maxHeight: '50svh',
          aspectRatio: '1',
          touchAction: 'none',
          display: 'block',
          margin: '0 auto 12px',
          maxWidth: '50svh',
        }}
        {...map.events}
      >
        <image width={side} height={side} href={url} />
        <Pin at={pin} r={v.w / 55} />
        <circle
          data-testid="drag-house"
          style={{ cursor: 'grab' }}
          cx={pin[0]}
          cy={pin[1]}
          r={v.w / 14}
          fill="transparent"
          onPointerDown={(e) => {
            e.stopPropagation();
            drag.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.pointerId !== drag.current) return;
            const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
            const coord = (x: number) => Math.max(0, Math.min(v.w, (x * v.w) / rect.width));
            setPin([v.x + coord(e.clientX - rect.left), v.y + coord(e.clientY - rect.top)]);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
      </svg>
      <button
        class="primary"
        onClick={() => {
          if (!onCancel) move(false);
          onPick(pin);
        }}
      >
        Use this spot
      </button>{' '}
      <button onClick={onCancel ?? (() => move(false))}>Cancel</button>
    </div>
  ) : (
    <button
      class="link"
      type="button"
      onClick={() => {
        map.reset();
        setPin([side / 2, side / 2]);
        move(true);
      }}
    >
      Not my house?
    </button>
  );
}
