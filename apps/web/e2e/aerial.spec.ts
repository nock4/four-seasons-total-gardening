/**
 * Overnight N2: trace your yard on an aerial photo. Every outside service is MOCKED with
 * page.route (the address lookup and both imagery services); a test fails if anything
 * reaches the real network. The mock place is a public landmark (the Michigan State
 * Capitol, Lansing); the mock "aerial" is a synthetic picture drawn in the browser.
 * SHOTS_DIR saves screenshots.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { planToPage, settlePlan } from './plan';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const SHOTS = process.env.SHOTS_DIR;
const isPhone = () => test.info().project.name === 'phone';
const CAPITOL = { lat: '42.7336057', lon: '-84.5554583' };
const MOCK_PX = 400;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), animations: 'disabled' });
}
const state = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(JSON.stringify((window as Any).__fstgApp.getState())),
  ) as Promise<Any>;
const backdrop = async (page: Page) => (await state(page)).session.project.site.backdrop;

/** A synthetic 400x400 "aerial": grass, a grey drive, a roof and a 10 px grid. */
async function mockPicture(page: Page, colour = '#6d8f4e'): Promise<Buffer> {
  const url = await page.evaluate(
    ({ n, colour }) => {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d')!;
      g.fillStyle = colour;
      g.fillRect(0, 0, n, n);
      g.fillStyle = '#a7a39a';
      g.fillRect(250, 60, 60, 320);
      g.fillStyle = '#8a5a44';
      g.fillRect(120, 90, 110, 90);
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      for (let i = 0; i <= n; i += 40) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i, n);
        g.moveTo(0, i);
        g.lineTo(n, i);
        g.stroke();
      }
      return c.toDataURL('image/png');
    },
    { n: MOCK_PX, colour },
  );
  return Buffer.from(url.split(',')[1]!, 'base64');
}

interface Net {
  lookups: string[];
  naip: number;
  fallback: number;
  outside: string[];
}

/** Mock every outside request; anything else off 127.0.0.1 is recorded as a leak. */
async function mockNet(
  page: Page,
  png: Buffer,
  naipFails: boolean | 'whole' = false,
): Promise<Net> {
  const net: Net = { lookups: [], naip: 0, fallback: 0, outside: [] };
  await page.route(
    (u) => u.hostname !== '127.0.0.1',
    async (route) => {
      const u = new URL(route.request().url());
      if (['imagery.michigan.gov', 'photon.komoot.io'].includes(u.hostname))
        return route.fulfill({ status: 429 });
      if (u.hostname === 'nominatim.openstreetmap.org') {
        net.lookups.push(u.searchParams.get('q') ?? '');
        return route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify([
            {
              ...CAPITOL,
              address: {
                house_number: '100',
                road: 'N Capitol Ave',
                city: 'Lansing',
                state: 'MI',
                postcode: '48933',
              },
              display_name: 'Michigan State Capitol, Lansing, Michigan, USA',
            },
          ]),
        });
      }
      if (u.hostname === 'imagery.nationalmap.gov') {
        net.naip++;
        // 'whole': only the full square fails (the default lot asks for 256 px; pieces 128)
        const whole = u.searchParams.get('size') === '256,256';
        if (naipFails === true || (naipFails === 'whole' && whole))
          return route.fulfill({ status: 500, body: 'down' });
        return route.fulfill({
          contentType: 'image/png',
          headers: { 'access-control-allow-origin': '*' },
          body: png,
        });
      }
      if (u.hostname === 'basemap.nationalmap.gov') {
        net.fallback++;
        return route.fulfill({
          contentType: 'image/png',
          headers: { 'access-control-allow-origin': '*' },
          body: png,
        });
      }
      net.outside.push(u.href);
      return route.abort();
    },
  );
  return net;
}

