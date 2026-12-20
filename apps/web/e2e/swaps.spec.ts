import { expect, test } from '@playwright/test';
import { setMode } from './plan';
test('Find a swap compares forms and previews only', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (process.env.VISION_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        animations: 'disabled',
        scale: 'css',
        path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${name}.png`,
      });
    }
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.getByRole('heading', { name: 'Demo yard (invented)' })).toBeVisible();
  const summary = () => page.evaluate(() => window.fstgAgent!.callTool('get_plan_summary'));
  const before = await summary();
  const swaps = await page.evaluate(() =>
    window.fstgAgent!.callTool('find_swaps', { itemId: 'wild-bergamot-ribbon' }),
  );
  const first = (swaps.candidates as { name: string }[])[0]!;
  const review = await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'));
  expect(review.layers).toContainEqual(
    expect.objectContaining({ formMix: expect.objectContaining({ button: expect.any(Number) }) }),
  );
  await setMode(page, 'Plant', info.project.name === 'phone');
  await page.getByRole('tab', { name: /Plants/ }).click();
  await page.getByLabel('Search plants').fill('wild bergamot');
  await page.getByRole('button', { name: 'Info about Wild bergamot' }).click();
  await expect(page.locator('.infocard [data-form="button"]')).toBeVisible();
  await page
    .getByTestId('card-photo')
    .locator('img')
    .first()
    .evaluate((img) => (img as HTMLImageElement).decode());
  await shot('card');
  await page.locator('.infocard').getByText('Find a swap').click();
  const choice = page.locator('.swap-choice').first();
  await expect(choice).toContainText(first.name);
  await expect(choice.locator('svg').nth(1)).toBeVisible();
  await expect(choice).toContainText('Toxicity');
  await expect(page.locator('.infocard footer')).toBeHidden();
  await expect(choice).toContainText(/shorter|taller|Same height/);
  await expect(page.locator('dialog.shape-swap')).not.toContainText('Minnesota special concern');
  await page.locator('.swap-choice').nth(1).getByText('Preview swap').click({ trial: true });
  await shot('swap');
  await choice.getByText('Preview swap').click();
  const preview = page.locator('.ai-preview').first();
  await expect(preview).toContainText(first.name);
  await expect(preview).toContainText('1 changed');
  await shot('preview');
  expect(await summary()).toEqual(before);
  await preview.getByText('Reject').click();
  expect(await summary()).toEqual(before);
});
