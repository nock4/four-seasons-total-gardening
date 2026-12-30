import { area, bbox, difference, intersection, isSimple, shapeOf } from '@fstg/engine';
import type { Vec2, YardReply, YardSize } from '@fstg/schemas';
import { parseYard } from './yard';

const distance = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const next = (p: Vec2[], i: number) => p[(i + 1) % p.length]!;
function rotate([x, y]: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return [x * c - y * s, x * s + y * c];
}

// Use the tightest enclosing rectangle. Neither the first vertex nor the winding
// of a traced lot is meaningful. Resolve the half-turn ambiguity toward north.
function frame(points: Vec2[]) {
  return points
    .map(([x, y], i) => {
      const [u, v] = next(points, i);
      const a = Math.atan2(v - y, u - x);
      const [l, t, r, b] = bbox(points.map((p) => rotate(p, -a)));
      const w = r - l,
        h = b - t;
      const angle = a + (w < h ? Math.PI / 2 : 0);
      return {
        center: rotate([(l + r) / 2, (t + b) / 2], a),
        area: w * h,
        angle: Math.atan2(Math.sin(2 * angle), Math.cos(2 * angle)) / 2,
      };
    })
    .sort((a, b) => a.area - b.area)[0]!;
}

export function fitYard(source: YardReply, target: Vec2[], house = false, halfTurn = false) {
  const from = frame(house && source.house ? source.house.polygon : source.lot.polygon);
  const to = frame(target);
  let angle = to.angle - from.angle;
  if (Math.cos(angle) < 0) angle += Math.PI;
  if (halfTurn) angle += Math.PI;
  return transform(source, Math.sqrt(to.area / from.area), from.center, to.center, angle);
}

function transform(source: YardReply, k: number, origin: Vec2, center: Vec2, angle: number) {
  const y = structuredClone(source);
  function move(p: Vec2) {
    const [x, z] = rotate([p[0] - origin[0], p[1] - origin[1]], angle);
    p[0] = center[0] + k * x;
    p[1] = center[1] + k * z;
  }
  y.lot.polygon.forEach(move);
  y.house?.polygon.forEach(move);
  y.house?.gardenWalls?.forEach((w) => w.polygon.forEach(move));
  y.house?.windows?.forEach((w) => move(w.at));
  y.house?.chimneys?.forEach((c) => move(c.at));
  y.house?.doors.forEach((d) => move(d.at));
  y.hardscape.forEach((h) => h.polygon.forEach(move));
  y.fences.forEach((f) => f.line.forEach(move));
  for (const t of y.trees) {
    move(t.at);
    t.crownDiameter *= k;
  }
  for (const m of y.marks) {
    move(m.at);
    m.diameter *= k;
  }
  // The reference is a physical measurement, not part of the sketch.
  return parseYard(JSON.stringify(y));
}

function merge<T extends { at: Vec2; confidence: string }>(
  items: T[],
  size: (t: T) => number,
  kind: (t: T) => string,
) {
  const rank = (t: T) => ['low', 'medium', 'high'].indexOf(t.confidence);
  const kept: T[] = [];
  for (const t of [...items].sort((a, b) => rank(b) - rank(a) || size(b) - size(a))) {
    if (
      !kept.some(
        (other) =>
          kind(other) === kind(t) &&
          distance(other.at, t.at) <= Math.max(2, (size(other) + size(t)) / 2),
      )
    )
      kept.push(t);
  }
  return items.filter((t) => kept.includes(t));
}

export function nearestEdge(p: Vec2, polygon: Vec2[]) {
  return polygon
    .map(([x, y], i) => {
      const [u, v] = next(polygon, i),
        dx = u - x,
        dy = v - y;
      const t = Math.min(
        1,
        Math.max(0, ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy || 1)),
      );
      const at: Vec2 = [x + t * dx, y + t * dy];
      return { at, i, t, d: distance(p, at) };
    })
    .sort((a, b) => a.d - b.d)[0]!;
}

function snap(y: YardReply) {
  const lot = shapeOf(y.lot.polygon),
    house = y.house && shapeOf(y.house.polygon);
  for (const h of y.hardscape) {
    if (h.kind !== 'walk' && h.kind !== 'drive') continue;
    // Only move end caps, not the long edge of a parallel driveway.
    const original = h.polygon;
    const points = original.slice();
    original.forEach((a, i) => {
      const j = (i + 1) % original.length,
        b = original[j]!;
      if (
        distance(a, b) > Math.min(distance(a, original.at(i - 1)!), distance(b, next(original, j)))
      )
        return;
      const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const door = h.kind === 'walk' && y.house?.doors.find((d) => distance(d.at, mid) <= 0.600001);
      if (door) {
        const edge = nearestEdge(door.at, y.house!.polygon).i;
        const [x, z] = y.house!.polygon[edge]!,
          [u, v] = next(y.house!.polygon, edge);
        const k =
          (distance(a, b) / 2 / (Math.hypot(u - x, v - z) || 1)) *
          ((b[0] - a[0]) * (u - x) + (b[1] - a[1]) * (v - z) < 0 ? -1 : 1);
        points[i] = [door.at[0] - k * (u - x), door.at[1] - k * (v - z)];
        points[j] = [door.at[0] + k * (u - x), door.at[1] + k * (v - z)];
      } else {
        const l = nearestEdge(a, y.lot.polygon),
          r = nearestEdge(b, y.lot.polygon);
        if (l.d <= 0.600001 && r.d <= 0.600001 && l.i === r.i) {
          points[i] = l.at;
          points[j] = r.at;
        }
      }
    });
    const s = shapeOf(points);
    if (
      isSimple(points) &&
      area(s) >= 0.005 &&
      !area(difference(s, lot)) &&
      (!house || !area(intersection(s, house)))
    )
      h.polygon = points;
  }
}

// Run once before editing. Apply validates the preview as-is, without moving
// an edited corner or interpreting a supplied measurement a second time.
export function prepareYard(text: string, input?: number | YardSize) {
  const raw = parseYard(text);
  const [x, z, r, b] = bbox(raw.lot.polygon);
  const size = typeof input === 'number' ? ({ kind: 'exact', metres: input } as YardSize) : input;
  let length = size?.metres;
  if (size?.houseWidths) {
    if (!raw.house) throw Error('Choose another estimate. The sketch has no house.');
    const [left, , right] = bbox(raw.house.polygon);
    length = (right - left) * size.houseWidths;
  }
  const span = size?.axis === 'depth' ? b - z : r - x;
  const y = length === undefined ? raw : transform(raw, length / span, [x, z], [x, z], 0);
  y.trees = merge(
    y.trees,
    (t) => t.crownDiameter,
    () => 'tree',
  );
  y.marks = merge(
    y.marks,
    (m) => m.diameter,
    (m) => m.kind,
  );
  snap(y);
  return parseYard(JSON.stringify(y));
}
