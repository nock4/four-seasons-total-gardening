import type { Command, Vec2, Hardscape } from '@fstg/schemas';
import {
  area,
  bufferLine,
  difference,
  executeAll,
  intersection,
  outerRings,
  shapeOf,
  union,
  type EngineContext,
} from '@fstg/engine';
import { newProject, rectPoly } from './projectFile';
import { lawnCommands } from './wizard';

export const showcaseId = 'demo-prairie';
// The walk and both banks share one curve. From the bench the bend hides the back door.
export function showcase(ctx: EngineContext, seed = 66) {
  const base = newProject({
    id: showcaseId,
    name: 'Prairie matrix garden',
    width: 19.8,
    depth: 38.1,
    seed,
  });
  const beds: Command[] = [];
  const ids: string[] = [];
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
      const x = side === 1 ? 19 : 0.8;
      const edge = bank(side * 0.9).slice(1, -1);
      const polygon: Vec2[] = [
        ...edge,
        [x - side * 1.3, end - 0.6],
        [x, end - 2],
        [x, start + 2],
        [x - side * 1.3, start + 0.6],
      ];
      const label = `${id} ${side === 1 ? 'east' : 'west'}`;
      const bedId = `${id}-${side === 1 ? 'e' : 'w'}`;
      beds.push({ type: 'addBed', bed: { id: bedId, label, polygon } });
      ids.push(bedId);
    }
  }
  meadow('meadow', 1.8, 15, 2.6);
  meadow('front', 24, 38.1, -2.4);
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
      { type: 'applyStarter', starterId: 'prairie-matrix', beds: ids },
    ],
    ctx,
  );
  if (!planted.ok) throw new Error(planted.error);
  // These two sweeps belong to this walk, not the generic starter. Cut each
  // with the actual banks and stop at the existing colonies.
  const finish: Command[] = [];
  const { drifts, scatter } = planted.project.planting;
  const occupied = union(drifts.map((d) => shapeOf(d.polygon)));
  const sweeps: Vec2[][] = [
    [
      [7.2, 3],
      [10, 3.22],
      [13, 3.72],
      [16, 4.95],
    ],
    [
      [4.15, 10.98],
      [6, 12.2],
      [9, 12.9],
      [13.1, 13.67],
    ],
  ];
  for (const bed of planted.project.planting.beds.filter((b) => b.id.startsWith('meadow-'))) {
    const open = difference(shapeOf(bed.polygon), occupied);
    for (const [i, sweep] of sweeps.entries()) {
      const [polygon] = outerRings(intersection(open, bufferLine(sweep, 0.51))).sort(
        (a, b) => area(shapeOf(b)) - area(shapeOf(a)),
      );
      if (polygon && area(shapeOf(polygon)) > 1)
        finish.push({
          type: 'drawDrift',
          id: `${bed.id}.sweep${i}`,
          speciesId: 'orange-coneflower',
          polygon,
        });
    }
  }
  // Keep separated points from the starter's colonies first, then
  // trade a few of the remaining globes for solitary spires.
  for (const group of scatter) {
    const globes: Vec2[] = [],
      spires: Vec2[] = [];
    for (const q of group.points) {
      if (
        globes.length < Math.round(group.points.length / 2) &&
        globes.every(([x, y]) => Math.hypot(x - q[0], y - q[1]) >= 1)
      )
        globes.push(q);
    }
    for (const q of group.points) {
      if ([...globes, ...spires].every(([x, y]) => Math.hypot(x - q[0], y - q[1]) >= 0.78))
        spires.push(q);
    }
    finish.push(
      { type: 'removeItem', id: group.id },
      { type: 'scatter', id: group.id, speciesId: group.speciesId, points: globes },
    );
    if (spires.length)
      finish.push({
        type: 'scatter',
        id: `${group.id}-spires`,
        speciesId: 'culvers-root',
        points: spires,
      });
  }
  const result = executeAll(planted.project, finish, ctx);
  if (!result.ok) throw new Error(result.error);
  return result.project;
}
