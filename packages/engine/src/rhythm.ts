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
  disk,
  exterior,
  pointOnSurface,
  type Shape,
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
// Planned footprint, not a prediction of mature canopy. Overlaps count once.
export function bedCoverage(p: Project, pack: EngineContext, bedId: string) {
  const ctx = withUserPlants(pack, p),
    c = compute(p, ctx),
    bed = shapeOf(p.planting.beds.find((b) => b.id === bedId)?.polygon);
  const planted = union(
    [...c.drifts, ...c.matrix]
      .filter((d) => d.count > 0)
      .map((d) => d.shape)
      .concat(
        [...c.points, ...c.shrubs].map((q) => disk(q.at, ctx.species[q.speciesId]!.spacing / 2)),
      ),
  );
  return area(bed) ? Math.round((100 * area(intersection(bed, planted))) / area(bed)) : 0;
}

// Grow a tilted oval to the original planting area. Clipping it against earlier
// sweeps gives interlocking edges without changing the density of the matrix.
function sweep(free: Shape, at: Vec2, target: number, aspect: number, angle: number) {
  const ax = Math.cos(angle),
    ay = Math.sin(angle);
  let low = 0,
    high = Math.sqrt(target) * 2,
    best: Shape = [];
  for (let i = 0; i < 14; i++) {
    const radius = (low + high) / 2;
    const oval = Array.from({ length: 24 }, (_, j): Vec2 => {
      const theta = (j * Math.PI) / 12,
        u = radius * aspect * Math.cos(theta),
        v = radius * Math.sin(theta);
      return [at[0] + u * ax - v * ay, at[1] + u * ay + v * ax];
    });
    const part = shapeOf(exterior(intersection(shapeOf(oval), free)));
    if (area(part) < target) low = radius;
    else high = radius;
    if (Math.abs(area(part) - target) < Math.abs(area(best) - target)) best = part;
  }
  return Math.abs(area(best) - target) < 0.003 &&
    area(difference(best, free)) < 0.0001 &&
    contains(best, at)
    ? best
    : undefined;
}

/** Balance rounded pockets along parallel strips. Never clip an oval against
 * another pocket: if a lane is obstructed, decline this arrangement. */
