import { expect, it } from 'vitest';
import { check, GardenCatalogue } from '@fstg/schemas';
import catalogue from '../garden-styles.json';
import { gardenStyles, species } from '../index';
it('validates the regional catalogue and native role lists', () => {
  expect(check(GardenCatalogue, catalogue)).toEqual([]);
  expect(new Set(gardenStyles.map((c) => c.id)).size).toBe(87);
  expect(gardenStyles.filter((c) => c.preview)).toHaveLength(10);
  const natives = new Set(species.filter((s) => s.nativity.regionNative).map((s) => s.id));
  for (const c of gardenStyles) {
    if (c.preview) expect(c.fidelity).toBeGreaterThan(1);
    for (const id of Object.values(c.roles).flat()) expect(natives.has(id)).toBe(true);
  }
});
