import { it, expect } from 'vitest';
import { check, WildlifeEvidence } from '@fstg/schemas';
import { species } from '../index';
const facts = (name: string) => species.find((s) => s.scientificName === name)!.wildlifeEvidence;
it('keeps regional genus facts separate from species records', () => {
  expect(facts('Acer rubrum')).toEqual({
    keystone: expect.objectContaining({
      genus: 'Acer',
      ecoregion: 'Eastern Temperate Forests (8)',
      lepidoptera: { count: 238, scope: 'genus count' },
    }),
  });
  expect(facts('Rudbeckia hirta')).toMatchObject({
    keystone: { specialistBees: true },
    birdFood: { seasons: ['fall', 'winter'] },
    caterpillarHost: { reviewer: 'vivi-auto' },
  });
  expect(facts('Carex pensylvanica')?.caterpillarHost).toBeDefined();
  expect(facts('Carex stricta')).toBeUndefined();
  expect(facts('Cotinus obovatus')).toBeUndefined();
  for (const s of species)
    if (s.wildlifeEvidence) {
      expect(s.nativity.regionNative).toBe(true);
      const k = s.wildlifeEvidence.keystone;
      if (k) expect(k.genus).toBe(s.scientificName.split(' ')[0]);
    }
});
it('rejects missing provenance, unscoped counts and invented seasons', () => {
  const k = facts('Acer rubrum')!.keystone!;
  for (const invalid of [
    {},
    { keystone: { ...k, url: '' } },
    { keystone: { ...k, checked: 'yesterday' } },
    { keystone: { ...k, lepidoptera: { count: 238 } } },
    { birdFood: { ...facts('Ilex verticillata')!.birdFood, seasons: ['spring'] } },
  ])
    expect(check(WildlifeEvidence, invalid).length).toBeGreaterThan(0);
});
