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

import { suggestion } from '../src/core/userPlants';
import { parseReply, previewCommands } from '../src/core/ai';
import { contextFromPack } from '@fstg/engine';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
it('only exports public plant fields and falls back for long URLs', () => {
  const p = {
    ...example,
    nativity: { ...example.nativity!, note: 'private' },
    hazards: [{ text: 'private', sourceIndex: 0 }],
    sources: [{ ...example.sources![0], title: 'private', publisher: 'private' }],
    site: 'private',
    address: 'private',
    project: 'private',
    notes: 'private',
    photo: 'private',
    aerial: 'private',
  };
  const s = suggestion(p);
  expect(JSON.parse(new URL(s.url).searchParams.get('record')!)).toMatchObject({
    commonName: example.commonName,
  });
  expect(s.json).not.toContain('private');
  expect(JSON.parse(s.json).hazards).toEqual([{ text: 'Safety warning', sourceIndex: 0 }]);
  expect(check(UserPlant, JSON.parse(s.json))).toEqual([]);
  expect(
    suggestion({
      ...p,
      sources: Array(12).fill({
        ...example.sources![0],
        url: 'https://example.org/' + 'x'.repeat(200),
      }),
    }).copy,
  ).toBe(true);
});
it('resolves a new user id in order without modifying the demo', () => {
  const ctx = contextFromPack(species, rules, styles, objects);
  const project = demo as unknown as Project;
  const proposal = {
    note: 'Check clearance at maturity.',
    commands: [
      {
        type: 'addUserPlant',
        plant: {
          id: 'user:smoketree',
          commonName: 'Common smoketree',
          scientificName: 'Cotinus coggygria',
          kind: 'shrub',
          height: 3.65,
          spread: 3.65,
          light: ['full'],
          water: ['medium'],
          soil: [],
          bloomMonths: [],
          bloomColour: '#8a9a5b',
          researchedBy: 'ai',
          sources: [
            {
              url: 'https://plants.ces.ncsu.edu/plants/cotinus-coggygria/',
              publisher: 'NC State Extension',
              accessed: '2026-12-31',
            },
          ],
          citations: { height: [0], spread: [0], light: [0], water: [0], nativity: [0] },
          nativity: { status: 'not-native', note: 'Southern Europe to China.' },
        },
      },
      { type: 'placePlant', id: 'smoke-1', speciesId: 'user:smoketree', at: [12, 12] },
    ],
  };
  const parsed = parseReply(JSON.stringify(proposal), project, {
    ctx,
    species,
    styles,
    objectTypes: objects,
  });
  expect(parsed.errors).toEqual([]);
  expect(previewCommands(project, parsed.commands, ctx)?.project.userPlants).toHaveLength(1);
  expect(project.userPlants ?? []).toHaveLength(0);
});

import { keepResearch } from '../src/core/userPlants';
it('retains untouched evidence and rejects self-declared manual edits from AI', () => {
  const changed = keepResearch(example, { ...example, light: ['shade'] });
  expect(changed.edited).toEqual(['light']);
  expect(changed.citations?.light).toBeUndefined();
  expect(changed.citations?.height).toEqual([0]);
  expect(changed.nativity).toEqual(example.nativity);
  expect(check(UserPlant, changed)).toEqual([]);
  const parsed = parseReply(
    JSON.stringify({ note: 'test', commands: [{ type: 'addUserPlant', plant: changed }] }),
    demo as unknown as Project,
    {
      ctx: contextFromPack(species, rules, styles, objects),
      species,
      styles,
      objectTypes: objects,
    },
  );
  expect(parsed.ok).toBe(false);
});
