import { test, expect } from '@playwright/test';
import { regionalSources, stateGrid, countyRequest, COUNTY, STATE } from '../src/core/geo/imagery';
import { toMercator } from '../src/core/aerial';

test('Photon keyboard choice, county photo, zoom without planting and correction', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(
    (u) => u.hostname !== '127.0.0.1',
    async (route) => {
      const url = new URL(route.request().url());
      requests.push(url.hostname);
      if (url.hostname === 'photon.komoot.io')
        return route.fulfill({
          json: {
            features: [
              {
                properties: {
                  name: 'Royal Oak Public Library',
                  countrycode: 'US',
                  street: 'East 11 Mile Road',
                  housenumber: '222',
                  city: 'Royal Oak',
                  postcode: '48067',
                },
                geometry: { coordinates: [-83.1425638, 42.4893506] },
              },
            ],
          },
        });
      if (url.hostname === 'gisservices.oakgov.com') {
        const n = Number(url.searchParams.get('size')!.split(',')[0]);
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><rect width="100%" height="100%" fill="green"/><rect width="50%" height="50%" fill="white"/></svg>`,
        });
      }
      return route.abort();
    },
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Design my yard/ }).click();
  const input = page.getByRole('combobox');
  const drawings = page.getByTestId('fr-to-drawings');
  const before = await drawings.boundingBox();
  await input.fill('Royal Oak Public Library');
  await expect(page.getByRole('option')).toContainText('Royal Oak, 48067');
  await expect(page.getByRole('option').locator('strong')).toHaveText('Royal Oak Public Library');
  expect((await drawings.boundingBox())?.y).toBe(before?.y);
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'fr-address-0');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Use this spot' }).click();
  const map = page.getByTestId('fr-map');
  await expect(map).toBeVisible();
  await expect(map).toHaveAttribute('viewBox', '0 0 60 60');
  await expect(map.getByTestId('address-pin')).toBeVisible();
  await expect(page.getByTestId('fr-next')).toBeDisabled();
  await expect(page.getByTestId('fr-next')).toHaveCSS('opacity', '1');
  expect(requests).toEqual(['photon.komoot.io', 'gisservices.oakgov.com']);
  await map.hover();
  await page.mouse.wheel(0, -350);
  await expect(page.getByText('Show whole photo')).toBeVisible();
  await expect(page.getByTestId('fr-bed')).toHaveCount(0);
  await page.getByText('Not my house?').click();
  await page.getByText('Use this spot').click();
  await expect(map).toBeVisible();
});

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
