import { expect, it } from 'vitest';
import { contextFromPack, validate } from '@fstg/engine';
import { species, rules, styles, objects } from '@fstg/region-us-mi-se';
import { newProject } from '../src/core/projectFile';
import { calendarStart, phaseBeds, phaseCommand, split } from '../src/core/phases';
import { userPlantToSpecies } from '../src/core/userPlants';

const ctx = contextFromPack(species, rules, styles, objects);
const limits = { startYear: 2029, budget: 1000, hours: 0, priority: 'front' as const, moves: [] };
function garden() {
  const p = newProject({ width: 60.96, depth: 91.44 });
  p.planting.beds.push({ id: 'front', polygon: p.site.lot });
  p.userPlants = [
    {
      id: 'user:aster',
      commonName: 'Garden aster',
      kind: 'flower',
      height: 1,
      spread: 0.3,
      soil: [],
      light: ['full'],
      water: ['medium'],
      bloomMonths: [9],
      bloomColour: '#ff8844',
    },
  ];
  return p;
}
it('counts placements, not unplanted area, and explains an indivisible bed over either limit', () => {
  const p = garden();
  const plant = userPlantToSpecies(p.userPlants![0]!);
  const map = new Map([[plant.id, plant]]);
  p.planting.plants = Array.from({ length: 300 }, (_, i) => ({
    id: `s${i}`,
    speciesId: plant.id,
    at: [1 + (i % 20) * 3, 1 + Math.floor(i / 20) * 5],
  }));
  const beds = phaseBeds(p, ctx, map);
  expect(beds[0]?.ft).toBeCloseTo(60000, 0);
  expect(beds[0]?.count).toBe(300);
  for (const s of [limits, { ...limits, budget: 0, hours: 100 }])
    expect(split(beds, s).warning).toContain('smaller beds');
  expect(split(beds, { ...limits, budget: 10000 }).warning).toBe('');
  p.planting.plants = [];
  const speciesId = 'pennsylvania-sedge';
  p.planting.matrix.push({ id: 'fill', speciesId, polygon: p.site.lot });
  const expected = Math.round((60.96 * 91.44) / ctx.species[speciesId]!.spacing ** 2);
  expect(expected).toBeGreaterThan(300);
  expect(phaseBeds(p, ctx, new Map(species.map((x) => [x.id, x])))[0]?.count).toBe(expected);
});
it('defaults to the next May or a saved phase year without changing explicit dates', () => {
  const p = garden(),
    winter = new Date(2026, 11, 21);
  expect(calendarStart(p, '', winter)).toBe('2027-05-15');
  expect(calendarStart(p, '', new Date(2026, 3, 1))).toBe('2026-05-15');
  const c = phaseCommand(limits);
  if (c.type !== 'addNote') throw Error('Expected note');
  p.notes.push(c.note);
  expect(calendarStart(p, '', winter)).toBe('2029-05-15');
  expect(calendarStart(p, '2025-09-01', winter)).toBe('2025-09-01');
});
it('uses placed shrubs, patches and private plants, not catalogue entries, in bloom gaps', () => {
  const p = garden();
  p.planting.plants.push({ id: 'one', speciesId: 'user:aster', at: [1, 1] });
  const report = () => validate(p, ctx);
  const gap = () => report().issues.find((i) => i.code === 'W_BLOOM_GAP')?.message;
  expect(gap()).toContain('April to August');
  p.planting.woody.push({ id: 'bush', speciesId: 'american-elderberry', at: [20, 20] });
  expect(gap()).toContain('April to May');
  expect(gap()).not.toContain('June');
  p.planting.drifts.push({
    id: 'patch',
    speciesId: 'american-elderberry',
    polygon: [
      [2, 2],
      [8, 2],
      [8, 8],
      [2, 8],
    ],
    count: 2,
  });
  p.planting.woody = [];
  expect(report().totals!.bloomMonths.slice(5, 9)).toEqual([1, 1, 0, 1]);
  expect(gap()).not.toContain('June');
});
