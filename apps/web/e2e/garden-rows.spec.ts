import { expect, test } from '@playwright/test';

for (const id of ['cutting-garden', 'herb-garden']) {
  test(`${id} keeps every row in summer 3D and keys steel once`, async ({ page }, info) => {
    await page.goto('/');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await click('Open a saved garden');
    await page.getByRole('button', { name: /Blank garden/ }).click();
    await click('Create garden');
    await click('Try a style');
    await page
      .getByRole('dialog', { name: 'Try a style' })
      .getByLabel('Include plants marked (not native)')
      .check();
    await page.getByTestId('try-' + id).click();
    await click('Apply');
    const season = page.getByRole('region', { name: 'Four seasons' });
    if (info.project.name === 'phone') await season.getByLabel('Plan month').selectOption('7');
    else await season.getByRole('button', { name: 'July' }).click();
    await expect(page.locator('svg.plan text').filter({ hasText: /steel edging/i })).toHaveCount(1);
    await expect(page.locator('svg.plan .mapkey')).toContainText('Steel edging');
    const rows = await page
      .locator('svg.plan [data-row]')
      .evaluateAll((els) =>
        Object.fromEntries(
          els.map((el) => [el.getAttribute('data-row')!, el.querySelectorAll(':scope > g').length]),
        ),
      );
    expect(Object.keys(rows).length).toBeGreaterThan(0);
    await page.getByRole('radio', { name: '3D', exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as { __fstg3d?: { rowCounts(): Record<string, number> } }
          ).__fstg3d?.rowCounts(),
        ),
      )
      .toEqual(rows);
  });
}
