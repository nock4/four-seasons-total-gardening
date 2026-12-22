import { expect, it } from 'vitest';
import { contextFromPack, totals } from '@fstg/engine';
import { species, rules, styles, objects } from '@fstg/region-us-mi-se';
import { buildDemo } from '../src/core/demo';
import { newProject } from '../src/core/projectFile';
import { userPlantToSpecies } from '../src/core/userPlants';

it('includes private plants in phase prices without adding them to the shared pack', () => {
  const project = newProject();
  const id = 'user:aster';
  project.userPlants = [
    {
      id,
      commonName: 'Garden aster',
      kind: 'flower',
      height: 1,
      spread: 0.3,
      soil: [],
      light: ['full'],
      water: ['medium'],
      bloomMonths: [],
      bloomColour: '#ff8844',
    },
  ];
  const plant = userPlantToSpecies(project.userPlants[0]!);
  project.planting.beds.push({ id: 'front', polygon: project.site.lot });
  project.planting.plants.push({ id: 'single', speciesId: id, at: [1, 1] });
  const result = phaseBeds(project, ctx, new Map([[id, plant]]));
  expect(result[0]).toMatchObject({ count: 1, low: plant.cost.low, high: plant.cost.high });
  expect(ctx.species[id]).toBeUndefined();
});
import { phaseCommand, prepLabel, savedSchedule } from '../src/core/phases';

it('keeps today’s prep date and moves missed seasonal treatments to a valid window', () => {
  const winter = new Date(2026, 11, 22);
  expect(prepLabel('2026-10-15', '', winter)).toBe('Prep this spring before planting');
  expect(prepLabel('2026-10-15', 'sheet', winter)).toBe(
    'Next prep: Oct 15, 2027. Plan to plant in May 2028.',
  );
  expect(prepLabel('2026-07-01', 'solar', winter)).toContain('Jul 1, 2027');
  expect(prepLabel('2026-10-15', 'winter', new Date(2026, 9, 15, 23))).toBe(
    'Start prep Oct 15, 2026',
  );
  expect(prepLabel('2027-04-01', '', winter)).toBe('Start prep Apr 1, 2027');
});
import { openSession, applyCommands, undo } from '../src/core/session';
it('undo restores the exact plan and site after scheduling', () => {
  const result = applyCommands(openSession(p, ctx), [phaseCommand(s)], 'Phase plan', ctx);
  if (!result.ok) throw Error(result.error);
  expect(savedSchedule(result.session.project)).toEqual(s);
  expect(undo(result.session, ctx).project).toEqual(p);
});
import { phaseBeds, split, moveBed, purchases, type Schedule } from '../src/core/phases';
import { plantKey } from '../src/core/key';
const ctx = contextFromPack(species, rules, styles, objects),
  p = buildDemo(ctx),
  map = new Map(species.map((x) => [x.id, x]));
const beds = phaseBeds(p, ctx, map),
  s: Schedule = { startYear: 2028, budget: 100, hours: 0, priority: 'front', moves: [] };
it('splits whole beds by high estimate or hours, with prep the previous season', () => {
  const b = { ...beds[0]!, high: 60, low: 50, hours: 4 };
  const pair = [b, { ...b, id: 'other' }];
  for (const limits of [s, { ...s, budget: 0, hours: 6 }]) {
    const { years } = split(pair, limits);
    expect(years).toHaveLength(2);
    expect(years[1]?.beds[0]?.start).toBe('2028-10-15');
  }
  expect(split(pair, { ...s, budget: 10 }).warning).toContain('cheapest');
  expect(split(pair, moveBed(s, 'other', 1)).years).toMatchObject([{ high: 120, over: true }]);
});
it('keeps the whole-plan key and reconciles even outside plants', () => {
  const t = totals(p, ctx),
    key = plantKey(p, t, map);
  const { years } = split(beds, { ...s, budget: 1 });
  expect(years.reduce((sum, y) => sum + y.high, 0)).toBeCloseTo(t.cost.high);
  for (const y of years) {
    const list = purchases(key, y);
    expect(list.reduce((sum, k) => sum + k.buy, 0)).toBe(y.count);
    expect(list.every((k) => key.some((e) => e.id === k.id && e.colour === k.colour))).toBe(true);
  }
});
