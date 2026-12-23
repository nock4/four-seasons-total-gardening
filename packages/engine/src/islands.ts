import type { Command, Vec2 } from '@fstg/schemas';
import { area, shapeOf, buffer, contains } from './geom';
import { roundHalfEven, type Rng } from './rng';
import type { EngineContext } from './traits';

// Opposite shores sampled at the same stations. Keep the banks editable as ordinary beds.
const stations = 24;
export function prairieIslands(
  x: number,
  y: number,
  width: number,
  length: number,
  n: number,
  bend: (y: number) => number = () => 0,
  gap = 1,
) {
  const stride = (width + gap) / n;
  return Array.from({ length: n }, (_, i) => {
    const bank = (side: number) =>
      Array.from({ length: stations + 1 }, (_, j): Vec2 => {
        const t = j / stations,
          z = t * 2 - 1;
        const depth = y + length * ((i % 2 ? 0.105 : 0.005) + 0.89 * t);
        const taper = 0.09 + 0.91 * (1 - z ** 4) ** 0.62;
        return [x + i * stride + ((stride - gap) * (1 + side * taper)) / 2 + bend(depth), depth];
      });
    return [...bank(-1), ...bank(1).reverse()];
  });
}

/** Reconstruct the ruled surface from the two banks. Edited or obstructed beds fall
 * back to the free-form planner rather than planting across a gardener's changes. */
