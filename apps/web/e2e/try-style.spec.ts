import { test, expect } from '@playwright/test';
for (const width of [390, 1440])
  test(`Try a style at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await click('Open a saved garden');
    await page.getByRole('button', { name: /Blank garden/ }).click();
    await click('Create garden');
    await click('Try a style');
    const modal = page.getByRole('dialog', { name: 'Try a style' });
    const button = (name: string) => modal.getByRole('button', { name, exact: true });
    await expect(page.getByTestId('try-meadow').locator('svg')).toHaveCSS('height', '105px');
    await page.getByTestId('try-alpine-garden').click();
    await expect(button('Apply')).toHaveCount(0);
    await button('Styles').click();
    await page.getByTestId('try-cottage-garden').click();
    await button('Current').click();
    await expect(button('Apply')).toBeDisabled();
    await button('Style').click();
    await button('Regenerate').click();
    await expect(modal.locator('.style-stage')).toHaveAttribute('data-seed', '2');
    await button('Apply').click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByTestId('plan-empty')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('plan-empty')).toBeVisible();
  });
