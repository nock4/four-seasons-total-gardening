import { it, expect } from 'vitest';
import { check, UserPlant, Command } from '@fstg/schemas';
import { userPlantToSpecies } from '../src/core/userPlants';
export const example: UserPlant = {
  id: 'user:example',
  commonName: 'Example',
  kind: 'shrub',
  height: 2,
  spread: 2,
  light: ['full'],
  water: ['medium'],
  soil: [],
  bloomMonths: [],
  bloomColour: '#8a9a5b',
  researchedBy: 'ai',
  sources: [{ url: 'https://example.org', accessed: '2026-12-31' }],
  citations: { height: [0], spread: [0], light: [0], water: [0], nativity: [0] },
  nativity: { status: 'michigan-native', note: 'Test' },
};
it('keeps research out of verified fields', () => {
  expect(check(UserPlant, example)).toEqual([]);
  const s = userPlantToSpecies(example);
  expect(s.nativity.regionNative).toBe(false);
  expect(s.toxic.toxic).toBeNull();
});
it('checks references, dates, links and safety in commands', () => {
  for (const patch of [
    { citations: {} },
    { sources: Array(13).fill(example.sources![0]) },
    { sources: [{ url: 'javascript:alert(1)', accessed: '2026-12-31' }] },
    { sources: [{ url: 'https://example.org', accessed: '2026-02-30' }] },
    { hazards: [{ text: 'Not toxic', sourceIndex: 0 }] },
    { hazards: [{ text: 'Irritant', sourceIndex: 1 }] },
  ])
    expect(check(Command, { type: 'addUserPlant', plant: { ...example, ...patch } })).not.toEqual(
      [],
    );
});
