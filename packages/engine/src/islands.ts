import type { Command, Vec2 } from '@fstg/schemas';
import {
  area,
  shapeOf,
  buffer,
  contains,
  bbox,
  intersection,
  outerRings,
  hasHoles,
  difference,
} from './geom';
import { roundHalfEven, type Rng } from './rng';
import { K } from './constants';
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
  reach = 0,
) {
  const stride = (width + gap) / n;
  return Array.from({ length: n }, (_, i) => {
    // Move the shared divide, not each shore independently. The facing
    // edges borrow the same meander until the two tips open out.
    const phase = n === 3 ? 3 : reach * 2.1;
    const shift = (edge: number, t: number) =>
      edge === 0 || edge === n
        ? 0
        : 0.26 * Math.sin(phase + edge + 3.9 * t) +
          0.23 * Math.cos(phase + edge) +
          (n === 2 ? (reach % 2 ? -1 : 1) * (t - 0.5) * 1.45 : 0);
    const beat = reach * 2 + i;
    const head =
      n === 3
        ? [0, 0.085, 0.033][i]!
        : ([0, 0.22, 0.13, 0.055, 0.165, 0.03, 0.006, 0.25][beat] ?? 0.04);
    const tail =
      n === 3
        ? [0.09, 0, 0.06][i]!
        : ([0.045, 0.01, 0.085, 0.19, 0.004, 0.24, 0.03, 0.018][beat] ?? 0.07);
    const bank = (side: number) =>
      Array.from({ length: stations + 1 }, (_, j): Vec2 => {
        const t = j / stations,
          z = t * 2 - 1;
        const depth = y + length * (head + (1 - head - tail) * t);
        const taper =
          n === 3
            ? 0.075 + 0.925 * (1 - z ** 4) ** 0.62
            : 0.04 + 0.96 * (1 - Math.abs(z) ** (2.2 + (beat % 3) * 0.4)) ** 0.58;
        const h = (depth - y) / length;
        const a = x + i * stride + shift(i, h),
          b = x + (i + 1) * stride - gap + shift(i + 1, h);
        const lean = 0.65 * Math.sin(beat * 2 + 1) * z;
        return [
          (a + b) / 2 + ((b - a) / 2) * (side * taper + lean * (1 - taper)) + bend(depth),
          depth,
        ];
      });
    return [...bank(-1), ...bank(1).reverse()];
  });
}

/** Use exact banks where possible. For freehand boundaries, lay the same
 * seams out along the longer axis and trim to the actual planting area. */
