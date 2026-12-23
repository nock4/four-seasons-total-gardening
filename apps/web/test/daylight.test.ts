import { it, expect } from 'vitest';
import { DirectionalLight, Vector3 } from 'three';
import { shadowVector } from '../src/core/sun';
import { bearing, fitLight, previewSun } from '../src/view3d/daylight';
it.each([1, 3, 5, 7, 10])(
  'projects a one metre post along the plan shadow in month %i',
  (month) => {
    let noon = 0;
    for (const golden of [false, true]) {
      const sun = previewSun(month, golden),
        light = new DirectionalLight();
      fitLight(light, bearing(sun), 9, 18, 36);
      const ray = light.target.position.clone().sub(light.position);
      const [x, z] = shadowVector(sun)!;
      expect(-ray.x / ray.y).toBeCloseTo(x);
      expect(-ray.z / ray.y).toBeCloseTo(z);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      const crown = new Vector3(13, 12, 22);
      const tip = crown.clone().addScaledVector(ray, -crown.y / ray.y);
      const uv = tip.clone().applyMatrix4(light.shadow.matrix);
      for (const v of uv.toArray()) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
      const top = crown.applyMatrix4(light.shadow.matrix);
      expect(top.x).toBeCloseTo(uv.x);
      expect(top.y).toBeCloseTo(uv.y);
      expect(top.z).toBeLessThan(uv.z);
      const length = Math.hypot(tip.x - 13, tip.z - 22);
      if (golden) {
        expect(light.shadow.camera.top).toBeLessThan(light.shadow.camera.right);
        expect(x).toBeGreaterThan(0);
        expect(sun.elevation).toBeCloseTo(9, 0);
        expect(length / noon).toBeGreaterThan(2);
      } else {
        expect(z).toBeLessThan(0);
        noon = length;
      }
    }
  },
);