function islands(free: Shape, targets: number[], gap: number, lanes: number) {
  const [left, top, right, bottom] = bbox(exterior(free));
  const vertical = bottom - top >= right - left;
  const length = vertical ? bottom - top : right - left;
  const width = ((vertical ? right - left : bottom - top) - (lanes - 1) * gap) / lanes;
  if (width <= 0) return [];
  const result: Shape[] = [];
  const loads = Array.from({ length: lanes }, () => 0);
  const items = targets.map((target, i) => {
    const lane = loads.indexOf(Math.min(...loads));
    const span = Math.min(width, target / 0.95);
    const radius = Math.min(0.39, span * 0.32, (target / span) * 0.4);
    const height = (target + (4 - Math.PI) * radius ** 2) / span;
    loads[lane] = loads[lane]! + height + gap;
    return { lane, radius, height, i, span };
  });
  for (let k = 0; k < lanes; k++) {
    const row = items.filter((t) => t.lane === k);
    if (!row.length) continue;
    const extra = (length - loads[k]! + gap) / row.length;
    if (extra < 0) return [];
    let v = extra / 2;

    const xy = (a: number, b: number): Vec2 =>
      vertical ? [left + a, top + b] : [left + b, top + a];
    for (const { radius: r, height: h, i, span } of k % 2 ? row.reverse() : row) {
      const u = k * (width + gap) + (width - span) / 2;
      result[i] = buffer(
        shapeOf([
          xy(u + r, v + r),
          xy(u + span - r, v + r),
          xy(u + span - r, v + h - r),
          xy(u + r, v + h - r),
        ]),
        r,
      );
      v += h + gap + extra;
    }
  }
  return result;
}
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
  // A fill is subtractive: moving the islands moves every edge of its footprint.
  // Keep its polygon and spacing, never turn the grass into individual dots.
  const movable = groups.filter(
    (g) =>
      !pins.includes(g.id) &&
      !g.speciesId.startsWith('user:') &&
      ['plug', 'bulb'].includes(species(g.speciesId).unit),
  );
  const bands = c.drifts
    .filter((d) => movable.some((g) => g.id === d.id))
    .sort((a, b) => b.area - a.area);
  const floors = c.matrix.filter((m) => groups.some((g) => g.id === m.id));
  const corners = bed.polygon.map(depth),
    near = Math.min(...corners),
    range = Math.max(...corners) - near || 1;
  if (
    bands.length &&
    bands.length <= 14 &&
    !floors.some((m) => pins.includes(m.id)) &&
    !c.points.some((q) => movable.some((g) => g.id === q.id))
  ) {
    const open = difference(
      intersection(shape, c.region),
      union([
        c.hard,
        c.pathUnion,
        c.blocked,
        ...c.drifts.filter((d) => !bands.includes(d)).map((d) => d.shape),
        ...c.points.map((q) => disk(q.at, species(q.speciesId).spacing / 2)),
        ...c.shrubs.map((q) => disk(q.at, species(q.speciesId).spacing / 2)),
        ...c.trees.map((t) => disk(t.at, 0.3)),
      ]),
    );
    const heights = bands.map((d) => species(d.speciesId).height),
      low = Math.min(...heights),
      high = Math.max(...heights);
    for (const rhythm of Object.keys(rhythms) as Rhythm[]) {
      const scattered = rhythm === 'scatter';
      for (const gap of scattered ? [0.45, 0.415, 0.401] : [0.12, 0.07, 0.035]) {
        // Leave more grass between islands than at the outside edge.
        let free = buffer(open, scattered ? -0.08 : -gap);
        if (scattered)
          free = difference(
            free,
            union(
              c.drifts
                .filter((d) => pins.includes(d.id))
                .map((d) =>
                  buffer(
                    shapeOf(
                      (() => {
                        const [l, t, r, b] = bbox(exterior(d.shape));
                        return [
                          [l, t],
                          [r, t],
                          [r, b],
                          [l, b],
                        ] as Vec2[];
                      })(),
                    ),
                    gap,
                  ),
                ),
            ),
          );

        const commands: Command[] = bands.map((d) => ({ type: 'removeItem', id: d.id }));
        const pieces = bands.flatMap((d, index) => {
          const n =
            rhythm === 'block'
              ? 1
              : Math.max(
                  1,
                  Math.min(
                    scattered && index >= Math.ceil(bands.length / 2) ? 2 : 3,
                    Math.floor(d.count / 6),
                  ),
                );
          return Array.from({ length: n }, (_, j) => ({
            d,
            index,
            j,
            n,
            count: Math.floor(d.count / n) + Number(j < d.count % n),
          }));
        });
        if (!pieces.length || pieces.length + commands.length + 1 > 60) continue;
        const patches = scattered
          ? islands(
              buffer(buffer(free, -0.48), 0.48),
              pieces.map(({ d, count }) => (d.area * count) / d.count),
              gap,
              Math.max(1, Math.round(Math.sqrt((pieces.length * Math.min(w, h)) / Math.max(w, h)))),
            )
          : [];
        for (const [pi, { d, index, j, n, count }] of pieces.entries()) {
          const s = species(d.speciesId),
            old = conditionsAt(p, pointOnSurface(d.shape));
          // Texture is advisory: don't introduce a new mismatch, but allow an
          // existing planting to move within the same soil. Keep light/water hard.
          const fits = (a: Vec2) => {
            const cond = conditionsAt(p, a);
            return (
              fitsHere(s, cond) &&
              (!cond.texture ||
                cond.texture === old.texture ||
                !s.textures ||
                s.textures.includes(cond.texture))
            );
          };
          const layer = high === low ? 0.5 : 0.17 + (0.66 * (s.height - low)) / (high - low);
          const phase = (index + 0.5) / bands.length;
          const u = rhythm === 'block' ? phase : (j + 0.25 + 0.5 * (index % 2)) / n;
          const v = rhythm === 'echo' ? layer + 0.16 * Math.sin(j * 2.3 + index * 1.5) : layer;
          const core = scattered ? [] : buffer(free, -0.47);
          let best = Infinity,
            at: Vec2 | undefined;
          for (let i = 0; !scattered && i < 36; i++)
            for (let l = 0; l < 36; l++) {
              const a: Vec2 = [x + (w * (i + 0.5)) / 36, y + (h * (l + 0.5)) / 36];
              const along = vertical ? (a[1] - y) / h : (a[0] - x) / w;
              const score =
                ((along - u) * (vertical ? h : w)) ** 2 +
                ((depth(a) - near) / range - v) ** 2 * range ** 2;
              if (score < best && contains(core, a) && fits(a)) {
                best = score;
                at = a;
              }
            }
          const patch = scattered
            ? patches[pi]
            : at &&
              sweep(
                free,
                at,
                (d.area * count) / d.count,
                rhythm === 'block' ? 2.1 : 1.55,
                (vertical ? Math.PI / 2 : 0) + 0.35 * (index % 2 ? 1 : -1),
              );
          if (scattered && patch && area(difference(patch, free)) > 0.001) break;
          if (!patch || !fits(pointOnSurface(patch)) || !exterior(patch).every(fits)) break;
          commands.push({
            type: 'drawDrift',
            id: fresh('rhythm-group-'),
            speciesId: d.speciesId,
            count,
            polygon: exterior(patch),
          });

          free = difference(free, buffer(patch, gap));
        }
        if (commands.length !== bands.length + pieces.length) continue;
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
              m.count !== next.matrix[i]?.count ||
              (pins.includes(m.id) && area(difference(m.shape, next.matrix[i]!.shape)) > 0),
          )
        )
          continue;
        alternatives.push({ rhythm, commands });
        break;
      }
    }
    if (alternatives.length) return result;
  }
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
              (pins.includes(m.id) &&
                next.matrix.some(
                  (n) =>
                    n.id === m.id && (m.area !== n.area || area(difference(m.shape, n.shape)) > 0),
                ))),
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
