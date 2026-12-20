import { expect, it } from 'vitest';
import { defaults, quantities, timeline, shopping, prepBeds } from '../src/core/prep';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
it('rounds bags up, never intermediate volumes', () => {
  for (const depth of [2, 3, 4]) {
    const q = quantities(100, { ...defaults, depth, compost: 1 });
    expect(q.mulch.yards).toBe((100 * depth) / 324);
    expect(q.mulch.bags).toBe(Math.ceil((100 * depth) / 24));
    expect(q.compost.bags).toBe(5);
    expect(q.cardboard).toBe(0);
  }
});
it('adds bed quantities including overlap and editable estimates to shopping', () => {
  const b = prepBeds(demo as unknown as Project)[0]!;
  const items = quantities(100, {
    ...defaults,
    method: 'sheet',
    overlap: 30,
    cardPrice: 1,
    mulchPrice: 54,
  });
  expect(
    shopping([
      { ...b, items },
      { ...b, items },
    ]),
  ).toEqual({ cardboard: 260, mulch: 600 / 324, compost: 0, cost: 360 });
});
it('works back across years, including shaded summer beds', () => {
  for (const method of ['winter', 'sheet'] as const)
    expect(timeline(method, '2027-05-20').start).toBe('2026-10-15');
  expect(timeline('solar', '2027-09-01', 2)).toEqual({
    start: '2027-07-21',
    warning: expect.stringContaining('Poor fit for shade'),
  });
  expect(timeline('solar', '2027-05-15', 8)).toEqual({ start: '2026-07-01', warning: '' });
  expect(timeline('sod', '2028-03-05').start).toBe('2028-02-27');
});
