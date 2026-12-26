import { expect, test } from 'vitest';
import { check, Programs } from '@fstg/schemas';
import data from '../../../regions/us-mi-se/programs.json';
import { listPrograms, matches, published } from '../src/core/programs';
test('published rows require dated primary evidence and an open window', () => {
  expect(check(Programs, data)).toEqual([]);
  const rows = published('2026-12-26');
  expect(rows).toHaveLength(22);
  expect(new Set(data.programs.map((p) => p.id)).size).toBe(38);
  const row = rows[0];
  for (const invalid of [{ sources: [] }, { checked: '' }, { url: 'javascript:void(0)' }])
    expect(check(Programs, { ...data, programs: [{ ...row, ...invalid }] }).length).toBeGreaterThan(
      0,
    );
  expect(
    published('2026-12-26', [
      { ...row, sources: [] },
      { ...row, through: '2026-01-01' },
      { ...row, status: 'closed' },
      { ...row, status: 'unclear' },
    ]),
  ).toEqual([]);
});
test('county does not imply city or utility account', () => {
  expect(matches({}).every((p) => p.area === 'Michigan')).toBe(true);
  const location = { county: 'Washtenaw County' };
  const county = matches({ location, features: ['rain'] });
  expect(county[0].id).toBe('mi-45');
  expect(county.some((p) => p.id === 'mi-3')).toBe(false);
  expect(
    matches({ location: { ...location, municipality: 'Ann Arbor' } }).find((p) => p.id === 'mi-3')
      ?.sources,
  ).toHaveLength(3);
  expect(matches({ location: { municipality: 'Detroit' } })[0].window).toBe('automatic');
  expect(matches({ location: { county: 'Oakland' } }).some((p) => p.id === 'mi-5')).toBe(false);
  expect(matches({ features: ['milkweed'] })[0].id).toBe('mi-12');
  expect(listPrograms({ location: { address: 'private' } })).toHaveProperty('error');
});
