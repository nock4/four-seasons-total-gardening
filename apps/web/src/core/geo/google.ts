import type { Backdrop, Vec2 } from '@fstg/schemas';
import { matchesNumber, michigan, imageKeyFor, makeBackdrop } from '../aerial';

declare const __GOOGLE_MAPS_KEY__: string;
export const mapsKey = typeof __GOOGLE_MAPS_KEY__ === 'string' ? __GOOGLE_MAPS_KEY__ : '';
export type Position = { lat: number; lng: number };
type Bounds = { north: number; south: number; east: number; west: number };
interface Details {
  addressComponents?: { types: string[]; longText: string }[];
  viewport?: { toJSON(): Bounds } | null;
  location?: { toJSON(): Position };
  fetchFields(options: { fields: string[] }): Promise<unknown>;
}
interface Prediction {
  placeId: string;
  text: { toString(): string };
  toPlace(): Details;
}
interface Places {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(
      options: Record<string, unknown>,
    ): Promise<{ suggestions: { placePrediction?: Prediction }[] }>;
  };
  Place: new (options: { id: string }) => Details;
}
interface Listener {
  remove(): void;
}
interface LiveMap {
  fitBounds(bounds: Bounds, padding: number): void;
  getZoom(): number | undefined;
  setZoom(zoom: number): void;
  addListener(event: string, handler: (e: { latLng?: { toJSON(): Position } }) => void): Listener;
}
interface Marker {
  gmpDraggable: boolean;
  map: LiveMap | null;
  position: Position | { toJSON(): Position };
  addListener(event: string, handler: () => void): Listener;
}
export interface Maps {
  importLibrary(name: 'places'): Promise<Places>;
  importLibrary(name: 'maps'): Promise<{
    Polygon: new (options: Record<string, unknown>) => {
      setMap(map: null): void;
      setPaths(paths: Position[]): void;
    };
    Map: new (host: HTMLElement, options: Record<string, unknown>) => LiveMap;
  }>;
  importLibrary(
    name: 'marker',
  ): Promise<{ AdvancedMarkerElement: new (options: Record<string, unknown>) => Marker }>;
}
let loading: Promise<Maps> | undefined;
export function loadMaps(): Promise<Maps> {
  if (!mapsKey) return Promise.reject(Error('Maps disabled'));
  if (!loading)
    loading = new Promise<Maps>((resolve, reject) => {
      const w = window as Window & { google?: { maps?: Maps }; fstgMapsReady?: () => void };
      const script = document.createElement('script');
      const fail = () => {
        clearTimeout(timer);
        delete w.fstgMapsReady;
        loading = undefined;
        script.remove();
        reject(Error('Maps unavailable'));
      };
      const timer = setTimeout(fail, 15000);
      w.fstgMapsReady = () => {
        if (!w.google?.maps) return fail();
        clearTimeout(timer);
        delete w.fstgMapsReady;
        resolve(w.google.maps);
      };
      script.onerror = fail;
      script.async = true;
      script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: mapsKey, loading: 'async', callback: 'fstgMapsReady', v: 'weekly' })}`;
      document.head.append(script);
    });
  return loading;
}
export interface Choice {
  label: string;
  pick: () => Promise<GoogleSpot>;
}
export interface GoogleSpot {
  locality?: { county?: string; municipality?: string };
  placeId: string;
  origin: Position;
  viewport?: Bounds;
}
async function locate(placeId: string, place: Details): Promise<GoogleSpot> {
  await place.fetchFields({ fields: ['location', 'viewport', 'addressComponents'] });
  if (!place.location) throw Error('No location');
  const part = (type: string) =>
    place.addressComponents?.find((c) => c.types.includes(type))?.longText;
  const locality =
    part('administrative_area_level_1') === 'Michigan'
      ? { county: part('administrative_area_level_2'), municipality: part('locality') }
      : undefined;
  return { locality, placeId, origin: place.location.toJSON(), viewport: place.viewport?.toJSON() };
}
export async function reopen(placeId: string) {
  const { Place } = await (await loadMaps()).importLibrary('places');
  return locate(placeId, new Place({ id: placeId }));
}
/** toPlace carries the session token into the first fetchFields. Never resolve a list eagerly. */
export function googleSession(load = loadMaps) {
  let token: object | undefined;
  return async (input: string): Promise<Choice[]> => {
    const lib = await (await load()).importLibrary('places');
    token ??= new lib.AutocompleteSessionToken();
    const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input,
      sessionToken: token,
      includedRegionCodes: ['us'],
      includedPrimaryTypes: ['street_address', 'premise', 'subpremise'],
      locationBias: michigan,
    });
    return suggestions
      .flatMap(({ placePrediction: p }) => {
        if (!p || !matchesNumber(input, p.text.toString())) return [];
        return [
          {
            label: p.text.toString(),
            pick: () => {
              token = undefined;
              return locate(p.placeId, p.toPlace());
            },
          },
        ];
      })
      .slice(0, 5);
  };
}
/** Local reference, never a blob or an exportable geocode. Correction is a user-drawn vector in metres. */
export function googleBackdrop(
  id: string,
  centre: Vec2,
  placeId: string,
  correction: Vec2,
): Backdrop {
  return {
    ...makeBackdrop({
      kind: 'aerial',
      imageKey: imageKeyFor(id),
      centre,
      widthPx: 60,
      heightPx: 60,
      mPerPx: 1,
      credit: 'Google Maps',
    }),
    locked: true,
    google: { placeId, correction },
  };
}
