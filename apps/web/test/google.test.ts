import { it, expect, vi } from 'vitest';
import { googleSession, googleBackdrop, type Maps } from '../src/core/geo/google';
import { newProject } from '../src/core/projectFile';
import {
  projectForExport,
  projectForDevice,
  parseGeocode,
  geocodeUrl,
  michigan,
} from '../src/core/aerial';
const typo = '100 N Capitll Ave, Lansing';
it('does not treat a street or a different house as a match', () => {
  const row = { lat: '42.73', lon: '-84.55', display_name: 'Capitol Ave' };
  const address = {
    house_number: '100',
    road: 'N Capitol Ave',
    city: 'Lansing',
    state: 'MI',
    postcode: '48933',
  };
  expect(
    parseGeocode(
      [row, { ...row, address: { ...address, house_number: '1000' } }, { ...row, address }],
      typo,
    ),
  ).toEqual([
    {
      lat: 42.73,
      lon: -84.55,
      locality: { municipality: 'Lansing' },
      label: '100 N Capitol Ave, Lansing, MI, 48933',
    },
  ]);
  expect(new URL(geocodeUrl(typo)).searchParams.get('viewbox')).toBe('-90.42,48.31,-82.12,41.69');
});
it('one token until selection, one Essentials call and no persisted Google result text or coordinates', async () => {
  const fetchFields = vi.fn();
  const origin = { lat: 42.7336057, lng: -84.5554583 };
  const fetchAutocompleteSuggestions = vi.fn(async (_request: Record<string, unknown>) => ({
    suggestions: ['Capitol Ave', '101 N Capitol Ave', '100 N Capitol Ave, Lansing, MI'].map(
      (text) => ({
        placePrediction: {
          text,
          placeId: 'capitol-id',
          toPlace: () => ({ fetchFields, location: { toJSON: () => origin } }),
        },
      }),
    ),
  }));
  const load = async () =>
    ({
      importLibrary: async () => ({
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: { fetchAutocompleteSuggestions },
      }),
    }) as unknown as Maps;
  const search = googleSession(load);
  await search('100 N');
  const list = await search(typo);
  expect(list).toHaveLength(1);
  expect(fetchFields).not.toHaveBeenCalled();
  const first = fetchAutocompleteSuggestions.mock.calls[0]![0];
  expect(first).toMatchObject({ includedRegionCodes: ['us'], locationBias: michigan });
  expect(fetchAutocompleteSuggestions.mock.calls[1]![0].sessionToken).toBe(first.sessionToken);
  const spot = await list[0]!.pick();
  expect(spot.origin).toEqual(origin);
  expect(fetchFields).toHaveBeenCalledExactlyOnceWith({
    fields: ['location', 'viewport', 'addressComponents'],
  });
  await search(typo);
  expect(fetchAutocompleteSuggestions.mock.calls[2]![0].sessionToken).not.toBe(first.sessionToken);
  const p = newProject();
  p.site.backdrop = googleBackdrop(p.id, [30, 30], spot.placeId, [1, 2]);
  const saved = projectForDevice(p);
  expect(saved.site.backdrop?.google).toEqual({ placeId: 'capitol-id', correction: [1, 2] });
  expect(JSON.stringify(saved)).not.toMatch(/Lansing|42\.7336057|84\.5554583/);
  expect(projectForExport(saved, { image: 'unused' }).site.backdrop).toBeUndefined();
});
