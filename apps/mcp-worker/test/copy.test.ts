import { test, expect } from 'vitest';
import { checkMessage, bloomGap } from '@fstg/engine';
import { safetyLines } from '../../web/src/core/safetyLines';
import { toxicityAnswer } from '../../web/src/core/plants';

test('names only consecutive gaps as ranges', () => {
  const gap = (...missing: number[]) => bloomGap(missing);
  expect(gap(4)).toBe('Nothing blooms in April.');
  expect(gap(4, 5)).toBe('Nothing blooms from April to May.');
  expect(gap(4, 6, 7, 8, 10)).toBe('Nothing blooms in April, from June to August, and in October.');
  expect(checkMessage('warning: a stepping stone is on paving.')).toBe(
    'A stepping stone is on paving.',
  );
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
