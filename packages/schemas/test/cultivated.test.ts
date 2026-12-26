import { expect, it } from 'vitest';
import { check, Cultivated, cropStage, assertValid } from '../src';
import plants from '../../../regions/us-mi-se/cultivated.json';
import held from '../../../regions/us-mi-se/cultivated-holds.json';
import native from '../../../regions/us-mi-se/species.json';
it('keeps the supplemental catalogue separate and screened', () => {
  const ids = new Set(native.map((p) => p.id));
  expect(plants).toHaveLength(146);
  expect(held).toHaveLength(35);
  for (const p of plants) {
    expect(check(Cultivated, p), p.id).toEqual([]);
    expect(ids.has(p.id)).toBe(false);
    ids.add(p.id);
    expect(held.some((h) => h.name.toLowerCase() === p.scientificName.toLowerCase())).toBe(false);
    expect(p.midwestFlag).toBe(p.invasiveStatus.midwestFlags.length > 0);
    for (const pair of Object.values(p.matureMetres)) expect(pair[0]).toBeLessThanOrEqual(pair[1]);
  }
});
it('models a single tomato planting, not a recurring harvest', () => {
  const tomato = assertValid<Cultivated>(
    Cultivated,
    plants.find((p) => p.id === 'solanum-lycopersicum'),
  );
  expect([4, 5, 6, 7, 8, 9].map((m) => cropStage(tomato, m))).toEqual([
    'absent',
    'young',
    'growing',
    'harvest',
    'harvest',
    'cleared',
  ]);
  expect(cropStage(tomato, 7, 2)).toBe('cleared');
  expect(check(Cultivated, { ...tomato, cost: 0 })).not.toHaveLength(0);
});
