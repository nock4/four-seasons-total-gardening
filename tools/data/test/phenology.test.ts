import { expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare, summarize, refresh, refreshMs } from '../src/phenology';
import { PoliteClient } from '../src/http';
import { writeAtomic } from '../src/evidence';

function bins(a: number, b: number) {
  return {
    results: {
      month_of_year: Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [i + 1, i === 5 ? a : i === 6 ? b : 0]),
      ),
    },
  };
}
it('keeps the 10% boundary only at 20 or more and rejects malformed data', () => {
  expect(summarize(bins(17, 2)).months).toEqual([]);
  const sample = { ...summarize(bins(18, 2)), url: '', retrieved: '' };
  expect(sample.months).toEqual([6, 7]);
  expect(summarize(bins(19, 1)).months).toEqual([6]);
  expect(compare([6, 7], sample)).toBe('agree');
  expect(compare([6], sample)).toBe('shifted');
  expect(compare([7], sample)).toBe('disagree');
  expect(() => summarize(bins(20, -1))).toThrow();
  expect(() => summarize({ results: { month_of_year: {} } })).toThrow();
});
it('queries only the sparse phase regionally and skips fresh committed evidence on a cold cache', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'phenology-'));
  try {
    const calls: URL[] = [];
    const now = Date.now();
    const client = new PoliteClient({
      cacheDir: dir,
      minIntervalMs: 0,
      now: () => now,
      fetchImpl: async (url) => {
        const u = new URL(url);
        calls.push(u);
        if (u.pathname.endsWith('/taxa'))
          return Response.json({ results: [{ name: 'Test plant', rank: 'species', id: 123 }] });
        expect(u.pathname).toBe('/v1/observations/histogram');
        expect(Object.fromEntries(u.searchParams)).toMatchObject({
          taxon_id: '123',
          quality_grade: 'research',
          interval: 'month_of_year',
          term_id: '12',
        });
        return Response.json(
          bins(
            u.searchParams.get('term_value_id') === '14' && u.searchParams.get('place_id') === '29'
              ? 4
              : 20,
            0,
          ),
        );
      },
    });
    const s = { id: 'test', scientificName: 'Test plant' };
    const result = await refresh(client, s, dir, now);
    expect(result?.data.fruiting.michigan.months).toEqual([]);
    expect(result?.data.fruiting.greatLakes?.months).toEqual([6]);
    expect(result?.data.flowering.greatLakes).toBeUndefined();
    expect(calls).toHaveLength(4);
    writeAtomic(result!.path, JSON.stringify(result!.data));
    const cold = new PoliteClient({ cacheDir: join(dir, 'cold'), offline: true });
    expect(await refresh(cold, s, dir, now + refreshMs - 1)).toBeNull();
    await expect(refresh(cold, s, dir, now + refreshMs)).rejects.toThrow(/offline/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
