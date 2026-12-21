import { test, expect } from '@playwright/test';
import { regionalSources, stateGrid, countyRequest, COUNTY, STATE } from '../src/core/geo/imagery';
import { toMercator } from '../src/core/aerial';

test('county boundary, service order and credit', () => {
  expect(regionalSources(42.4893506, -83.1425638)).toEqual([COUNTY, STATE]);
  expect(regionalSources(42.44, -83.09)).toEqual([STATE]);
  expect(regionalSources(42.9692202, -85.671509)).toEqual([STATE]);
  expect(regionalSources(46.54, -87.39)).toEqual([STATE]);
  expect(regionalSources(40, -75)).toEqual([]);
  expect(countyRequest(42.4893506, -83.1425638, 60).req.px).toBe(787);
});
test('cache rows southward, columns eastward, centre preserved across seams', () => {
  const { left, top, tiles, span } = stateGrid(42.9692202, -85.671509, 120);
  const [x, y] = toMercator(42.9692202, -85.671509);
  expect((left + span / 2) * 0.298582141647617 - 20037508.342787).toBeCloseTo(x, 5);
  expect(20037508.342787 - (top + span / 2) * 0.298582141647617).toBeCloseTo(y, 5);
  expect(tiles[1]!.x - tiles[0]!.x).toBe(256);
  expect(tiles.at(-1)!.y + 256).toBeGreaterThanOrEqual(top + span);
  expect(tiles.at(-1)!.x + 256).toBeGreaterThanOrEqual(left + span);
  expect(tiles[0]!.url.endsWith(`/19/${tiles[0]!.y / 256}/${tiles[0]!.x / 256}`)).toBe(true);
});
