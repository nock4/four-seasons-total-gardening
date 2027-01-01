import { expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from 'three';
import { species } from '@fstg/region-us-mi-se';
import evidence from '../../../regions/us-mi-se/render/foliage-evidence.json';
import foliage from '../../../regions/us-mi-se/render/foliage.json';
import { dressCrown } from '../src/crownDetail';
import { specimen } from '../src/habits';
import { monthLook } from '../src/look';

const by = (id: string) => species.find((s) => s.id === id)!;

it('keeps green October leaf blades distinct from drying stalks', () => {
  const ginger = by('wild-ginger');
  const mesh = specimen(ginger, 10, 0.15, 0.35)!;
  const colours = mesh.geometry.getAttribute('color');
  let green = 0;
  for (let i = 0; i < colours.count; i++) {
    if (colours.getY(i) > 1.3 * colours.getX(i)) green++;
  }
  expect(green).toBeGreaterThan(colours.count / 2);
  expect(green).toBeLessThan(colours.count);
  expect(monthLook(by('nannyberry'), 10).leaf).toBe(foliage.colours.red);
  expect(monthLook(by('cinnamon-fern'), 10).leaf).toBe(foliage.colours.yellow);
});

it.each([
  'boneset',
  'culvers-root',
  'virginia-mountain-mint',
  'marsh-blazing-star',
  'lance-leaved-coreopsis',
  'blackeyed-susan',
])('fades spent summer foliage on %s without changing summer green', (id) => {
  const plant = by(id);
  const greenShare = (month: number) => {
    const colours = specimen(plant, month, 1, 0.5)!.geometry.getAttribute('color');
    let green = 0;
    for (let i = 0; i < colours.count; i++) {
      if (colours.getY(i) > 1.3 * colours.getX(i)) green++;
    }
    return green / colours.count;
  };
  expect(greenShare(7)).toBeGreaterThan(0.1);
  expect(greenShare(10)).toBeLessThan(0.1);
});

it('shows maroon pawpaw flowers on bare twigs before the summer canopy', () => {
  const s = by('pawpaw');
  for (const month of [4, 5]) {
    expect(monthLook(s, month)).toMatchObject({ leaf: null, bare: true, flower: '#7a3a50' });
    const crown = new Group();
    dressCrown(crown, s, month, 4, 'mature', [new Vector3(1, 2, 1)]);
    const blossom = crown.getObjectByName('pawpaw:blossom');
    expect(blossom).toBeInstanceOf(InstancedMesh);
    if (!(blossom instanceof InstancedMesh) || !(blossom.material instanceof MeshLambertMaterial))
      throw Error('Missing bell');
    expect(blossom.material.color.getHexString()).toBe('7a3a50');
    const matrix = new Matrix4();
    blossom.getMatrixAt(0, matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).y).toBeLessThan(2);
  }
  expect(monthLook(s, 6)).toMatchObject({ flower: null, leaf: foliage.colours.green });
});

it.each(evidence)('links the $speciesId display estimate to its reviewed source', (row) => {
  const entry = foliage.plants[row.speciesId as keyof typeof foliage.plants];
  expect(entry.sources).toContain(row.source);
  expect(entry.estimate).toBe(true);
  expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(row.reviewer).toBe('vivi-auto');
});
