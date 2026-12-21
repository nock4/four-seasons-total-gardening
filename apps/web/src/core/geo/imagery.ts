import { groundPerMercator, imageRequest, naipUrl, type ImageRequest } from '../aerial';
export const COUNTY = 'Oakland County, MI · 2023';
export const STATE = 'Michigan DTMB · MiSAIL (view only)';
const countyUrl =
  'https://gisservices.oakgov.com/arcgis/rest/services/ImageServices/EnterpriseOrthoTC2023ImageService/ImageServer/exportImage';
const stateUrl =
  'https://imagery.michigan.gov/server/rest/services/Michigan_imagery_public/MapServer/tile/19';
// Census county 26125, simplified boundary (longitude, latitude).
const border = [
  [-83.316825, 42.442033],
  [-83.433672, 42.438942],
  [-83.551907, 42.435166],
  [-83.664808, 42.431179],
  [-83.682727, 42.695582],
  [-83.686493, 42.783263],
  [-83.689384, 42.871263],
  [-83.453364, 42.880432],
  [-83.102891, 42.888647],
  [-83.099432, 42.80055],
  [-83.088776, 42.563843],
  [-83.088157, 42.549379],
  [-83.086882, 42.534792],
  [-83.083393, 42.447153],
  [-83.287959, 42.44268],
] as const;
export function regionalSources(lat: number, lon: number) {
  if (lat < 41.69 || lat > 48.31 || lon < -90.42 || lon > -82.12) return [];
  let inside = false;
  border.forEach(([x, y], i) => {
    const [u, v] = border[(i + 1) % border.length]!;
    if (y > lat !== v > lat && lon < x + ((u - x) * (lat - y)) / (v - y)) inside = !inside;
  });
  return inside ? [COUNTY, STATE] : [STATE];
}
export function countyRequest(lat: number, lon: number, side: number) {
  const req = imageRequest(lat, lon, side, 0.25 * 0.3048, 2048);
  const url = new URL(countyUrl);
  url.search = new URL(naipUrl(req)).search;
  url.searchParams.set('bandIds', '0,1,2');
  return { url: url.href, req };
}
// Use the published cache grid, not rounded slippy-map constants. Keep fractional
// origin through assembly so tile edges are never independently rounded.
export function stateGrid(lat: number, lon: number, side: number) {
  const pitch = 0.298582141647617,
    origin = 20037508.342787;
  const req = imageRequest(lat, lon, side, pitch * groundPerMercator(lat));
  const [west, south, east, north] = req.bbox;
  const left = (west + origin) / pitch,
    top = (origin - north) / pitch;
  const tiles = [];
  for (let row = Math.floor(top / 256); row * 256 < (origin - south) / pitch; row++) {
    for (let col = Math.floor(left / 256); col * 256 < (east + origin) / pitch; col++) {
      tiles.push({ url: `${stateUrl}/${row}/${col}`, x: col * 256, y: row * 256 });
    }
  }
  return { req, tiles, left, top, span: (east - west) / pitch };
}
export function actualSize(req: ImageRequest, width: number) {
  return { ...req, px: width, mPerPx: req.sideM / width };
}
