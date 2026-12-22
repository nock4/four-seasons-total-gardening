import { test, expect, type Page, type Locator } from '@playwright/test';
import axe from 'axe-core';
import { settlePlan } from './plan';
async function audit(page: Page) {
  await page.addScriptTag({ content: axe.source });
  expect(
    await page.evaluate(async () =>
      (await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run()).violations
        .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
        .map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ),
  ).toEqual([]);
}
async function shot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((i) => i.getBoundingClientRect().top < innerHeight && i.offsetWidth)
        .map((i) => i.decode().catch(() => {})),
    );
  });
  await page.screenshot({
    path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png`,
    animations: 'disabled',
    scale: 'css',
  });
}
function own(page: Page, seed = false) {
  return page.evaluate(
    (seed) =>
      new Promise<string>((resolve, reject) => {
        const req = indexedDB.open('fstg');
        req.onsuccess = () => {
          const tx = req.result.transaction('projects', 'readwrite');
          const store = tx.objectStore('projects');
          const q = store.get(seed ? 'demo-yard' : 'personal');
          q.onsuccess = () => {
            const record = q.result;
            if (seed) {
              record.id = record.project.id = 'personal';
              record.name = record.project.name = 'Personal';
              store.put(record);
            }
            tx.oncomplete = () => resolve(JSON.stringify(record));
          };
          tx.onerror = reject;
        };
      }),
    seed,
  );
}
test('practice the six actions in the demo without touching another garden', async ({
  page,
}, info) => {
  const phone = info.project.name === 'phone';
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
  await page.route(/^https:\/\//, (r) => r.abort());
  await page.goto('/');
  await shot(page, 'start');
  const start = Date.now();
  let taps = 0;
  const tap = async (l: Locator) => {
    taps++;
    if (phone) await l.tap({ timeout: 8000 });
    else await l.click({ timeout: 8000 });
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await tap(button('Explore the demo yard'));
  await settlePlan(page);
  const before = await own(page, true);
  await expect(page.getByTestId('month-legend')).toContainText(/\d+ species lacks? winter data/);
  await expect(button('Fit to screen')).toBeVisible();
  await expect(button('Grid')).toBeVisible();
  if (phone) {
    const walk = await page.locator('.hard-walk').first().boundingBox();
    expect(walk).toBeTruthy();
    for (const mark of await page.locator('svg.plan [data-marker]').all()) {
      const m = (await mark.boundingBox())!;
      expect(
        m.x + m.width < walk!.x ||
          m.x > walk!.x + walk!.width ||
          m.y + m.height < walk!.y ||
          m.y > walk!.y + walk!.height,
      ).toBe(true);
    }
  }
  await shot(page, 'demo');
  await tap(button('Take the 2-minute tour'));
  const tour = page.getByTestId('tour');
  const marker = page.locator('.num-ring[data-marker]').first();
  const targets = [
    marker,
    phone ? page.getByLabel('Plan month', { exact: true }) : button('July'),
    page.getByRole(phone ? 'tab' : 'button', { name: /Things to check/ }).first(),
    page.getByRole('radio', { name: '3D', exact: true }),
    button('Ask AI for a bench'),
    tour.getByText('Year one', { exact: true }),
  ];
  const gold = 'rgb(209, 169, 58)';
  const checkSize = async (hit: Locator) => {
    const box = await hit.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(32);
    expect(box?.height).toBeGreaterThanOrEqual(32);
  };
  const step = async (n: number) => {
    await expect(tour).toContainText(`${n} of 6`);
    await expect(targets[n - 1]!).toBeInViewport();
    await expect(targets[n - 1]!).toHaveCSS(n === 1 ? 'fill' : 'background-color', gold);
    if (phone)
      await expect
        .poll(async () => {
          const pointer = await page.locator('.tour-pointer').boundingBox();
          const target = await targets[n - 1]!.boundingBox();
          if (!pointer || !target) return Infinity;
          return Math.hypot(
            pointer.x + pointer.width / 2 - target.x - target.width / 2,
            Math.min(
              Math.abs(pointer.y + pointer.height - target.y),
              Math.abs(pointer.y - target.y - target.height),
            ),
          );
        })
        .toBeLessThan(16);
    await shot(page, `step${n}`);
  };
  await settlePlan(page);
  await step(1);
  await audit(page);
  if (phone) await checkSize(page.locator('.marker-hit').first());
  await tap(marker);
  await step(2);
  const month = page.getByLabel('Plan month', { exact: true });
  if (await month.isVisible()) {
    await month.selectOption('7');
    taps += 2;
  } else await tap(button('July'));
  await step(3);
  await expect(page.getByTestId('month-legend')).toContainText('July');
  await tap(page.getByRole(phone ? 'tab' : 'button', { name: /Things to check/ }).first());
  await step(4);
  const checks = page.locator('.side .totals');
  await expect(checks).toContainText('Swamp milkweed patch is round');
  await expect(checks).not.toContainText(/aspect|swamp-milkweed-ribbon/);
  await shot(page, 'checks');
  await tap(page.getByRole('radio', { name: '3D', exact: true }));
  await expect(page.getByTestId('view3d')).toBeVisible();
  await expect(page.locator('.v3-busy')).toBeHidden({ timeout: 30000 });
  await step(5);
  await tap(button('Ask AI for a bench'));
  await expect(tour).toContainText('Review the bench');
  await expect(page.getByText(/Example AI reply: a patio bench/).first()).toBeVisible();
  await expect(button('Apply changes')).toHaveCSS('background-color', gold);
  await shot(page, 'reply');
  await tap(button('Apply changes'));
  await step(6);
  const bench = () =>
    page.evaluate(() =>
      JSON.stringify(
        (
          window as unknown as { __fstgApp: { getState(): { session: { project: unknown } } } }
        ).__fstgApp.getState().session.project,
      ).includes('lesson-seat-'),
    );
  expect(await bench()).toBe(true);
  if (phone) await checkSize(page.locator('[data-id^="lesson-seat-"] .bench-hit'));
  await tap(button('Undo'));
  expect(await bench()).toBe(false);
  await tap(tour.getByText('Year one', { exact: true }));
  await expect(page.getByText(/Tour done/)).toBeInViewport();
  await expect(page.getByText(/Set a planting date for your schedule/)).toBeHidden();
  await shot(page, 'end');
  await tap(button('Start my own garden'));
  await expect(page.getByTestId('firstrun')).toBeVisible();
  const ms = Date.now() - start;
  console.log({ ms, taps });
  expect(taps).toBeLessThan(20);
  expect(ms).toBeLessThan(180000);
  expect(await own(page)).toBe(before);
});
test('Learn leads to Winter ink and the tip appears once', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How it works', exact: true }).click();
  await expect(page.locator('.learn article')).toHaveCount(11);
  await shot(page, 'learn');
  await audit(page);
  const card = page.locator('.learn article').filter({ hasText: 'Months & Winter ink' });
  await expect(card.getByRole('button', { name: /Show me: Months/ })).toBeVisible();
  await card.click({ position: { x: 25, y: 25 } });
  const winter = page.getByRole('dialog', { name: 'Winter ink' });
  await expect(winter.locator('.first-tip')).toContainText('In January,');
  await expect(winter.locator('.winter-key')).toContainText('Still standing');
  await expect(winter.locator('.winter-key')).toContainText('Flattened');
  await shot(page, 'tip');
  await winter.getByLabel('Dismiss tip').click();
  await winter.getByText('Done').click();
  await page.getByRole('button', { name: 'Winter ink' }).click();
  await expect(winter).toBeVisible();
  await expect(winter.locator('.first-tip')).toHaveCount(0);
});

test('browser lessons need the demo and cannot apply a change', async ({ page }) => {
  await page.goto('/');
  const start = () =>
    page.evaluate(() => window.fstgAgent!.callTool('start_lesson', { id: 'checks' }));
  await expect(page.getByRole('button', { name: 'Explore the demo yard' })).toBeVisible();
  expect(await start()).toHaveProperty('error');
  expect(await page.evaluate(() => window.fstgAgent!.callTool('get_lessons'))).toHaveProperty(
    'steps',
    ['plant', 'july', 'checks', '3d', 'apply', 'care'],
  );
  await page.getByRole('button', { name: 'Explore the demo yard' }).click();
  await settlePlan(page);
  expect(await start()).toEqual({ opened: 'checks' });
  await expect(page.getByTestId('tour')).toContainText('3 of 6');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await page.getByTestId('tour').getByText('Skip').click();
  await page.getByRole('button', { name: 'Project menu' }).click();
  await page.getByRole('menuitem', { name: 'Learn', exact: true }).click();
  await page.getByRole('button', { name: 'Resume tour' }).click();
  await expect(page.getByTestId('tour')).toContainText('3 of 6');
});
