import { expect, it } from 'vitest';
import { species } from '../index';
it('keeps oak host counts at genus level and acorn hazards visible', () => {
  const oaks = species.filter((s) => s.scientificName.startsWith('Quercus '));
  expect(oaks.length).toBeGreaterThanOrEqual(5);
  for (const oak of oaks) {
    expect(oak.wildlifeEvidence?.keystone).toMatchObject({
      genus: 'Quercus',
      lepidoptera: { scope: 'genus count' },
    });
    expect(oak.toxic.toxic).toBe(true);
    expect(oak.fieldCitations?.['toxic.toxic']?.citations.length).toBeGreaterThan(0);
  }
});
it('offers native April flowers for clay without treating wet ground as interchangeable with dry', () => {
  for (const id of ['golden-ragwort', 'virginia-springbeauty', 'yellow-marsh-marigold']) {
    const s = species.find((p) => p.id === id)!;
    expect(s.nativity.regionNative).toBe(true);
    expect(s.bloom.months).toContain(4);
    expect(s.soil.textures).toContain('clay');
    expect(s.water.levels).not.toContain('dry');
  }
  expect(species.find((p) => p.id === 'yellow-marsh-marigold')?.water.levels).toEqual(['wet']);
});
