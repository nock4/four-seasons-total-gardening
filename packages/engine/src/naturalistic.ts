import type { Command, Style, Vec2 } from '@fstg/schemas';
import {
  area,
  difference,
  union,
  pointOnSurface,
  shapeOf,
  intersection,
  bbox,
  buffer,
  contains,
  distanceToLine,
  type Shape,
} from './geom';
import type { Rng } from './rng';
import type { EngineContext } from './traits';

import { blocks } from './seams';
// One mask plus measured substitutions. Each explicit point replaces a plug
// in compute(), unlike overlapping matrix masks where the first mask wins.
export function weave(
  ctx: EngineContext,
  style: Style,
  polygon: Vec2[],
  open: Shape,
  pre: string,
  rng: Rng,
  fits: (id: string, at?: Vec2) => boolean,
): Command[] {
  const ground = style.matrixSpecies.filter((id) => fits(id)).slice(0, 3);
  const base = ground[0];
  if (!base) return [];
  const space = Math.min(0.4572, ctx.species[base]!.spacing);
  const commands: Command[] = [
    {
      type: 'fillMatrix',
      fill: { id: pre + 'm', polygon, speciesId: base, density: 1 / space ** 2 },
    },
  ];
  const size = area(open),
    inner = buffer(open, -0.18),
    [x, y, X, Y] = bbox(polygon);
  const pool = style.pools.flatMap(({ role, species }) =>
    species
      .filter((id) => fits(id))
      .map((id) => ({
        id,
        form: role.split(' ')[1],
        primary: role.startsWith('primary'),
        s: ctx.species[id]!,
      })),
  );
  const kinds = Math.min(26, 4 + Math.floor(size / 5));
  // Prioritise complementary bloom windows before filling out the palette.
  const months = new Set<number>();
  const palette: typeof pool = [];
  for (const primary of [true, false]) {
    const choices = pool
      .filter((a) => a.primary === primary)
      .map((a) => ({ ...a, tie: rng.next() }));
    const score = (a: (typeof choices)[number]) =>
      a.tie +
      a.s.bloomMonths.filter((m) => !months.has(m)).length +
      Number(!palette.some((b) => b.form === a.form));
    const limit = primary ? Math.min(4, Math.ceil(kinds / 2)) : kinds;
    while (choices.length && palette.length < limit) {
      choices.sort((a, b) => score(b) - score(a));
      const pick = choices.shift()!;
      palette.push(pick);
      pick.s.bloomMonths.forEach((m) => months.add(m));
    }
  }
  const laid: { shape: Shape; plant: (typeof pool)[number] }[] = [];
  const uses = new Map<string, number>();
  for (const ring of blocks(open, rng)) {
    const shape = shapeOf(ring),
      centre = pointOnSurface(shape),
      metres = area(shape);
    const halo = buffer(shape, 0.015);
    const adjacent = laid.filter((b) => area(intersection(b.shape, halo)) > 0);
    const score = (a: (typeof pool)[number]) =>
      Number(adjacent.some((b) => b.plant.form === a.form)) * 10 +
      (uses.get(a.id) ?? 0) * (a.primary ? 0.8 : 1.5) +
      Number(!palette.includes(a)) * 2;
    const plant = [...palette, ...pool]
      .filter((a) => {
        const n = metres / a.s.spacing ** 2;
        return (
          n >= 5.51 &&
          n < 30.49 &&
          fits(a.id, centre) &&
          !adjacent.some((b) => b.plant.id === a.id) &&
          (uses.get(a.id) ?? 0) < 3
        );
      })
      .sort((a, b) => score(a) - score(b))[0];
    if (!plant) continue;
    laid.push({ shape, plant });
    uses.set(plant.id, (uses.get(plant.id) ?? 0) + 1);
    commands.push({
      type: 'drawDrift',
      id: pre + 'block' + laid.length,
      polygon: ring,
      speciesId: plant.id,
    });
  }
  const meadow = difference(open, union(laid.map((b) => b.shape)));
  const taken: Vec2[] = [];
  const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const available = (q: Vec2, id: string) =>
    contains(inner, q) && fits(id, q) && taken.every((t) => dist(q, t) > space * 0.8);
  const point = (): Vec2 => [rng.range(x, X), rng.range(y, Y)];
  const groups: { center: Vec2; plant: (typeof palette)[number] }[] = [];
  const edge = [...polygon, polygon[0]!];
  const capacity = Math.min(650, Math.floor(area(meadow) / space ** 2));
  const emit = (id: string, points: Vec2[]) => {
    if (points.length)
      commands.push({ type: 'scatter', id: pre + 'tuft' + commands.length, speciesId: id, points });
  };
  // A point colony can be smaller than the six-plant minimum for an outlined drift.
  for (
    let trial = 0;
    trial < capacity && taken.length < capacity * 0.12 && palette.length;
    trial++
  ) {
    const center = point();
    if (!contains(inner, center) || !contains(meadow, center)) continue;
    const near = groups.filter((g) => dist(center, g.center) < 2.1);
    const front = distanceToLine(center, edge) < 1.1;
    const score = (a: (typeof palette)[number]) => {
      const repeats = groups.filter((g) => g.plant.id === a.id).length;
      const veil = a.form === 'screen' || a.form === 'spire';
      return (a.primary ? 2 : 1) / (1 + repeats) - (front && !veil ? a.s.height * 0.22 : 0);
    };
    const plant = palette
      .filter((a) => !near.some((g) => g.plant.form === a.form) && available(center, a.id))
      .sort((a, b) => score(b) - score(a))[0];
    if (!plant) continue;
    const points = [center];
    const angle = rng.range(0, Math.PI),
      n = 2 + Math.floor(rng.next() * 5);
    for (let j = 0; j < 32 && points.length < n; j++) {
      const u = rng.range(-1.25, 1.25),
        v = rng.range(-0.5, 0.5);
      const q: Vec2 = [
        center[0] + u * Math.cos(angle) - v * Math.sin(angle),
        center[1] + v * Math.cos(angle) + u * Math.sin(angle),
      ];
      if (available(q, plant.id) && points.every((t) => dist(q, t) >= plant.s.spacing * 0.84))
        points.push(q);
    }
    if (points.length < 2) continue;
    groups.push({ center, plant });
    taken.push(...points);
    emit(plant.id, points);
  }
  const accents = style.scatterSpecies.filter((id) => fits(id));
  for (const [i, id] of [...accents, ...ground.slice(1)].entries()) {
    const count =
      i < accents.length
        ? Math.ceil((size * 0.11) / accents.length)
        : Math.floor((capacity * 0.26) / (ground.length - 1));
    const points: Vec2[] = [];
    for (let j = 0; j < count * 15 && points.length < count; j++) {
      const q = point();
      if (available(q, id) && (i < accents.length || contains(meadow, q))) {
        points.push(q);
        taken.push(q);
      }
    }
    emit(id, points);
  }
  return commands;
}
