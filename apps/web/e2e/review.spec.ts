import { test, expect } from '@playwright/test';
import { setMode } from './plan';
const dir = process.env.REVIEW_SHOTS;
for (const id of dir ? ['showcase', 'prairie-garden', 'kitchen-garden', 'bad'] : ['showcase'])
  test(`review ${id} locally`, async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    const shot = async (name: string) => {
      if (dir)
        await page.screenshot({
          animations: 'disabled',
          path: `${dir}/${info.project.name}-${id}-${name}.png`,
        });
    };
    await page.goto('/');
    if (dir) await page.getByTestId('start-import-input').setInputFiles(`${dir}/${id}.json`);
    else {
      await page.getByRole('button', { name: /^Open a saved garden$/ }).click();
      await page.getByRole('button', { name: 'Explore the showcase garden' }).click();
    }
    await expect(
      page.getByRole('heading', { name: id === 'showcase' ? 'Switchback Meadow' : id }),
    ).toBeVisible();
    await setMode(page, 'Plant', phone);
    const project = () =>
      page.evaluate(() =>
        JSON.stringify(
          (
            window as unknown as {
              __fstgApp: { getState: () => { session: { project: unknown } } };
            }
          ).__fstgApp.getState().session.project,
        ),
      );
    const before = await project();
    const open = async () => {
      await page.getByRole('tab', { name: phone ? /Totals/ : /Garden/ }).click();
      await page.getByRole('button', { name: 'Review my plan' }).first().click();
    };
    await open();
    const d = page.getByRole('dialog', { name: 'Plan review' });
    await expect(d).toBeVisible();
    await shot('review');
    if (dir) {
      for (const title of ['Looks', 'Fit', 'Wildlife']) {
        const h = d.locator('article').filter({ hasText: title }).first();
        if (!(await h.count())) continue;
        await h.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        if (title === 'Fit' && (id === 'bad' || id === 'kitchen-garden'))
          await h.locator('summary').first().click();
        await shot(title);
      }
    }
    if (id === 'kitchen-garden' || id === 'bad') return;
    const fix = d.getByRole('button', { name: 'Fix it' }).first();
    await fix.click();
    const apply = page.getByRole('button', { name: 'Apply changes' }).first();
    await expect(apply).toBeVisible();
    await shot('preview');
    expect(await project()).toBe(before);
    await page.getByRole('button', { name: 'Dismiss', exact: true }).first().click();
    expect(await project()).toBe(before);
    await open();
    await fix.click();
    await apply.click();
    expect(await project()).not.toBe(before);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await project()).toBe(before);
  });
