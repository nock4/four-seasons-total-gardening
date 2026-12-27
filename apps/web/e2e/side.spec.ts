import { test, expect } from '@playwright/test';
for (const garden of ['demo', 'showcase'])
  test(`Side view of the ${garden} garden`, async ({ page }, info) => {
    await page.goto('/');
    if (garden === 'showcase')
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
    expect(count).toBe(demo ? 9 : 31);
    await expect(page.getByTestId('side-count')).toHaveText(`${count} plants along the line`);
    await page.getByLabel('Illustrated backdrop').selectOption(demo ? '1' : '2');
    for (const [month, name] of [
      ['7', 'July'],
      ['1', 'January'],
    ] as const) {
      await page.getByLabel('Side month').selectOption(month);
      await expect(page.getByLabel(`Side view in ${name}`)).toBeVisible();
      const rows = page.locator('.side-list div');
      if (!demo) await expect(rows.first()).toContainText('Marsh blazing star');
      const first = demo ? rows.first() : rows.filter({ hasText: 'Prairie dropseed' }).first();
      await expect(first).not.toContainText(`${name.slice(0, 3)}:`);
      await expect(first).not.toContainText('~');
      if (!demo) await expect(first).toContainText('Prairie dropseed');
      await expect(first).toContainText(month === '1' ? 'standing' : 'green');
      await expect(first).toContainText(/ft( \d+ in)? from A/);
      if (!demo) await expect(first).toContainText('3 ft at maturity');
      if (demo)
        await expect(map.locator('.side-canopy').first()).toHaveAttribute(
          'fill',
          month === '1' ? 'none' : /^(?!none).+/,
        );
      await expect(page.locator('.side-list')).toContainText('Toxic');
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
    if (!demo && info.project.name === 'phone') {
      const window = page.locator('.side-window');
      const initial = await window.getAttribute('x');
      expect(Number(initial)).toBeCloseTo(0);
      const art = (await page.locator('.side-art').boundingBox())!;
      await page.mouse.move(art.x + 190, art.y + 120);
      await page.mouse.down();
      await page.mouse.move(art.x + 80, art.y + 120, { steps: 4 });
      await page.mouse.up();
      await expect(window).not.toHaveAttribute('x', initial!);
      if (process.env.SIDE_SHOTS)
        await page.screenshot({ path: `${process.env.SIDE_SHOTS}/pan.png`, scale: 'css' });
      await page.getByRole('button', { name: 'Fit', exact: true }).click();
      await expect(window).toHaveCount(0);
      if (process.env.SIDE_SHOTS)
        await page.screenshot({ path: `${process.env.SIDE_SHOTS}/fit.png`, scale: 'css' });
    }
    const hit = page.locator('.side-handle rect').first();
    expect((await hit.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    const save = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save PNG' }).click();
    expect((await save).suggestedFilename()).toBe('garden-January.png');
    const line = map.locator('line');
    const origin = await line.getAttribute('y1');
    await hit.scrollIntoViewIfNeeded();
    const box = (await hit.boundingBox())!;
    await page.mouse.move(box.x + 23, box.y + 23);
    await page.mouse.down();
    await page.mouse.move(box.x + 23, box.y + 11, { steps: 3 });
    await page.mouse.up();
    await expect(line).not.toHaveAttribute('y1', origin!);
    await expect(page.locator('.side-art')).toBeVisible();
  });
