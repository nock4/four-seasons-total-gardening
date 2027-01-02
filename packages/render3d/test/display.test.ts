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

it('fills a planting interval with established ginger but not a new plug', () => {
  const s = by('wild-ginger');
  for (const m of [5, 6, 7, 8, 9, 10]) {
    const scale = seasonLook(s, m === 5 ? 'spring' : m < 9 ? 'summer' : 'fall', m).height;
    const mesh = specimen(s, m, s.size.height * scale, s.size.spread)!;
    const size = mesh.geometry.boundingBox!.getSize(new T.Vector3());
    expect(size.x).toBeCloseTo(s.size.spacing, 3);
    expect(size.y).toBeGreaterThanOrEqual(0.15);
    expect(size.y).toBeLessThanOrEqual(0.2);
  }
  const plug = specimen(s, 7, 0.1, 0.08, false, 0.3, undefined, 'year1')!;
  expect(plug.geometry.boundingBox!.getSize(new T.Vector3()).x).toBeCloseTo(0.08, 3);
});

it('carries the summer geranium mound on raised petioles', () => {
  const s = by('wild-geranium');
  const mesh = specimen(s, 7, s.size.height, s.size.spread)!;
  const p = mesh.geometry.getAttribute('position');
  let raised = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.23) raised++;
  expect(raised / p.count).toBeGreaterThan(0.6);
  expect(mesh.geometry.boundingBox!.getSize(new T.Vector3()).x).toBeCloseTo(s.size.spread, 3);
});

function display(id: string, month: number, age: 'year1' | 'mature' = 'mature') {
  const root = new T.Group();
  const bark = new T.Mesh(new T.BoxGeometry(0.4, 0.3, 0.3).translate(0, 0.76, 0));
  bark.name = 'bark';
  root.add(bark);
  const model = id === 'cotinus-coggygria' ? { ...by('arrowwood-viburnum'), id } : by(id);
  dressCrown(root, model, month, 1, age);
  return root;
}

it('changes attached displays with age and month, retaining buttonbush nutlets into winter', () => {
  for (const [id, month, stage] of [
    ['buttonbush', 7, 'blossom'],
    ['buttonbush', 9, 'seed'],
    ['buttonbush', 1, 'seed'],
    ['serviceberry', 4, 'blossom'],
    ['serviceberry', 7, 'fruit'],
  ] as const) {
    const name = `${id}:${stage}`;
    expect(display(id, month, 'year1').getObjectByName(name)).toBeUndefined();
    const mesh = display(id, month).getObjectByName(name) as T.InstancedMesh;
    expect(mesh.count).toBeGreaterThan(0);
    const m = new T.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(Math.abs(m.elements[12]!)).toBeCloseTo(0.2);
  }
  expect(display('buttonbush', 4).children).toHaveLength(1);
  const winter = display('winterberry', 1);
  const lod = winter.getObjectByName('holly')!.parent as T.LOD;
  expect(lod.getObjectForDistance(1)?.name).toBe('winterberry:fruit');
  expect(lod.getObjectForDistance(8)?.name).toBe('holly');
});

it('uses round clusters at distance and centimetre-scale heads on stalks', () => {
  const holly = display('winterberry', 1).getObjectByName('holly') as T.InstancedMesh;
  expect(holly.geometry).toBeInstanceOf(T.IcosahedronGeometry);
  const matrix = new T.Matrix4();
  holly.getMatrixAt(0, matrix);
  const scale = new T.Vector3().setFromMatrixScale(matrix);
  expect(scale.x).toBeCloseTo(scale.y, 6);
  expect(scale.x).toBeLessThan(0.019);
  for (const [month, stage] of [
    [7, 'blossom'],
    [9, 'seed'],
  ] as const) {
    const buttons = display('buttonbush', month).getObjectByName(
      `buttonbush:${stage}`,
    ) as T.InstancedMesh;
    buttons.geometry.computeBoundingBox();
    const box = buttons.geometry.boundingBox!;
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeGreaterThan(0.1);
    const size = box.getSize(new T.Vector3());
    expect(size.x).toBeCloseTo(size.z, 3);
    expect(size.x).toBeGreaterThan(0.025);
    expect(size.x).toBeLessThanOrEqual(0.03501);
  }
});

