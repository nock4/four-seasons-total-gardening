import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const goal = 'Make a quiet spot to watch pollinators';
const steps = ['bench', 'birdbath'].map((typeId, i) => ({
  note: i ? 'Add water for birds.' : 'Set a bench by the meadow.',
  commands: [
    { type: 'placeObject', object: { id: `rest-${i}`, typeId, at: [2 + i * 2, 3], rotation: 0 } },
  ],
}));
test('plan a bigger change, fix it, approve once and undo', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  const summary = () => page.evaluate(() => window.fstgAgent!.callTool('get_plan_summary', {}));
  await expect(page.locator('.topbar')).toBeVisible();
  const before = await summary();
  await page.getByRole('tab', { name: /Ask AI/ }).click();
  const shot = async (name: string, selector: string) => {
    if (!process.env.A6_SHOTS) return;
    await page
      .locator(selector)
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `${process.env.A6_SHOTS}/${info.project.name}-${name}.png`,
      animations: 'disabled',
      scale: 'css',
    });
  };
  await page.getByText('Use a desktop AI app', { exact: true }).click();
  await shot('other', '.ask-ai button');
  await page.getByText('Plan a bigger change', { exact: true }).click();
  await page.locator('#ai-ask').fill(goal);
  await page.getByLabel(/spend on new plants/).fill('15000');
  await page
    .getByLabel(/Bed 01/)
    .first()
    .check();
  await expect(
    page.getByLabel(/Avoid plants that are toxic or not yet safety-checked/),
  ).toBeAttached();
  await shot('goal', '.ask-ai input[inputmode=numeric]');
  await page.getByRole('button', { name: 'Copy request', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('PLAN A BIGGER CHANGE');
  if (process.env.A6_SHOTS && info.project.name === 'desktop')
    writeFileSync(
      `${process.env.A6_SHOTS}/../brief.txt`,
      await page.evaluate(() => navigator.clipboard.readText()),
    );
  const check = async (list: unknown[]) => {
    await page.locator('#ai-reply').fill(JSON.stringify({ goal, steps: list }));
    await page.getByText('Check the changes', { exact: true }).click();
  };
  await check([
    steps[0],
    { note: 'Remove the bed', commands: [{ type: 'removeItem', id: 'front-bed' }] },
  ]);
  await expect(page.locator('.ai-errors')).toContainText('Step 2 stopped');
  await shot('refusal', '.ai-errors');
  await check(
    Array.from({ length: 12 }, (_, i) => ({
      note: `Seat ${i}`,
      commands: [
        {
          type: 'placeObject',
          object: { id: `seat-${i}`, typeId: 'bench', at: [2 + i, 3], rotation: 0 },
        },
      ],
    })),
  );
  await page.getByLabel('Steps to apply').selectOption('11');
  await expect(page.getByText('Apply only steps 1–11')).toBeInViewport({ ratio: 1 });
  await page.locator('.ask-ai .ai-actions').getByText('Reject').click();
  await check(steps);
  await expect(page.locator('.plan-review')).toContainText('Constraint check');
  await expect(page.locator('.plan-review')).toContainText('No new plants');
  for (const button of await page.locator('.ask-ai .ai-actions button').all())
    await expect(button).toBeInViewport({ ratio: 1 });
  await shot('preview', '.ask-ai .ai-preview');
  const thumbnails = page.locator('.plan-thumb img');
  await expect(thumbnails).toHaveCount(2);
  for (const img of await thumbnails.all())
    expect((await img.boundingBox())!.height).toBeGreaterThanOrEqual(120);
  await thumbnails.last().click();
  await expect(page.locator('.plan-zoom')).toBeVisible();
  await page.locator('.plan-zoom button').click();
  expect(await summary()).toEqual(before);
  await page.locator('.ask-ai .ai-preview').getByText('Apply changes', { exact: true }).click();
  expect(await summary()).not.toEqual(before);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(summary).toEqual(before);
});
test('page agent checks steps and opens a preview only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the demo yard/ }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  const result = await page.evaluate(
    async ({ goal, steps }) => {
      const call = window.fstgAgent!.callTool;
      await call('start_plan_session', { goal });
      for (const step of steps) await call('add_step', step);
      const state = await call('get_session_state', {});
      const final = await call('finish_session', {});
      return [state.completed, final.status, !!final.after];
    },
    { goal, steps },
  );
  expect(result).toEqual([steps.map((s) => s.note), 'preview', true]);
  await page.locator('.ask-ai .ai-preview').getByText('Apply only step 1').click();
});