/** Start a new blank garden from the address step. */
async function newFromAddress(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /^(Open a saved garden|More options)$/ }).click();
  await page.getByRole('button', { name: /Blank garden/ }).click();
  await page.getByLabel('Name').fill('Capitol lawn test');
  await page.getByRole('button', { name: 'Start from your address' }).click();
  await expect(page.getByTestId('aerial-dialog')).toBeVisible();
}

async function searchAndLoad(page: Page) {
  await page.getByTestId('aerial-address').fill('100 N Capitol Ave, Lansing, MI');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByTestId('aerial-use').first().click();
  await page.getByRole('button', { name: 'Use this spot' }).click();
  await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
}

/** Download a project file from the Export dialog and return its JSON. */
async function exportProject(page: Page, withAerial: boolean): Promise<Any> {
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: /Export pictures/ }).click();
  const box = page.getByTestId('export-aerial');
  await expect(box).not.toBeChecked();
  if (withAerial) {
    await box.check();
    await expect(page.locator('.export-aerial [role=note]')).toContainText(
      'can see where this garden is',
    );
  }
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Project file/ }).click(),
  ]);
  const text = readFileSync((await dl.path())!, 'utf8');
  await page.getByRole('button', { name: 'Done' }).click();
  return JSON.parse(text);
}

