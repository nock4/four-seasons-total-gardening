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

it('keeps the crown over the entry and stops at the garage rake', () => {
  const g = buildHouse({
    footprint: [
      [0, 0],
      [15, 0],
      [15, 8],
      [0, 8],
    ],
    doors: [{ id: 'door', at: [6, 8] }],
    eaveHeight: 2.55,
    windows: [{ at: [3, 8], width: 2, id: 'high', kind: 'clerestory', followRoof: true }],
    roof: {
      style: 'arched',
      rise: 0.5,
      crown: 0.4,
      overhangs: { front: 0.8, left: 1.4, right: 0.3 },
      fasciaDepth: 0.25,
    },
    garage: { kind: 'garage', panels: 4 },
    chimneys: [{ at: [4, 7], pots: 2 }],
    gardenWalls: [
      {
        polygon: [
          [-2, 8],
          [0, 8],
          [0, 7.8],
          [-2, 7.8],
        ],
        height: 1.275,
      },
    ],
  });
  const box = new Box3().setFromObject(g.getObjectByName('fascia')!);
  expect(box.min.x).toBeCloseTo(-1.4);
  expect(box.max.x).toBeCloseTo(15.3);
  expect(box.max.z).toBeCloseTo(8.8);
  expect(box.max.y).toBeCloseTo(3.3);
  expect(g.getObjectByName('carport-floor')).toBeUndefined();
  expect(g.getObjectsByProperty('name', 'flue-pot')).toHaveLength(2);
  expect(new Box3().setFromObject(g.getObjectByName('garden-wall')!).max.y).toBeCloseTo(1.275);
  const pos = (g.getObjectByName('window:high') as import('three').Mesh).geometry.getAttribute(
    'position',
  );
  const heights = new Set(Array.from({ length: pos.count }, (_, i) => pos.getY(i)));
  expect(heights.size).toBe(3);
  const roof = (g.getObjectByName('house-roof') as import('three').Mesh).geometry.getAttribute(
    'position',
  );
  const peaks = Array.from({ length: roof.count }, (_, i) => i).filter(
    (i) => Math.abs(roof.getY(i) - 3.3) < 0.00001,
  );
  expect(peaks.length).toBeGreaterThan(0);
  for (const i of peaks) expect(roof.getX(i)).toBeCloseTo(6);
});
