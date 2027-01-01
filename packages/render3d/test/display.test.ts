import { it, expect } from 'vitest';
import * as T from 'three';
import { species, objects } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../../../apps/web/src/demo-yard.json';
import { buildYard, specimen, seasonLook } from '../src';
import { dressCrown, fruitColour } from '../src/crownDetail';

it('attaches small winterberry clusters only to bark after establishment', () => {
  const group = new T.Group();
  const twig = new T.Mesh(new T.BoxGeometry(0.02, 0.1, 0.02).translate(0.2, 0.7, 0));
  twig.name = 'bark';
  group.add(twig, new T.Mesh(new T.SphereGeometry(0.1).translate(1, 0.7, 0)));
  group.scale.set(2, 1, 0.5);
  dressCrown(group, by('winterberry'), 1, 1, 'year1');
  expect(group.getObjectByName('winterberry:fruit')).toBeUndefined();
  dressCrown(group, by('winterberry'), 1, 1, 'mature');
  const fruit = group.getObjectByName('winterberry:fruit') as T.InstancedMesh;
  expect(fruit.count).toBeGreaterThan(1);
  for (let i = 0; i < fruit.count; i++) {
    const m = new T.Matrix4();
    fruit.getMatrixAt(i, m);
    m.premultiply(group.matrixWorld);
    const diameter = 2 * m.getMaxScaleOnAxis();
    expect(diameter).toBeGreaterThanOrEqual(0.006);
    expect(diameter).toBeLessThanOrEqual(0.01);
    expect(Math.abs(m.elements[12]! - 0.4)).toBeLessThan(0.035);
  }
});
it('reserves columbine flowers for later years and lowers spent geranium and phlox', () => {
  const s = by('wild-columbine');
  const plug = specimen(s, 5, 0.2, 0.15, false, 1, false, 'year1')!.geometry.getAttribute('color');
  expect(
    Array.from({ length: plug.count }, (_, i) =>
      new T.Color().fromBufferAttribute(plug, i).getHexString(),
    ),
  ).not.toContain(s.bloom.colour.slice(1));
  const height = (id: string, m: number) => specimen(by(id), m, 1, 1)!.geometry.boundingBox!.max.y;
  expect(height('wild-geranium', 1)).toBeLessThan(0.12);
  expect(height('woodland-phlox', 10)).toBeLessThan(height('woodland-phlox', 9));
});
const by = (id: string) => species.find((s) => s.id === id)!;
function colours(id: string, month: number) {
  const s = by(id);
  const g = specimen(s, month, s.size.height, s.size.spread)!.geometry;
  const rgb = g.getAttribute('color'),
    c = new T.Color();
  const result = new Set<string>();
  for (let i = 0; i < rgb.count; i++)
    result.add('#' + c.fromBufferAttribute(rgb, i).getHexString());
  return result;
}
it.each([
  'wild-columbine',
  'wild-geranium',
  'wild-strawberry',
  'woodland-phlox',
  'blue-flag-iris',
  'great-blue-lobelia',
  'smooth-aster',
  'blackeyed-susan',
])('%s shows the regional bloom separately from leaves', (id) => {
  const s = by(id);
  const m = s.bloom.months[0]!;
  const display = colours(id, m);
  expect(display.has(s.bloom.colour)).toBe(true);
  if (s.bloom.accentColour) expect(display.has(s.bloom.accentColour)).toBe(true);
  expect(colours(id, 1).has(s.bloom.colour)).toBe(false);
});
it('keeps late bloom but dries leaves, then follows the January snapshot', () => {
  expect(colours('smooth-aster', 9)).not.toEqual(colours('smooth-aster', 10));
  expect(colours('wild-bergamot', 10)).toContain('#705032');
  expect(seasonLook(by('wild-columbine'), 'winter').litter).toBe(true);
  expect(seasonLook(by('wild-bergamot'), 'winter').standing).toBe(true);
});
it('renders the requested month on both crown levels, even when stills supply fall for September', () => {
  const project = structuredClone(demo) as unknown as Project;
  project.planting.woody = [{ id: 'w', speciesId: 'winterberry', at: [3, 14] }];
  for (const month of [9, 10, 1]) {
    const { group } = buildYard(project, [by('winterberry')], objects, {
      month,
      season: month === 1 ? 'winter' : 'fall',
      age: 'mature',
      createPlant: () => {
        const crown = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 1).translate(0, 0.5, 0));
        crown.name = 'bark';
        return new T.Group().add(crown);
      },
    });
    const lod = group.getObjectByName('plant:winterberry') as T.LOD;
    for (const level of lod.levels) {
      const fruit = level.object.getObjectByName('winterberry:fruit') as
        T.InstancedMesh<T.BufferGeometry, T.MeshLambertMaterial> | undefined;
      expect(!!fruit).toBe(month !== 9);
      if (fruit)
        expect('#' + fruit.material.color.getHexString()).toBe(
          by('winterberry').appearance.fruit!.colour,
        );
    }
  }
});
it('uses the fruit swatch only during the display window', () => {
  for (const id of ['serviceberry', 'pagoda-dogwood', 'red-osier-dogwood']) {
    const s = by(id);
    expect(fruitColour(s, 7)).toBe(s.appearance.fruit!.colour);
    expect(fruitColour(s, 1)).toBeUndefined();
  }
});
