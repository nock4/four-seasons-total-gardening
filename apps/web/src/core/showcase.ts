import type { Command, Vec2, Hardscape } from '@fstg/schemas';
import { executeAll, type EngineContext } from '@fstg/engine';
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
      { type: 'applyStyle', styleId: 'naturalistic-matrix', beds: ids },
    ],
    ctx,
  );
  if (!planted.ok) throw new Error(planted.error);
  return planted.project;
}
