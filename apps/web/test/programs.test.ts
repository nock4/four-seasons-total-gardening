import { expect, test } from 'vitest';
import { check, Programs } from '@fstg/schemas';
import data from '../../../regions/us-mi-se/programs.json';
import { listPrograms, matches, published, programArea, notice } from '../src/core/programs';
test('published rows require dated primary evidence and an open window', () => {
  expect(check(Programs, data)).toEqual([]);
  const rows = published('2026-12-26');
  expect(rows).toHaveLength(34);
  expect(new Set(data.programs.map((p) => p.id)).size).toBe(53);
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

test('city lookup separates directory entries from offers and hides past sales', () => {
  for (const [municipality, county, id] of [
    ['Grand Rapids', 'Kent', 'mi-201'],
    ['Lansing', 'Ingham', 'mi-217'],
    ['Kalamazoo', 'Kalamazoo', 'mi-218'],
    ['Traverse City', 'Grand Traverse', 'mi-221'],
    ['Marquette', 'Marquette', 'mi-206'],
  ]) {
    for (const location of [{ municipality }, { county }]) {
      const result = listPrograms({ location });
      expect(result.nurseries).toHaveLength(1);
      expect(result.programs?.some((p) => p.type === 'nursery' || p.status === 'closed')).toBe(
        false,
      );
      if (!['mi-201', 'mi-206'].includes(id!) || new Date().getFullYear() === 2026)
        expect(result.programs?.some((p) => p.id === id)).toBe(true);
    }
  }
  expect(
    matches({ location: { municipality: 'Grand Rapids' } }).some((p) => p.id === 'mi-202'),
  ).toBe(true);
  expect(matches({ location: { county: 'Kent' } }).some((p) => p.id === 'mi-202')).toBe(false);
});

test('one Grand Rapids application and plain language on published cards', () => {
  const kent = matches({ location: { county: 'Kent', municipality: 'Grand Rapids' } });
  expect(kent.filter((p) => p.name === 'Green Your Block').map((p) => p.id)).toEqual(['mi-202']);
  expect(kent.find((p) => p.id === 'mi-202')?.timing).toBe('Ongoing');
  expect(notice).toBe('Check details with the program.');
  for (const row of published().filter((p) => p.type !== 'nursery')) {
    expect([row.timing, row.amount, row.eligibility].join(' ')).not.toMatch(
      /not confirmed|standing/i,
    );
  }
  const map = kent.find((p) => p.id === 'mi-72')!;
  expect(programArea(map)).toBe('National');
  expect(map.amount).toContain('Cost not listed');
});
