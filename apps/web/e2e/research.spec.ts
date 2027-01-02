import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
test('fresh research reply: preview, apply, suggest privately and undo', async ({
  page,
  context,
}, info) => {
  const dir = process.env.RESEARCH_SHOTS;
  if (process.env.SMALL_DESKTOP && info.project.name === 'desktop')
    await page.setViewportSize({ width: 1280, height: 800 });
  if (process.env.SMALL_PHONE && info.project.name === 'phone')
    await page.setViewportSize({ width: 360, height: 740 });
  const shot = async (s: string) => {
    if (dir)
      await page.screenshot({
        scale: 'css',
        animations: 'disabled',
        path: `${dir}/${info.project.name}-${s}.png`,
      });
  };
  await context.grantPermissions(['clipboard-write', 'clipboard-read']);
  await page.goto('/');
  await page.getByRole('button', { name: /Demo yard/ }).click();
  await expect(page.locator('svg.plan')).toBeVisible();
  await page.evaluate(() =>
    Reflect.get(window, '__fstgApp').setState({ plantForm: { name: 'Cotinus coggygria' } }),
  );
  await page.getByText('Ask my AI', { exact: true }).click();
  await page.getByPlaceholder('Left of my front door').fill('left of my front door');
  await shot('brief');
  await page.getByText('Copy request and open Ask AI').click();
  await expect(page.getByLabel('Paste the AI reply')).toBeVisible();
  if (dir)
    writeFileSync(`${dir}/brief.txt`, await page.evaluate(() => navigator.clipboard.readText()));
  await page
    .getByLabel('Paste the AI reply')
    .fill(readFileSync(new URL('../test/research-reply.txt', import.meta.url), 'utf8'));
  await page.getByText('Check the changes', { exact: true }).click();
  const apply = page.getByText('Apply changes', { exact: true }).filter({ visible: true });
  await expect(apply).toBeVisible();
  await shot('preview');
  const preview = page.locator('.ai-preview:visible');
  await expect(preview).toContainText('European smoketree in Front meadow');
  await expect(preview).not.toContainText('user:');
  await expect(preview).toContainText('Removes 27 Little bluestem to make room.');
  if (info.project.name === 'phone') await expect(page.locator('.zoom button')).toHaveCount(3);
  for (const button of await page.locator('.zoom button').all()) {
    await expect(button).toBeInViewport({ ratio: 0.99 });
  }
  const costs = preview.getByRole('row', { name: /Cost estimate/ });
  for (const cell of await costs.locator('td:not(.ai-dd)').all()) {
    expect(
      await cell.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el.querySelector('strong') ?? el);
        return range.getClientRects().length;
      }),
    ).toBe(1);
  }
  await expect(preview).toContainText('wants average moisture; this spot is wet');
  if (info.project.name === 'phone') {
    await expect(page.locator('.plate-toggle')).toBeHidden();
    const table = preview.locator('.ai-delta');
    const actions = preview.locator('.ai-actions');
    await expect(actions).toBeInViewport({ ratio: 0.99 });
    await table.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(table).toBeInViewport({ ratio: 0.99 });
    await expect(actions).toBeInViewport({ ratio: 0.99 });
    expect(await table.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
      (await actions.boundingBox())!.y,
    );
    await shot('table');
    await apply.scrollIntoViewIfNeeded();
    await shot('actions');
  }
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Show the changes on the plan' }).click();
    await expect(page.locator('.ai-float')).toBeVisible();
    await shot('plan');
  }
  await apply.click();
  const card = page.locator('.infocard');
  await expect(card).toContainText('Your AI says not native');
  await expect(card).toContainText('Place another');
  await expect(card).toContainText('Native to Michigan?');
  await expect(card).toContainText('Yellow');
  await expect(card.getByText(/Sources checked 2026-12-31/)).toHaveCount(1);
  await shot('card');
  const suggest = page.getByText('Suggest this plant for everyone');
  await suggest.click();
  await page.getByText('Open GitHub form').scrollIntoViewIfNeeded();
  await expect(card).toContainText('Skin irritation warning: NC State Extension link');
  await expect(card).toContainText('GitHub account');
  await expect(card).toContainText(
    'Warnings are shared as their source links only, not the wording.',
  );
  const top = await page.locator('.topbar').boundingBox();
  expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(top!.y + top!.height);
  await expect(card.locator('header')).toBeInViewport({ ratio: 0.99 });
  await expect(card.getByRole('button', { name: 'Close plant info' })).toBeInViewport({
    ratio: 0.99,
  });
  await shot('suggest');
  await expect(card).not.toContainText(/you entered|not given|user:|Where to buy/);
  await expect(card).toContainText('May, Jun, Jul');
  await page.getByRole('button', { name: 'Close plant info' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(() =>
      page.evaluate(
        () => Reflect.get(window, '__fstgApp').getState().session.project.userPlants?.length ?? 0,
      ),
    )
    .toBe(0);
});
