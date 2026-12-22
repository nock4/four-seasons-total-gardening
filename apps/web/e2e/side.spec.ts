import { test, expect } from '@playwright/test';
for (const garden of ['demo', 'showcase'])
  test(`Side view of the ${garden} garden`, async ({ page }, info) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open a saved garden', exact: true }).click();
    await page
      .getByRole('button', {
        name: garden === 'demo' ? 'Explore the demo yard' : 'Explore the showcase garden',
        exact: true,
      })
      .click();
    await page.getByRole('radio', { name: 'Side', exact: true }).click({ timeout: 20000 });
    const map = page.locator('.side-map');
    const tap = async (x: number, y: number) => {
      const pt = await map.evaluate(
        (el, [a, b]: [number, number]) => {
          const p = new DOMPoint(a, b).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
          return { x: p.x, y: p.y };
        },
        [x, y] as [number, number],
      );
      await page.mouse.click(pt.x, pt.y);
    };
    const demo = garden === 'demo';
    await tap(0.5, demo ? 25.6 : 8);
    await tap(demo ? 15 : 19.3, demo ? 25.6 : 8);
    await expect(page.locator('.side-art')).toBeVisible();
    const count = await page.locator('.side-list div').count();
    expect(count).toBe(demo ? 9 : 33);
    await expect(page.getByTestId('side-count')).toHaveText(`${count} crossings`);
    await page.getByLabel('Illustrated backdrop').selectOption(demo ? '1' : '2');
    for (const [month, name] of [
      ['7', 'July'],
      ['1', 'January'],
    ] as const) {
      await page.getByLabel('Side month').selectOption(month);
      await expect(page.getByLabel(`Side view in ${name}`)).toBeVisible();
      const summary = await page.evaluate(() => window.fstgAgent!.callTool('get_plan_summary', {}));
      expect(JSON.stringify(summary)).toContain(`Side view in ${name}`);
      if (process.env.SIDE_SHOTS) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: `${process.env.SIDE_SHOTS}/${garden}-${info.project.name}-${name}.png`,
          scale: 'css',
          animations: 'disabled',
        });
        console.log(garden, count);
      }
    }
    if (demo) {
      const art = page.locator('.side-art');
      const box = (await art.boundingBox())!;
      await art.click({ position: { x: box.width * 0.57, y: box.height / 2 } });
      await expect(page.getByText(/Open view here/)).toBeVisible();
    }
    const save = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save PNG' }).click();
    expect((await save).suggestedFilename()).toBe('garden-January.png');
  });
