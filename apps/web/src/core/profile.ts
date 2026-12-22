import {
  compute,
  intersection,
  outerRings,
  shapeOf,
  type EngineContext,
  type Shape,
} from '@fstg/engine';
import type { Project, Species, Vec2 } from '@fstg/schemas';
import { monthState } from './seasons';

export type Cut = { a: Vec2; b: Vec2; band: number; month: number };
export type Span = { left: number; right: number };
export type Silhouette = Span & {
  kind: 'plant' | 'patch' | 'object' | 'house';
  height: number | null;
  spread: number | null;
  species?: Species;
  state: ReturnType<typeof profileState> | 'block';
};
export function profileState(s: Species | undefined, month: number) {
  const state = monthState(s, month);
  const look = s?.seasons.find((x) => x.month === month)?.look;
  if (state === 'resting')
    return look === 'collapsed'
      ? 'collapsed'
      : s && ['tree', 'shrub'].includes(s.form.kind)
        ? 'bare'
        : 'unknown';
  if (state === 'standing')
    return look === 'seedheads' || s?.appearance.winterInterest === 'standing stems and seed heads'
      ? 'seedheads'
      : 'stems';
  return state;
}
export function seasonalHeight(item: Silhouette, length: (n: number) => string) {
  const state = item.state;
  if (state === 'block') return item.height === null ? 'Height not known' : length(item.height);
  if (state === 'collapsed') return 'died back';
  if (state === 'unknown') return 'not known';
  const label = {
    bloom: 'in bloom',
    green: 'green',
    bare: 'bare',
    stems: 'standing',
    seedheads: 'standing',
  }[state];
  const mature = item.species?.size.height;
  return item.height !== null && mature && length(item.height) !== length(mature)
    ? `${label}, ~${length(item.height)}`
    : label;
}
export function transect({ a, b, band }: Cut) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    length = Math.hypot(dx, dy);
  if (length < 0.1) return null;
  const u = dx / length,
    v = dy / length;
  const corner = ([x, y]: Vec2, d: number): Vec2 => [x - v * d, y + u * d];
  const corners = [corner(a, band), corner(b, band), corner(b, -band), corner(a, -band)];
  const along = ([x, y]: Vec2) => (x - a[0]) * u + (y - a[1]) * v;
  const across = ([x, y]: Vec2) => (y - a[1]) * u - (x - a[0]) * v;
  return { length, corners, along, across };
}

/** Point crowns intersect a finite strip. Planting masks have no recorded plug
 * locations: keep each connected slice as a patch, not a fictitious count. */
export function profile(
  p: Project,
  ctx: EngineContext,
  plants: ReadonlyMap<string, Species>,
  cut: Cut,
) {
  const line = transect(cut);
  if (!line) return null;
  const { length, along, across } = line;
  const mask = shapeOf(line.corners);
  const g = compute(p, ctx);
  const items: Silhouette[] = [];
  function spans(shape: Shape) {
    return outerRings(intersection(shape, mask)).map((r) => {
      const xs = r.map(along);
      return { left: Math.max(0, Math.min(...xs)), right: Math.min(length, Math.max(...xs)) };
    });
  }
  function single(at: Vec2, s?: Species, crown?: number, h?: number) {
    const x = along(at),
      spread = crown ?? (s?.size.spread || null),
      r = (spread ?? 0) / 2;
    if (
      Math.hypot(Math.max(0, -x, x - length), Math.max(0, Math.abs(across(at)) - cut.band)) >
      r + 1e-9
    )
      return;
    items.push({
      kind: 'plant',
      left: x - r,
      right: x + r,
      spread,
      height: h ?? (s?.size.height || null),
      species: s,
      state: profileState(s, cut.month),
    });
  }
  for (const t of p.site.existingTrees)
    if (!t.remove) single(t.at, plants.get(t.speciesId ?? ''), t.crownDiameter, t.height);
  for (const t of p.planting.woody) single(t.at, plants.get(t.speciesId), t.crownDiameter);
  for (const t of p.planting.plants) single(t.at, plants.get(t.speciesId));
  for (const t of p.planting.scatter)
    for (const at of t.points) single(at, plants.get(t.speciesId));
  for (const patch of [...g.matrix, ...g.drifts]) {
    if (!patch.count) continue;
    const s = plants.get(patch.speciesId);
    for (const span of spans(patch.shape))
      items.push({
        ...span,
        kind: 'patch',
        height: s?.size.height || null,
        spread: s?.size.spread || null,
        species: s,
        state: profileState(s, cut.month),
      });
  }
  function block(kind: 'object' | 'house', shape: Shape, height?: number) {
    for (const span of spans(shape))
      items.push({
        ...span,
        kind,
        height: height ?? null,
        spread: span.right - span.left,
        state: 'block',
      });
  }
  block('house', g.house, p.site.house?.height);
  const objects = new Map(p.objects.map((o) => [o.id, o]));
  for (const o of g.objects) {
    const h = objects.get(o.id)?.params?.height;
    block(
      'object',
      o.shape,
      typeof h === 'number' && h >= 0 ? h : ctx.objects?.[o.typeId]?.footprint.height,
    );
  }
  // Guard against false openings: unknowns reserve their full envelope.
  const gaps: Span[] = [];
  let end = 0;
  for (const item of items.sort((a, b) => a.left - b.left)) {
    if (item.state === 'collapsed' || (item.height !== null && item.height <= 0.5)) continue;
    if (item.left > end + 0.001) gaps.push({ left: end, right: Math.min(length, item.left) });
    end = Math.max(end, item.right);
  }
  if (end < length - 0.001) gaps.push({ left: end, right: length });
  // Number by the midpoint shown in the list, after sweeping the left edges for gaps.
  items.sort((a, b) => a.left + a.right - (b.left + b.right));
  return { length, items, gaps, month: cut.month, band: cut.band };
}
export type Profile = NonNullable<ReturnType<typeof profile>>;
export const personHeight = 1.7;
export function fitProfile(p: Profile, width: number, height: number) {
  let start = 0,
    end = p.length,
    top = personHeight;
  for (const i of p.items) {
    start = Math.min(start, i.left);
    end = Math.max(end, i.right);
    top = Math.max(top, i.height ?? 0);
  }
  const scale = Math.min(width / (end - start + 1), height / top);
  const origin = (width - (end - start + 1) * scale) / 2;
  return {
    scale,
    top,
    x: (m: number) => origin + (m - start + 1) * scale,
    person: origin + 0.4 * scale,
  };
}
