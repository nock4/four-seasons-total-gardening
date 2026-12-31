import { it, expect } from 'vitest';
import { Box3, Color, Matrix4, type InstancedMesh } from 'three';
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

it.each(['arched', 'peaked'] as const)(
  'keeps the %s crown over the entry and stops at the garage rake',
  (style) => {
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
        style,
        rafterSpacing: 0.85,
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
    if (style === 'peaked') {
      const base = new Box3().setFromObject(g.getObjectByName('garden-plinth')!);
      expect(base.min.y).toBeCloseTo(0);
      expect(base.max.y).toBeCloseTo(0.32);
      expect(new Box3().setFromObject(g.getObjectByName('garden-wall')!).min.y).toBeCloseTo(
        base.max.y,
      );
      const edge = (g.getObjectByName('fascia') as import('three').Mesh).geometry.getAttribute(
        'position',
      );
      expect(edge.count).toBe(6 * 6);
      const trim = g.getObjectByName('estimated-trim') as InstancedMesh;
      const matrix = new Matrix4();
      for (let i = 0; i < trim.count; i++) {
        trim.getMatrixAt(i, matrix);
        // No projecting tails below the left rake.
        expect(matrix.elements[12]).toBeGreaterThanOrEqual(-0.05);
      }
      const soffit = (g.getObjectByName('soffit') as import('three').Mesh).geometry.getAttribute(
        'position',
      );
      for (let i = 0; i < soffit.count; i++)
        expect(soffit.getY(i)).toBeCloseTo(3.05 - (0.5 * Math.abs(soffit.getX(i) - 6)) / 9.3, 5);
      for (let i = 0; i < roof.count; i++)
        expect(roof.getY(i)).toBeCloseTo(3.3 - (0.5 * Math.abs(roof.getX(i) - 6)) / 9.3, 5);
    }
  },
);

it.each(['top', 'base'] as const)(
  'seats pots on the body-coloured crown above a %s band',
  (bandPosition) => {
    const g = buildHouse({
      footprint: [
        [0, 0],
        [15, 0],
        [15, 8],
        [0, 8],
      ],
      doors: [],
      windows: [],
      eaveHeight: 3,
      roof: { style: 'flat' },
      chimneys: [
        {
          at: [5, 7],
          colour: '#fffdf8',
          height: 1.5,
          width: 1.4,
          pots: 2,
          bandColour: '#111111',
          bandPosition,
        },
      ],
    });
    const trim = g.getObjectByName('estimated-trim') as InstancedMesh;
    const profiles = Array.from({ length: trim.count }, (_, i) => {
      const m = new Matrix4(),
        color = new Color();
      trim.getMatrixAt(i, m);
      trim.getColorAt(i, color);
      return {
        color: color.getHexString(),
        box: new Box3()
          .setFromBufferAttribute(
            trim.geometry.attributes.position as import('three').BufferAttribute,
          )
          .applyMatrix4(m),
      };
    });
    const band = profiles.find((p) => p.color === '111111')!.box;
    const cap = profiles.find((p) => p.box.max.y > 4.55)!;
    expect(cap.color).toBe('fffdf8');
    expect(band.max.y - band.min.y).toBeCloseTo(0.2);
    if (bandPosition === 'top') expect(cap.box.max.y - band.max.y).toBeCloseTo(0.15);
    else expect(band.min.y).toBeCloseTo(3.17);
    const pots = g.getObjectsByProperty('name', 'flue-pot').map((p) => new Box3().setFromObject(p));
    expect(pots).toHaveLength(2);
    for (const pot of pots) {
      expect(pot.min.y).toBeCloseTo(cap.box.max.y);
      expect(pot.max.y - pot.min.y).toBeCloseTo(0.42);
      expect(pot.max.x - pot.min.x).toBeCloseTo(0.3);
    }
    expect(Math.abs(pots[0]!.min.x - pots[1]!.min.x)).toBeCloseTo(0.7);
  },
);

it('breaks the clerestory head at an off-centre ridge', () => {
  const g = buildHouse({
    footprint: [
      [0, 0],
      [15, 0],
      [15, 8],
      [0, 8],
    ],
    doors: [{ id: 'entry', at: [6, 8] }],
    eaveHeight: 2.55,
    roof: { style: 'peaked', crown: 0.4, rise: 0.5, rafterSpacing: 0.85 },
    windows: [{ id: 'high', kind: 'clerestory', at: [5.8, 8], width: 1.4, followRoof: true }],
  });
  const glass = g.getObjectByName('window:high')!;
  const box = new Box3().setFromObject(glass);
  expect(box.max.y).toBeCloseTo(3.05 - 0.13 - 0.14 - 0.05, 5);
});

it('spaces flues across the street elevation even by the side wall', () => {
  const g = buildHouse({
    footprint: [
      [0, 0],
      [15, 0],
      [15, 8],
      [0, 8],
    ],
    doors: [{ id: 'front', at: [6, 8] }],
    windows: [],
    chimneys: [{ at: [1, 4], width: 1.8, pots: 2 }],
  });
  const pots = g.getObjectsByProperty('name', 'flue-pot');
  expect(pots.map((p) => p.position.z)).toEqual([4, 4]);
  expect(pots[1]!.position.x - pots[0]!.position.x).toBeCloseTo(0.675);
});

it.each([true, false])(
  'mounts a mailbox on the wall to the visitor’s right (reverse %s)',
  (reverse) => {
    const footprint: [number, number][] = [
      [0, 0],
      [12, 0],
      [12, 8],
      [0, 8],
    ];
    const g = buildHouse({
      footprint: reverse ? footprint.reverse() : footprint,
      doors: [
        { id: 'entry', at: [5, 8], fixtures: [{ kind: 'mailbox', offset: 1, colour: '#123456' }] },
      ],
      windows: [],
    });
    const trim = g.getObjectByName('estimated-trim') as InstancedMesh;
    const m = new Matrix4(),
      color = new Color();
    for (let i = 0; i < trim.count; i++) {
      trim.getColorAt(i, color);
      if (color.getHexString() !== '123456') continue;
      trim.getMatrixAt(i, m);
      expect(m.elements[12]).toBeCloseTo(6);
      expect(m.elements[14] - Math.abs(m.elements[10]) / 2).toBeCloseTo(8);
      return;
    }
    throw Error('No mailbox');
  },
);
