import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import axe from 'axe-core';

test('aerial setup has no serious or critical axe violations', async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ content: axe.source });
  await page.getByRole('button', { name: /Open a saved garden/ }).click();
  await page.getByRole('button', { name: /Blank garden/ }).click();
  await page.getByRole('button', { name: 'Start from your address' }).click();
  await expect(page.getByTestId('aerial-dialog')).toBeVisible();
  await audit(page, 'aerial');
});
test('views, settings and panels have no serious or critical axe violations', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.addScriptTag({ content: axe.source });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('button', { name: /Demo yard/ }).click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await button('Project menu').click();
  await audit(page, 'menu');
  await page.getByRole('menuitem', { name: 'To do' }).click();
  await expect(page.locator('.todo')).toBeVisible();
  await audit(page, 'todo');
  await page.keyboard.press('Escape');
  await button('Project menu').click();
  await page.getByRole('menuitem', { name: 'Try a style' }).click();
  await expect(page.locator('.style-grid')).toBeVisible();
  await audit(page, 'style');
  await page.keyboard.press('Escape');
  for (const name of ['Side', '3D', 'Plan']) {
    await page.getByRole('radio', { name, exact: true }).click();
    if (name === '3D') {
      await expect(page.locator('.v3-canvas')).toBeVisible();
      await expect(page.locator('.v3-busy')).toHaveCount(0, { timeout: 30000 });
    }
    if (name === 'Side') await expect(page.locator('.side-sheet')).toBeVisible();
    if (name !== 'Plan') await audit(page, name);
    if (name === '3D') {
      await expect(page.locator('.v3-canvas')).toHaveAccessibleName(/Beds:/);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.getByRole('radio', { name: 'Showcase' })).toHaveCount(0);
      await audit(page, 'reduced');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    if (name === 'Side') await page.keyboard.press('Escape');
  }
  if (info.project.name === 'phone') await page.getByRole('tab', { name: 'Totals' }).click();
  const programs = page.locator('.programs > details > summary').first();
  await programs.click();
  await audit(page, 'programs');
  await page.getByRole('tab', { name: 'Ask AI' }).click();
  await audit(page, 'ai');
});
import { setMode } from './plan';
test('keyboard opens and dismisses project menu and style dialog', async ({ page }, info) => {
  await page.goto('/#/demo');
  await expect(page.locator('svg.plan')).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Project menu' });
  for (let i = 0; i < 20 && !(await trigger.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  const first = page.getByRole('menuitem', { name: 'Try a style' });
  await expect(first).toBeFocused();
  if (process.env.AUDIT_DIR)
    await page.screenshot({
      path: `${process.env.AUDIT_DIR}/${info.project.name}-focus.png`,
      scale: 'css',
    });
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Save a copy' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.try-style')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

async function audit(page: Page, screen: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const dir = process.env.AUDIT_DIR;
  const file = `${dir}/${test.info().project.name}-${screen.replace(/[^a-z0-9]+/gi, '-')}`;
  if (dir) {
    await page.screenshot({ path: file + '.png', scale: 'css', animations: 'disabled' });
    writeFileSync(file + '.txt', await page.locator('body').ariaSnapshot());
  }
  const issues = await page.evaluate(async () => {
    const results = await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run();
    return results.violations.map((v) => ({
      impact: v.impact,
      id: v.id,
      nodes: v.nodes.map((n) => [n.target, n.failureSummary]),
    }));
  });
  if (dir) writeFileSync(file + '.json', JSON.stringify(issues));
  expect
    .soft(
      issues.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      screen,
    )
    .toEqual([]);
}

test('start, first-run steps and summary have no serious or critical axe violations', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.addScriptTag({ content: axe.source });
  await audit(page, 'start');
  await page.getByRole('button', { name: /Design my yard/ }).click();
  await audit(page, 'address');
  await page.getByTestId('fr-to-drawings').click();
  await audit(page, 'lot sizes');
  await page.getByTestId('fr-lot-small').click();
  const map = page.getByTestId('fr-keyboard');
  await map.press('Enter');
  await expect(page.getByTestId('fr-bed')).toBeVisible();
  await map.press('ArrowRight');
  await audit(page, 'placement');
  await page.getByTestId('fr-next').click();
  for (const name of [/Shade/, /Heavy clay/, /Woodland/, /Some/]) {
    const option = page.getByRole('radio', { name });
    await expect(option).toBeVisible();
    await audit(page, String(name));
    await option.click();
  }
  await expect(page.getByTestId('summary-line')).toBeVisible();
  await audit(page, 'summary');
});

test('editor and plant card have no serious or critical axe violations', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.addScriptTag({ content: axe.source });
  await page.getByRole('button', { name: /Demo yard/ }).click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await audit(page, 'editor');
  await setMode(page, 'Plant', test.info().project.name === 'phone');
  await page.getByRole('tab', { name: /Plants/ }).click();
  await page.getByLabel('Search plants').fill('wild bergamot');
  await page.getByRole('button', { name: 'Info about Wild bergamot' }).click();
  await expect(page.getByTestId('card-photo')).toBeVisible();
  const card = page.getByRole('dialog', { name: 'Wild bergamot' });
  await expect(card.getByText(/Toxicity not checked yet/)).toBeVisible();
  await card.getByRole('button', { name: 'Flowers', exact: true }).click();
  await expect(card.getByText(/Kevin Ellis, CC BY 4.0/)).toBeVisible();
  await expect(card.getByText(/Some values are estimates/)).toBeVisible();
  await expect(card).not.toContainText(/not (known to be )?toxic/i);
  await audit(page, 'plant card');
});
