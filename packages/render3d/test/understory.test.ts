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

it('keeps Pennsylvania sedge six to eight inches tall across its summer spread', () => {
  const box = geometry('pennsylvania-sedge', 7).boundingBox!;
  expect(box.max.y / 0.0254).toBeGreaterThanOrEqual(6);
  expect(box.max.y / 0.0254).toBeLessThanOrEqual(8);
  expect(box.max.x - box.min.x).toBeGreaterThan(0.4);
});

it('distributes fern stipes and lodged winter stems across the crown', () => {
  for (const [id, month] of [
    ['christmas-fern', 7],
    ['marginal-woodfern', 7],
    ['sensitive-fern', 1],
    ['cinnamon-fern', 5],
    ['canada-wildrye', 1],
    ['bluejoint', 1],
  ] as const) {
    const p = geometry(id, month).getAttribute('position');
    const bases = new Set<number>();
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) < 0.0001) bases.add(Math.round(p.getX(i) * 100));
    expect(bases.size, id).toBeGreaterThan(3);
  }
});

it('keeps winter sedges above the mulch without standing at summer height', () => {
  for (const id of ['bristleleaf-sedge', 'grays-sedge']) {
    const s = species.find((plant) => plant.id === id)!;
    const litter = s.size.height * 0.08;
    const mesh = specimen(s, 1, litter, s.size.spread, false, 1)!.geometry;
    const height = mesh.boundingBox!.max.y;
    expect(height).toBeGreaterThan(litter * 1.5);
    if (id === 'grays-sedge') expect(height).toBeGreaterThan(0.17);
    expect(height).toBeLessThan(s.size.height / 3);
    const colors = mesh.getAttribute('color');
    let green = false;
    for (let i = 0; i < colors.count; i++) green ||= colors.getY(i) > colors.getX(i);
    expect(green).toBe(id === 'bristleleaf-sedge');
  }
});

it('lays Christmas fronds low and keeps several juvenile fern blades', () => {
  expect(geometry('christmas-fern', 1).boundingBox!.max.y).toBeLessThan(
    geometry('christmas-fern', 7).boundingBox!.max.y / 3,
  );
  for (const id of ['marginal-woodfern', 'sensitive-fern']) {
    // May isolates vegetative fronds from the later fertile spikes.
    expect(geometry(id, 5, 0.3).getAttribute('position').count).toBeGreaterThan(
      geometry(id, 5).getAttribute('position').count * 0.4,
    );
  }
});

it('keeps sedge spikes seasonal and distinct', () => {
  for (const id of ['pennsylvania-sedge', 'bristleleaf-sedge'])
    expect(triangles(id, 5)).toBeGreaterThan(triangles(id, 7));
  const spikes = ['grays-sedge', 'fox-sedge', 'tussock-sedge'].map((id) => triangles(id, 7));
  expect(new Set(spikes).size).toBe(3);
});
