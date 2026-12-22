import { it, expect } from 'vitest';
import { DirectionalLight } from 'three';
import { shadowVector } from '../src/core/sun';
import { bearing, fitLight, previewSun } from '../src/view3d/daylight';
it.each([1, 3, 5, 7, 10])(
  'projects a one metre post along the plan shadow in month %i',
  (month) => {
    for (const golden of [false, true]) {
      const sun = previewSun(month, golden),
        light = new DirectionalLight();
      fitLight(light, bearing(sun), 9, 18, 36);
      const ray = light.target.position.clone().sub(light.position);
      const [x, z] = shadowVector(sun)!;
      expect(-ray.x / ray.y).toBeCloseTo(x);
      expect(-ray.z / ray.y).toBeCloseTo(z);
      if (golden) {
        expect(x).toBeGreaterThan(0);
        expect(sun.elevation).toBeCloseTo(6, 0);
      } else expect(z).toBeLessThan(0);
    }
  },
);
