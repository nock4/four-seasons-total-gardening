import { expect, it, vi } from 'vitest';
import { contextFromPack } from '@fstg/engine';
import { objects, rules, species, starters, styles } from '@fstg/region-us-mi-se';
import { buildYard, QUALITY } from '@fstg/render3d';
import * as detail from '../../../packages/render3d/src/plantDetail';
import { buildDemo } from '../src/core/demo';
import { showcase } from '../src/core/showcase';
import { BoxGeometry, Mesh } from 'three';

it('bounds plant triangles sent to the texture baker before instancing', { timeout: 20000 }, () => {
  const ctx = contextFromPack(species, rules, styles, objects, starters);
  const bake = vi.spyOn(detail, 'cutout');
  try {
    // Low, mature, 3c22c84. Count each prototype once, not each instance or
    // just the six triangles drawn after the three projections are baked.
    for (const [yard, baseline] of [
      [buildDemo(ctx), { summer: 46624, september: 44905, fall: 39838, winter: 21771 }],
      [showcase(ctx), { summer: 28907, september: 29658, fall: 24467, winter: 12500 }],
    ] as const) {
      for (const season of ['summer', 'september', 'fall', 'winter'] as const) {
        bake.mockClear();
        buildYard(yard, species, objects, {
          season,
          quality: QUALITY.low,
          createPlant: () => new Mesh(new BoxGeometry()),
        });
        const triangles = bake.mock.calls.reduce(
          (sum, [model]) => sum + model.geometry.getAttribute('position').count / 3,
          0,
        );
        expect(triangles).toBeGreaterThan(0);
        // Node has no canvas. Probe the actual context request, returning null
        // to exercise the no-context fallback without emulating a GPU.
        const getContext = vi.fn(
          (_kind: string, _options?: CanvasRenderingContext2DSettings) => null,
        );
        vi.stubGlobal('document', { createElement: () => ({ getContext }) });
        try {
          detail.cutout(bake.mock.calls[0]![0]);
        } finally {
          vi.unstubAllGlobals();
        }
        expect(getContext).toHaveBeenCalledOnce();
        // Default canvas: 10% headroom. CPU-backed bake: allow 50% (the
        // winter prairie gained 40%, but upload is still much faster).
        const margin = getContext.mock.calls[0]![1]?.willReadFrequently ? 1.5 : 1.1;
        expect(triangles, `${yard.id} ${season}`).toBeLessThanOrEqual(baseline[season] * margin);
      }
    }
  } finally {
    bake.mockRestore();
  }
});
