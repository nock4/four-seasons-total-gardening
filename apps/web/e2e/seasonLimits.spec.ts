import { test, expect } from '@playwright/test';
import { newProject } from '../src/core/projectFile';

test('long names and single-bed estimates stay legible', async ({ page }) => {
  const name = 'PrairieGarden_SchoolyardHabitat_'.repeat(6);
  const p = newProject({ id: 'schoolyard', width: 60.96, depth: 91.44, name });
  const bedName = 'SchoolyardHabitat_WestGarden_LongWesternBed_NearThePlaygroundAndTrack';
  p.planting.beds.push({ id: 'front', polygon: p.site.lot, label: bedName });
  for (let i = 0; i < 300; i++)
    p.planting.plants.push({
      id: `fern-${i}`,
      speciesId: 'christmas-fern',
      at: [3 + (i % 20) * 2, 4 + Math.floor(i / 20) * 3],
    });
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
  await page.goto('/');
  await page.getByTestId('start-import-input').setInputFiles({
    name: 'yard.fstg.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  });
  const title = page.locator('.topbar h1');
  await expect(title).toHaveAttribute('title', name);
  await expect(title).toHaveCSS('text-overflow', 'ellipsis');
  await expect(title).toHaveCSS('white-space', 'nowrap');
  if (await page.getByRole('radio', { name: 'Plant', exact: true }).isVisible()) {
    await page.getByRole('radio', { name: 'Plant', exact: true }).click();
    await expect(page.locator('[data-tool="matrix"] .tl')).toHaveText('Ground cover');
  } else {
    await expect(page.getByRole('button', { name: 'Grid (Ground cover)' })).toBeVisible();
  }
  const toggle = page.locator('.sheet-handle');
  if (await toggle.isVisible()) {
    const last = (await page.locator('.side .tabs [role=tab]').last().boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual((await toggle.boundingBox())!.x);
  }
  const menu = async (name: RegExp) => {
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await menu(/Phase it/);
  const sheet = page.locator('.phase-sheet');
  await expect(sheet).toContainText('60,000 sq ft');
  await expect(sheet.locator('article b')).toHaveText('$1,200–$2,700 · 1,225 h estimated');
  await expect(sheet.locator('article strong')).toHaveText(
    '$1,700 over your $1,000 limit (high estimate)',
  );
  await expect(sheet).not.toContainText('exceeds the yearly limit');
  await expect(sheet.locator('.phase-over')).toContainText('Beds stay together. Draw smaller beds');
  await expect(sheet).toContainText('Prep this spring before planting');
  await expect(sheet).not.toContainText('Oct 15, 2026');
  await expect(sheet).not.toContainText('resets');
  await expect(sheet).toContainText('high end of the range');
  // Schibsted's tabular punctuation takes a full digit even with no extra spaces.
  const widths = await sheet.evaluate(async (el) => {
    await document.fonts.ready;
    await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished));
    const walker = document.createTreeWalker(el.querySelector('main')!, NodeFilter.SHOW_TEXT);
    const result: number[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (const match of node.textContent!.matchAll(/\d,|t\./g)) {
        const range = document.createRange();
        range.setStart(node, match.index! + 1);
        range.setEnd(node, match.index! + 2);
        const width = range.getBoundingClientRect().width;
        if (width) result.push(width / parseFloat(getComputedStyle(node.parentElement!).fontSize));
      }
    }
    return result;
  });
  expect(widths.length).toBeGreaterThanOrEqual(6);
  expect(Math.max(...widths)).toBeLessThan(0.4);
  await expect(sheet).toContainText('only when you choose a prep method');
  await expect(sheet).toContainText('Plants only');
  await expect(sheet).not.toContainText(/\s[.,]/);
  const bed = sheet.locator('.phase-bed-name');
  await expect(bed).toHaveAttribute('title', bedName);
  await expect(bed).toHaveCSS('text-overflow', 'ellipsis');
  const move = sheet.locator('article select');
  await expect(move).toHaveCSS('flex-shrink', '0');
  const rect = (await bed.boundingBox())!;
  expect(rect.width).toBeGreaterThan(120);
  expect((await move.boundingBox())!.width).toBeGreaterThanOrEqual(90);
  expect(rect.x + rect.width).toBeLessThan((await move.boundingBox())!.x);
  await expect(sheet.locator('.phase-map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  for (const label of [/Plan sheet/, /Year one/]) {
    await menu(label);
    const bar = page.locator('.print-bar');
    if (label.test('Plan sheet')) {
      const stake = bar.getByRole('button', { name: 'Stake-out grid', exact: true });
      await expect(stake).toBeVisible();
      expect(await stake.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
      const links = bar.locator('.link');
      await expect(links).toHaveText(['Phase plan', 'Plant list', 'Where to buy']);
      expect(
        new Set(
          await links.evaluateAll((items) =>
            items.map((el) => {
              const s = getComputedStyle(el);
              return [s.color, s.fontWeight, s.textDecorationLine].join();
            }),
          ),
        ).size,
      ).toBe(1);
      await page.emulateMedia({ media: 'print' });
      const grid = page.locator('.pgrid');
      await expect(grid.locator('line')).toHaveCount(102);
      await expect(grid.getByText('200 ft', { exact: true })).toHaveCount(1);
      await expect(grid.getByText('300 ft', { exact: true })).toHaveCount(1);
      await expect(page.locator('.plan-print .bedname')).toHaveText(bedName);
      const plan = (await page.locator('.plan-print').boundingBox())!;
      const arrow = (await page.locator('.plan-print .north-arrow').boundingBox())!;
      expect(arrow.y).toBeGreaterThan(plan.y);
      expect(arrow.x + arrow.width).toBeLessThan(plan.x + plan.width);
      const points = await grid.locator('text').evaluateAll((labels) =>
        labels.map((el) => {
          const text = el as SVGTextElement;
          return (parseFloat(getComputedStyle(el).fontSize) * text.getScreenCTM()!.a * 72) / 96;
        }),
      );
      expect(points.length).toBeGreaterThan(2);
      expect(points.length).toBeLessThan(52);
      expect(Math.min(...points)).toBeGreaterThanOrEqual(8);
      await page.emulateMedia({ media: 'screen' });
    } else {
      await expect(page.locator('.care-season h1')).toHaveCount(0);
      await expect(page.locator('.care-month h2').first()).toContainText('May 2027');
      await expect(bar.getByRole('button', { name: 'Observations' })).toBeVisible();
    }
    const heading = page.locator('.garden-heading').first();
    await expect(heading).toHaveAttribute('title', name);
    await expect(heading.locator('wbr').first()).toBeAttached();
    expect(
      await heading.evaluate(
        (el) => el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: /Back to the plan/ }).click();
  }
});