it('keeps one pendant serviceberry cluster per sampled twig across viewing distances', () => {
  for (const month of [6, 7]) {
    const group = new T.Group();
    const tips = [new T.Vector3(0.3, 1, 0), new T.Vector3(-0.2, 0.8, 0.1)];
    dressCrown(group, by('serviceberry'), month, 2, 'mature', tips);
    const lod = group.children[0] as T.LOD;
    const near = lod.getObjectForDistance(1) as T.InstancedMesh;
    const far = lod.getObjectForDistance(8) as T.InstancedMesh;
    expect(near.name).toBe('serviceberry:fruit');
    expect(far).not.toBe(near);
    expect(far.instanceMatrix.array).toEqual(near.instanceMatrix.array);
    expect(near.count).toBe(tips.length);
    tips.forEach((tip, i) => {
      const m = new T.Matrix4();
      near.getMatrixAt(i, m);
      expect(new T.Vector3().setFromMatrixPosition(m).distanceTo(tip)).toBeLessThan(1e-6);
      expect(new T.Vector3(0, 1, 0).applyMatrix4(m).y).toBeLessThan(tip.y);
    });
  }
});

it('keeps smoke separate from proxy fruit, first-year foliage and fall colour', () => {
  const tree = (m: number) => display('cotinus-coggygria', m);
  for (const month of [6, 7, 8]) expect(tree(month).getObjectByName('smoke')).toBeDefined();
  expect(tree(10).getObjectByName('smoke')).toBeUndefined();
  expect(tree(10).getObjectByName('leaves')).toBeDefined();
  expect(tree(10).getObjectByName('cotinus-coggygria:fruit')).toBeUndefined();
  expect(tree(1).children).toHaveLength(1);
  expect(display('cotinus-coggygria', 7, 'year1').getObjectByName('smoke')).toBeUndefined();
});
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
it.each([
  'new-england-aster',
  'sky-blue-aster',
  'smooth-aster',
  'heart-leaved-aster',
  'big-leaved-aster',
  'showy-goldenrod',
  'zigzag-goldenrod',
  'boneset',
])('holds pale seed tufts on %s after bloom', (id) => {
  for (const month of [11, 12, 1]) {
    const palette = colours(id, month);
    expect(palette).toContain('#d6d3ca');
    expect(palette).not.toContain('#ffcb38');
  }
  expect(colours(id, 9)).not.toContain('#d6d3ca');
  if (id.endsWith('-aster')) expect(colours(id, 9)).toContain('#ffcb38');
});

it('separates flowering and dry dropseed heads from the opaque leaf atlas', () => {
  const s = by('prairie-dropseed');
  const tint = (month: number) =>
    specimen(s, month, s.size.height, s.size.spread)!.userData.panicleTint;
  expect(tint(7)).toBeUndefined();
  expect(tint(8)).toBe(0xdec2b8);
  expect(tint(9)).toBe(tint(8));
  expect(tint(10)).toBe(0xd6b47d);
  expect(tint(1)).toBe(0xd5bf99);
});

it('reserves the cooler blue side rays for sky-blue aster', () => {
  for (const month of [9, 10]) {
    expect(colours('sky-blue-aster', month)).toContain('#718ddd');
    expect(colours('heart-leaved-aster', month)).not.toContain('#718ddd');
    expect(colours('smooth-aster', month)).not.toContain('#718ddd');
  }
});

it.each(['sky-blue-aster', 'heart-leaved-aster', 'smooth-aster'])(
  'branches %s into secondary flower heads only in September and October',
  (id) => {
    for (const m of [7, 8, 9, 10, 1]) {
      const palette = colours(id, m);
      expect(palette.has('#e4af54')).toBe(m === 9 || m === 10);
      expect(palette.has(by(id).bloom.colour)).toBe(m === 9 || m === 10);
    }
  },
);

it('keeps October boneset between summer bloom and winter fluff', () => {
  const palette = colours('boneset', 10);
  expect(palette).toContain('#998e7d');
  expect(palette).not.toContain('#d6d3ca');
  expect(palette).not.toContain(by('boneset').bloom.colour);
});

