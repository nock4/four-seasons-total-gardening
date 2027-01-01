import { expect, it } from 'vitest';
import { cultivated } from '@fstg/region-us-mi-se';
import { cropHazards } from '../src/app/Cultivated';

it('puts sourced exposure advice before spread and seed handling', () => {
  for (const [id, pattern] of Object.entries({
    'pastinaca-sativa': /burns in sunlight.*gloves/,
    'digitalis-purpurea': /Highly toxic.*fatal/,
    'lilium-lancifolium': /cats.*pollen.*kidney/,
    'lilium-regale': /cats.*pollen.*kidney/,
    'iris-pseudacorus': /irritate skin/,
    'cotinus-coggygria': /Sap.*dermatitis/,
    'iris-sibirica': /cats and dogs/,
    'nasturtium-officinale': /cats and dogs/,
  })) {
    const first = cropHazards(cultivated.find((c) => c.id === id)!)[0]!;
    expect(first.text, id).toMatch(pattern);
    expect(first.date).toBe('2026-12-31');
    expect(first.urls[0]).toMatch(/^https:/);
  }
});
it('distinguishes escapes and seed-lot limits from Michigan planting bans', () => {
  for (const c of cultivated) {
    expect(JSON.stringify(c.cautions)).not.toContain('outside Michigan');
    const i = c.invasiveStatus;
    if (i.warning) {
      expect(i.checked).toBe('2026-12-31');
      expect(c.cautions.some((a) => a.kind === 'spread' && a.text === i.warning)).toBe(true);
    }
    if (i.midwestFlags.some((a) => a.law.MI === 'Rn'))
      expect(i.warning).toMatch(/seed lots.*not a planting ban/);
    if (['actinidia-arguta', 'iris-pseudacorus', 'morus-alba'].includes(c.id))
      expect(i.warningSources?.[0]).toMatch(/misin.msu.edu\/facts\/\d+/);
  }
});
