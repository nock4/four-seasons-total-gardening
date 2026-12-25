import { test, expect } from '@playwright/test';
import summer from './yard-summer.json' with { type: 'json' };
import fall from './yard-fall.json' with { type: 'json' };
for (const [season, reply] of Object.entries({ summer, fall }))
  test(`yard sketch ${season}`, async ({ page, context }, info) => {
    const phone = info.project.name === 'phone';
    const shot = async (name: string) => {
      if (process.env.YARD_SHOTS && season === 'summer')
        await page.screenshot({
          path: `${process.env.YARD_SHOTS}/${info.project.name}-${name}.png`,
          scale: 'css',
          animations: 'disabled',
        });
    };
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await page.getByRole('button', { name: /Design my yard/ }).click();
    await shot('entry');
    await page.getByText('Start from photos of my yard').click();
    const width = page.locator('.yard-width input');
    await expect(width).toHaveValue('');
    expect((await width.boundingBox())!.width).toBeGreaterThan(100);
    await shot('photos');
    await page.getByLabel('Lot width units').selectOption('m');
    await width.fill('18');
    await page.getByText('Copy message for your AI').click();
    await expect(page.getByText('Copied ✓')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Lot width 18 m');
    await page.getByLabel(/Paste the whole reply/).fill(JSON.stringify(reply));
    await page.getByLabel(/Paste the whole reply/).evaluate((el) => (el.scrollTop = 0));
    await shot('paste');
    await page.getByText('Preview on plan').click();
    const corner = page.getByTestId('yard-corner').first();
    await expect(page.getByTestId('yard-lot')).toBeVisible();
    await expect(corner).toHaveCount(0);
    await shot('preview');
    await page.getByTestId('yard-lot').click({ position: { x: 4, y: 4 } });
    await expect(corner).toBeVisible();
    const box = (await corner.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 7, y - 7, { steps: 4 });
    await page.mouse.up();
    await expect(corner).not.toHaveAttribute('cx', '0');
    await page.getByText('Apply sketch').click();
    await expect(page.locator('svg.plan').first()).toBeVisible();
    await expect(page.locator('svg.plan text').filter({ hasText: 'lawn' }).first()).toBeVisible();
    const note = page.locator('.yard-estimate');
    await expect(note).toBeVisible();
    await shot('applied');
    await (
      phone
        ? page.getByRole('tab', { name: /Things to check|Tips/ })
        : page.locator('.checks-badge')
    ).click();
    await expect(page.getByText('Estimated from photos', { exact: true })).toBeVisible();
    await shot('checks');
    await page.keyboard.press('Escape');
    await note.getByRole('button').click();
    await expect(note).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(note).toBeVisible();

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('svg.plan text').filter({ hasText: 'lawn' })).toHaveCount(0);
  });
