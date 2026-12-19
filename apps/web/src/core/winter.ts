import {
  bbox,
  contains,
  distanceToLine,
  ringToVecs,
  type Shape,
  pointOnSurface,
  type compute,
} from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import type { Project, Species, Vec2 } from '@fstg/schemas';
import { fittingSuggestions } from './seasons';
import type { SpotConditions } from './plants';

export function winterState(s?: Species) {
  if (!s) return 'unknown';
  const look = s.seasons.find((x) => x.month === 1)?.look;
  if (look === 'collapsed') return 'collapsed';
  if (look === 'bare') return ['tree', 'shrub'].includes(s.form.kind) ? 'bare' : 'unknown';
  if (
    look === 'evergreen' ||
    look === 'leafy' ||
    s.form.evergreen ||
    s.appearance.winterInterest === 'evergreen foliage'
  )
    return 'foliage';
  if (look === 'seedheads' || s.appearance.winterInterest === 'standing stems and seed heads')
    return 'seedheads';
  return look === 'dormant-standing' ? 'stems' : 'unknown';
}
export function accents(pack: readonly Species[], spot: SpotConditions) {
  return fittingSuggestions(
    pack,
    spot,
    (s) => s.nativity.regionNative && ['stems', 'seedheads', 'foliage'].includes(winterState(s)),
  );
}
export type Cone = { at: Vec2; viewToward: Vec2 };
export function views(p: Project) {
  return p.notes.filter(
    (n): n is typeof n & Cone =>
      !!n.at && !!n.viewToward && (n.at[0] !== n.viewToward[0] || n.at[1] !== n.viewToward[1]),
  );
}
export function direction({ at, viewToward: t }: Cone) {
  return Math.atan2(t[1] - at[1], t[0] - at[0]);
}
export const halfAngle = Math.PI / 6;
export function inView(v: Cone, [x, y]: Vec2) {
  const dx = x - v.at[0],
    dy = y - v.at[1],
    a = direction(v);
  return (
    dx * Math.cos(a) + dy * Math.sin(a) >= Math.hypot(dx, dy) * Math.cos(halfAngle) && !!(dx || dy)
  );
}
const byId = new Map(species.map((s) => [s.id, s]));
// One stable interior point for both cone membership and ink. A centroid can
// land in a hole in the matrix, or between two disjoint planting strips.
export function inkSpot(shape: Shape) {
  const rings = shape.map(ringToVecs).map((r) => [...r, r[0]!]);
  const [x, y, r, b] = bbox(rings.flat());
  let at = pointOnSurface(shape),
    clearance = -1;
  function tryPoint(pt: Vec2) {
    if (!contains(shape, pt)) return;
    const d = Math.min(...rings.map((line) => distanceToLine(pt, line)));
    if (d > clearance) {
      clearance = d;
      at = pt;
    }
  }
  tryPoint(at);
  for (let i = 0; i < 15; i++)
    for (let j = 0; j < 15; j++)
      tryPoint([x + ((r - x) * (i + 0.5)) / 15, y + ((b - y) * (j + 0.5)) / 15]);
  return { at, clearance };
}
export function winterItems(c: ReturnType<typeof compute>) {
  return [
    ...c.points,
    ...c.shrubs,
    ...c.trees,
    ...[...c.matrix, ...c.drifts]
      .filter((m) => m.count > 0 && m.shape.length)
      .map((m) => ({ at: inkSpot(m.shape).at, speciesId: m.speciesId })),
  ].map((q) => ({ at: q.at, state: winterState(byId.get(q.speciesId ?? '')) }) as const);
}
export function tally(items: ReturnType<typeof winterItems>, v?: Cone) {
  const counts = { stems: 0, seedheads: 0, foliage: 0, bare: 0, collapsed: 0, unknown: 0 };
  for (const q of items) if (!v || inView(v, q.at)) counts[q.state]++;
  return counts;
}
