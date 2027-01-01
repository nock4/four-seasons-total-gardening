import { expect, it } from 'vitest';
import { check, Cultivated, cropStage, assertValid } from '../src';
import plants from '../../../regions/us-mi-se/cultivated.json';
import held from '../../../regions/us-mi-se/cultivated-holds.json';
import native from '../../../regions/us-mi-se/species.json';
it('keeps the supplemental catalogue separate and screened', () => {
  const ids = new Set(native.map((p) => p.id));
  expect(plants).toHaveLength(173);
  expect(held).toHaveLength(8);
  expect(plants.filter((p) => p.invasiveStatus.warning)).toHaveLength(27);
  for (const p of plants) {
    expect(check(Cultivated, p), p.id).toEqual([]);
    if (p.invasiveStatus.warning)
      expect(p.invasiveStatus.warningSources?.length).toBeGreaterThan(0);
    expect(ids.has(p.id)).toBe(false);
    ids.add(p.id);
    expect(held.some((h) => h.name.toLowerCase() === p.scientificName.toLowerCase())).toBe(false);
    expect(p.midwestFlag).toBe(p.invasiveStatus.midwestFlags.length > 0);
    for (const pair of Object.values(p.matureMetres)) expect(pair[0]).toBeLessThanOrEqual(pair[1]);
  }
});
it('keeps cited cultivated colours, flowering and layout dimensions distinct', () => {
  const get = (id: string) =>
    assertValid<Cultivated>(
      Cultivated,
      plants.find((p) => p.id === id),
    );
  const smoke = get('cotinus-coggygria');
  expect(smoke.bloom).toMatchObject({ months: [5, 6, 7], colourName: 'Yellow' });
  expect(smoke.fieldCitations?.['bloom.colourName']?.text).toMatch(/Pink hairs/);
  expect(get('ginkgo-biloba').fieldCitations?.fallColour?.text).toMatch(/golden yellow/);
  expect(get('allium-giganteum').bloom.colourName).toBe('Purple');
  expect(get('pastinaca-sativa').soil.textures).toContain('clay');
  expect(get('pastinaca-sativa').bloom.months).toEqual([]);
  for (const id of ['chamaemelum-nobile', 'hosta-plantaginea']) {
    const p = get(id);
    const [low, high] = p.matureMetres.spread;
    expect(p.size.spacing).toBeCloseTo((low + high) / 2, 5);
    expect(p.size.spreadYr3).toBe(p.size.spread);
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
  expect(cropStage({ ...tomato, sowing: null, harvest: null }, 1)).toBe('cleared');
  expect(check(Cultivated, { ...tomato, cost: 0 })).not.toHaveLength(0);
});
