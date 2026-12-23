import { expect, it } from 'vitest';
import { Color, Vector3 } from 'three';
import { species } from '@fstg/region-us-mi-se';
import { shapeOf } from '@fstg/engine';
import { fields, bladeCap, type Patch } from '../src/field';
import type { Age, Season } from '../src/look';
const patch: Patch = {
  id: 'matrix',
  species: species.find((s) => s.id === 'prairie-dropseed')!,
  polygon: [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ],
  points: [
    [0.5, 0.5],
    [1.5, 0.5],
    [0.5, 1.5],
    [1.5, 1.5],
  ],
  exclude: [
    shapeOf([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]),
  ],
};
const light = { seconds: { value: 0 }, warmth: { value: 0 }, bearing: { value: new Vector3() } };
const roots = (age: Age, season: Season) =>
  fields([patch], age, season, 'low', light)[0]!.geometry.getAttribute('root');
it('clips seeded blades to the planting, not the drift, and gates panicles by bloom', () => {
  const july = roots('year3', 'summer'),
    sept = roots('year3', 'september');
  let plumes = 0;
  for (let i = 0; i < july.count; i++) {
    const x = july.getX(i),
      z = july.getY(i);
    expect(x >= 0 && z >= 0 && x <= 2 && z <= 2 && (x >= 1 || z >= 1)).toBe(true);
    expect(july.getW(i)).toBe(0);
    expect(sept.getX(i)).toBe(x);
    plumes += sept.getW(i);
  }
  expect(plumes).toBeGreaterThan(0);
});
it('fills winter gaps with wider straw without adding blades', () => {
  const summer = fields([patch], 'year3', 'summer', 'low', light)[0]!;
  const winter = fields([patch], 'year3', 'winter', 'low', light)[0]!;
  expect(winter.geometry.instanceCount).toBe(summer.geometry.instanceCount);
  expect(winter.material.uniforms.width!.value).toBeGreaterThan(
    summer.material.uniforms.width!.value,
  );
  expect(winter.material.uniforms.leaf!.value.getStyle()).toBe(
    new Color(patch.species.appearance.winterColour).multiplyScalar(0.68).getStyle(),
  );
});
it('varies spray height, lean and tint without reseeding the stand', () => {
  const stand = () => fields([patch], 'year3', 'september', 'low', light)[0]!.geometry;
  const geometry = stand();
  const root = geometry.getAttribute('root');
  const curve = geometry.getAttribute('curve');
  expect(curve.array).toEqual(stand().getAttribute('curve').array);
  const stems = Array.from({ length: root.count }, (_, i) => i).filter((i) => root.getW(i));
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
  expect(spread(stems.map((i) => root.getZ(i)))).toBeGreaterThan(0.2);
  expect(spread(stems.map((i) => Math.hypot(curve.getX(i), curve.getY(i))))).toBeGreaterThan(0.08);
  expect(spread(stems.map((i) => curve.getW(i)))).toBeGreaterThan(0.5);
});
it('leaves space around plugs and shares one cap across beds', () => {
  const counts = (['year1', 'year2', 'year3'] as const).map((age) => roots(age, 'summer').count);
  expect(counts[0]!).toBeGreaterThan(0);
  expect(counts[1]!).toBeGreaterThan(counts[0]!);
  expect(counts[2]!).toBeGreaterThan(counts[1]!);
  const yard = fields(
    Array.from({ length: 20 }, (_, i) => ({ ...patch, id: `bed${i}` })),
    'year3',
    'summer',
    'low',
    light,
  );
  expect(yard.reduce((n, m) => n + m.geometry.instanceCount, 0)).toBeLessThanOrEqual(bladeCap.low);
});
