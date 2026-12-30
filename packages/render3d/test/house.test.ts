import { it, expect } from 'vitest';
import { Box3 } from 'three';
import { buildHouse } from '../src/scene';
it('builds overhung roofs with the specified slope and eave', () => {
  for (const style of ['hip', 'gable', 'low-slope', 'shed', 'flat'] as const) {
    const h = buildHouse({
      footprint: [
        [0, 0],
        [10, 0],
        [10, 6],
        [0, 6],
      ],
      roof: { style, pitch: 30, overhang: 1 },
      eaveHeight: 3,
      doors: [],
      windows: [],
    });
    const box = new Box3().setFromObject(h.getObjectByName('house-roof')!);
    expect(box.min.x).toBeCloseTo(-1);
    expect(box.max.y).toBeCloseTo(
      3.17 + (style === 'flat' ? 0 : style === 'shed' ? 8 : 4) / Math.sqrt(3),
    );
    expect(h.getObjectByName('fascia')).toBeDefined();
  }
});
