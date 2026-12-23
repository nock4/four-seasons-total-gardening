import { test, expect } from '@playwright/test';
import { setMode, settlePlan } from './plan';
test('log a visit, revisit a patch and see its edge', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (!process.env.I3_SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.I3_SHOTS}/${info.project.name}-${name}.png`,
      animations: 'disabled',
      scale: 'css',
    });
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await setMode(page, 'Plant', info.project.name === 'phone');
  await settlePlan(page);
  await page.locator('svg.plan [data-id=wild-bergamot-ribbon]').first().press('Enter');
  await page.getByText('Log what I see', { exact: true }).click({ timeout: 4000 });
  await expect(page.getByLabel('Planted group').locator('option:checked')).toContainText(
    'Wild bergamot',
  );
  for (const option of await page.getByLabel('Planted group').locator('option').all()) {
    await expect(option).toHaveText(/^\d+ · .+/);
    expect(await option.innerText()).not.toContain(await option.getAttribute('value'));
  }
  await page.locator('.field-book').getByText('Close').click();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Observations' }).click();
  await page.locator('.field-book').getByText('Log what I see').click();
  await page.getByText('Spreading past here').click();
  await page.getByLabel('Note (optional)').fill('Two stems beyond the path');
  await expect(page.locator('input[type=radio]:checked')).toHaveCount(1);
  await expect(page.locator('.field-book input[type=file]')).toHaveAttribute(
    'capture',
    'environment',
  );
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 12;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#647748';
    ctx.fillRect(0, 0, 12, 12);
    ctx.fillStyle = '#ffe482';
    ctx.fillRect(4, 4, 4, 4);
    return canvas.toDataURL('image/jpeg').split(',')[1]!;
  });
  const jpeg = Buffer.from(bytes, 'base64');
  const tag = Buffer.from('Exif\0\0GPS-private');
  const input = Buffer.concat([
    jpeg.subarray(0, 2),
    Buffer.from([255, 225, 0, tag.length + 2]),
    tag,
    jpeg.subarray(2),
  ]);
  await page
    .locator('.field-book input[type=file]')
    .setInputFiles({ name: 'garden.jpg', mimeType: 'image/jpeg', buffer: input });
  await expect(page.getByAltText('Selected photo')).toBeVisible();
  await shot('log');
  await page.locator('.photo-row button').click();
  await expect(page.getByAltText('Selected photo')).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Take photo').click();
  await (await chooser).setFiles({ name: 'garden.jpg', mimeType: 'image/jpeg', buffer: input });
  await expect(page.getByAltText('Selected photo')).toBeVisible();
  await page.getByText('Save observation').click();
  await expect(page.locator('.visit')).toContainText('What changed?');
  await expect(page.locator('.field-book img')).toBeVisible();
  expect(
    await page
      .locator('.field-book img')
      .evaluate(async (img) =>
        new TextDecoder()
          .decode(await (await fetch((img as HTMLImageElement).src)).arrayBuffer())
          .includes('Exif'),
      ),
  ).toBe(false);
  await shot('week');
  await page.getByLabel('Show observations by').selectOption('Month');
  await page.getByText('Show on plan (1)').click();
  await settlePlan(page);
  await expect(page.getByTestId('spread-trace')).toBeVisible();
  await expect(page.getByTestId('spread-trace')).toHaveCSS('stroke', 'rgb(113, 54, 162)');
  await expect(page.locator('svg.plan [aria-label=Observations] text')).toHaveText(
    /[A-Z][a-z]{2} \d+/,
  );
  await shot('layer');
  for (const name of ['get_observations', 'get_design_review'] as const) {
    const result = await page.evaluate((n) => window.fstgAgent!.callTool(n, {}), name);
    expect(JSON.stringify(result.observations)).toContain('Spreading past here');
    expect(JSON.stringify(result)).not.toMatch(/Two stems|GPS-private|image\/jpeg/);
  }
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('spread-trace')).toHaveCount(0);
});
