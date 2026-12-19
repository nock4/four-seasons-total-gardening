import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { shapeOf, difference, contains } from '@fstg/engine';
import { inkSpot, accents, tally, winterState } from '../src/core/winter';
const plant = species.find((s) => s.id === 'wild-bergamot')!;
it('requires explicit winter evidence, not form or colour', () => {
  expect(winterState()).toBe('unknown');
  expect(winterState({ ...plant, seasons: [] })).toBe('unknown');
  expect(winterState(plant)).toBe('stems');
  for (const [id, state] of [
    ['little-bluestem', 'seedheads'],
    ['red-maple', 'bare'],
    ['cardinal-flower', 'collapsed'],
    ['christmas-fern', 'foliage'],
  ])
    expect(winterState(species.find((s) => s.id === id))).toBe(state);
});
it('counts records inside a directed window cone only', () => {
  expect(
    tally(
      [
        { at: [1, 4], state: 'unknown' },
        { at: [0, 3], state: 'bare' },
        { at: [0, -3], state: 'stems' },
        { at: [2, 1], state: 'stems' },
      ],
      { at: [0, 0], viewToward: [0, 1] },
    ),
  ).toMatchObject({ unknown: 1, bare: 1, stems: 0 });
});
it('offers only fitting natives with structure and no flagged hazards', () => {
  const spot = { sunHours: 8, texture: plant.soil.textures[0]! };
  const p = { ...plant, cautions: [], toxic: { ...plant.toxic, toxic: null } };
  expect(
    accents(
      [
        { ...p, nativity: { ...p.nativity, regionNative: false } },
        { ...p, seasons: [] },
        { ...p, toxic: { ...p.toxic, toxic: true } },
        p,
      ],
      spot,
    ),
  ).toEqual([p]);
  expect(accents([p], {})).toEqual([]);
  expect(accents([p], { ...spot, sunHours: 0 })).toEqual([]);
});

it('locates a single winter mark inside the matrix, not in its central gap', () => {
  const band = difference(
    shapeOf([
      [0, 0],
      [8, 0],
      [8, 5],
      [0, 5],
    ]),
    shapeOf([
      [1, 1],
      [7, 1],
      [7, 4],
      [1, 4],
    ]),
  );
  const { at, clearance } = inkSpot(band);
  expect(contains(band, at)).toBe(true);
  expect(clearance).toBeGreaterThan(0.35);
});
