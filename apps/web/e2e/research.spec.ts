import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
test('fresh research reply: preview, apply, suggest privately and undo', async ({
  page,
  context,
}, info) => {
  const dir = process.env.RESEARCH_SHOTS;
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
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Show the changes on the plan' }).click();
    await expect(page.locator('.ai-float')).toBeVisible();
    await shot('plan');
  }
  await apply.click();
  const card = page.locator('.infocard');
  await expect(card).toContainText('Your AI says not native');
  await shot('card');
  const suggest = page.getByText('Suggest this plant for everyone');
  await suggest.click();
  await page.getByText('Open GitHub form').scrollIntoViewIfNeeded();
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
