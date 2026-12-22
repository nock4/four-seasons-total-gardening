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
      ? page.getByRole('tab', { name: /Things to check/ })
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
  await expect(page.getByText(/State sources checked Dec 2026/)).toBeVisible();
  await expect(page.getByText(/Not legal advice/)).toBeVisible();
  await shot('other');
  for (const [city, lead] of [
    ['Traverse City', 'native plant lawns'],
    ['Ferndale', 'you can register'],
  ] as const) {
    await page.getByLabel('Michigan city').selectOption(city);
    const frame = page.locator('.nb-frame');
    await expect(frame).toHaveCount(1);
    await expect(frame.locator('strong')).toContainText(`City guidance says ${lead}`);
    await expect(frame).toContainText('checked Dec 21, 2026');
    await expect(frame.getByText(/Not legal advice/)).toHaveCSS(
      'font-size',
      await frame.evaluate((el) => getComputedStyle(el).fontSize),
    );
    await shot(city.replace(' ', ''));
  }
  await page.getByLabel('Michigan city').selectOption('East Lansing');
  await expect(
    page.getByText(/City guidance says lawn grass may not be taller than 6 in/),
  ).toBeVisible();
  await expect(page.locator('.nb-frame')).toContainText('Not legal advice');
  await expect(page.locator('.nb-frame a').first()).toContainText('Supporting Native Landscapes');
  await shot('east');
  expect(
    await page.evaluate(() => window.fstgAgent!.callTool('get_neighbour_check')),
  ).toMatchObject({ localRules: { city: 'East Lansing' } });
  await button('Yard sign').click();
  for (const [size, file, w, h] of [
    ['Letter', 'letter', 612, 792],
    ['12 × 18 in', 'tall', 864, 1296],
    ['Square · 6 in', 'square', 432, 432],
  ] as const) {
    await button(size).click();
    if (file === 'letter') {
      await page.locator('.yard-sign').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await shot('sign');
    }
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.yard-sign')).toBeVisible();
    await expect(page.locator('.yard-sign ellipse').first()).toHaveAttribute('fill', '#b9c8d3');
    expect(
      await page
        .locator('.yard-sign p')
        .evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
    ).toBeLessThan(1.1);
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      path: process.env.VISION_SHOTS
        ? `${process.env.VISION_SHOTS}/${info.project.name}-${file}.pdf`
        : undefined,
    });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(pdf.toString('latin1')).toContain(`/MediaBox [0 0 ${w} ${h}]`);
    await page.emulateMedia({ media: 'screen' });
  }
  for (const [name, selector, file] of [['About this garden', '.nb-about', 'about']] as const) {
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
