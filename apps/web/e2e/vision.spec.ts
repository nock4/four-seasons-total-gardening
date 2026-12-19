import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
test('picture tools frame the current garden and return a pair before approval', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  const dir = info.project.name === 'desktop' && process.env.VISION_SHOTS;
  const review = await page.evaluate(() => window.fstgAgent!.callTool('get_design_review'));
  expect(review.calendar).toHaveLength(12);
  if (dir) writeFileSync(`${dir}/review.json`, JSON.stringify(review));
  for (const [label, input] of [
    ['whole', { view: 'whole' }],
    ['winter', { view: 'winter-ink' }],
    ['july', { view: 'month', month: 7 }],
    ['bed', { view: 'bed', bed: 1 }],
    ['rect', { view: 'rect', rect: { x: 2, y: 2, w: 3, h: 4 } }],
    ['front-door', { vantage: 'front-door', month: 7, plantAge: 'year3' }],
  ] as const) {
    const start = Date.now();
    const result = await page.evaluate(
      (input) =>
        window.fstgAgent!.callTool('vantage' in input ? 'get_3d_view' : 'get_plan_image', input),
      input,
    );
    if (
      label === 'front-door' &&
      result.error &&
      !(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
    )
      continue;
    expect(result).toMatchObject({
      caption: expect.any(String),
      summary: { beds: expect.any(Array) },
      image: { mimeType: 'image/png' },
    });
    const image = result.image as { data: string; width: number; height: number };
    const bytes = Buffer.from(image.data, 'base64');
    expect(image.data.startsWith('iVBOR')).toBe(true);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.length).toBeLessThanOrEqual(600000);
    expect(Math.max(image.width, image.height)).toBeLessThanOrEqual(1280);
    if (dir && label !== 'rect') {
      console.log(label, image.width, image.height, bytes.length, Date.now() - start);
      writeFileSync(`${dir}/shots/${label}.png`, bytes);
    }
  }
  const pair = await page.evaluate(() =>
    window.fstgAgent!.callTool('propose_changes', {
      note: 'A bench',
      commands: [
        { type: 'placeObject', object: { id: 'seat', typeId: 'bench', at: [3, 3], rotation: 0 } },
      ],
    }),
  );
  expect(pair.status).toBe('preview');
  const images = [pair.before, pair.after].map(
    (p) => (p as { image: { data: string } }).image.data,
  );
  expect(images.every((i) => i.startsWith('iVBOR'))).toBe(true);
  expect(images[0] === images[1]).toBe(false);
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
});
