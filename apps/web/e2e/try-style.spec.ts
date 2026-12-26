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
    const meadow = page.getByTestId('try-meadow');
    await expect(meadow).toContainText('mown path');
    await expect(page.getByTestId('try-alpine-garden')).toContainText('Preview not ready');
    expect(
      await meadow.locator('svg').evaluate((el) => el.getBoundingClientRect().height),
    ).toBeGreaterThan(180);
    expect(
      await modal
        .locator('.style-grid button')
        .evaluateAll((cards) =>
          cards.every(
            (c) => c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth + 1,
          ),
        ),
    ).toBe(true);
    await page.getByTestId('try-alpine-garden').click();
    await expect(button('Apply')).toHaveCount(0);
    await button('Styles').click();
    await expect(page.getByTestId('try-alpine-garden')).toHaveAttribute('aria-current', 'true');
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
