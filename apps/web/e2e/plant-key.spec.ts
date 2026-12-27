import { test, expect } from '@playwright/test';
for (const id of ['tropical-garden', 'bog-garden', 'mediterranean-garden']) {
  test(`${id} markers match the applied plant key`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'The collapsible plant key is on phone');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await click('Open a saved garden');
    await page.getByRole('button', { name: /Blank garden/ }).click();
    await click('Create garden');
    await click('Try a style');
    await page.getByTestId(`try-${id}`).click();
    await page
      .getByRole('dialog', { name: 'Try a style' })
      .getByRole('button', { name: 'Apply', exact: true })
      .click();
    await page.getByLabel('Plan month', { exact: true }).selectOption('7');
    await click('Show plant key');
    const rows = page.locator('.plankey [data-species]');
    await expect(rows.first()).toBeVisible();
    if (id === 'mediterranean-garden') await expect(rows).toHaveCount(4);
    const key = await rows.evaluateAll((nodes) =>
      Object.fromEntries(
        nodes.map((n) => [
          n.getAttribute('data-species'),
          n.querySelector('.plankey-n')?.textContent,
        ]),
      ),
    );
    const markers = await page.locator('[data-marker]').evaluateAll((nodes) =>
      nodes.map((n) => {
        const item = document.querySelector(
          `.world [data-id="${CSS.escape(n.getAttribute('data-marker')!)}"]`,
        );
        return {
          species:
            item?.getAttribute('data-flower') ??
            item?.querySelector('[data-matrix]')?.getAttribute('data-matrix'),
          number: n.parentElement?.querySelector('text')?.textContent,
        };
      }),
    );
    expect(markers.length).toBeGreaterThan(0);
    for (const marker of markers) {
      expect(marker.species).toBeTruthy();
      expect(marker.number).toBe(key[marker.species!]);
    }
  });
}
