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
    await page.getByPlaceholder(/Back door/).fill('Back door width 0.9 m');
    await shot('photos');
    await page.getByText('1. Copy the request').click();
    await expect(page.getByText('✓ Copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      'Back door width 0.9 m',
    );
    await page.getByLabel(/Paste the reply/).fill(JSON.stringify(reply));
    await shot('paste');
    await page.getByText('Preview on plan').click();
    const corner = page.getByTestId('yard-corner').first();
    await expect(corner).toBeVisible();
    await shot('preview');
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
    await shot('applied');
    await (
      phone
        ? page.getByRole('tab', { name: /Things to check|Tips/ })
        : page.locator('.checks-badge')
    ).click();
    await expect(page.getByText('Estimated from photos', { exact: true })).toBeVisible();
    await shot('checks');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('svg.plan text').filter({ hasText: 'lawn' })).toHaveCount(0);
  });
