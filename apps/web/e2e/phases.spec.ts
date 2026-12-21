import { test, expect } from '@playwright/test';
test('Phase it, tint beds, buy for one year and preview a new budget', async ({ page }, info) => {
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
  const menu = async (name: RegExp) => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  const proposal = await page.evaluate(() =>
    window.fstgAgent!.callTool('propose_changes', {
      note: 'Group the trees',
      commands: [
        {
          type: 'addBed',
          bed: {
            id: 'future-bed',
            polygon: [
              [1, 1],
              [3, 1],
              [3, 3],
              [1, 3],
            ],
            label: 'Future bed',
          },
        },
        {
          type: 'addBed',
          bed: {
            id: 'tree-bed',
            polygon: [
              [9, 3],
              [13.5, 3],
              [13.5, 8],
              [9, 8],
            ],
            label: 'Tree border',
          },
        },
      ],
    }),
  );
  expect(proposal).toMatchObject({ status: 'preview' });
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await menu(/Phase it/);
  await page.getByLabel(/Yearly budget/).fill('1000');
  await page.getByLabel('Planting starts').fill('2028');
  await shot('setup');
  await expect(page.locator('.phase-sheet article').nth(1)).toBeVisible();
  await expect(page.locator('.phase-sheet')).toContainText('Oct 15, 2027');
  await expect(page.locator('.phase-sheet')).toContainText(
    'over your $1,000 limit (high estimate)',
  );
  await page
    .locator('.phase-sheet article')
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shot('summary');
  await page.getByRole('button', { name: 'Save & show phases' }).click();
  await expect(page.locator('[data-phase="2"]').first()).toBeVisible();
  await expect(page.locator('.phase-key')).toContainText('Not phased');
  await expect(page.locator('.phase-key')).toContainText(/Year 1 · 1 bed\$/);
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 10000 });
  await shot('plan');
  const read = () => page.evaluate(() => window.fstgAgent!.callTool('get_phases'));
  const before = await read();
  expect(before).toMatchObject({
    years: expect.arrayContaining([expect.objectContaining({ date: 2028 })]),
  });
  await menu(/Plan sheet/);
  const select = page.locator('.phase-filter select');
  await select.selectOption('1');
  await expect(page.locator('.shopping-title')).toContainText('Year 1');
  await select.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('shopping');
  await page.getByRole('button', { name: /Back to the plan/ }).click();
  await menu(/Year one/);
  await select.selectOption('2');
  await expect(page.locator('.kit h1').first()).toContainText('Year 2');
  await page.getByRole('button', { name: /Back to the plan/ }).click();
  expect(
    await page.evaluate(() =>
      window.fstgAgent!.callTool('propose_phasing', { budget: 2500, startYear: 2030 }),
    ),
  ).toMatchObject({ status: 'preview' });
  expect(await read()).toEqual(before);
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  expect(await read()).not.toEqual(before);
});