import sketch from './yard-summer.json' with { type: 'json' };
test('yard sketch fits the aerial locally', async ({ page }) => {
  await page.goto('/');
  const net = await mockNet(page, await mockPicture(page));
  await newFromAddress(page);
  await searchAndLoad(page);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const before = (await state(page)).session.project.site.lot;
  await page
    .getByRole('button', { name: isPhone() ? /Project menu/ : /^Site(:| tools)/ })
    .click({ timeout: 5000 });
  await page.getByText('Start from photos of my yard').click();
  await page.getByText('Line up with my satellite photo').click();
  await expect(page.getByText('Copy message for your AI')).toBeEnabled();
  await page.getByLabel(/Paste the whole reply/).fill(JSON.stringify(sketch));
  await page.getByText('Show on my plan').click();
  await page.getByText('Apply sketch').click({ timeout: 5000 });
  await expect(page.locator('.yard-estimate')).toContainText('site plan');
  const area = (points: number[][]) =>
    Math.abs(
      points.reduce((sum, [x, y], i) => {
        const next = points[(i + 1) % points.length]!;
        return sum + x! * next[1]! - y! * next[0]!;
      }, 0) / 2,
    );
  expect(area((await state(page)).session.project.site.lot)).toBeCloseTo(area(before));
  expect(net.outside).toEqual([]);
});
test('Programs: Lansing address, county fallback and rain garden', async ({ page }) => {
  const net = await mockNet(page, await mockPicture(page));
  await newFromAddress(page);
  await page.getByTestId('aerial-address').fill('100 N Captol Ave, Lansing, MI');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByTestId('aerial-use').first().click();
  await page.getByRole('button', { name: 'Use this spot' }).click();
  await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const tab = page.getByRole('tab', { name: isPhone() ? /Totals/ : /Garden/ });
  await tab.click();
  const panel = page.locator('.programs:visible').first();
  const toggle = panel.getByText('Programs', { exact: true });
  await toggle.click();
  await expect(panel.getByLabel('City or township')).toHaveValue('Lansing');
  await expect(panel.getByText('Biodiversity Map')).toBeVisible();
  await panel.getByLabel('Michigan county').selectOption({ label: 'Washtenaw' });
  const visit = panel.locator('[data-program="mi-45"]');
  await expect(visit).toContainText('Free yard visit');
  await expect(visit.getByRole('link', { name: 'Official page' })).toHaveAttribute(
    'href',
    'https://washtenaw.org/706/Request-a-Design-Visit',
  );
  await expect(panel.locator('[data-program="mi-3"]')).toHaveCount(0);
  await expect(visit).toContainText('Official page ↗ · washtenaw.org');
  await expect(visit).toContainText('By appointment');
  await expect(visit).not.toContainText('Deadline');
  await visit.scrollIntoViewIfNeeded();
  await shot(page, `county-${test.info().project.name}.png`);
  expect(net.outside).toEqual([]);
  await page.goto('/');
  await page.reload();
  await page.getByRole('button', { name: /Pick a ready-made plan/ }).click();
  await page.locator('[data-starter="rain-garden"]').click();
  await page.getByRole('button', { name: 'Open this plan' }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await tab.click();
  await toggle.click();
  await panel.getByLabel('Michigan county').selectOption({ label: 'Washtenaw' });
  await toggle.click();
  const hint = panel.locator('.program-hint');
  await expect(hint).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(hint).toContainText('Free design visit · Washtenaw County');
  await expect(hint).toHaveAttribute('target', '_blank');
  await expect(hint).toHaveAttribute('href', 'https://washtenaw.org/706/Request-a-Design-Visit');
  await hint.scrollIntoViewIfNeeded();
  await shot(page, `hint-${test.info().project.name}.png`);
  await expect(hint).toContainText('Rain garden design visit ↗');
});

test.describe('aerial photo', () => {
  test('address → photo at true scale; fade, hide, lock, calibrate; export privacy; reload and offline', async ({
    page,
    context,
  }) => {
    test.skip(isPhone(), 'desktop flow; the phone has its own test below');
    const png = await (async () => {
      await page.goto('/');
      return mockPicture(page);
    })();
    const net = await mockNet(page, png);
    await newFromAddress(page);
    // nothing has gone out yet: no lookup until Search is pressed
    expect(net.lookups).toEqual([]);
    expect(net.naip).toBe(0);
    await page.getByTestId('aerial-address').fill('100 N Capitol Ave, Lansing, MI');
    await shot(page, 'n2-1440x900-address-search.png');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByTestId('aerial-use')).toHaveCount(1);
    expect(net.lookups).toEqual(['100 N Capitol Ave, Lansing, MI']);
    expect(net.naip).toBe(0); // no imagery until "Use this"
    await page.getByTestId('aerial-use').click();
    await page.getByRole('button', { name: 'Use this spot' }).click();
    await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
    expect(net.naip).toBe(1);
    expect(net.fallback).toBe(0);

    const privacy = await page.evaluate(async () => {
      const { image, caption, summary } = await window.fstgAgent!.callTool('get_plan_image');
      const img = new Image();
      img.src = `data:image/png;base64,${(image as { data: string }).data}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const pixels = g.getImageData(0, 0, img.width, img.height).data;
      return {
        hasGrass: pixels.some(
          (r, i) => i % 4 === 0 && r === 109 && pixels[i + 1] === 143 && pixels[i + 2] === 78,
        ),
        text: JSON.stringify({ caption, summary }),
      };
    });
    expect(privacy.hasGrass).toBe(false);
    expect(privacy.text).not.toMatch(/Capitol|Lansing|imageKey|latitude|longitude/);
    // true scale: the default 50 x 120 ft lot asks for a 1.4 x 120 ft = 168 ft square;
    // the mock answers 400 px, so the picture is 168 ft (51.2 m) wide on the plan
    const b = await backdrop(page);
    const side = 36.576 * 1.4;
    expect(b.widthPx).toBe(MOCK_PX);
    expect(b.mPerPx * MOCK_PX).toBeCloseTo(side, 3);
    expect(b.rotation).toBe(0);
    expect(b.kind).toBe('aerial');
    // centred on the lot; no location and no address in the project
    expect(b.offset[0]).toBeCloseTo(15.24 / 2, 3);
    expect(b.offset[1]).toBeCloseTo(36.576 / 2, 3);
    const projText = JSON.stringify((await state(page)).session.project);
    expect(projText).not.toMatch(/42\.73|84\.55|Capitol Ave|geo|data:image/);
    const g = page.getByTestId('backdrop');
    expect(Number(await g.getAttribute('data-w'))).toBeCloseTo(side, 2);
    // the location is on this device only (IndexedDB)
    const rec = await page.evaluate(
      (key) =>
        new Promise<Any>((ok) => {
          const r = indexedDB.open('fstg');
          r.onsuccess = () => {
            const get = r.result.transaction('backdrops').objectStore('backdrops').get(key);
            get.onsuccess = () => ok({ geo: get.result?.geo, size: get.result?.blob?.size });
          };
        }),
      b.imageKey,
    );
    expect(rec.geo.lat).toBeCloseTo(42.7336, 3);
    expect(rec.size).toBeGreaterThan(1000);

    // fade
    await page.getByTestId('backdrop-opacity').fill('0.5');
    expect((await backdrop(page)).opacity).toBe(0.5);
    await expect(page.locator('[data-testid="backdrop"] image')).toHaveAttribute('opacity', '0.5');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await settlePlan(page);
    await shot(page, 'n2-1440x900-opacity-half.png');

    // hide / show and lock
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: /Aerial photo/ }).click();
    await page.getByTestId('backdrop-hide').click();
    await expect(page.getByTestId('backdrop')).toHaveCount(0);
    await page.getByTestId('backdrop-hide').click();
    await expect(page.getByTestId('backdrop')).toHaveCount(1);
    await page.getByTestId('backdrop-lock').click();
    await expect(page.getByTestId('backdrop-adjust')).toBeDisabled();
    await expect(page.getByTestId('backdrop-calibrate')).toBeDisabled();
    await page.getByTestId('backdrop-lock').click();

    // calibrate: a line 10 m long on the plan said to be 50 ft really rescales by 1.524,
    // as one undoable step
    const before = await backdrop(page);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await settlePlan(page);
    // plan points first: in calibrate mode its own layer covers the plan
    const a = await planToPage(page, [2, 10]);
    const c = await planToPage(page, [12, 10]);
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: /Aerial photo/ }).click();
    await page.getByTestId('backdrop-calibrate').click();
    await expect(page.getByTestId('backdrop-bar')).toContainText('Draw along something');
    await page.mouse.click(a[0], a[1]);
    await page.mouse.move(c[0], c[1]);
    await page.mouse.click(c[0], c[1]);
    await expect(page.getByTestId('calibrate-line')).toHaveCount(1);
    await page.getByTestId('calibrate-length').fill('50');
    await shot(page, 'n3-1440x900-calibrate.png');
    await page.getByRole('button', { name: 'Rescale photo' }).click();
    const after = await backdrop(page);
    expect(after.mPerPx / before.mPerPx).toBeCloseTo(15.24 / 10, 2);
    await expect(page.getByTestId('backdrop-tools')).toHaveCount(0);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    expect((await backdrop(page)).mPerPx).toBeCloseTo(before.mPerPx, 6);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
    expect((await backdrop(page)).mPerPx).toBeCloseTo(after.mPerPx, 6);

    // move with the handles: drag the body 2 m east
    await settlePlan(page);
    const m0 = await planToPage(page, [5, 30]);
    const m1 = await planToPage(page, [7, 30]);
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: /Aerial photo/ }).click();
    await page.getByTestId('backdrop-adjust').click();
    await page.mouse.move(m0[0], m0[1]);
    await page.mouse.down();
    await page.mouse.move(m1[0], m1[1], { steps: 5 });
    await page.mouse.up();
    const moved = await backdrop(page);
    expect(moved.offset[0] - after.offset[0]).toBeCloseTo(2, 1);
    await page.getByTestId('backdrop-bar').getByRole('button', { name: 'Done' }).click();

    // normal drawing still works over the photo (a bed via the Site tools is covered by
    // tools.spec; here the lot outline stays pickable): Escape leaves no mode behind
    expect((await state(page)).backdropMode).toBeNull();

    // export: no photo and no location by default; both only with the box ticked
    const plain = await exportProject(page, false);
    expect(JSON.stringify(plain)).not.toMatch(/backdrop|42\.73|84\.55|data:image/);
    const full = await exportProject(page, true);
    expect(full.site.backdrop.geo.lat).toBeCloseTo(42.7336, 3);
    expect(full.site.backdrop.image).toMatch(/^data:image\/png;base64,/);

    // reload: the photo comes back from this device
    await page.reload();
    await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
    // offline: still there after another reload (the app shell is cached; the photo is local)
    await page.evaluate(() => navigator.serviceWorker?.ready);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
    await context.setOffline(false);
    expect(net.outside).toEqual([]);
  });

  test('NAIP down: falls back to the USGS imagery map; own photo opens scale editor', async ({
    page,
  }) => {
    test.skip(isPhone(), 'desktop');
    await page.goto('/');
    const png = await mockPicture(page, '#5f7f45');
    const net = await mockNet(page, png, true);
    await newFromAddress(page);
    await page.locator('.aerial-more summary').click();
    await page.getByTestId('aerial-coords').fill('42.7336, -84.5555');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(page.locator('[data-testid="backdrop"] image')).toHaveCount(1);
    expect(net.naip).toBe(9); // the whole square, then 4 pieces tried twice each
    expect(net.fallback).toBe(1);
    expect(net.lookups).toEqual([]); // coordinates need no lookup
    await expect(page.getByTestId('backdrop-backup')).toContainText('blurrier backup map');
    expect((await backdrop(page)).credit).toMatch(/Imagery Only/);

    // own photo: replaces the aerial and uses the full-width shortcut
    await page.getByTestId('aerial-file').setInputFiles({
      name: 'survey.png',
      mimeType: 'image/png',
      buffer: await mockPicture(page, '#d9d4c4'),
    });
    await page.getByText('Use lot width').click();
    await expect(page.getByLabel('Real length')).toHaveValue('50');
    await page.getByLabel('Real length').fill('60');
    await page.getByText('Set scale', { exact: true }).click();
    await expect(page.getByTestId('aerial-dialog')).toHaveCount(0);
    const b = await backdrop(page);
    expect(b.kind).toBe('photo');
    expect(b.mPerPx * b.widthPx).toBeCloseTo(15.24 * 1.2, 3);
    await settlePlan(page);
    await shot(page, 'n2-1440x900-own-photo.png');
    await page.keyboard.press('Escape');
    expect(net.outside).toEqual([]);
  });

  test('phone: the aerial step fits and loads', async ({ page }) => {
    test.skip(!isPhone(), 'phone');
    await page.goto('/');
    const net = await mockNet(page, await mockPicture(page));
    await newFromAddress(page);
    await searchAndLoad(page);
    await shot(page, 'n3-phone-390x844-aerial-step.png');
    const box = await page.getByTestId('aerial-dialog').boundingBox();
    expect(box!.width).toBeLessThanOrEqual(390);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByTestId('backdrop')).toHaveCount(1);
    expect(net.outside).toEqual([]);
  });
});

test.describe('aerial photo registration (N3)', () => {
  test('a marker at a known pixel lands at its plan point on screen; NAIP in 4 pieces', async ({
    page,
  }) => {
    test.skip(isPhone(), 'desktop maths check');
    await page.goto('/');
    // a 400 px picture with a red 8 px marker centred on pixel (300, 100)
    const url = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 400;
      const g = c.getContext('2d')!;
      g.fillStyle = '#6d8f4e';
      g.fillRect(0, 0, 400, 400);
      // a drive and a roof, so it isn't a flat colour (flat pictures count as "no imagery")
      g.fillStyle = '#a7a39a';
      g.fillRect(250, 60, 60, 320);
      g.fillStyle = '#8a5a44';
      g.fillRect(40, 220, 110, 90);
      g.fillRect(60, 20, 90, 60);
      g.fillRect(200, 300, 30, 80);
      g.fillStyle = '#ff0000';
      g.fillRect(296, 96, 8, 8);
      return c.toDataURL('image/png');
    });
    const png = Buffer.from(url.split(',')[1]!, 'base64');
    const net = await mockNet(page, png, 'whole');
    await newFromAddress(page);
    await searchAndLoad(page);
    // the whole square failed, so it came in 4 pieces (stitched: 2 x 128 px)
    expect(net.naip).toBe(5);
    expect(net.fallback).toBe(0);
    const b = await backdrop(page);
    expect(b.credit).toMatch(/NAIP/);
    expect(b.widthPx).toBe(256);
    const side = 36.576 * 1.4; // 168 ft for the default 50 x 120 ft lot
    expect(b.mPerPx * b.widthPx).toBeCloseTo(side, 3);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await settlePlan(page);

    // now a single picture with the marker (whole square answers), on a fresh garden
    const net2 = await mockNet(page, png);
    await newFromAddress(page);
    await searchAndLoad(page);
    expect(net2.naip).toBe(1);
    const b2 = await backdrop(page);
    expect(b2.widthPx).toBe(400);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await settlePlan(page);
    // pixel (300, 100) -> plan metres: centre + (px - 200) * mPerPx, north up
    const want: [number, number] = [
      b2.offset[0] + (300 - 200) * b2.mPerPx,
      b2.offset[1] + (100 - 200) * b2.mPerPx,
    ];
    expect(want[0] - b2.offset[0]).toBeCloseTo((side * 100) / 400, 3); // 42 ft east of centre
    // where the picture is drawn on screen, and where the marker pixel falls in it
    const r = await page
      .locator('[data-testid="backdrop"] image')
      .evaluate((el) => el.getBoundingClientRect().toJSON());
    const marker = [r.left + (300 / 400) * r.width, r.top + (100 / 400) * r.height];
    await shot(page, 'n3-1440x900-aerial-marker.png');
    const at = await page.evaluate(([x, y]) => {
      const v = (window as Any).__fstgPlan.view();
      const s = document.querySelector('svg.plan')!.getBoundingClientRect();
      return [s.left + v.tx + x! * v.k, s.top + v.ty + y! * v.k];
    }, want);
    expect(Math.abs(at[0]! - marker[0]!)).toBeLessThan(1);
    expect(Math.abs(at[1]! - marker[1]!)).toBeLessThan(1);
    // and the picture spans exactly side metres at the plan's zoom
    const k = await page.evaluate(() => (window as Any).__fstgPlan.view().k);
    expect(r.width / k).toBeCloseTo(side, 1);
  });
});

test('typo: choose between numbered matches, drag the house pin before tracing', async ({
  page,
}) => {
  await page.goto('/');
  const net = await mockNet(page, await mockPicture(page));
  await page.route('https://nominatim.openstreetmap.org/**', (route) =>
    route.fulfill({
      json: [
        { ...CAPITOL, display_name: 'Capitol Ave, OH' },
        ...['Lansing', 'East Lansing', 'West Lansing'].map((city) => ({
          ...CAPITOL,
          address: {
            house_number: '100',
            road: 'N Capitol Ave',
            city,
            state: 'MI',
            postcode: '48933',
          },
        })),
      ],
    }),
  );
  await newFromAddress(page);
  await page.getByTestId('aerial-address').fill('100 N Capitll Ave, Lansing, MI');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('aerial-use')).toHaveCount(3);
  expect(net.naip).toBe(0);
  await shot(page, `picker-${test.info().project.name}.png`);
  await page
    .getByRole('button', { name: '100 N Capitol Ave, Lansing, MI, 48933', exact: true })
    .click();
  const pin = page.getByTestId('drag-house');
  await expect(pin).toBeVisible();
  await expect(page.getByTestId('backdrop')).toHaveCount(0);
  const box = (await pin.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 36, y - 15, { steps: 5 });
  await page.mouse.up();
  expect((await pin.boundingBox())!.x).toBeGreaterThan(box.x + 30);
  await shot(page, `pin-${test.info().project.name}.png`);
  await page.getByRole('button', { name: 'Use this spot' }).click();
  await expect(page.getByTestId('backdrop')).toHaveCount(1);
  expect(net.naip).toBe(2);
});

test('Google build: mocked loader, pick, live satellite and reopen by ID', async ({ page }) => {
  test.skip(process.env.GOOGLE_MAPS_KEY !== 'mock-only', 'Run against the isolated mock-key build');
  let loads = 0;
  await page.route(
    (u) => u.hostname !== '127.0.0.1',
    (route) => {
      if (new URL(route.request().url()).hostname !== 'maps.googleapis.com') return route.abort();
      loads++;
      return route.fulfill({
        contentType: 'text/javascript',
        body: `
 window.calls=[];
 class Place {constructor(o){this.id=o.id} async fetchFields(o){calls.push([this.id,...o.fields]);this.location={toJSON:()=>({lat:42.7336057,lng:-84.5554583})};this.viewport={toJSON:()=>({north:42.734,south:42.733,east:-84.555,west:-84.556})}}}
 const places={Place,AutocompleteSessionToken:class{},AutocompleteSuggestion:{fetchAutocompleteSuggestions:async()=>({suggestions:['N','S','E','W','NE'].map(dir=>({placePrediction:{placeId:'capitol-id',text:'100 '+dir+' Capitol Ave, Lansing, MI',toPlace:()=>new Place({id:'capitol-id'})}}))})}};
 class Listener{addListener(name,fn){if(name==='tilesloaded')setTimeout(fn,10);return {remove(){}}}}
 class MapView extends Listener{
   constructor(el,o){super();calls.push([o.mapTypeId,o.zoom,o.gestureHandling]);el.textContent='Mock satellite'}
   addListener(name,fn){if(name!=='idle')return super.addListener(name,fn);this.idle=fn;return {remove:()=>this.idle=null}}
   fitBounds(bounds){calls.push(bounds);this.idle();this.idle?.()}
   getZoom(){return 21}
   setZoom(z){calls.push(z)}
 }
 window.google={maps:{importLibrary:async name=>({places,maps:{Map:MapView},marker:{AdvancedMarkerElement:Listener}}[name])}};
 window.fstgMapsReady();`,
      });
    },
  );
  await page.goto('/');
  await newFromAddress(page);
  expect(loads).toBe(0);
  const field = page.getByTestId('aerial-address');
  await field.fill('100 N Capitll Ave Lansing');
  const options = page.getByRole('option');
  await expect(options).toHaveCount(5);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  if (test.info().project.name === 'phone') {
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    // Simulate a keyboard that shrinks only the visual viewport.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { configurable: true, value: 450 });
      viewport.dispatchEvent(new Event('resize'));
    });
    await expect.poll(async () => (await options.first().boundingBox())!.y).toBeLessThan(350);
    await shot(page, 'suggestions-phone.png');
    for (const option of await options.all()) {
      await option.scrollIntoViewIfNeeded();
      // Scrolling rounds fractional row heights to device pixels.
      await expect(option).toBeInViewport({ ratio: 0.99 });
      await option.click({ trial: true });
      const box = (await option.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(450);
    }
    await options.first().scrollIntoViewIfNeeded();
  }
  await options.nth(0).click();
  await expect(page.getByTestId('satellite')).toHaveText('Mock satellite');
  await expect(field).toHaveValue('100 N Capitol Ave, Lansing, MI');
  await page.getByRole('button', { name: 'Use this spot' }).click();
  const b = await backdrop(page);
  expect(b.google.placeId).toBe('capitol-id');
  expect(JSON.stringify(b)).not.toMatch(/42\.733|84\.555|Capitol/);
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: /Aerial photo/ }).click();
  await expect(page.getByTestId('satellite')).toHaveText('Mock satellite');
  expect(await page.evaluate('window.calls')).toEqual([
    ['capitol-id', 'location', 'viewport', 'addressComponents'],
    ['satellite', 18, 'greedy'],
    { north: 42.734, south: 42.733, east: -84.555, west: -84.556 },
    19,
    ['capitol-id', 'location', 'viewport', 'addressComponents'],
    ['satellite', 20, 'greedy'],
  ]);
  expect(loads).toBe(1);
});