export function plantIsland(
  ctx: EngineContext,
  polygon: Vec2[],
  pre: string,
  matrix: boolean,
  rng: Rng,
  fits: (id: string) => boolean,
): Command[] {
  const size = area(shapeOf(polygon));
  if (size < 12 || size > 48) return [];
  const shapeBed = shapeOf(polygon);
  const [x, y, X, Y] = bbox(polygon);
  const transpose = X - x > Y - y;
  const paired =
    polygon.length === 2 * (stations + 1) &&
    polygon.slice(0, stations + 1).every(([a, b], i) => {
      const opposite = polygon[polygon.length - 1 - i]!;
      return opposite[1] === b && opposite[0] > a && (!i || polygon[i - 1]![1] < b);
    });
  const edge = (side: number) =>
    Array.from({ length: stations + 1 }, (_, i): Vec2 =>
      transpose
        ? [x + ((X - x) * i) / stations, side ? Y : y]
        : [side ? X : x, y + ((Y - y) * i) / stations],
    );
  const left = paired ? polygon.slice(0, stations + 1) : edge(0),
    right = paired ? polygon.slice(stations + 1).reverse() : edge(1);
  const at = (u: number, v: number): Vec2 => {
    const j = Math.min(stations - 1, Math.floor(v)),
      t = v - j;
    const a = left[j]!,
      b = left[j + 1]!,
      c = right[j]!,
      d = right[j + 1]!;
    return [
      (1 - t) * (a[0] + u * (c[0] - a[0])) + t * (b[0] + u * (d[0] - b[0])),
      (1 - t) * (a[1] + u * (c[1] - a[1])) + t * (b[1] + u * (d[1] - b[1])),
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
    const rows = small ? 3 : 4;
    for (let i = 0; i < rows; i++) {
      const u = (i % 2 ? 0.65 : 0.35) + rng.range(-0.04, 0.04);
      const phase = rng.range(0, 6.28);
      cells.push(
        Array.from({ length: 24 }, (_, j) => {
          const angle = (j * Math.PI) / 12,
            r = 1 + 0.08 * Math.sin(3 * angle + phase);
          return at(
            u + (!small && i === 2 ? 0.18 : small || i === 3 ? 0.27 : 0.218) * r * Math.cos(angle),
            (24 * (i + 0.5 + (small ? 0.425 : 0.36) * r * Math.sin(angle))) / rows,
          );
        }),
      );
    }
  } else {
    // Two branching seams terminate against opposite sides of a broad sweep.
    // Sample each shared edge identically, including the three-way junctions.
    const phase = rng.range(0, 6.28);
    const sweep = paired && !small;
    const seam = (v: number) =>
      (sweep && v >= 18 ? 0.425 : 0.5) +
      (sweep ? 0.105 : 0.091) * Math.sin(v * (sweep ? 0.66 : 0.87) + phase);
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
    const a = small ? 6 : sweep ? 3 : 4,
      b = 24 - a;
    cells.push(tip(a, 0));
    if (sweep)
      cells.push([
        ...left.slice(10, 15),
        ...across(14, 0).slice(1),
        ...across(14, 1).reverse().slice(1),
        ...right.slice(10, 14).reverse(),
        ...across(10, 1).slice(1),
        ...across(10, 0).reverse().slice(1, -1),
      ]);
    for (const side of [0, 1]) {
      const cuts = small
        ? [a, 11 + side * 2, b]
        : !sweep
          ? [a, 8 + side, 12 + side, 16 + side, b]
          : side
            ? [a, 10, 14, 18, b]
            : [a, 6, 10, 14, 17, b];
      for (let j = 1; j < cuts.length; j++) {
        const lo = cuts[j - 1]!,
          hi = cuts[j]!;
        if (lo === 10 && sweep) continue;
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
  if (!paired) {
    const limit = matrix ? buffer(shapeBed, -0.09) : shapeBed;
    for (const [i, cell] of cells.entries()) {
      const clipped = intersection(shapeOf(cell), limit),
        rings = outerRings(clipped);
      if (rings.length !== 1 || hasHoles(clipped)) return [];
      cells[i] = rings[0]!;
    }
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
    // Reject the whole tiling before emitting it. A cell can fit six plugs by
    // area yet have no legal drift core; let the caller weave the bed instead.
    if (!speciesId || area(buffer(shapeOf(cell), -K.HALF_MIN_WIDTH)) <= 0) return [];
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
  ).slice(0, small ? 2 : matrix ? 5 : 3);
  accents.forEach((speciesId, i) => {
    // Carry emergents to both path edges as well as through the centre.
    const u = matrix ? (i % 2 ? 0.74 : 0.26) + rng.range(-0.035, 0.035) : rng.range(0.3, 0.7),
      v = (24 * (i + 0.5)) / accents.length;
    const n = rng.int(matrix && !small ? 5 : 3, small ? 4 : matrix ? 9 : 5);
    const points = Array.from({ length: n }, (_, j) => {
      // Keep a loose trio in this reach. Repeat the other stems singly,
      // crossing the channel and skipping ahead by two reaches each time.
      if (matrix && !small && j >= 3) {
        const reach = (i + 2 * (j - 3)) % accents.length;
        const across = j % 2 ? 1 - u : u;
        return at(
          across + 0.15 * Math.sin(j * 2.4 + i),
          (24 * (reach + 0.5)) / accents.length + 1.7 * Math.cos(j * 2.4 + i),
        );
      }
      const radius = Math.sqrt(j / (matrix && !small ? 3 : n));
      return at(
        u + (matrix ? 0.215 : 0.265) * Math.cos(j * 2.4 + i) * radius,
        v + 2.35 * Math.sin(j * 2.4 + i) * radius,
      );
    });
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
  if (!paired) {
    for (const cmd of out) {
      if (cmd.type === 'scatter') {
        cmd.points = (cmd.points ?? []).filter((p) => contains(shapeBed, p));
        if (cmd.points.length < 3 && !cmd.id.endsWith('.mix')) return [];
      }
      if (cmd.type === 'drawDrift' && area(difference(shapeOf(cmd.polygon), shapeBed)) > 0.001)
        return [];
    }
  }
  return out;
}
