import { expect, test } from '@playwright/test';
import { setMode } from './plan';
test('compare the same plants, pin, preview, apply and undo', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  async function shot(name: string) {
    if (process.env.VISION_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${name}.png`,
        animations: 'disabled',
        scale: 'css',
      });
    }
  }
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  const summary = () => page.evaluate(() => window.fstgAgent!.callTool('get_plan_summary'));
  const before = await summary();
  const options = await page.evaluate(() =>
    window.fstgAgent!.callTool('suggest_rhythms', { bedId: 'walk-bed' }),
  );
  expect(options.alternatives).toHaveLength(3);
  expect(options.alternatives).toContainEqual(
    expect.objectContaining({ image: expect.objectContaining({ mimeType: 'image/png' }) }),
  );
  await setMode(page, 'Plant', phone);
  await page.evaluate(() =>
    (window as unknown as { __fstgApp: { setState(s: object): void } }).__fstgApp.setState({
      selected: 'walk-bed',
      panel: 'details',
      sheetOpen: true,
      tool: 'select',
    }),
  );
  await page.getByText('Try another rhythm', { exact: true }).first().click();
  const dialog = page.locator('dialog.rhythm');
  await expect(dialog.locator('canvas')).toHaveCount(4);
  await shot('compare');
  const pin = dialog.locator('.rhythm-pins button').first();
  await pin.click();
  await expect(pin).toContainText('Pinned');
  await shot('pinned');
  await pin.click();
  await dialog.getByText('block', { exact: true }).click();
  await dialog.getByText('Preview block').click();
  const apply = page.getByRole('button', { name: 'Apply changes' }).first();
  await expect(apply).toBeVisible();
  await shot('picked');
  expect(await summary()).toEqual(before);
  await apply.click();
  expect((await summary()).summary).toContain('Design preference: block');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  expect(await summary()).toEqual(before);
});
