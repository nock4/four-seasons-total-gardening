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
    // Sweep across the centre line in front. Compress the outside bank as
    // the walk bends so the lot boundary stays fixed.
    const curve = (t: number) =>
      bend *
      Math.sin(t * Math.PI * 2) *
      Math.sin(t * Math.PI) *
      (id === 'front' && t > 0.5 ? 0.25 : 1);
    const bank = (offset: number): Vec2[] =>
      Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        return [+(10 + curve(t) + offset).toFixed(3), start + (end - start) * t];
      });
    paths.push({ id, kind: 'walk', polygon: [...bank(-0.9), ...bank(0.9).reverse()] });
    for (const side of [-1, 1]) {
      const single = id === 'front' && side === -1;
      const left = side === 1 ? 11.06 : single ? 3.84 : 0.86;
      prairieIslands(
        left,
        start + 0.2,
        single ? 5.1 : 8.08,
        end - start - 0.4,
        single ? 1 : 2,
        (z) => (id === 'front' ? 0 : curve((z - start) / (end - start))),
        1.06,
        (id === 'front' ? 2 : 0) + (side === 1 ? 1 : 0),
      ).forEach((polygon, i) => {
        if (id === 'front')
          for (const point of polygon) {
            const weight = Math.min(1, (9.14 - Math.abs(point[0] - 10)) / 8.08);
            point[0] += weight * curve((point[1] - start) / (end - start));
          }
        const matrix = (i === 0) === (id === 'front');
        beds.push({
          type: 'addBed',
          bed: {
            // Keep each bank's planting seed independent of the opposite bank.
            id: `island-${(id === 'front' ? 5 : 1) + (side === 1 ? 2 : 0) + i}-${matrix ? 'grass' : 'tile'}`,
            label: matrix ? 'Dropseed' : 'Mosaic',
            polygon,
          },
        });
      });
    }
  }
  meadow('meadow', 1.8, 15, 0.78);
  meadow('front', 24, 38.1, -2.15);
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
