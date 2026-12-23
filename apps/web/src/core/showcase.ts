import type { Command, Vec2, Hardscape } from '@fstg/schemas';
import { executeAll, prairieIslands, type EngineContext } from '@fstg/engine';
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
    const curve = (z: number) => {
      const t = (z - start) / (end - start);
      return bend * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI);
    };
    for (const side of [-1, 1]) {
      const left = side === 1 ? 11.06 : 0.86;
      prairieIslands(
        left,
        start + 0.2,
        8.08,
        end - start - 0.4,
        2,
        curve,
        1.06,
        (id === 'front' ? 2 : 0) + (side === 1 ? 1 : 0),
      ).forEach((polygon, i) => {
        const matrix = (i === 0) === (id === 'front');
        beds.push({
          type: 'addBed',
          bed: {
            id: `island-${beds.length + 1}-${matrix ? 'grass' : 'tile'}`,
            label: matrix ? 'Dropseed' : 'Mosaic',
            polygon,
          },
        });
      });
    }
  }
  meadow('meadow', 1.8, 15, 0.78);
  meadow('front', 24, 38.1, -0.78);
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
      { type: 'placePlant', id: 'west-canes', speciesId: 'ninebark', at: [2, 17] },
      { type: 'placePlant', id: 'east-canes', speciesId: 'ninebark', at: [18, 21] },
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
      {
        type: 'applyStyle',
        styleId: 'naturalistic-matrix',
        beds: site.project.planting.beds.map((b) => b.id),
      },
    ],
    ctx,
  );
  if (!planted.ok) throw new Error(planted.error);
  return planted.project;
}
