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
  async function checkCards() {
    const rendered = await dialog.locator('canvas').evaluateAll((nodes) =>
      nodes.map((canvas) => {
        if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected plan canvas');
        const counts: Record<string, number> = {};
        for (const { plant, countInGroup } of JSON.parse(canvas.dataset.groups!))
          counts[plant] = (counts[plant] ?? 0) + countInGroup;
        const ctx = canvas.getContext('2d')!,
          pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const colours = new Set<string>();
        for (let i = 0; i < pixels.length; i += 40)
          colours.add(`rgb(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]})`);
        const chips = Array.from(
          canvas.parentElement!.querySelectorAll('.rhythm-counts i'),
          (i) => ({
            label: i.parentElement!.ariaLabel,
            colour: getComputedStyle(i).backgroundColor,
          }),
        );
        return { counts, chips, painted: chips.every((c) => colours.has(c.colour)) };
      }),
    );
    expect(rendered[0]!.counts).toEqual(options.counts);
    expect(rendered[0]!.chips).toHaveLength(5);
    for (const card of rendered) {
      expect(card).toEqual(rendered[0]);
      expect(card.painted).toBe(true);
    }
    await expect(dialog.getByText('100% planted', { exact: true })).toHaveCount(4);
  }
  await checkCards();
  await shot('compare');
  const pin = dialog.locator('.rhythm-pins button').first();
  await pin.click();
  await expect(pin).toContainText('Pinned');
  await checkCards();
  await expect(dialog.locator('canvas[data-pins="1"]')).toHaveCount(4);
  await dialog
    .locator(phone ? '.rhythm-tabs' : '.rhythm-plans')
    .getByText('scatter', { exact: true })
    .click();
  await shot('scatter');
  await shot('pinned');
  await pin.click();
  await dialog
    .locator(phone ? '.rhythm-tabs' : '.rhythm-plans')
    .getByText('block', { exact: true })
    .click();
  await dialog.getByText('Preview block').click();
  const apply = page.getByRole('button', { name: 'Apply changes' }).first();
  await expect(apply).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bed = document
          .querySelector('[data-id="walk-matrix"] .matrix-ground')
          ?.getBoundingClientRect();
        const card = document.querySelector('.ai-float')?.getBoundingClientRect();
        const stage = document.querySelector('svg.plan')?.getBoundingClientRect();
        return !!(
          bed &&
          card &&
          stage &&
          bed.top > stage.top &&
          bed.height > stage.height * 0.5 &&
          bed.bottom + 24 < card.top
        );
      }),
    )
    .toBe(true);
  await shot('picked');
  expect(await summary()).toEqual(before);
  await apply.click();
  expect((await summary()).summary).toContain('Design preference: block');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  expect(await summary()).toEqual(before);
});
