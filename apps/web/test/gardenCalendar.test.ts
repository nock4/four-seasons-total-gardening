import { expect, test } from 'vitest';
import { cultivated } from '@fstg/region-us-mi-se';
import { cropStage } from '@fstg/schemas';
import { gardenAccent, gardenBloom, bulbVisible } from '../src/core/gardenForm';
test('herbs have different foliage and flower ink follows the calendar', () => {
  const herbs = [
    'salvia-officinalis',
    'anethum-graveolens',
    'thymus-vulgaris',
    'ocimum-basilicum',
  ].map(crop);
  expect(new Set(herbs.map((c) => gardenAccent(c, 7)?.foliage)).size).toBe(4);
  for (const c of [...herbs.slice(0, 3), crop('salvia-nemorosa'), crop('delphinium-elatum')]) {
    expect(gardenAccent(c, 7)?.flower).toBeDefined();
    expect(gardenAccent(c, 1)?.flower).toBeUndefined();
  }
});
const crop = (id: string) => cultivated.find((c) => c.id === id)!;
test('bulbs use explicit windows first and show foliage either side of spring', () => {
  const daffodil = crop('narcissus-poeticus');
  for (const m of [3, 4, 5, 6]) {
    expect(bulbVisible(daffodil, m)).toBe(true);
    expect(gardenBloom(daffodil, m)).toBe(m === 4 || m === 5);
  }
  for (const m of [7, 8, 9, 10, 11, 12, 1, 2])
    for (const c of [daffodil, crop('tulipa-ancilla')]) expect(bulbVisible(c, m)).toBe(false);
  for (const c of cultivated.filter((c) => c.archetype === 'bulb-spike'))
    for (const m of c.bloom.months) {
      expect(gardenBloom(c, m)).toBe(true);
      expect(bulbVisible(c, m)).toBe(true);
    }
  expect(gardenBloom(crop('tulipa-ancilla'), 4)).toBe(false);
  expect(gardenBloom(crop('lilium-regale'), 7)).toBe(true);
});
test('winter clears annual crops before modelling', () => {
  for (const id of [
    'solanum-lycopersicum',
    'zea-mays',
    'phaseolus-coccineus',
    'cucurbita-moschata',
  ])
    for (const m of [12, 1, 2]) expect(cropStage(crop(id), m)).toBe('cleared');
});
