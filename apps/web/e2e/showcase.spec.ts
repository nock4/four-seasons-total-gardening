import { test, expect } from '@playwright/test';

test('walk the showcase garden from summer to winter', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const shot = async (label: string) => {
    if (process.env.G1_SHOTS) {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${process.env.G1_SHOTS}/${info.project.name}-${label}.png`,
        animations: 'disabled',
        scale: info.project.name === 'frame' ? 'device' : 'css',
      });
    }
  };
  await page.goto('/');
  await button(/^Open a saved garden$/).click();
  await button('Explore the showcase garden').click();
  // The first visit imports, builds and saves the showcase before drawing the beds.
  await expect(page.locator('.matrix-ground')).toHaveCount(4, { timeout: 15000 });
  for (const [value, name] of [
    ['1', 'January'],
    ['7', 'July'],
    ['10', 'October'],
  ] as const) {
    const month = page.getByLabel('Plan month', { exact: true });
    if (await month.isVisible()) await month.selectOption(value);
    else await button(name).click();
    await expect(page.getByTestId('month-legend')).toContainText(name);
    if (value !== '1') await shot(name);
  }
  await button('Winter ink').click();
  const whole = await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'));
  const counts = (whole.winterStructure as { counts: Record<string, number> }).counts;
  await expect(page.locator('.snow canvas')).toHaveAttribute(
    'data-marks',
    String(Object.values(counts).reduce((a, b) => a + b, 0)),
  );
  await shot('winter');
  await button('Done').click();
  const view = async () => {
    await page.getByRole('radio', { name: '3D', exact: true }).click();
    await page.waitForFunction(() =>
      (window as unknown as { __fstg3d?: { ready(): boolean } }).__fstg3d?.ready(),
    );
  };
  await view();
  if (process.env.G1_SHOTS)
    console.log(
      await page.evaluate(() =>
        (window as unknown as { __fstg3d: { info(): unknown } }).__fstg3d.info(),
      ),
    );
  await shot('summer');
  await page.getByRole('radio', { name: 'Showcase' }).click();
  await expect(page.locator('.mode-showcase canvas')).toBeVisible();
  await page.waitForFunction(
    () =>
      Math.abs(
        (window as unknown as { __fstg3d: { camera(): { y: number } } }).__fstg3d.camera().y - 1.6,
      ) < 0.001,
  );
  await shot('path');
  await page.getByRole('radio', { name: 'Orbit' }).click();
  await page.waitForFunction(
    () => (window as unknown as { __fstg3d: { camera(): { y: number } } }).__fstg3d.camera().y > 10,
  );
  await shot('orbit');
  expect(errors).toEqual([]);
  if (process.env.G1_SHOTS) {
    await page.goto('/');
    await button('How it works').click();
    await expect(page.getByText('Showcase garden', { exact: true })).toBeVisible();
    await shot('learn');
    await button('Close').click();
    await button(/Pick a ready-made plan/).click();
    await page.locator('[data-starter="prairie-matrix"]').click();
    await expect(page.getByTestId('starter-summary')).toBeVisible();
    await page.locator('#starter-h').evaluate((el) => el.scrollIntoView());
    await shot('preview');
    await page.goto('/');
    await button('Explore the demo yard').click();
    await view();
    await shot('old');
  }
});
