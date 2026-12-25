import { expect, it } from 'vitest';
import { parseYard, yardCommands } from '../src/core/yard';
import { yardBrief } from '../src/core/ai';
const confidence = 'low';
const yard = {
  lot: {
    polygon: [
      [0, 0],
      [18, 0],
      [18, 25],
      [0, 25],
    ],
    confidence,
  },
  scale: { reference: 'door', metres: 2, confidence },
  house: {
    polygon: [
      [3, 3],
      [9, 3],
      [9, 10],
      [3, 10],
    ],
    doors: [{ at: [5, 3], confidence }],
    confidence,
  },
  hardscape: [],
  trees: [],
  marks: [{ kind: 'shade', at: [12, 12], diameter: 2, confidence }],
  fences: [],
};
it('keeps observations out of growing conditions', () => {
  const cmds = yardCommands(parseYard('```json\n' + JSON.stringify(yard) + '\n```'));
  expect(cmds.every((c) => c.type === 'setSiteFact' && c.fact !== 'sun')).toBe(true);
  expect(yardBrief('x'.repeat(100))).not.toContain('x'.repeat(81));
});
it('rejects malformed or implausible replies', () => {
  expect(() => parseYard('{')).toThrow();
  for (const [change, error] of [
    [{ photo: 'url' }, /valid/],
    [
      {
        lot: {
          ...yard.lot,
          polygon: [
            [0, 0],
            [2, 0],
            [2, 5],
          ],
        },
      },
      /Lot/,
    ],
    [{ house: { ...yard.house, doors: [{ at: [4, 4], confidence }] } }, /door/],
    [{ hardscape: [{ ...yard.house, doors: undefined, kind: 'walk' }] }, /overlaps/],
    [
      {
        house: {
          ...yard.house,
          polygon: [
            [0, 0],
            [30, 0],
            [30, 4],
          ],
        },
      },
      /inside/,
    ],
  ] as const)
    expect(() => parseYard(JSON.stringify({ ...yard, ...change }))).toThrow(error);
});
