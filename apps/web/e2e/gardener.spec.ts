import { expect, test } from '@playwright/test';
import summer from './yard-summer.json' with { type: 'json' };

test('photo measurements and manual copy when clipboard is blocked', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', { value: undefined }),
  );
  await page.goto('/');
  await page.getByTestId('design-my-yard').click();
  await page.getByText('Start from photos of my yard').click();
  const width = page.locator('.yard-width input');
  await page.getByLabel('Lot width units').selectOption('m');
  await expect(width).toHaveAttribute('placeholder', '10–200');
  await width.fill('18');
  await page.getByText('Copy message for your AI').click();
  const message = page.getByRole('textbox', { name: 'Message for your AI' });
  await expect(message).toBeVisible();
  await expect(message).toBeFocused();
  expect(
    await message.evaluate((e: HTMLTextAreaElement) => e.selectionEnd - e.selectionStart),
  ).toBeGreaterThan(100);
  await page.getByLabel(/Paste the whole reply/).fill(JSON.stringify(summer));
  await page.getByText('Show on my plan').click();
  await expect(page.getByText('Yard width: ≈ 18 m')).toBeVisible();
});

test('empty planting dialog starts drawing', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Open a saved garden').click();
  await page.getByText('Blank garden').click();
  await page.getByText('Create garden').click();
  await page.getByLabel('Project menu').click();
  await page.getByRole('menuitem', { name: /Plant beds in a style/ }).click();
  await page.getByRole('button', { name: 'Draw a bed', exact: true }).click();
  await expect(page.getByText(/Tap the corners of a planting bed/)).toBeVisible();
});

test('starter: change area after failed fit, omit empty comparison and keep saved actions readable', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Privacy' })).toHaveCSS('align-items', 'center');
  await page.getByText('Pick a ready-made plan').click();
  await page.locator('[data-starter="rain-garden"]').click();
  await page.getByText('Open this plan').click();
  await page.getByLabel('Project menu').click();
  await page.getByRole('menuitem', { name: 'Try a style' }).click();
  await page.getByTestId('try-kitchen-garden').click();
  const dialog = page.getByRole('dialog', { name: 'Try a style' });
  await expect(dialog.getByText(/doesn’t fit here/)).toBeVisible();
  await expect(dialog.getByLabel('Area')).toBeVisible();
  await dialog.getByLabel('Include plants marked (not native)').check();
  await expect(dialog.getByText(/Native fruit only/)).toHaveCount(0);
  await dialog.getByText('Cancel').click();
  await page.getByRole('tab', { name: /Ask AI/ }).click();
  await page.getByLabel('Paste the AI reply').fill(
    JSON.stringify({
      commands: [
        {
          type: 'applyStarter',
          starterId: 'rain garden',
          beds: ['basin', 'rim'],
          upkeep: 'medium',
          budget: 'medium',
        },
      ],
    }),
  );
  await page.getByText('Check the changes').click();
  await expect(page.getByText('Your plan already matches this').first()).toBeVisible();
  await expect(page.getByTestId('ai-delta')).toHaveCount(0);
  await expect(page.getByLabel('Show the changes on the plan')).toHaveCount(0);
  await page.getByText('Dismiss', { exact: true }).first().click();
  await page.getByLabel('Back to start').click();
  const row = page.locator('.saved-list li').first();
  await expect(row).toBeVisible();
  expect(
    await row.evaluate((el) => {
      const [title, date, remove] = Array.from(el.children, (c) => c.getBoundingClientRect());
      return date.top >= title.bottom && remove.left >= date.right && remove.right <= innerWidth;
    }),
  ).toBe(true);
});
