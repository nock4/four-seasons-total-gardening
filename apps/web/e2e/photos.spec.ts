/**
 * Plant photos on the info card (phone 390x844 and desktop 1440x900): the primary photo
 * loads with alt text and a credit line linking to its source, a tap shows the second
 * photo, the About sheet lists photo credits. Zero console errors, no outside requests.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setMode } from './plan';

const isPhone = () => test.info().project.name === 'phone';
const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${test.info().project.name}-${name}.png`) });
}
function watch(page: Page) {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const origin = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:4318/').origin;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(`${origin}/`) && !/^(data|blob):/.test(u)) outside.push(u);
  });
  return { errors, outside };
}

test('plant card shows a credited photo; tap shows the second', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Demo yard/ }).click();
  await expect(page.getByRole('heading', { name: 'Demo yard (invented)' })).toBeVisible();
  await setMode(page, 'Plant', isPhone());
  await page.getByRole('tab', { name: /Plants/ }).click();
  await page.getByLabel('Search plants').fill('wild bergamot');
  await page.getByRole('button', { name: 'Info about Wild bergamot' }).click();
  const card = page.getByRole('dialog');
  const fig = card.getByTestId('card-photo');
  await expect(fig).toBeVisible();
  await expect(fig.locator('.card-photo-count')).toHaveCount(0);
  await expect(card).toContainText(
    'Seen flowering in Michigan: Jul–Aug, from 220 sightings on iNaturalist',
  );
  await expect(card.getByRole('link', { name: 'iNaturalist', exact: true })).toHaveAttribute(
    'href',
    /inaturalist\.org/,
  );
  const img = fig.locator('img');
  await expect(img).toHaveAttribute('alt', 'Wild bergamot (Monarda fistulosa)');
  await expect(img).toHaveAttribute('loading', 'lazy');
  await expect(img).toHaveAttribute('src', './photos/season-wild-bergamot/6.webp');
  await expect
    .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  const box = (await img.boundingBox())!;
  expect(Math.abs(box.width / box.height - 4 / 3)).toBeLessThan(0.05);
  const credit = card.getByTestId('photo-credit').getByRole('link');
  await expect(credit).toHaveText(
    /^Photo: .+, (CC0|CC BY [234]\.0|public domain) via iNaturalist$/,
  );
  await expect(credit).toHaveAttribute(
    'href',
    /^https:\/\/www\.inaturalist\.org\/observations\/\d+$/,
  );
  await expect(credit).toHaveAttribute('target', '_blank');
  await img.evaluate((el) => (el as HTMLImageElement).decode());
  await page.waitForTimeout(150);
  await shot(page, 'card-photo');

  const initial = await credit.getAttribute('href');
  await fig.getByRole('button', { name: 'Flowers' }).click();
  await expect(img).toHaveAttribute('src', './photos/season-wild-bergamot/3.webp');
  await expect(credit).not.toHaveAttribute('href', initial!);
  await expect
    .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await img.click();
  await expect(img).toHaveAttribute('src', './photos/season-wild-bergamot/5.webp');

  // another plant's card starts on its own first photo
  await page.getByRole('button', { name: 'Close plant info' }).click();
  await page.getByLabel('Search plants').fill('common milkweed');
  await page.getByRole('button', { name: /Info about Common milkweed/i }).click();
  await expect(card).not.toContainText('Seen flowering in Michigan');
  await expect(card.locator('.field-guide dt').first()).toContainText('estimate');
  const gap = await card.locator('.plant-scroll').evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.getBoundingClientRect().bottom - el.lastElementChild!.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThan(16);
  await page.getByRole('button', { name: 'Close plant info' }).click();
  await page.getByLabel('Search plants').fill('serviceberry');
  await page.getByRole('button', { name: /Info about Serviceberry/i }).click();
  await expect(card.locator('.bloom-strip .on')).toHaveAttribute('title', 'April: in bloom');
  await expect(card.locator('.bloom-strip .on')).not.toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await expect(card.locator('.bloom-strip > span:not(.on)').first()).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await page.getByRole('button', { name: 'Close plant info' }).click();
  await page.getByLabel('Search plants').fill('wild ginger');
  await page.getByRole('button', { name: 'Info about Wild ginger' }).click();
  await expect(page.getByRole('dialog').getByTestId('card-photo').locator('img')).toHaveAttribute(
    'src',
    './photos/season-wild-ginger/3.webp',
  );
  await page.getByRole('button', { name: 'Close plant info' }).click();
  expect(w.errors).toEqual([]);
  expect(w.outside).toEqual([]);
});

test('About lists the photo credits', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await page.getByRole('button', { name: /About and credits/ }).click();
  const list = page.getByTestId('photo-credits');
  await expect(list).toBeVisible();
  await list.locator('summary').click();
  await expect(list.locator('li').first()).toContainText(
    /Photo: .+ via (iNaturalist|Wikimedia Commons)/,
  );
  expect(await list.locator('li').count()).toBeGreaterThan(80);
  await list.locator('summary').scrollIntoViewIfNeeded();
  await shot(page, 'about-photo-credits');
  expect(w.errors).toEqual([]);
  expect(w.outside).toEqual([]);
});
