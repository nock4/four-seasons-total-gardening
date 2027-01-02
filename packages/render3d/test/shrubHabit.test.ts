import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { shrubHabit } from '../src/shrubHabit';
import { growth } from '../src/look';
import { Color, InstancedMesh, Vector3 } from 'three';

const shrubs = species.filter(
  (s) =>
    ![
      'black-chokeberry',
      'northern-bush-honeysuckle',
      'american-hazelnut',
      'creeping-juniper',
      'new-jersey-tea',
      'american-witch-hazel',
    ].includes(s.id) &&
    s.nativity.regionNative &&
    ['shrub', 'berry'].includes(s.form.kind),
);
function render(
  id: string,
  month: number,
  far = false,
  age: 'year1' | 'year3' | 'mature' = 'mature',
) {
  const s = shrubs.find((x) => x.id === id)!;
  const { height, width, shoots } = growth(s, age);
  return shrubHabit(s, month, height, width, far, age, shoots)!;
}
it.each(shrubs)('$id fits both woody levels in leaf and in winter', (s) => {
  for (const age of ['year3', 'mature'] as const) {
    const { width, height } = growth(s, age);
    for (const month of [1, 7])
      for (const far of [true, false]) {
        const g = render(s.id, month, far, age).geometry;
        const box = g.boundingBox!,
          size = box.getSize(new Vector3());
        expect(box.min.y).toBeCloseTo(0);
        expect(size.y).toBeCloseTo(height);
        expect(size.x).toBeCloseTo(width);
        expect(size.z).toBeCloseTo(width);
        expect(g.getAttribute('position').count / 3).toBeLessThan(16000);
      }
  }
});
it.each([false, true])('preserves clusters on the fitted branches (far=%s)', (far) => {
  for (const month of [10, 11, 12, 1, 2]) {
    const shrub = render('winterberry', month, far);
    const nodes = shrub.getObjectByName('holly') as InstancedMesh;
    const berries = shrub.getObjectByName('winterberry:fruit') as InstancedMesh;
    expect(nodes.count).toBeGreaterThan(500);
    expect(berries.count).toBe(nodes.count * 8);
  }
  for (const month of [7, 8, 9, 10, 11, 12, 1]) {
    const heads = render('buttonbush', month, far).getObjectByName(
      month < 9 && month !== 1 ? 'buttonbush:blossom' : 'buttonbush:seed',
    ) as InstancedMesh;
    expect(heads.count).toBeGreaterThan(50);
  }
  for (const id of [
    'american-elderberry',
    'american-highbush-cranberry',
    'arrowwood-viburnum',
    'gray-dogwood',
  ]) {
    const fruit = render(id, 9, far).getObjectByName(`${id}:fruit`) as InstancedMesh;
    expect(fruit.count).toBeGreaterThan(100);
  }
});
it('keeps red and gray dogwood stems distinct and attaches seasonal displays', () => {
  for (const far of [false, true]) {
    const first = (id: string) =>
      new Color().fromBufferAttribute(render(id, 1, far).geometry.getAttribute('color'), 6 * 6);
    const red = first('red-osier-dogwood'),
      gray = first('gray-dogwood');
    expect(red.r).toBeGreaterThan(red.g * 3);
    expect(Math.abs(gray.r - gray.g)).toBeLessThan(0.03);
    expect(render('winterberry', 1, far).getObjectByName('holly')).toBeDefined();
    expect(render('buttonbush', 7, far).getObjectByName('buttonbush:blossom')).toBeDefined();
    expect(render('buttonbush', 1, far).getObjectByName('buttonbush:seed')).toBeDefined();
    expect(render('winterberry', 1, far, 'year1').getObjectByName('holly')).toBeUndefined();
  }
});
