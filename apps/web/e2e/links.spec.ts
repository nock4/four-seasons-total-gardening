import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { deflateRawSync } from 'node:zlib';
function link(kind: string, value: unknown) {
  return `/#/${kind}?v=1&d=${deflateRawSync(JSON.stringify(value)).toString('base64url')}`;
}
async function shot(page: Page, info: TestInfo, name: string) {
  if (process.env.VISION_SHOTS) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.querySelectorAll('dialog img'), (img) =>
          (img as HTMLImageElement).decode(),
        ),
      );
    });
    await page.screenshot({
      path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-${name}.png`,
      scale: 'css',
      animations: 'disabled',
    });
  }
}
const request = {
  note: 'A bench beside the walk.',
  commands: [
    { type: 'placeObject', object: { id: 'seat-link', typeId: 'bench', at: [2, 3], rotation: 0 } },
  ],
};
test('choose, reject, paste and apply a garden link', async ({ page }, info) => {
  await page.goto('/#/demo');
  await expect(page.locator('.topbar')).toBeVisible();
  const summary = () => page.evaluate(() => window.fstgAgent!.callTool('get_plan_summary'));
  const before = await summary();
  const { link: url } = await page.evaluate(
    (input) => window.fstgAgent!.callTool('make_proposal_link', input),
    request,
  );
  expect(await summary()).toEqual(before);
  if (typeof url !== 'string') throw Error('Missing proposal URL');
  const path = '/' + new URL(url).hash;
  const modal = page.locator('dialog.link-preview');
  await page.goto(path);
  await expect(modal.getByLabel('Garden')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  await expect(modal).toContainText(
    'A shared suggestion adds: A bench beside the walk. Choose the garden to add it to.',
  );
  await shot(page, info, 'choose');
  await modal.getByText('Preview changes').click();
  await expect(modal.getByText('Apply', { exact: true })).toBeVisible();
  await shot(page, info, 'preview');
  await modal.getByText('Reject').click();
  expect(await summary()).toEqual(before);
  await page.getByRole('tab', { name: /Ask AI/ }).click();
  await page.getByLabel('Paste the AI reply').fill(url);
  await page.getByRole('button', { name: 'Check the changes' }).click();
  await modal.getByText('Reject').click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Explore the demo yard' })).toBeVisible();
  await expect(modal).toHaveCount(0);
  await page.goto(path);
  await modal.getByText('Preview changes').click();
  await modal.getByText('Apply', { exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(JSON.stringify(await summary())).toContain('seat-link');
});
test('starter preview resolves plant names and saves separately', async ({ page }, info) => {
  const polygon = [
    [1, 1],
    [8, 1],
    [8, 6],
    [1, 6],
  ];
  await page.goto(
    link('plan', {
      lot: [10, 8],
      note: 'Wild bergamot among prairie grasses.',
      commands: [
        { type: 'addBed', bed: { id: 'front', label: 'Front bed', polygon } },
        { type: 'fillMatrix', fill: { id: 'grass', speciesId: 'Prairie dropseed', polygon } },
        {
          type: 'drawDrift',
          id: 'flowers',
          speciesId: 'wild bergamot',
          polygon: [
            [2, 2],
            [5, 2],
            [6, 4],
            [3, 5],
          ],
        },
      ],
    }),
  );
  const save = page.getByText('Save as a new garden');
  await expect(save).toBeVisible();
  await shot(page, info, 'plan');
  await save.click();
  await expect(page.locator('.topbar')).toBeVisible();
  await page.reload();
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(save).toHaveCount(0);
});
test('rejects unknown edits and treats a note as text', async ({ page }) => {
  const note = '<script>alert(1)</script>';
  await page.goto(
    link('propose', { revision: 'old', note, commands: [{ type: 'changeSettings' }] }),
  );
  await expect(page.locator('dialog')).toContainText(note);
  await expect(page.locator('dialog script')).toHaveCount(0);
  await page.getByText('Try the demo yard').click();
  await expect(page.locator('dialog [role=alert]')).toContainText('changeSettings');
});
