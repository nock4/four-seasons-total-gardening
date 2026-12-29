import { it, expect } from 'vitest';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import { contextFromPack } from '@fstg/engine';
import { buildDemo } from '../src/core/demo';
import { seasonRoute } from '../src/view3d/route';
const demo = () => buildDemo(contextFromPack(species, rules, styles, objects));
it('walks the center of the demo walk at eye height', () => {
  const route = seasonRoute(demo());
  expect(route(0.5).eye.x).toBeCloseTo(8.6);
  expect(route(0.5).eye.y).toBe(1.6);
  expect(route(0).eye.distanceTo(route(1).eye)).toBeGreaterThan(5);
});
it('takes the longest path and ignores repeated points', () => {
  const p = demo();
  p.planting.paths.push({
    id: 'long',
    kind: 'stones',
    line: [
      [2, 0],
      [2, 0],
      [2, 24],
    ],
    width: 1,
  });
  const route = seasonRoute(p);
  expect(route(0.5).eye.x).toBeCloseTo(2);
  expect(route(0.5).aim.z).toBeGreaterThan(route(0.5).eye.z);
});
it('orbits planted beds when there are no paths', () => {
  const p = demo();
  p.site.hardscape = [];
  const route = seasonRoute(p);
  expect(route(0).aim).toEqual(route(1).aim);
  expect(route(0).eye.x).toBeLessThan(route(1).eye.x);
  expect(route(0.5).eye.y).toBeGreaterThan(2);
});
