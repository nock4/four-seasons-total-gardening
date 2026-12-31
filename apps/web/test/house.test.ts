import { expect, it } from 'vitest';
import { House, houseLook, assertValid, Project } from '@fstg/schemas';
import { sample } from './houses';
import { parseYard, yardCommands } from '../src/core/yard';
it('loads old houses without backfilling fields', () => {
  const old = {
    footprint: [
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    doors: [],
    windows: [],
  };
  const h = assertValid<House>(House, structuredClone(old), 'house');
  expect(h).toEqual(old);
  expect(houseLook(h)).toMatchObject({ style: 'hip', overhang: 0.45 });
});
it('round trips house styles', () => {
  for (const name of ['ranch', 'colonial', 'bungalow', 'mcm-arched', 'mcm-peak']) {
    const p = sample(name);
    expect(assertValid(Project, JSON.parse(JSON.stringify(p)), 'project')).toEqual(p);
  }
});
it('rejects malformed details', () => {
  for (const bad of [
    { roof: { crown: 1.1 } },
    { roof: { overhangs: { front: -1 } } },
    { roof: { rise: 0 } },
    { roof: { rafterSpacing: 0 } },
    { roof: { fasciaDepth: -1 } },
    { garage: { panels: 1.5 } },
    { chimneys: [{ at: [10, 10], pots: 7 }] },
    { gardenWalls: [{ polygon: [], height: -1 }] },
    { windows: [{ id: 'bad', at: [10, 10], panes: 'none' }] },
    { roof: { pitch: -1 } },
    { walls: { material: 'plastic' } },
    { storeys: 4 },
    { trimColour: 'url()' },
    { chimneys: [{}] },
    { doors: [{ id: 'entry', at: [10, 10], fixtures: [{ kind: 'mailbox', offset: 31 }] }] },
    {
      doors: [
        {
          id: 'entry',
          at: [10, 10],
          fixtures: [{ kind: 'number-plate', offset: 1, digits: '123' }],
        },
      ],
    },
    { garage: { doors: 0 } },
  ])
    expect(() => assertValid(House, { ...sample('ranch').site.house, ...bad }, 'house')).toThrow();
});
it('maps confidence-tagged openings from a sketch', () => {
  const p = sample('ranch'),
    confidence = 'high';
  const y = parseYard(
    JSON.stringify({
      lot: { polygon: p.site.lot, confidence },
      house: {
        polygon: p.site.house!.footprint,
        confidence,
        appearanceConfidence: confidence,
        roof: { style: 'peaked', crown: 0.4, rise: 0.5 },
        gardenWalls: sample('mcm-arched').site.house!.gardenWalls,
        windows: [{ at: [8, 18], kind: 'picture', confidence }],
        doors: [{ at: [15, 18], confidence, fixtures: [{ kind: 'lantern', offset: 1 }] }],
      },
      scale: { reference: 'door', metres: 2, confidence },
      hardscape: [],
      marks: [],
      trees: [],
      fences: [],
    }),
  );
  expect(yardCommands(y)[1]).toMatchObject({
    value: {
      roof: { style: 'peaked', crown: 0.4, rise: 0.5 },
      gardenWalls: sample('mcm-arched').site.house!.gardenWalls,
      doors: [{ fixtures: [{ kind: 'lantern', offset: 1 }] }],
      windows: [{ kind: 'picture', id: 'photo-window-0' }],
    },
  });
});
