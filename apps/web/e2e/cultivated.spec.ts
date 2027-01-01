import { test, expect } from '@playwright/test';
for (const width of [390, 1440])
  test(`Kitchen crops and sources at ${width}`, async ({ page }) => {
    page.setDefaultTimeout(6000);
    const shot = async (name: string) => {
      if (process.env.CROP_SHOTS) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: `${process.env.CROP_SHOTS}/${name}-${width}.png`,
          animations: 'disabled',
        });
      }
    };
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await click('Open a saved garden');
    await page.getByRole('button', { name: /Blank garden/ }).click();
    await click('Create garden');
    await click('Try a style');
    const modal = page.getByRole('dialog', { name: 'Try a style' });
    const toggle = modal.getByLabel('Include plants marked (not native)');
    await expect(toggle).not.toBeChecked();
    await page.getByTestId('try-kitchen-garden').click();
    await expect(modal.getByText('Tomato', { exact: true })).toHaveCount(0);
    await shot('off');
    await toggle.check();
    await expect(modal.locator('.crop-preview')).toContainText('Tomato');
    await expect(
      modal.locator('[data-crop=solanum-lycopersicum][data-stage=harvest]').first(),
    ).toBeVisible();
    await expect(modal.locator('[data-form=tomato]').first()).toBeVisible();
    await shot('on');
    if (process.env.CROP_SHOTS) {
      for (const id of ['herb-garden', 'potager', 'cutting-garden', 'kitchen-garden']) {
        await modal.getByRole('button', { name: 'Styles', exact: true }).click();
        await page.getByTestId('try-' + id).click();
        await expect(modal.locator('.crop-preview')).toBeVisible();
        await expect(modal.locator('[data-crop]').first()).toBeVisible();
        await shot(id);
        await modal.getByRole('button', { name: '3D', exact: true }).click();
        await expect(modal.locator('canvas')).toBeVisible();
        await expect(modal.locator('.v3-busy')).toHaveCount(0, { timeout: 30000 });
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        await shot(id + '-3d');
      }
    }
    await modal.getByRole('button', { name: 'Apply' }).click();
    await page.getByRole('tab', { name: /Plants/ }).click();
    await page.getByLabel('Plant category').selectOption('vegetable');
    await page.getByLabel('Search plants').fill('Tomato');
    const row = page.locator('[data-sid="solanum-lycopersicum"]');
    await expect(row).toBeVisible();
    await shot('picker');
    await row.getByText('Not native', { exact: true }).click();
    await expect(row.locator('details[open] a').first()).toHaveAttribute('href', /^https:/);
    await row.getByText('Info', { exact: true }).click();
    const card = page.locator('.crop-card');
    await expect(card).toContainText('July');
    await card.getByText('Not native', { exact: true }).click();
    await expect(card.locator('.origin[open]')).toContainText('Checked 2026-12-26');
    const pets = card.locator('details').filter({ hasText: 'Risk to cats' });
    await expect(pets).not.toHaveAttribute('open');
    await pets.locator('summary').click();
    await expect(pets.locator('a')).toBeVisible();
    await expect(pets.locator('time')).toHaveText('Checked 2026-12-26');
    await expect(card).toContainText('about 65–75 days');
    await expect(card).toContainText('Edible: ripe fruit');
    await expect(card).toContainText('Leaves and stems are toxic');
    await expect(card).toContainText('from Peru');
    await expect(card).not.toContainText(
      /Parts flagged|modelled|Price not included|Edible parts: Not checked/,
    );
    for (const warning of await card.locator('.crop-flag').all()) {
      await expect(warning.locator('a').first()).toHaveAttribute('href', /^https:/);
      await expect(warning.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    }
    await card.getByText('Not native', { exact: true }).click();
    await card.getByText('Leaves and stems are toxic', { exact: true }).click();
    await expect(card.locator('details[open] a').first()).toBeVisible();
    await shot('card');
    await card.getByLabel('Close plant info').click();
    await page.locator('.palette').getByLabel('Include plants marked (not native)').uncheck();
    await expect(row).toHaveCount(0);
    await page
      .locator('[title="Things to check in this plan"], [role=tab][aria-label^="Things to check"]')
      .filter({ visible: true })
      .first()
      .click();
    const retained = page.locator('[data-check-crop="solanum-lycopersicum"]');
    await retained.getByText('Not native', { exact: true }).click();
    await expect(retained.locator('details[open] a').first()).toBeVisible();
  });
