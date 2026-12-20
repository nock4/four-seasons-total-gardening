import { test, expect } from '@playwright/test';
test('Site prep follows the bed from the menu to Year one and the install sheet', async ({
  page,
}, info) => {
  const shot = async (name: string) => {
    if (process.env.VISION_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${name}.png`,
        animations: 'disabled',
        scale: 'css',
      });
    }
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  const menu = async (name: RegExp) => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await menu(/Get the ground ready/);
  await page.getByLabel(/Planting date/).fill('2028-05-15');
  await page.getByText('Lawn', { exact: true }).click();
  await shot('chooser');
  await page.getByRole('button', { name: /Sheet mulch/ }).click();
  await page.getByLabel('Compost depth').selectOption('1');
  const details = page.locator('.prep-details');
  await expect(details).toContainText('Oct 15, 2027');
  await expect(details).toContainText('2 cu ft bags');
  await expect(details).toContainText('25% extra');
  await details.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('quantities');
  await page.getByRole('button', { name: 'Year one' }).click();
  await expect(page.locator('.prep-calendar')).toContainText('2027-10-15');
  await shot('calendar-prep');
  await page.getByRole('button', { name: 'Planting record' }).click();
  await expect(page.locator('.bed-map line').first()).toBeVisible();
  expect(
    await page.locator('.bed-map').evaluateAll((maps) =>
      maps.every((map) => {
        const boxes = [...map.querySelectorAll('text')].map((t) => t.getBBox());
        return boxes.every((a, i) =>
          boxes
            .slice(i + 1)
            .every(
              (b) =>
                a.x + a.width <= b.x ||
                b.x + b.width <= a.x ||
                a.y + a.height <= b.y ||
                b.y + b.height <= a.y,
            ),
        );
      }),
    ),
  ).toBe(true);
  await page.getByText(/Back to the plan/).click();
  await menu(/Plan sheet, plant list/);
  const bed = page.locator('.prep-page').first();
  await expect(bed).toContainText('Oct 15, 2027');
  await expect(page.locator('.prep-shopping')).toContainText('Plants and materials');
  await bed.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('install-prep');
  expect(await page.evaluate(() => window.fstgAgent!.callTool('get_site_prep'))).toMatchObject({
    beds: expect.arrayContaining([expect.objectContaining({ method: 'Sheet mulch' })]),
  });
});
