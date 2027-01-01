import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { specimen } from '../src/habits';
import { hasUnderstory } from '../src/understory';
import { monthLook } from '../src/look';

const geometry = (id: string, month: number, shoots = 1) => {
  const plant = species.find((s) => s.id === id)!;
  return specimen(plant, month, plant.size.height, plant.size.spread, false, shoots)!.geometry;
};
const triangles = (id: string, m: number) => geometry(id, m).getAttribute('position').count / 3;

it.each(species.filter((s) => hasUnderstory(s.id)).map((s) => s.id))(
  '%s fits the low detail budget at every season',
  (id) => {
    const plant = species.find((s) => s.id === id)!;
    for (const month of [1, 5, 7, 9, 10]) {
      const mesh = geometry(id, month);
      const points = mesh.getAttribute('position');
      expect(points.array.every(Number.isFinite)).toBe(true);
      expect(points.count / 3).toBeLessThan(13000);
      expect(mesh.boundingBox!.min.y).toBeCloseTo(0);
      expect(mesh.boundingBox!.max.y).toBeLessThanOrEqual(plant.size.height + 0.0001);
      if (monthLook(plant, month).litter) expect(points.count / 3).toBeLessThan(100);
    }
    expect(geometry(id, 7, 0.3).getAttribute('position').count).toBeLessThan(triangles(id, 7) * 3);
  },
);

it('raises late grass panicles and seeds above the July leaves', () => {
  for (const id of ['little-bluestem', 'switchgrass']) {
    expect(geometry(id, 9).boundingBox!.max.y).toBeGreaterThan(
      geometry(id, 7).boundingBox!.max.y * 1.3,
    );
    expect(triangles(id, 9)).toBeGreaterThan(triangles(id, 7));
  }
  expect(hasUnderstory('prairie-dropseed')).toBe(false);
});

it('separates spring spires, standing beads and evergreen fronds', () => {
  expect(triangles('cinnamon-fern', 5)).toBeGreaterThan(triangles('cinnamon-fern', 7));
  expect(triangles('sensitive-fern', 1)).toBeGreaterThan(100);
  expect(triangles('sensitive-fern', 1)).toBeLessThan(triangles('sensitive-fern', 9));
  for (const id of ['christmas-fern', 'marginal-woodfern'])
    expect(triangles(id, 1)).toEqual(triangles(id, 7));
});

it('keeps sedge spikes seasonal and distinct', () => {
  for (const id of ['pennsylvania-sedge', 'bristleleaf-sedge'])
    expect(triangles(id, 5)).toBeGreaterThan(triangles(id, 7));
  const spikes = ['grays-sedge', 'fox-sedge', 'tussock-sedge'].map((id) => triangles(id, 7));
  expect(new Set(spikes).size).toBe(3);
});
