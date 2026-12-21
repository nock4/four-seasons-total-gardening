import { test, expect } from '@playwright/test';

test('every plan has a loaded picture and its preview uses rounded dimensions', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByText('Pick a ready-made plan').click();
  const cards = page.locator('.starter-card');
  await expect(cards).toHaveCount(7);
  for (const card of await cards.all()) {
    const img = card.locator('img');
    await expect(img).toHaveAttribute('alt', /\S/);
    await img.evaluate((node) => (node as HTMLImageElement).decode());
  }
  const prairie = page.locator('[data-starter="prairie-matrix"]');
  const src = await prairie.locator('img').getAttribute('src');
  await prairie.click();
  await expect(page.locator('.starter-detail img')).toHaveAttribute('src', src!);
  await expect(page.getByLabel('Bed width')).toHaveValue('36');
  await expect(page.getByLabel('Bed depth')).toHaveValue('23');
});

test('garden walk and clipboard starter', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const walk = page.locator('video.garden-walk');
  await expect(walk.locator('source')).toHaveCount(2);
  await expect(walk).toHaveJSProperty('muted', true);
  await page.getByRole('button', { name: /Use ChatGPT, Claude or Gemini/ }).click();
  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/llms.txt');
});
for (const mode of ['reduce', 'saveData'])
  test(`${mode}: poster without video downloads`, async ({ page }) => {
    if (mode === 'reduce') await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'connection', {
          value: Object.assign(new EventTarget(), { saveData: true }),
        }),
      );
    const downloads: string[] = [];
    page.on('request', (r) => {
      if (/\.(webm|mp4)$/.test(r.url())) downloads.push(r.url());
    });
    await page.goto('/');
    const walk = page.locator('video.garden-walk');
    await expect(walk).toHaveAttribute('poster', /\.webp$/);
    await page.waitForLoadState('networkidle');
    await expect(walk.locator('source')).toHaveCount(0);
    expect(downloads).toEqual([]);
  });
