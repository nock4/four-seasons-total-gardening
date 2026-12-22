import { test, expect } from '@playwright/test';
import { newProject } from '../src/core/projectFile';

test('long names and single-bed estimates stay legible', async ({ page }) => {
  const name = 'PrairieGarden_SchoolyardHabitat_'.repeat(6);
  const p = newProject({ id: 'schoolyard', width: 60.96, depth: 91.44, name });
  p.planting.beds.push({ id: 'front', polygon: p.site.lot, label: 'SchoolyardHabitat_WestGarden' });
  p.planting.woody.push({ id: 'bush', speciesId: 'american-elderberry', at: [5, 5] });
  await page.goto('/');
  await page.getByTestId('start-import-input').setInputFiles({
    name: 'yard.fstg.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  });
  const title = page.locator('.topbar h1');
  await expect(title).toHaveAttribute('title', name);
  await expect(title).toHaveCSS('text-overflow', 'ellipsis');
  if (await page.getByRole('radio', { name: 'Plant', exact: true }).isVisible()) {
    await page.getByRole('radio', { name: 'Plant', exact: true }).click();
    await expect(page.locator('[data-tool="matrix"] .tl')).toHaveText('Ground cover');
  } else {
    await expect(page.getByRole('button', { name: 'Grid (Ground cover)' })).toBeVisible();
  }
  const menu = async (name: RegExp) => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await menu(/Phase it/);
  const sheet = page.locator('.phase-sheet');
  await expect(sheet).toContainText('60,000 sq ft');
  await expect(sheet).toContainText('only when you choose a prep method');
  await expect(sheet).toContainText('Plants only');
  await expect(sheet).not.toContainText(/\s[.,]/);
  await expect(sheet.locator('.phase-map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  for (const label of [/Plan sheet/, /Year one/]) {
    await menu(label);
    const heading = page.locator('.garden-heading').first();
    await expect(heading).toHaveAttribute('title', name);
    await expect(heading.locator('wbr').first()).toBeAttached();
    expect(
      await heading.evaluate(
        (el) => el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: /Back to the plan/ }).click();
  }
});