it('turns nodding prairie smoke trios into silky seed heads through May', () => {
  for (const month of [4, 5, 6, 7, 10]) {
    const palette = colours('prairie-smoke', month);
    expect(palette.has('#dd617e')).toBe(month <= 5);
    expect(palette.has('#fff3e5')).toBe(month >= 5 && month <= 7);
  }
});

it('keeps Virginia creeper drifts low unless they can climb a fence', () => {
  const project = structuredClone(demo) as unknown as Project;
  const s = by('virginia-creeper');
  project.planting.drifts = [
    {
      id: 'vine-bed',
      speciesId: s.id,
      polygon: [
        [1, 11],
        [4, 11],
        [4, 14],
        [1, 14],
      ],
      count: 1,
    },
  ];
  project.objects = [];
  const yard = () =>
    buildYard(project, [s], objects, {
      month: 10,
      season: 'fall',
      age: 'mature',
      createPlant: () => new T.Group(),
    }).group;
  const sprawl = yard().getObjectByName('vine-sprawl:virginia-creeper')!;
  expect(new T.Box3().setFromObject(sprawl).max.y).toBeLessThan(0.6);
  const tint = new T.Color();
  (sprawl.children[0] as T.InstancedMesh).getColorAt(0, tint);
  expect(tint.r).toBeGreaterThan(tint.g);
  project.objects = [
    {
      id: 'f',
      typeId: 'fence',
      rotation: 0,
      at: [2.5, 12.5],
      params: { length: 4, height: 2, depth: 0.2 },
    },
  ];
  const climbing = yard().getObjectByName('vine:virginia-creeper')!;
  const bounds = new T.Box3().setFromObject(climbing);
  const leaves = climbing.getObjectByName('vine-leaves:virginia-creeper') as T.InstancedMesh;
  const matrix = new T.Matrix4(),
    point = new T.Vector3();
  const vertices = leaves.geometry.getAttribute('position');
  let reach = 0;
  for (let i = 0; i < leaves.count; i++) {
    leaves.getMatrixAt(i, matrix);
    matrix.premultiply(leaves.matrixWorld);
    for (let j = 0; j < vertices.count; j++)
      reach = Math.max(
        reach,
        Math.abs(point.fromBufferAttribute(vertices, j).applyMatrix4(matrix).x - 2.5),
      );
  }
  expect(reach).toBeGreaterThan(0.5);
  expect(reach).toBeLessThanOrEqual(2);
  expect(bounds.max.y).toBeGreaterThan(1);
  expect(bounds.max.y).toBeLessThan(3);
});

it('carries white clusters on bare plum wood before leaf-out', () => {
  const s = by('american-plum');
  for (const far of [false, true]) {
    const model = specimen(s, 4, s.size.height, s.size.spread, far)!;
    expect(model.material.map).toBeNull();
    const rgb = model.geometry.getAttribute('color');
    let white = 0;
    for (let i = 0; i < rgb.count; i++)
      if (Math.min(rgb.getX(i), rgb.getY(i), rgb.getZ(i)) > 0.9) white++;
    expect(white / rgb.count).toBeGreaterThan(0.4);
    expect(model.geometry.boundingBox!.max.y).toBeCloseTo(s.size.height);
  }
});

it('keeps pale mint flowers within the summer bloom window', () => {
  for (const [id, tint] of [
    ['wild-mint', '#f6eaff'],
    ['virginia-mountain-mint', '#fffaf0'],
  ] as const) {
    for (const month of [7, 8, 9]) expect(colours(id, month)).toContain(tint);
    expect(colours(id, 10)).not.toContain(tint);
  }
});

it('keeps showy goldenrod gold only during its bloom window', () => {
  const s = by('showy-goldenrod');
  for (const month of [7, ...s.bloom.months, 11]) {
    const palette = colours(s.id, month);
    expect(palette.has('#edb82b')).toBe(s.bloom.months.includes(month));
    if (s.bloom.months.includes(month)) expect(palette).not.toContain('#705032');
  }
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
