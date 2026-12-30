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

it('extends a shaded open carport over the drive', () => {
  const h = buildHouse({
    footprint: [
      [0, 0],
      [18, 0],
      [18, 8],
      [0, 8],
    ],
    doors: [{ id: 'front', at: [8, 8] }],
    windows: [],
    garage: { kind: 'carport', end: 'right', width: 4 },
    roof: { style: 'low-slope' },
  });
  const floor = new Box3().setFromObject(h.getObjectByName('carport-floor')!);
  expect(floor.min.z).toBeCloseTo(8);
  expect(floor.max.z).toBeGreaterThan(12);
  expect(h.getObjectByName('carport-shade')).toBeDefined();
  expect(h.getObjectByName('gable-ends')).toBeUndefined();
});
