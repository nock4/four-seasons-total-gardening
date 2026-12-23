import type { Command, Vec2, Hardscape } from '@fstg/schemas';
import { executeAll, area, shapeOf, createRng, type EngineContext } from '@fstg/engine';
import { newProject, rectPoly } from './projectFile';
import { lawnCommands } from './wizard';

export const showcaseId = 'demo-prairie';
// The walk and both banks share one curve. From the bench the bend hides the back door.
export function showcase(ctx: EngineContext, seed = 66) {
  const base = newProject({
    id: showcaseId,
    name: 'Switchback Meadow',
    width: 19.8,
    depth: 38.1,
    seed,
  });
  const beds: Command[] = [];
  const planting: Command[] = [];
  const rng = createRng(seed);
  const paths: Hardscape[] = [];
  function meadow(id: string, start: number, end: number, bend: number) {
    const bank = (offset: number): Vec2[] =>
      Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        return [
          +(10 + bend * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) + offset).toFixed(3),
          start + (end - start) * t,
        ];
      });
    paths.push({ id, kind: 'walk', polygon: [...bank(-0.9), ...bank(0.9).reverse()] });
    for (const side of [-1, 1]) {
      const bedId = `${id}-${side === 1 ? 'e' : 'w'}`;
      const matrix = (id === 'front') === (side === 1);
      const rows = matrix ? 4 : 5,
        cols = matrix ? 3 : 4;
      // The two inside edges follow the walk; taper both ends out into lawn.
      const project = (u: number, v: number): Vec2 => {
        const t = (0.65 + v * (end - start - 1.3)) / (end - start),
          z = 2 * v - 1;
        const turn = bend * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI);
        const inner = 1.04 + 1.5 * z ** 6,
          outer = 9 - 2.6 * z ** 4;
        return [
          10 + turn * (1 - u) + side * (inner + (outer - inner) * u),
          start + t * (end - start) + 0.42 * (2 * u - 1) ** 2 * -z,
        ];
      };
      // A continuous warp gives neighbours the very same seam in reverse.
      const phase = rng.range(0, 6.28);
      const at = (x: number, y: number): Vec2 => {
        const u = x / cols,
          v = y / rows;
        return project(
          u + 0.052 * Math.sin(Math.PI * u) * Math.sin(phase + y * 3 + x),
          v + 0.045 * Math.sin(Math.PI * v) * Math.cos(phase + x * 3 - y),
        );
      };
      const edge = (x: number, y: number, dx: number, dy: number) =>
        Array.from({ length: 6 }, (_, i) => at(x + (dx * i) / 6, y + (dy * i) / 6));
      const cell = (x: number, y: number) => [
        ...edge(x, y, 1, 0),
        ...edge(x + 1, y, 0, 1),
        ...edge(x + 1, y + 1, -1, 0),
        ...edge(x, y + 1, 0, -1),
      ];
      const polygon: Vec2[] = [];
      for (let x = 0; x < cols; x++) polygon.push(...edge(x, 0, 1, 0));
      for (let y = 0; y < rows; y++) polygon.push(...edge(cols, y, 0, 1));
      for (let x = cols; x > 0; x--) polygon.push(...edge(x, rows, -1, 0));
      for (let y = rows; y > 0; y--) polygon.push(...edge(0, y, 0, -1));
      beds.push({
        type: 'addBed',
        bed: { id: bedId, label: matrix ? 'Dropseed' : 'Mosaic', polygon },
      });
      if (matrix)
        planting.push({
          type: 'fillMatrix',
          fill: { id: bedId + '.m', polygon, speciesId: 'prairie-dropseed' },
        });
      const pool = [
        'prairie-dropseed',
        'wild-bergamot',
        'foxglove-beardtongue',
        'showy-goldenrod',
        'new-england-aster',
        'virginia-mountain-mint',
        'sky-blue-aster',
        'orange-coneflower',
        'smooth-aster',
        'blackeyed-susan',
        'oswego-tea',
        'golden-alexanders',
      ];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [pool[i], pool[j]] = [pool[j]!, pool[i]!];
      }
      const patches: Vec2[][] = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          const a = x + rng.range(0.45, 0.55),
            b = y + rng.range(0.44, 0.56);
          const patch = matrix
            ? Array.from({ length: 24 }, (_, j) => {
                const angle = (j * Math.PI) / 12,
                  r = 1 + 0.07 * Math.sin(3 * angle + i);
                return at(a + 0.34 * r * Math.cos(angle), b + 0.398 * r * Math.sin(angle));
              })
            : cell(x, y);
          patches.push(patch);
        }
      // Assign the smallest and largest cells first. Repeat in the same
      // stagger after twelve cells, never in a neighbouring cell.
      const eligible = pool.map((_, slot) =>
        pool.filter(
          (id) =>
            !(matrix && id === 'prairie-dropseed') &&
            patches.every((p, i) => {
              if (i % pool.length !== slot) return true;
              const n = Math.round(area(shapeOf(p)) / ctx.species[id]!.spacing ** 2);
              return n >= 6 && n <= 30;
            }),
        ),
      );
      const assigned: string[] = [];
      if (matrix) for (const choices of eligible) choices.push('fox-sedge');
      for (const slot of pool
        .map((_, i) => i)
        .sort((a, b) => eligible[a]!.length - eligible[b]!.length)) {
        const choice = eligible[slot]!.find((id) => !assigned.includes(id));
        if (!choice) throw new Error('No compatible planting for island');
        assigned[slot] = choice;
      }
      patches.forEach((patch, i) =>
        planting.push({
          type: 'drawDrift',
          id: `${bedId}.${matrix ? 'float' : 'tile'}${i}`,
          polygon: patch,
          speciesId: assigned[i % pool.length]!,
        }),
      );
      const accents = [
        'switchgrass',
        'rattlesnake-master',
        'culvers-root',
        'swamp-milkweed',
        'marsh-blazing-star',
      ];
      accents.forEach((speciesId, i) => {
        const x = rng.range(0.18, 0.82),
          y = 0.12 + i * 0.19;
        const points = Array.from({ length: rng.int(3, 6) }, (_, j) =>
          project(
            x + 0.13 * Math.cos(j * 2.4) * Math.sqrt(j / 5),
            y + 0.08 * Math.sin(j * 2.4) * Math.sqrt(j / 5),
          ),
        );
        planting.push({ type: 'scatter', id: bedId + '.accent' + i, speciesId, points });
      });
      for (const speciesId of ['nodding-onion', 'sweet-black-eyed-susan']) {
        const points = Array.from({ length: 7 }, () =>
          project(rng.range(0.08, 0.92), rng.range(0.06, 0.94)),
        );
        planting.push({ type: 'scatter', id: bedId + '.random.' + speciesId, speciesId, points });
      }
    }
  }
  meadow('meadow', 1.8, 15, 0.95);
  meadow('front', 24, 38.1, -0.95);
  paths.push({ id: 'landing', kind: 'walk', polygon: rectPoly(8.65, 0.65, 2.7, 1.15) });
  const site = executeAll(
    base,
    [
      {
        type: 'setSiteFact',
        fact: 'defaults',
        value: { sunHours: 8, texture: 'loam', drainage: 'moderate', moisture: 'medium' },
      },
      {
        type: 'setSiteFact',
        fact: 'house',
        value: {
          footprint: rectPoly(4, 15, 12, 9),
          doors: [
            { id: 'south', at: [10, 24], width: 1 },
            { id: 'north', at: [10, 15], width: 1 },
          ],
          windows: [],
        },
      },
      { type: 'setSiteFact', fact: 'hardscape', value: paths },
      {
        type: 'placeObject',
        object: {
          id: 'seat',
          typeId: 'bench',
          at: [10, 1.4],
          rotation: 0,
          params: { length: 1.8 },
        },
      },
      { type: 'placePlant', id: 'west-canes', speciesId: 'ninebark', at: [3, 6] },
      { type: 'placePlant', id: 'east-canes', speciesId: 'ninebark', at: [17, 30] },
      ...beds,
    ],
    ctx,
  );
  if (!site.ok) throw new Error(site.error);
  const planted = executeAll(
    site.project,
    [
      ...lawnCommands(
        site.project,
        site.project.planting.beds.map((b) => b.polygon),
      ),
      ...planting,
    ],
    ctx,
  );
  if (!planted.ok) throw new Error(planted.error);
  return planted.project;
}
