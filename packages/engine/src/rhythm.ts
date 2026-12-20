import type { Command, Project, Vec2 } from '@fstg/schemas';
import { compute, totals } from './compute';
import { conditionsAt, fitsHere } from './check';
import { executeAll } from './execute';
import {
  area,
  bbox,
  buffer,
  centroid,
  contains,
  difference,
  distanceToLine,
  intersection,
  shapeOf,
  union,
} from './geom';
import { createRng, hashString } from './rng';
import { withUserPlants, type EngineContext } from './traits';

export const rhythms = {
  block: 'One sweep of each kind',
  echo: 'Colour returns in three groups',
  scatter: 'Small accents weave through the bed',
};
export type Rhythm = keyof typeof rhythms;
// Only share these known phrases, never arbitrary notes from the garden.
export function rhythmPreference(p: Project) {
  for (const n of [...p.notes].reverse()) {
    const rhythm = (Object.keys(rhythms) as Rhythm[]).find(
      (k) => n.id.startsWith('rhythm-note-') && n.text === `Planting rhythm: ${rhythms[k]}`,
    );
    if (rhythm) return { rhythm, notes: rhythms[rhythm] };
  }
}
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function suggestRhythms(
  p: Project,
  pack: EngineContext,
  bedId: string,
  pins: string[] = [],
): {
  groups: { id: string; speciesId: string; count: number }[];
  counts: Record<string, number>;
  alternatives: { rhythm: Rhythm; commands: Command[] }[];
} {
  const ctx = withUserPlants(pack, p),
    c = compute(p, ctx),
    bed = p.planting.beds.find((b) => b.id === bedId);
  if (!bed) throw new Error('Unknown bed');
  const shape = shapeOf(bed.polygon),
    [x, y, r, b] = bbox(bed.polygon),
    w = r - x,
    h = b - y;
  const species = (id: string) => ctx.species[id]!;
  const groups = [...c.drifts, ...c.matrix]
    .filter((d) => d.area > 0 && area(difference(d.shape, shape)) === 0)
    .map(({ id, speciesId, count }) => ({ id, speciesId, count }));
  for (const q of [...p.planting.plants, ...p.planting.woody, ...p.planting.scatter]) {
    const points = 'points' in q ? q.points : [q.at];
    if (points.length && points.every((a) => contains(shape, a)))
      groups.push({ id: q.id, speciesId: q.speciesId, count: points.length });
  }
  const counts: Record<string, number> = Object.create(null);
  for (const g of groups) counts[g.speciesId] = (counts[g.speciesId] ?? 0) + g.count;
  const alternatives: { rhythm: Rhythm; commands: Command[] }[] = [];
  const result = { groups, counts, alternatives };
  if (
    Math.min(w, h) < 0.6 ||
    area(shape) < 1 ||
    pins.some((id) => !groups.some((g) => g.id === id))
  )
    return result;
  const centre = centroid(shape),
    view = p.notes.find((n) => n.at && n.viewToward && contains(shape, n.viewToward))?.at;
  const walks = [
    ...p.planting.paths.map((q) => q.line),
    ...p.site.hardscape.filter((q) => q.kind === 'walk').map((q) => [...q.polygon, q.polygon[0]!]),
  ];
  const walk = walks.sort((a, b) => distanceToLine(centre, a) - distanceToLine(centre, b))[0];
  const depth = (a: Vec2) => (view ? dist(a, view) : walk ? distanceToLine(a, walk) : b - a[1]);
  const vertical =
    walk && !view
      ? Math.abs(depth([x, y]) - depth([r, y])) > Math.abs(depth([x, y]) - depth([x, b]))
      : h > w;
  const before = totals(p, ctx, c).quantities;
  const rng = createRng(p.seed ^ hashString(bedId));
  const used = new Set(JSON.stringify(p).match(/[a-z0-9._-]+/g));
  function fresh(prefix: string) {
    let i = 1;
    while (used.has(prefix + i)) i++;
    used.add(prefix + i);
    return prefix + i;
  }
  const noteId = fresh('rhythm-note-');
  // A matrix already fills the gaps between singles. Try leaving that living floor intact first.
  for (const liftFloor of c.matrix.length ? [false, true] : [false]) {
    const moving = groups.filter(
      (g) =>
        !pins.includes(g.id) &&
        g.count > 0 &&
        !g.speciesId.startsWith('user:') &&
        ['plug', 'bulb'].includes(species(g.speciesId).unit) &&
        (liftFloor || !c.matrix.some((m) => m.id === g.id)),
    );
    const moves = (q: { id: string }) => moving.some((g) => g.id === q.id);
    const fixed = [...c.points.filter((q) => !moves(q)), ...c.shrubs].map((q) => ({
      at: q.at,
      size: species(q.speciesId).spacing,
    }));
    const free = difference(
      intersection(shape, c.region),
      union([
        c.hard,
        c.pathUnion,
        c.blocked,
        ...c.drifts.filter((d) => !moves(d)).map((d) => d.shape),
      ]),
    );
    const batches = new Map<string, number>();
    for (const g of moving) batches.set(g.speciesId, (batches.get(g.speciesId) ?? 0) + g.count);
    if (
      !moving.length ||
      moving.length + batches.size + 1 > 60 ||
      moving.reduce((s, g) => s + g.count, 0) < 4
    )
      continue;
    const kinds = [...batches.keys()]
      .map(species)
      .sort((a, b) => b.spacing - a.spacing || b.height - a.height);
    const heights = kinds.map((k) => k.height),
      lo = Math.min(...heights),
      hi = Math.max(...heights);
    const grids = kinds.map((k) => {
      const step = k.spacing + 0.002,
        inside = buffer(free, -step / 2),
        spots: Vec2[] = [];
      if ((w * h) / step ** 2 > 5000) return spots;
      for (let row = 0; y + step * (0.51 + row * 0.867) < b; row++)
        for (let col = 0; x + step * (0.51 + col) < r; col++) {
          const a: Vec2 = [
            x + step * (0.51 + col + (row % 2) * 0.5),
            y + step * (0.51 + row * 0.867),
          ];
          if (
            !contains(inside, a) ||
            fixed.some((f) => dist(a, f.at) < (f.size + step) / 2) ||
            c.trees.some((t) => dist(t.at, a) < 0.3 + step / 2)
          )
            continue;
          const cond = conditionsAt(p, a);
          if (
            fitsHere(k, cond) &&
            (!cond.texture || !k.textures || k.textures.includes(cond.texture))
          )
            spots.push(a);
        }
      return spots;
    });
    // Keep groups with no suitable new location in place, including their footprint.
    const stuck = kinds.filter((k, i) => grids[i]!.length < batches.get(k.id)!);
    if (stuck.length) {
      const more = moving.filter((g) => stuck.some((k) => k.id === g.speciesId)).map((g) => g.id);
      if (!liftFloor && more.length < moving.length) {
        const subset = suggestRhythms(p, pack, bedId, [...pins, ...more]);
        if (subset.alternatives.length) return subset;
      }
      continue;
    }
    const ids = kinds.map(() => fresh('rhythm-group-'));
    const signatures = new Set<string>();
    for (const rhythm of Object.keys(rhythms) as Rhythm[]) {
      if (rhythm === 'echo' && Math.max(...batches.values()) < 6) continue;
      const commands: Command[] = moving.map((g) => ({ type: 'removeItem', id: g.id }));
      const placed: { at: Vec2; size: number }[] = [];
      const signature: string[] = [];
      for (const [i, k] of kinds.entries()) {
        const spots = grids[i]!.filter((a) =>
          placed.every((f) => dist(a, f.at) >= (f.size + k.spacing) / 2),
        );
        const count = batches.get(k.id)!;
        if (spots.length < count) break;
        const depths = spots.map(depth),
          front = Math.min(...depths),
          back = Math.max(...depths);
        const layer = hi === lo ? 0.5 : 0.15 + (0.7 * (k.height - lo)) / (hi - lo);
        const ranked = spots
          .map((a, j) => {
            const u = vertical ? (a[1] - y) / h : (a[0] - x) / w;
            const v = (depths[j]! - front) / (back - front || 1);
            const phase = (i + 1) / (kinds.length + 1);
            const focus = rhythm === 'echo' ? (Math.floor(u * 3) + phase) / 3 : phase;
            const score =
              rhythm === 'scatter'
                ? rng.next() + 0.55 * Math.abs(v - layer)
                : ((u - focus) * (rhythm === 'echo' ? 3 : 1)) ** 2 +
                  0.6 * (v - layer) ** 2 +
                  rng.next() * 0.008;
            return { a, score };
          })
          .sort((a, b) => a.score - b.score);
        const points = ranked.slice(0, count).map(({ a }) => a);
        signature.push(
          points
            .map((a) => a.join(','))
            .sort()
            .join(';'),
        );
        placed.push(...points.map((at) => ({ at, size: k.spacing })));
        commands.push({ type: 'scatter', id: ids[i]!, speciesId: k.id, points });
      }
      if (signature.length !== kinds.length || signatures.has(signature.join('|'))) continue;
      commands.push({
        type: 'addNote',
        note: { id: noteId, text: `Planting rhythm: ${rhythms[rhythm]}` },
      });
      const after = executeAll(p, commands, ctx),
        q = after.report.totals?.quantities;
      if (
        !after.ok ||
        !after.report.ok ||
        !q ||
        [...Object.keys(before), ...Object.keys(q)].some((id) => before[id] !== q[id])
      )
        continue;
      const next = compute(after.project, ctx);
      if (
        c.matrix.some(
          (m, i) =>
            !moves(m) &&
            (m.count !== next.matrix.filter((n) => n.id === c.matrix[i]!.id)[0]?.count ||
              (pins.includes(m.id) && m.area !== next.matrix.find((n) => n.id === m.id)?.area)),
        )
      )
        continue;
      signatures.add(signature.join('|'));
      alternatives.push({ rhythm, commands });
    }
    if (alternatives.length) return result;
  }
  return result;
}
