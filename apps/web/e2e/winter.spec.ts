import { test, expect } from '@playwright/test';
test('winter drawing saves a window and previews an accent without planting', async ({
  page,
}, info) => {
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
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  const open = page.getByRole('button', { name: 'Winter ink', exact: true });
  await open.click();
  const dialog = page.locator('dialog.winter');
  await expect(dialog).toContainText('No winter record yet');
  const plan = dialog.locator('.snow canvas');
  await expect(plan).toBeVisible();
  await expect(plan).toHaveAttribute('aria-label', /\d+ × \d+ ft$/);
  const whole = await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'));
  const counts = (whole.winterStructure as { counts: Record<string, number> }).counts;
  await expect(plan).toHaveAttribute(
    'data-marks',
    String(Object.values(counts).reduce((a, b) => a + b, 0)),
  );
  await shot('ink');
  await page.getByLabel('Winter bed').selectOption('1');
  await dialog.getByText('View from a window').click();
  await page.getByLabel('House opening').selectOption('window-1');
  await expect(dialog).toContainText('In view from the kitchen window');
  await shot('cone');
  await dialog.getByText('Done').click();
  await expect(page.getByTestId('save-status')).toContainText('Saved');
  await page.evaluate(() => localStorage.setItem('fstg.units', 'm'));
  await page.reload();
  await open.click();
  await expect(dialog).toContainText('In view from the kitchen window');
  await expect(plan).toHaveAttribute('aria-label', /\d+ × \d+ m$/);
  const review = await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'));
  expect(review.winterStructure).toMatchObject({ views: [{ view: 1 }] });
  await page.getByLabel('Winter bed').selectOption('1');
  await dialog.getByText('Try a winter accent here').click();
  await plan.click();
  await expect(dialog.locator('.ghosts button').first()).toBeVisible();
  await shot('suggestions');
  await dialog.locator('.ghosts button').first().click();
  const preview = page.locator('.ai-preview').first();
  await expect(preview).toContainText('1 added');
  await shot('accent');
  await preview.getByRole('button', { name: 'Reject' }).click();
  expect(await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'))).toEqual(
    review,
  );
  if (process.env.VISION_SHOTS) {
    const picture = await page.evaluate(() =>
      window.fstgAgent!.callTool('get_3d_view', { vantage: 'front-door', month: 7 }),
    );
    await page.evaluate(
      async (data) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        img.style.cssText =
          'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#fafaf5;z-index:999999';
        document.body.append(img);
      },
      (picture.image as { data: string }).data,
    );
    await shot('door');
  }
});
