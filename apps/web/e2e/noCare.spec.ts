import { test, expect } from '@playwright/test';
const shots = process.env.CARE_SHOTS;
for (const [yard, hours, texture, drainage, moisture] of [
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
    await click('Create garden');
    await click('Try a style');
    const modal = page.getByRole('dialog', { name: 'Try a style' });
    const toggle = modal.getByLabel('No mowing, weeding or watering');
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    if (!(await modal.locator('.care-fields').count())) await click('Site details');
    await expect(modal.locator('.care-fields select')).toHaveCount(4);
    await shot('site');
    for (const [i, v] of [hours, texture, drainage, moisture].entries())
      await modal.locator('.care-fields select').nth(i).selectOption(v);
    await click('Done with site details');
    await page.getByTestId('try-cottage-garden').click();
    await expect(modal.getByText(/Care after year 2/)).toBeVisible();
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
    await modal.getByRole('button', { name: 'Apply' }).click();
    await click('Project menu');
    await page.getByRole('menuitem', { name: 'To do' }).click();
    await expect(page.getByText(/Water new plants and pull weeds/).first()).toBeVisible();
    await shot('todo');
  });
}
