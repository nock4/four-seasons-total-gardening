import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { shrubHabit } from '../src/shrubHabit';
import { growth } from '../src/look';
import { Color, InstancedMesh, Vector3 } from 'three';

const custom = [
  'american-elderberry',
  'american-plum',
  'black-raspberry',
  'fragrant-sumac',
  'winterberry',
  'kinnikinnick',
  'lowbush-blueberry',
];
const shrubs = species.filter((s) => custom.includes(s.id));
function render(
  id: string,
  month: number,
  far = false,
  age: 'year1' | 'year3' | 'mature' = 'mature',
) {
  const s = species.find((x) => x.id === id)!;
  const { height, width, shoots } = growth(s, age);
  return shrubHabit(s, month, height, width, far, age, shoots)!;
}
it.each(shrubs)('$id fits both woody levels in leaf and in winter', (s) => {
  for (const age of ['year3', 'mature'] as const) {
    const { width, height } = growth(s, age);
    for (const month of [1, 7])
      for (const far of [true, false]) {
        const model = render(s.id, month, far, age);
        if (s.id === 'american-elderberry' && month === 1) {
          expect(model).toBeNull();
          continue;
        }
        const g = model.geometry;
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
    expect(nodes.count).toBeLessThan(600);
    expect(berries.count).toBe(nodes.count * 8);
  }
  const fruit = render('american-elderberry', 9, far).getObjectByName(
    'american-elderberry:fruit',
  ) as InstancedMesh;
  expect(fruit.count).toBeGreaterThan(100);
});
it('retains the stock displays rather than masking them with custom foliage', () => {
  for (const far of [false, true]) {
    for (const id of [
      'arrowwood-viburnum',
      'gray-dogwood',
      'nannyberry',
      'ninebark',
      'american-highbush-cranberry',
      'smooth-wild-rose',
      'buttonbush',
    ])
      for (const m of [1, 5, 6, 7, 9, 11]) expect(render(id, m, far)).toBeNull();
    for (const m of [5, 6, 7, 8, 9]) expect(render('red-osier-dogwood', m, far)).toBeNull();
    const first = (id: string) =>
      new Color().fromBufferAttribute(render(id, 1, far).geometry.getAttribute('color'), 36);
    const red = first('red-osier-dogwood'),
      gray = first('winterberry');
    expect(red.r).toBeGreaterThan(red.g * 3);
    expect(Math.abs(gray.r - gray.g)).toBeLessThan(0.03);
    expect(render('winterberry', 6, far)).toBeNull();
    expect(render('winterberry', 1, far).getObjectByName('holly')).toBeDefined();
    expect(render('winterberry', 1, far, 'year1').getObjectByName('holly')).toBeUndefined();
  }
});
