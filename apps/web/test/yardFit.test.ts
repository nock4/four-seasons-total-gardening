import { expect, it } from 'vitest';
import { fitYard, prepareYard } from '../src/core/yardFit';
import { yardSize, sizeHint } from '../src/core/yardSize';
it('requires a valid distance, available backdrop or explicit skip', () => {
  for (const raw of ['', ' ', '0', '-3', '9', '201', 'abc', '1e2'])
    expect(yardSize('exact', raw, 'm', 'width', false)).toBeUndefined();
  expect(yardSize('aerial', '', 'm', 'width', false)).toBeUndefined();
  expect(yardSize('aerial', '', 'm', 'width', true)).toEqual({ kind: 'aerial' });
  expect(yardSize('skip', '', 'm', 'width', false)).toEqual({ kind: 'skip' });
});
it('scales the whole sketch from the chosen dimension and keeps uncertainty', () => {
  const text = JSON.stringify(yard);
  const pace = yardSize('paces', '26,4', 'ft', 'width', false)!;
  expect(sizeHint(pace)).toContain('19.8 m (paces, ±15%)');
  expect(yardSize('cars', '4', 'ft', 'width', false)).toMatchObject({
    metres: 18,
    uncertainty: 25,
  });
  expect(yardSize('exact', '60', 'ft', 'width', false)).toMatchObject({
    metres: 18.288,
    uncertainty: 5,
  });
  expect(prepareYard(text, yardSize('about', '30', 'm', 'depth', false)).lot.polygon[2]).toEqual([
    15, 30,
  ]);
  const houses = yardSize('houses', '1.8', 'm', 'width', false);
  expect(prepareYard(text, houses).lot.polygon[2]).toEqual([18, 36]);
  expect(() => prepareYard(JSON.stringify({ ...yard, house: undefined }), houses)).toThrow(
    /house/i,
  );
});
const confidence = 'low';
const yard = {
  scale: { reference: 'door', metres: 2, confidence },
  lot: {
    polygon: [
      [0, 0],
      [20, 0],
      [20, 40],
      [0, 40],
    ],
    confidence,
  },
  house: {
    polygon: [
      [5, 10],
      [15, 10],
      [15, 20],
      [5, 20],
    ],
    doors: [{ at: [10, 20], confidence }],
    confidence,
  },
  trees: [
    { at: [5, 5], crownDiameter: 6, confidence },
    { at: [8, 5], crownDiameter: 2, confidence },
    { at: [15, 4], crownDiameter: 2, confidence },
  ],
  fences: [
    {
      line: [
        [0, 0],
        [20, 0],
      ],
      confidence,
    },
  ],
  marks: [
    { at: [8, 3], kind: 'sun', diameter: 1, confidence },
    { at: [9, 4], kind: 'sun', diameter: 1, confidence: 'high' },
    { at: [9, 4], kind: 'bed', diameter: 1, confidence },
  ],
  hardscape: [
    {
      kind: 'walk',
      polygon: [
        [9, 20.4],
        [10.5, 20.4],
        [10.5, 39.4],
        [9, 39.4],
      ],
      confidence,
    },
    {
      kind: 'drive',
      polygon: [
        [16, 18],
        [19, 18],
        [19, 39.5],
        [16, 39.5],
      ],
      confidence,
    },
  ],
};
const text = JSON.stringify(yard);
it('merges overlapping crowns and nearby marks of the same kind only, preferring better evidence', () => {
  const y = prepareYard(text);
  expect(y.trees.map((t) => t.at)).toEqual([
    [5, 5],
    [15, 4],
  ]);
  expect(y.marks).toEqual(yard.marks.slice(1));
});
it('scales every layer before snapping and leaves scale evidence alone', () => {
  const y = prepareYard(text, 30);
  expect(y.lot.polygon[2]).toEqual([30, 60]);
  expect(y.house?.doors[0]?.at).toEqual([15, 30]);
  expect(y.trees[0]?.crownDiameter).toBe(9);
  expect(y.marks[0]?.diameter).toBe(1.5);
  expect(y.fences[0]?.line[1]).toEqual([30, 0]);
  expect(y.hardscape[1]?.polygon[2]).toEqual([28.5, 59.25]);
  expect(y.scale).toEqual(yard.scale);
  expect(() => prepareYard(text, 5)).toThrow(/Lot/);
});
it('extends caps to the lot and centres a walk on the door', () => {
  const y = prepareYard(text);
  expect(y.hardscape[0]?.polygon).toEqual([
    [9.25, 20],
    [10.75, 20],
    [10.5, 40],
    [9, 40],
  ]);
  expect(y.hardscape[1]?.polygon.slice(2)).toEqual([
    [19, 40],
    [16, 40],
  ]);
});
it('registers to a rotated tracing without changing the original', () => {
  const y = prepareYard(text);
  const fitted = fitYard(y, [
    [0, 0],
    [16, 12],
    [-8, 44],
    [-24, 32],
  ]);
  expect(fitted.lot.polygon[2]![0]).toBeCloseTo(-8);
  expect(fitted.lot.polygon[2]![1]).toBeCloseTo(44);
  expect(y.lot.polygon).toEqual(yard.lot.polygon);
});
