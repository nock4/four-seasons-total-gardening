import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('paste request first, attach PNG, inspect displaced groundcover', async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await page.getByRole('tab', { name: /Ask AI/ }).click();
  const shot = async (label: string) => {
    if (process.env.VISION_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        animations: 'disabled',
        scale: 'css',
        path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${label}.png`,
      });
    }
  };
  await page.getByRole('button', { name: /Critique how it looks/ }).click();
  await expect(page.locator('.ai-picture button:visible')).toHaveCount(1);
  await expect(page.getByLabel(/Include a picture/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy request' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'Critique how it looks',
  );
  await page.locator('.ai-picture img').evaluate((el: HTMLImageElement) => el.decode());
  await page.locator('.ai-picture').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('copy');
  await page.getByRole('button', { name: 'Copy picture', exact: true }).click();
  await expect(page.locator('.ai-picture')).toContainText('Picture copied');
  expect(await page.evaluate(async () => (await navigator.clipboard.read())[0]?.types)).toContain(
    'image/png',
  );
  await page.getByLabel('More picture options').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download picture', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('garden-plan.png');
  expect(
    readFileSync(await file.path())
      .toString('base64')
      .startsWith('iVBOR'),
  ).toBe(true);
  await page.reload();
  const demo = page.getByRole('button', { name: /Explore the demo yard/ });
  await expect(demo.or(page.locator('.topbar')).first()).toBeVisible();
  if (await demo.isVisible()) await demo.click();
  await expect(page.locator('.topbar')).toBeVisible();
  const result = await page.evaluate(() =>
    window.fstgAgent!.callTool('propose_changes', {
      note: 'Bench and bird bath',
      commands: [
        {
          type: 'placeObject',
          object: { id: 'seat', typeId: 'bench', at: [7.6, 4.5], rotation: 0 },
        },
        {
          type: 'placeObject',
          object: { id: 'bath', typeId: 'birdbath', at: [7.6, 6.3], rotation: 0 },
        },
      ],
    }),
  );
  expect(result.status).toBe('preview');
  const preview = page.locator('.ai-preview').first();
  await expect(preview).toContainText(/fewer groundcover plants/);
  await expect(page.getByTestId('displaced-area').first()).toBeVisible();
  await expect(page.getByTestId('displaced-area').first()).toHaveAttribute('fill', 'url(#cleared)');
  await expect(preview.getByTestId('ai-legend')).toContainText('stripes = cleared area');
  await expect(preview.getByTestId('ai-counts')).toHaveText(
    '2 added · 10 groundcover plants fewer (estimated)',
  );
  const table = preview.getByTestId('ai-delta');
  expect(
    await table.evaluate(
      (t) =>
        t.scrollWidth <= t.parentElement!.clientWidth &&
        t.getBoundingClientRect().right <= innerWidth,
    ),
  ).toBe(true);
  await expect(preview.getByRole('button', { name: 'Apply changes' })).toBeVisible();
  await expect(preview).toContainText('10 fewer groundcover plants');
  const row = table.getByRole('row', { name: /Plants/ });
  const digits = (await row.innerText()).replaceAll(',', '').match(/\d+/g)!.map(Number);
  expect(digits[0]! - digits[1]!).toBe(10);
  await expect(page.locator('svg.plan .labels')).toBeHidden();
  await shot('preview');
  await preview.getByRole('button', { name: 'Reject' }).click();
});
