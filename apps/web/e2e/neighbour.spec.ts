import { test, expect } from '@playwright/test';
test('Good-neighbour kit: city, heights, print and preview', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (process.env.VISION_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${name}.png`,
        animations: 'disabled',
        scale: 'css',
      });
    }
  };
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await (
    info.project.name === 'phone'
      ? page.getByRole('tab', { name: /Checks/ })
      : page.locator('.checks-badge')
  ).click();
  await page
    .getByText(/Good-neighbour kit/)
    .first()
    .click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(page.getByLabel('Height limit')).toHaveValue('0');
  await shot('check');
  await page.getByLabel('Height limit').selectOption('12');
  await expect(page.getByText('Over ·').first()).toBeVisible();
  await button('Local rules').click();
  await expect(page.getByText(/Not checked yet/)).toBeVisible();
  await shot('other');
  await page.getByLabel('Michigan city').selectOption('East Lansing');
  await expect(page.getByText(/Turf: 6/)).toBeVisible();
  await shot('east');
  expect(
    await page.evaluate(() => window.fstgAgent!.callTool('get_neighbour_check')),
  ).toMatchObject({ localRules: { city: 'East Lansing' } });
  for (const [name, selector, file] of [
    ['Yard sign', '.yard-sign', 'sign'],
    ['About this garden', '.nb-about', 'about'],
  ] as const) {
    await button(name).click();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator(selector)).toBeVisible();
    await shot(file);
    if (info.project.name === 'desktop') {
      for (const format of ['A4', 'Letter'] as const) {
        const pdf = await page.pdf({
          format,
          margin: { top: '0.4in', bottom: '0.4in', left: '0.4in', right: '0.4in' },
        });
        expect(pdf.toString('latin1').match(/\/Type \/Page\b/g), file + format).toHaveLength(1);
      }
    }
    await page.emulateMedia({ media: 'screen' });
  }
  await button('Looks intentional').click();
  await button('Preview border').click();
  const preview = page.locator('.ai-preview').first();
  await expect(preview).toContainText('Neat edge');
  await shot('border');
  await preview.getByText('Reject').click();
});