export function plantIsland(
  ctx: EngineContext,
  polygon: Vec2[],
  pre: string,
  matrix: boolean,
  rng: Rng,
  fits: (id: string) => boolean,
): Command[] {
  const size = area(shapeOf(polygon));
  if (polygon.length !== 2 * (stations + 1) || size < 12 || size > 48) return [];
  const left = polygon.slice(0, stations + 1),
    right = polygon.slice(stations + 1).reverse();
  if (
    left.some(
      ([x, y], i) => right[i]![1] !== y || right[i]![0] <= x || (i > 0 && left[i - 1]![1] >= y),
    )
  )
    return [];
  const at = (u: number, v: number): Vec2 => {
    const j = Math.min(stations - 1, Math.floor(v)),
      t = v - j;
    const a = left[j]!,
      b = left[j + 1]!,
      c = right[j]!,
      d = right[j + 1]!;
    return [
      (1 - t) * (a[0] + u * (c[0] - a[0])) + t * (b[0] + u * (d[0] - b[0])),
      a[1] + t * (b[1] - a[1]),
    ];
  };
  const ground = 'prairie-dropseed';
  const out: Command[] = [];
  if (!fits(ground)) return [];
  const small = size < 23;
  const pool = [
    'wild-bergamot',
    'new-england-aster',
    'showy-goldenrod',
    'golden-alexanders',
    'orange-coneflower',
    'foxglove-beardtongue',
    'sky-blue-aster',
    'virginia-mountain-mint',
    'smooth-aster',
    'oswego-tea',
    'blackeyed-susan',
    matrix ? 'fox-sedge' : ground,
  ].filter(fits);
  const shuffle = (a: string[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  const cells: Vec2[][] = [];
  if (matrix) {
    out.push({ type: 'fillMatrix', fill: { id: pre + 'm', speciesId: ground, polygon } });
    const rows = small ? 3 : 5;
    for (let i = 0; i < rows; i++) {
      const u = (i % 2 ? 0.65 : 0.35) + rng.range(-0.04, 0.04);
      const phase = rng.range(0, 6.28);
      cells.push(
        Array.from({ length: 24 }, (_, j) => {
          const angle = (j * Math.PI) / 12,
            r = 1 + 0.08 * Math.sin(3 * angle + phase);
          return at(
            u + (!small && i === 2 ? 0.17 : 0.27) * r * Math.cos(angle),
            (24 * (i + 0.5 + 0.425 * r * Math.sin(angle))) / rows,
          );
        }),
      );
    }
  } else {
    // Full-width tips and an undulating centre seam. Adjacent rows meet it at
    // different stations, so junctions are three-way, never four-way crossings.
    const phase = rng.range(0, 6.28);
    const seam = (v: number) => 0.5 + 0.091 * Math.sin(v * 0.87 + phase);
    const across = (v: number, side: number) =>
      Array.from({ length: 7 }, (_, i) =>
        at(
          side + ((seam(v) - side) * i) / 6,
          v + 0.48 * Math.sin((i * Math.PI) / 6) * Math.cos(phase + v + side),
        ),
      );
    const tip = (v: number, from: number) => [
      ...left.slice(from, v + 1),
      ...across(v, 0).slice(1),
      ...across(v, 1).reverse().slice(1),
      ...right.slice(from, v).reverse(),
    ];
    const a = small ? 6 : 4,
      b = 24 - a;
    cells.push(tip(a, 0));
    for (const side of [0, 1]) {
      const cuts = small ? [a, 11 + side * 2, b] : [a, 8 + side, 12 + side, 16 + side, b];
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j - 1]!,
          hi = cuts[j]!;
        const mid = Array.from({ length: hi - lo - 1 }, (_, i) => at(seam(lo + i + 1), lo + i + 1));
        cells.push([
          ...across(lo, side),
          ...mid,
          ...across(hi, side).reverse(),
          ...(side ? right : left).slice(lo + 1, hi).reverse(),
        ]);
      }
    }
    cells.push([
      ...left.slice(b),
      ...right.slice(b + 1).reverse(),
      ...across(b, 1),
      ...across(b, 0).reverse().slice(1, -1),
    ]);
  }
  const used = new Set<string>();
  const sorted = cells
    .map((polygon, i) => ({ polygon, i, m2: area(shapeOf(polygon)) }))
    .sort((a, b) => a.m2 - b.m2);
  const order = shuffle(pool);
  let mixed = false;
  for (const { polygon: cell, i, m2 } of sorted) {
    const qty = (id: string, share = 1) =>
      roundHalfEven((m2 * share) / ctx.species[id]!.spacing ** 2);
    const choices = order.filter((id) => !used.has(id) && qty(id) >= 6 && qty(id) <= 30);
    const speciesId =
      (small && !matrix
        ? choices.find((id) =>
            ['wild-bergamot', 'new-england-aster', 'showy-goldenrod'].includes(id),
          )
        : undefined) ?? choices[0];
    if (!speciesId || !buffer(shapeOf(cell), -0.458).length) return [];
    used.add(speciesId);
    const id = pre + (matrix ? 'float' : 'tile') + i;
    // Reserve one fifth of this cell for a second species. Explicit points keep
    // the companion editable and counted once in purchases, print and Walk.
    const companion = speciesId === ground ? 'orange-coneflower' : ground;
    const mix =
      !matrix &&
      !mixed &&
      fits(companion) &&
      qty(speciesId, 0.8) >= 6 &&
      qty(speciesId, 0.8) >= (m2 * 0.75) / ctx.species[speciesId]!.spacing ** 2 &&
      qty(companion, 0.2) >= 2;
    out.push({
      type: 'drawDrift',
      id,
      polygon: cell,
      speciesId,
      count: qty(speciesId, mix ? 0.8 : 1),
    });
    if (mix) {
      const points: Vec2[] = [];
      const xs = cell.map((q) => q[0]),
        ys = cell.map((q) => q[1]);
      const shape = shapeOf(cell);
      for (let tries = 0; tries < 100 && points.length < qty(companion, 0.2); tries++) {
        const q: Vec2 = [
          rng.range(Math.min(...xs), Math.max(...xs)),
          rng.range(Math.min(...ys), Math.max(...ys)),
        ];
        if (contains(shape, q) && points.every((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.32))
          points.push(q);
      }
      if (points.length !== qty(companion, 0.2)) return [];
      out.push({ type: 'scatter', id: id + '.mix', speciesId: companion, points });
      mixed = true;
    }
  }
  const accents = shuffle(
    [
      'switchgrass',
      'rattlesnake-master',
      'culvers-root',
      'swamp-milkweed',
      'marsh-blazing-star',
    ].filter(fits),
  ).slice(0, small ? 2 : matrix ? 4 : 3);
  accents.forEach((speciesId, i) => {
    const u = rng.range(0.3, 0.7),
      v = (24 * (i + 0.5)) / accents.length;
    const n = rng.int(3, small ? 4 : matrix ? 9 : 5);
    const points = Array.from({ length: n }, (_, j) =>
      at(
        u + 0.265 * Math.cos(j * 2.4) * Math.sqrt(j / n),
        v + 2.35 * Math.sin(j * 2.4) * Math.sqrt(j / n),
      ),
    );
    out.push({ type: 'scatter', id: pre + 'accent' + i, speciesId, points });
  });
  for (const speciesId of ['nodding-onion', 'sweet-black-eyed-susan'].filter(fits))
    out.push({
      type: 'scatter',
      id: pre + 'random.' + speciesId,
      speciesId,
      points: Array.from({ length: small ? 3 : 5 }, () =>
        at(rng.range(0.08, 0.92), rng.range(1, 23)),
      ),
    });
  return out;
}
