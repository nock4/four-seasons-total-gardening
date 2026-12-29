import { test, expect } from '@playwright/test';
const shots = process.env.CARE_SHOTS;
for (const [yard, hours, texture, drainage, moisture] of [
  ['unknown', '', '', '', ''],
  ['dry', '7', 'sand', 'well', 'dry'],
  ['shade', '2', 'clay', 'well', 'medium'],
  ['wet', '7', 'clay', 'poor', 'wet'],
] as const) {
  if (!shots && yard !== 'dry') continue;
  test(`Native cover: ${yard}`, async ({ page }, info) => {
    const shot = async (view: string) => {
      if (shots)
        await page.screenshot({
          path: `${shots}/${info.project.name}-${yard}-${view}.png`,
          animations: 'disabled',
          scale: 'css',
        });
    };
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await page.goto('/');
    await click('Open a saved garden');
    await page.getByRole('button', { name: /Blank garden/ }).click();
    await page.getByRole('radio', { name: 'Metres' }).click();
    await page.getByLabel('Lot width (m)').fill('9');
    await page.getByLabel('Lot depth (m)').fill('12');
    await click('Create garden');
    await click('Try a style');
    const modal = page.getByRole('dialog', { name: 'Try a style' });
    const toggle = modal.getByLabel('No mowing, weeding or watering');
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    if (!(await modal.locator('.care-fields').count())) await click('Site details');
    await expect(modal.locator('.care-fields select')).toHaveCount(4);

    for (const [i, v] of [hours, texture, drainage, moisture].entries())
      await modal.locator('.care-fields select').nth(i).selectOption(v);
    await modal.locator('.care-fields').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot('site');
    await click('Done with site details');
    const choice = {
      dry: 'prairie-garden',
      wet: 'bog-garden',
      shade: 'woodland',
      unknown: 'meadow',
    }[yard];
    if (yard !== 'unknown') {
      await expect(modal.locator('.style-grid button').first()).toHaveAttribute(
        'data-testid',
        `try-${choice}`,
      );
      await expect(page.getByTestId('try-cottage-garden')).toHaveCount(0);
      const group = modal.getByLabel('Style group');
      await group.selectOption({ label: 'Other styles' });
      await expect(page.getByTestId('try-cottage-garden')).toContainText(
        'Too few matching plants here',
      );
    }
    if (yard === 'unknown') await expect(modal.locator('.style-grid button')).toHaveCount(2);
    if (yard === 'wet')
      await expect(page.getByTestId('try-water-garden')).not.toContainText('Also fits');
    if (yard !== 'unknown') {
      await shot('other');
      await modal.getByLabel('Style group').selectOption('');
    }
    if (yard === 'wet') await expect(modal.locator('.style-grid button')).toHaveCount(1);
    await shot('styles');
    await page.getByTestId(`try-${choice}`).click();
    await expect(modal).toContainText('Plan on watering and weeding');
    await expect(modal).not.toContainText('Minnesota special concern');
    await shot('plan');
    if (shots) {
      await modal.getByRole('button', { name: '3D', exact: true }).click();
      await expect(modal.locator('canvas')).toBeVisible();
      await expect(modal.locator('.v3-busy')).toHaveCount(0, { timeout: 30000 });
      await page.evaluate(
        () =>
          new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
      await shot('3d');
    }
    if (yard === 'unknown') {
      await expect(modal.locator('footer')).toContainText('Tentative layout');
      await expect(modal.getByRole('button', { name: 'Apply' })).toBeDisabled();
      await click('Cancel');
    } else await modal.getByRole('button', { name: 'Apply' }).click();
    await click('Project menu');
    await page.getByRole('menuitem', { name: 'To do' }).click();
    if (yard === 'unknown') {
      await expect(page.locator('.todo')).toContainText('Tentative layout');
      await shot('todo');
      return;
    }
    await expect(page.locator('.todo')).toContainText('Plants covered');
    await expect(page.getByRole('heading', { name: 'Year 1' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Year 2' })).toBeVisible();
    await expect(page.locator('[data-month]')).toHaveCount(0);
    await shot('todo');
  });
}

test('Ready-made plan keeps the setting in Totals and Ask AI', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Pick a ready-made plan/ }).click();
  await page.locator('[data-starter="prairie-matrix"]').click();
  const option = page.getByLabel('No mowing, weeding or watering').filter({ visible: true });
  await option.check();
  const site = page.locator('.care-fields');
  if (!(await site.count())) await page.getByRole('button', { name: 'Site details' }).click();
  for (const [i, v] of ['7', 'sand', 'well', 'dry'].entries())
    await site.locator('select').nth(i).selectOption(v);
  await page.getByRole('button', { name: 'Open this plan' }).click();
  await page
    .getByRole('tab', { name: info.project.name === 'phone' ? /Totals/ : /Garden/ })
    .click();
  await expect(option).toBeChecked();
  await page.getByRole('tab', { name: /Ask AI/ }).click();
  await expect(option).toBeChecked();
});

test('Agent preview explains site-matched choices and exclusions', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open a saved garden' }).click();
  await page.getByRole('button', { name: /Blank garden/ }).click();
  await page.getByRole('button', { name: 'Create garden' }).click();
  await expect(page.locator('svg.plan')).toBeVisible();
  const result = await page.evaluate(() =>
    window.fstgAgent!.callTool('preview_style', {
      styleId: 'cottage-garden',
      scope: 'yard',
      seed: 1,
      noCare: true,
    }),
  );
  expect(result).toMatchObject({
    status: 'unavailable',
    note: expect.stringContaining('Tentative layout'),
    care: { chosen: [], missingData: expect.arrayContaining(['common-milkweed']) },
  });
});
