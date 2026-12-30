import { it, expect } from 'vitest';
import * as THREE from 'three';
import { contextFromPack, totals } from '@fstg/engine';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import { buildYard, GROUND_COLOURS } from '@fstg/render3d';
import { buildDemo } from '../src/core/demo';
const ctx = contextFromPack(species, rules, styles, objects);
const p = buildDemo(ctx);
const yard = () =>
  buildYard(p, species, objects, {
    age: 'year3',
    createPlant: () => new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)),
  }).group;
it('demo totals and visible turf both zero', () => {
  expect(totals(p, ctx).areas.lawn).toBe(0);
  const colours: string[] = [];
  for (const child of yard().children) {
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (mesh.material?.color) colours.push('#' + mesh.material.color.getHexString());
  }
  expect(colours).toContain(GROUND_COLOURS.summer.lot);
  expect(colours).toContain(GROUND_COLOURS.summer.bed);
  expect(colours).not.toContain(GROUND_COLOURS.summer.lawn);
});
it.each(['red-maple', 'ninebark', 'pagoda-dogwood'])(
  '%s keeps plan dimensions across levels',
  (id) => {
    const measured = p.site.existingTrees.find((t) => t.speciesId === id);
    const tree = yard().getObjectByName(measured ? `existing:${measured.id}` : 'plant:' + id)!;
    const s = species.find((x) => x.id === id)!;
    const levels = tree instanceof THREE.LOD ? tree.levels : [{ object: tree }];
    expect(levels).toHaveLength(measured ? 1 : 2);
    for (const { object } of levels) {
      const size = new THREE.Box3().setFromObject(object, true).getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(id === 'red-maple' ? 10 : s.size.spreadYr3);
      expect(size.z).toBeCloseTo(size.x);
      expect(size.y).toBeCloseTo(id === 'red-maple' ? 14 : s.size.heightYr3);
    }
  },
);
