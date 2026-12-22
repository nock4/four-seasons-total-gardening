import { it, expect } from 'vitest';
import { contextFromPack } from '@fstg/engine';
import { species, rules, styles, objects } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
import { cities, rulesFor, neighbourCheck, proposal } from '../src/core/neighbour';
const ctx = contextFromPack(species, rules, styles, objects);
it('only lists dated municipal sources', () => {
  expect(rulesFor('Unknown')).toBeUndefined();
  expect(rulesFor('East Lansing')?.height).toMatch(/6 in/);
  expect(new Set(cities.map((c) => c.city)).size).toBe(cities.length);
  for (const r of cities) {
    expect(r.height.startsWith('City guidance says')).toBe(r.sourceType === 'guidance');
    expect(new URL(r.url).protocol).toBe('https:');
    if (r.additional) expect(new URL(r.additional).protocol).toBe('https:');
    expect(r.checked).toMatch(/^2026-12-(19|21)$/);
    expect(['guidance', 'code', 'city + minutes', 'city + news', 'minutes']).toContain(
      r.sourceType,
    );
    expect(r.exemption).toBeTruthy();
  }
});
it.each([
  ['Dearborn', '6 in'],
  ['Ferndale', 'register a planned natural landscape'],
  ['Grand Rapids', '12 in'],
  ['Lansing', '8 in'],
  ['Marquette', 'Check with your city'],
  ['Traverse City', 'no mowing'],
  ['Troy', 'October 31'],
])('returns dated city guidance and a disclaimer for %s', (name, phrase) => {
  const city = rulesFor(name);
  const { localRules } = neighbourCheck(demo as unknown as Project, ctx, {
    city,
    key: '',
    limit: 0,
  });
  expect(localRules).toMatchObject({
    city: name,
    sourceType: name === 'Marquette' ? 'code' : 'guidance',
    checked: '2026-12-21',
    height: expect.stringContaining(phrase),
    advice: expect.stringMatching(/not legal advice/i),
  });
});
it('detects placed cues and flags tall edge plants only with a limit', () => {
  const p = structuredClone(demo) as unknown as Project;
  p.objects = [];
  const before = neighbourCheck(p, ctx);
  expect(before.cues.find((c) => c.name === 'Garden sign')?.seen).toBe(false);
  expect(before.rows.some((r) => r.over)).toBe(false);
  const cmd = proposal(p, ctx, 0, 'sign')[0];
  if (cmd?.type === 'placeObject') p.objects.push(cmd.object);
  const after = neighbourCheck(p, ctx, { limit: 1, key: '', city: undefined });
  expect(after.cues.find((c) => c.name === 'Garden sign')?.seen).toBe(true);
  expect(after.rows.some((r) => r.over)).toBe(true);
});

import { buildDemo } from '../src/core/demo';
import { executeAll } from '@fstg/engine';
it('previews a native edge in the demo', () => {
  const p = buildDemo(ctx);
  const cmds = proposal(p, ctx, 0, 'border');
  expect(cmds.length).toBeGreaterThan(0);
  const r = executeAll(p, cmds, ctx);
  expect(r.error).toBeUndefined();
  expect(r.ok).toBe(true);
});
