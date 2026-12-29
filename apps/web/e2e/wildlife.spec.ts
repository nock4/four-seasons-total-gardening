import { test, expect, type Locator } from '@playwright/test';
import { setMode } from './plan';
test('regional wildlife links and garden totals', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  const shot = async (name: string, loc: Locator) => {
    if (process.env.WILDLIFE_SHOTS) {
      await loc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({
        animations: 'disabled',
        path: `${process.env.WILDLIFE_SHOTS}/${info.project.name}-${name}.png`,
      });
    }
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.getByRole('heading', { name: 'Demo yard (invented)' })).toBeVisible();
  await setMode(page, 'Plant', phone);
  await page.getByRole('tab', { name: /Plants/ }).click();
  const search = page.getByLabel('Search plants');
  const filters = page.getByRole('button', { name: /^Filters/ });
  await filters.click();
  const k = page.getByLabel('Keystone plants');
  await k.check();
  await shot('filter', k);
  await search.fill('carex pensylvanica');
  await expect(page.getByRole('button', { name: /Info about/i })).toHaveCount(0);
  await k.uncheck();
  await filters.click();
  for (const [name, match] of [
    ['asclepias syriaca', 'Monarch caterpillars'],
    ['acer rubrum', '238 caterpillar'],
    ['rudbeckia hirta', 'Specialist bees'],
    ['carex pensylvanica', 'Caterpillars feed'],
    ['cotinus obovatus', ''],
  ] as const) {
    await search.fill(name);
    await page
      .getByRole('button', { name: /Info about/i })
      .first()
      .click();
    const w = page.getByTestId('wildlife-card');
    if (match) {
      await expect(w).toContainText(match);
      await expect(w.getByRole('link').first()).toHaveAttribute('href', /^https:/);
    } else await expect(w).toContainText('Not checked yet');
    if (name === 'asclepias syriaca') {
      await expect(page.getByText(/Hay remains hazardous/)).toHaveCount(1);
      await shot('milkweed-hazard', page.getByTestId('toxic-row'));
    }
    if (name === 'acer rubrum')
      await expect(page.getByTestId('toxic-row')).toContainText('Wilted leaves toxic to horses');
    if (name === 'rudbeckia hirta') await expect(w).not.toContainText('Caterpillars feed');
    await shot(name.split(' ')[0]!, match ? w : page.getByTestId('toxic-row'));
    await page.getByLabel('Close plant info').click();
  }
  await page.getByRole('tab', { name: phone ? /Totals/ : /Garden/ }).click();
  const t = page.getByTestId('wildlife-totals').filter({ visible: true });
  await expect(t).toContainText('Apr–Oct');
  await shot('totals', t);
  await t.locator('summary').click();
  await expect(t.getByRole('link').first()).toBeVisible();
  await shot('sources', t.locator('summary'));
});
