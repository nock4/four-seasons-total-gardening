import { expect, test } from 'vitest';
import { gardenMesh, type GardenForm } from '../src/gardenForms';
const forms: GardenForm[] = [
  'hedge',
  'ball',
  'cone',
  'lettuce',
  'cabbage',
  'tomato',
  'trellis',
  'arbour',
  'runner',
  'corn',
  'lavender',
  'herb',
  'bulb',
  'orchard',
  'espalier',
];
test('corn ears and runner bean pods appear July through September only', () => {
  for (const form of ['trellis', 'corn'] as const) {
    const count = (month: number) =>
      gardenMesh(
        {
          form,
          bean: true,
          annual: true,
          young: false,
          evergreen: false,
          harvest: false,
          bloom: false,
        },
        month,
        1,
        1,
      ).geometry.getAttribute('position').count;
    for (const month of [7, 8, 9]) expect(count(month)).toBeGreaterThan(count(6));
    expect(count(10)).toBe(count(6));
  }
});
for (const form of forms)
  test(`bounded, painted ${form} geometry`, () => {
    for (const month of [1, 5, 7, 10]) {
      const { geometry: g } = gardenMesh(
        {
          form,
          annual: false,
          young: month === 5,
          evergreen: false,
          harvest: month === 10,
          bloom: false,
        },
        month,
        1,
        1,
      );
      const p = g.getAttribute('position');
      expect(p.count).toEqual(g.getAttribute('color').count);
      expect(p.count / 3).toBeLessThan(2000);
      expect(p.array.every(Number.isFinite)).toBe(true);
      expect(g.boundingBox!.max.y).toBeGreaterThan(0);
      expect(g.boundingBox!.max.y).toBeLessThan(1.2);
    }
  });
