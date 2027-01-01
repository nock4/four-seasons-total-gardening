import { expect, it } from 'vitest';
import { cardRisk } from '../src/app/cardEvidence';
import { cultivated, species } from '@fstg/region-us-mi-se';
import { cropHazards, harvestTime } from '../src/app/Cultivated';

it('puts sourced exposure advice before spread and seed handling', () => {
  for (const [id, pattern] of Object.entries({
    'pastinaca-sativa': /burns in sunlight.*gloves/,
    'digitalis-purpurea': /Highly toxic.*fatal/,
    'lilium-lancifolium': /cats.*pollen.*kidney/,
    'lilium-regale': /cats.*pollen.*kidney/,
    'iris-pseudacorus': /irritate skin/,
    'cotinus-coggygria': /Sap.*skin rash/,
    'iris-sibirica': /cats and dogs/,
    'nasturtium-officinale': /cats and dogs/,
  })) {
    const first = cropHazards(cultivated.find((c) => c.id === id)!)[0]!;
    expect(first.text, id).toMatch(pattern);
    expect(first.date).toBe('2026-12-31');
    expect(first.urls[0]).toMatch(/^https:/);
  }
});
it('keeps each warning linked and dated, without repeating a reviewed exposure', () => {
  for (const c of cultivated) {
    const rows = cropHazards(c);
    expect(new Set(rows.map((r) => r.text)).size, c.id).toBe(rows.length);
    for (const row of rows) {
      expect(row.date, c.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(row.urls.length, c.id).toBeGreaterThan(0);
      for (const url of row.urls) expect(url, c.id).toMatch(/^https?:\/\//);
      expect(row.text, c.id).not.toMatch(/\b(?:not |non-?)toxic\b/i);
    }
    for (const key of ['hazards.people', 'hazards.pets']) {
      const claim = c.fieldCitations?.[key];
      if (!claim) continue;
      const row = rows.find((r) => r.text === claim.text);
      expect(row?.urls, c.id).toEqual(claim.citations.map((s) => s.url));
      expect(row?.date, c.id).toBe(claim.citations[0]?.accessed);
    }
    if (c.id.startsWith('brassica-') && c.fieldCitations?.['hazards.pets']) {
      const horses = rows.filter((r) => /horses/i.test(r.text));
      expect(horses, c.id).toHaveLength(1);
      expect(horses[0]?.urls).toEqual([`https://plants.ces.ncsu.edu/plants/${c.id}/`]);
    }
    if (['lilium-regale', 'lilium-lancifolium', 'nasturtium-officinale'].includes(c.id))
      expect(
        rows.filter((r) => /cats/i.test(r.text)),
        c.id,
      ).toHaveLength(1);
    if (c.id === 'lilium-regale')
      expect(rows.some((r) => r.detail?.includes('flowers'))).toBe(true);
    if (c.id === 'cotinus-coggygria') expect(rows).toHaveLength(1);
    if (c.id === 'digitalis-purpurea') {
      expect(rows.some((r) => r.text.includes('cats, dogs, and horses'))).toBe(true);
      expect(rows.some((r) => r.text === 'Harmful if eaten')).toBe(false);
    }
  }
});
it('distinguishes escapes and seed-lot limits from Michigan planting bans', () => {
  for (const c of cultivated) {
    expect(JSON.stringify(c.cautions)).not.toContain('outside Michigan');
    const i = c.invasiveStatus;
    if (i.warning) {
      if (i.warningSources?.some((url) => /misin\.msu\.edu\/facts\/\d+/.test(url)))
        expect(i.warningSources).not.toContain('https://misin.msu.edu/facts');
      expect(i.checked).toBe('2026-12-31');
      expect(c.cautions.some((a) => a.kind === 'spread' && a.text === i.warning)).toBe(true);
    }
    if (i.midwestFlags.some((a) => a.law.MI === 'Rn'))
      expect(i.warning).toMatch(/seed lots.*not a planting ban/);
    if (['actinidia-arguta', 'iris-pseudacorus', 'morus-alba'].includes(c.id))
      expect(i.warningSources?.[0]).toMatch(/misin.msu.edu\/facts\/\d+/);
  }
});

it('keeps sources on estimated safety notes and each caution', () => {
  for (const s of species) {
    if (s.toxic.toxic) expect(cardRisk(s).citations?.length, s.id).toBeGreaterThan(0);
    if (s.cautions?.length)
      expect(s.fieldCitations?.cautions?.citations.length, s.id).toBeGreaterThan(0);
  }
});
it('combines list evidence with spread advice without overstating genus matches', () => {
  for (const c of cultivated) {
    const rows = cropHazards(c);
    if (c.midwestFlag) {
      const list = rows.filter((r) => r.text.includes('MIPN') || r.followUp?.text.includes('MIPN'));
      expect(list, c.id).toHaveLength(1);
      expect(
        [...list[0]!.urls, list[0]!.followUp?.url].some((url) => url?.includes('mipn.org')),
        c.id,
      ).toBe(true);
      expect(
        rows.filter((r) => r.spread),
        c.id,
      ).toHaveLength(1);
    }
    if (c.id === 'pastinaca-sativa') {
      expect(rows.filter((r) => /sap/i.test(r.text))).toHaveLength(1);
      expect(rows[0]?.followUp?.url).toContain('dec.ny.gov');
    }
    if (c.id === 'digitalis-purpurea')
      expect(rows.find((r) => r.text.startsWith('Risk to'))?.date).toBe('2026-12-31');
  }
});

it('does not label missing harvest dates as estimates', () => {
  const harvest = (id: string) => harvestTime(cultivated.find((c) => c.id === id)!.harvest!);
  expect(harvest('brassica-juncea')).toBe('not checked yet');
  expect(harvest('solanum-lycopersicum')).toBe('around July–August · about 65–75 days');
  expect(harvest('abelmoschus-esculentus')).toMatch(/^about .* days$/);
});
