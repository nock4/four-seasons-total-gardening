import { existsSync } from 'node:fs';
import cultivated from '../../../regions/us-mi-se/cultivated.json';
import seasons from '../../../regions/us-mi-se/photos/seasonal.json';
import seedlings from '../src/core/seedlings.json';
import { validatePhotoCredits } from '../../../tools/data/src/photos/store';
import { loadRights } from '../../../tools/data/src/rights';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { photoCredits, species } from '@fstg/region-us-mi-se';
import { photoAltText, photoCreditText, photoUrl } from '../src/core/card';

const PHOTOS = join(import.meta.dirname, '..', '..', '..', 'regions', 'us-mi-se', 'photos');

it('checks seedling file hashes, size limits and image licences against the pack rules', () => {
  const keys = species.map(
    (s) => `seedling-${s.scientificName.toLowerCase().replaceAll(' ', '-')}`,
  );
  // The original guide includes a coneflower outside this region's current plant list.
  keys.push('seedling-echinacea-purpurea');
  expect(validatePhotoCredits(seedlings, PHOTOS, keys, loadRights())).toEqual([]);
});

it('checks seasonal files, licence, dates, stages and pack membership', () => {
  const ids = [...species, ...cultivated].map((s) => s.id);
  expect(validatePhotoCredits(seasons, PHOTOS, ids, loadRights(), true)).toEqual([]);
  const smoke = seasons.photos['cotinus-coggygria'].find((p) => p.stage === 'fall')!;
  expect(smoke.month).toBe(10);
  const query = new URL(smoke.queryUrl).searchParams;
  expect(query.get('term_id')).toBe('36');
  expect(query.get('term_value_id')).toBe('39');
  for (const p of Object.values(seasons.photos).flat()) {
    expect(p.dataset).toBe('inaturalist-photos');
    expect(new URL(p.queryUrl).searchParams.get('quality_grade')).toBe('research');
    if (p.stage === 'spring') expect([4, 5]).toContain(p.month);
    if (p.stage === 'fall') expect([10, 11, 12, 1, 2, 3]).toContain(p.month);
  }
});

describe('plant card photos', () => {
  it('credit line: "Photo: <author>, <licence short> via <source>"', () => {
    expect(
      photoCreditText({ author: 'Jane Doe', license: 'CC-BY-4.0', source: 'iNaturalist' }),
    ).toBe('Photo: Jane Doe, CC BY 4.0 via iNaturalist');
    expect(photoCreditText({ author: 'J', license: 'CC0-1.0', source: 'iNaturalist' })).toBe(
      'Photo: J, CC0 via iNaturalist',
    );
    expect(
      photoCreditText({ author: 'K', license: 'CC-BY-2.0', source: 'Wikimedia Commons' }),
    ).toBe('Photo: K, CC BY 2.0 via Wikimedia Commons');
    expect(photoCreditText({ author: 'L', license: 'PD', source: 'Wikimedia Commons' })).toBe(
      'Photo: L, public domain via Wikimedia Commons',
    );
  });

  it('alt text is "<common name> (<latin>)" and urls sit next to the app', () => {
    expect(photoAltText({ commonName: 'Wild bergamot', scientificName: 'Monarda fistulosa' })).toBe(
      'Wild bergamot (Monarda fistulosa)',
    );
    expect(photoUrl('wild-bergamot/1.webp')).toBe('./photos/wild-bergamot/1.webp');
  });

  it('every pack photo belongs to a pack species, has a credit and its files exist', () => {
    const ids = new Set(species.map((s) => s.id));
    for (const [id, list] of Object.entries(photoCredits.photos)) {
      expect(ids.has(id), id).toBe(true);
      expect(list[0]!.role).toBe('primary');
      for (const p of list) {
        expect(p.author.trim().length).toBeGreaterThan(0);
        expect(existsSync(join(PHOTOS, p.file)), p.file).toBe(true);
        expect(existsSync(join(PHOTOS, p.thumb)), p.thumb).toBe(true);
      }
    }
  });
});
