import { houseLook, type House, type Project, type Vec2 } from '@fstg/schemas';
import { bbox, buffer, outerRings, shapeOf } from './geom';
/** Nearest footprint edge to a point: start, unit direction, outward normal, distance along. */
export function nearestEdge(
  poly: Vec2[],
  p: Vec2,
): { a: Vec2; dir: Vec2; normal: Vec2; t: number; len: number; dist: number } {
  let best = { a: poly[0]!, dir: [1, 0] as Vec2, normal: [0, 1] as Vec2, t: 0, len: 1, dist: 1e9 };
  // signed area tells winding, so the outward normal is known
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]!;
    const [x1, y1] = poly[(i + 1) % poly.length]!;
    area += x0 * y1 - x1 * y0;
  }
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const dir: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const t = Math.max(0, Math.min(len, (p[0] - a[0]) * dir[0] + (p[1] - a[1]) * dir[1]));
    const q: Vec2 = [a[0] + dir[0] * t, a[1] + dir[1] * t];
    const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const normal: Vec2 = area > 0 ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
    if (dist < best.dist) best = { a, dir, normal, t, len, dist };
  }
  return best;
}

// Looking at the entry, right is the outward normal rotated a quarter turn.
export function garageFront(h: House) {
  const garage = h.garage;
  if (!garage) return;
  const [a, b, c, d] = bbox(h.footprint);
  const e = nearestEdge(h.footprint, h.doors[0]?.at ?? [(a + c) / 2, d + (d - b)]);
  const n = garage.doors ?? 1;
  const span = Math.min(e.len * 0.9, n * ((garage.width ?? 2.7) + 0.22));
  const right: Vec2 = [e.normal[1], -e.normal[0]];
  const side = (garage.end === 'left' ? -1 : 1) * (e.len * 0.46 - span / 2);
  const pos = (x: number, z = 0): Vec2 => [
    e.a[0] + (e.dir[0] * e.len) / 2 + right[0] * (side + x) + e.normal[0] * z,
    e.a[1] + (e.dir[1] * e.len) / 2 + right[1] * (side + x) + e.normal[1] * z,
  ];
  return {
    n,
    span,
    pos,
    outline: [pos(-span / 2), pos(span / 2), pos(span / 2, -3), pos(-span / 2, -3)],
  };
}
/** Decorative windows for a house drawn without any: every ~3 m along walls, clear of doors. */
export function autoWindows(house: NonNullable<Project['site']['house']>) {
  const fp = house.footprint;
  const out: { id: string; at: Vec2; width: number; sill: number }[] = [];
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i]!;
    const b = fp[(i + 1) % fp.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3.5) continue;
    const n = Math.floor((len - 1) / 3);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5 + (len - n * 3) / 6) / (len / 3);
      const at: Vec2 = [
        a[0] + (b[0] - a[0]) * Math.min(0.92, t),
        a[1] + (b[1] - a[1]) * Math.min(0.92, t),
      ];
      if (house.doors.some((d) => Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < 1.4)) continue;
      out.push({ id: `auto-${i}-${k}`, at, width: 1.1, sill: 0.9 });
    }
  }
  return out;
}

export function eaves(h: House) {
  const d = houseLook(h).overhang;
  const [l, t, r, b] = bbox(h.footprint);
  if (
    h.footprint.length === 4 &&
    h.footprint.every(([x, y]) => (x === l || x === r) && (y === t || y === b))
  )
    return [
      [l - d, t - d],
      [r + d, t - d],
      [r + d, b + d],
      [l - d, b + d],
    ] as Vec2[];
  return d ? (outerRings(buffer(shapeOf(h.footprint), d))[0] ?? h.footprint) : h.footprint;
}
