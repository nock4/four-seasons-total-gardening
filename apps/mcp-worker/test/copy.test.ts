import { test, expect } from 'vitest';
import { checkMessage, safetyLines } from '../src/copy';
import { toxicityAnswer } from '../../web/src/core/plants';

test('names only consecutive gaps as ranges', () => {
  const gap = (...missing: number[]) =>
    checkMessage(
      { code: 'W_BLOOM_GAP', message: 'raw' },
      Array.from({ length: 12 }, (_, i) => !missing.includes(i + 1)),
    );
  expect(gap(4)).toBe('Nothing blooms in April.');
  expect(gap(4, 5)).toBe('Nothing blooms from April to May.');
  expect(gap(4, 6, 7, 8, 10)).toBe('Nothing blooms in April, from June to August, and in October.');
  expect(
    checkMessage({ code: 'W_STONE', message: 'warning: a stepping stone is on paving.' }, []),
  ).toBe('A stepping stone is on paving.');
});
test('groups identical cautions only and keeps toxicity details', () => {
  const plant = { common: 'Wild bergamot', toxicity: toxicityAnswer(null), cautions: [] };
  expect(
    safetyLines([
      plant,
      { ...plant, common: 'Sky-blue aster' },
      {
        common: 'Example',
        toxicity: toxicityAnswer(true) + ' (seeds)',
        cautions: [{ text: 'Wear gloves.' }],
      },
    ]),
  ).toEqual([
    'Wild bergamot and Sky-blue aster: not checked for toxicity yet. Check before planting near pets or children.',
    'Example: toxic (seeds). Keep away from pets and children. Wear gloves.',
  ]);
});
