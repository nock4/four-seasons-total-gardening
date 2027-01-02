import { expect, it } from 'vitest';
import { Color, Matrix4, type InstancedMesh, type Mesh, type MeshStandardMaterial } from 'three';
import { buildHouse, buildYard } from '@fstg/render3d';
import { rectPoly, newProject } from '../src/core/projectFile';
import { frontage } from '../src/view3d/surfaces';

it('keeps the illustrative street outside the lot and defers to surveyed streets', () => {
  const { site } = newProject({ name: 'Sample' });
  site.lot = rectPoly(0, 0, 10, 20);
  expect(frontage(site)).toBeNull();
  site.roadEdge = [
    [0, 20],
    [10, 20],
  ];
  expect(frontage(site)?.y).toBe(1);
  expect(frontage(site)?.z).toBe(-20);
  site.hardscape.push({ id: 'road', kind: 'street', polygon: rectPoly(0, 18, 10, 2) });
  expect(frontage(site)).toBeNull();
});

it('keeps the sample 1 upright with its flag on the viewer’s left from either facade', () => {
  for (const z of [0, 6])
    for (const orientation of ['vertical', 'horizontal'] as const) {
      const house = buildHouse({
        footprint: rectPoly(0, 0, 10, 6),
        doors: [
          { id: 'front', at: [5, z], fixtures: [{ kind: 'number-plate', offset: 1, orientation }] },
        ],
        windows: [],
      });
      const trim = house.getObjectByName('estimated-trim') as InstancedMesh;
      const strokes: Matrix4[] = [];
      const c = new Color();
      for (let i = 0; i < trim.count; i++) {
        trim.getColorAt(i, c);
        if (c.getHex() !== 0xfffdf4) continue;
        const m = new Matrix4();
        trim.getMatrixAt(i, m);
        strokes.push(m);
      }
      expect(strokes).toHaveLength(12);
      const stem = strokes[0]!.elements,
        flag = strokes[1]!.elements;
      expect(stem[5]).toBeCloseTo(0.15);
      expect(flag[13]).toBeGreaterThan(stem[13]);
      expect((stem[12] - flag[12]) * Math.sign(z - 3)).toBeGreaterThan(0);
    }
});

it('separates winter bed bark from chip and gravel paths without painting over snow', () => {
  const p = newProject({ name: 'Sample' });
  p.planting.beds = [{ id: 'bed', polygon: rectPoly(1, 1, 3, 3) }];
  p.planting.paths = [
    {
      id: 'chips',
      kind: 'mulch',
      line: [
        [5, 1],
        [5, 5],
      ],
      width: 1,
    },
    {
      id: 'stone',
      kind: 'gravel',
      line: [
        [7, 1],
        [7, 5],
      ],
      width: 1,
    },
  ];
  const materials = (snow: boolean) => {
    const { group } = buildYard(p, [], [], {
      season: 'winter',
      snow,
      createPlant: () => {
        throw new Error('empty bed');
      },
    });
    return (id: string) =>
      (group.children.find((m) => m.userData.pick?.itemId === id) as Mesh)
        .material as MeshStandardMaterial;
  };
  const get = materials(false);
  expect(get('bed').map!.repeat.x).toBeGreaterThan(get('chips').map!.repeat.x);
  expect(get('bed').aoMap).toBe(get('lot').map);
  expect(get('chips').name).not.toBe(get('stone').name);
  expect(materials(true)('bed').name).not.toBe('bed-mulch');
});
