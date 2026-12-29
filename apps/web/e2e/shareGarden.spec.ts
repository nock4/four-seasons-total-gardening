import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { setMode } from './plan';
const dir = process.env.PACK_SHOTS;
for (const id of dir ? ['prairie-garden', 'kitchen-garden'] : ['demo'])
  test(`share, copy, print and shop ${id}`, async ({ page, context }, info) => {
    const file = (name: string) => `${dir}/${info.project.name}-${id}-${name}`;
    const shot = async (name: string) => {
      if (dir) await page.screenshot({ animations: 'disabled', path: file(name + '.png') });
    };
    await page.goto('/');
    if (dir) await page.getByTestId('start-import-input').setInputFiles(`${dir}/${id}.json`);
    else await page.getByRole('button', { name: /Explore the demo yard/ }).click();
    await setMode(page, 'Plant', info.project.name === 'phone');
    const menu = page.getByRole('button', { name: 'Project menu' });
    await menu.click();
    await page.getByRole('menuitem', { name: /Export pictures/ }).click();
    await page.getByRole('button', { name: /Copy read-only link/ }).click();
    const input = page.getByLabel('Garden link');
    await expect(input).toBeVisible();
    const link = await input.inputValue();
    expect(link).toContain('/#/garden/1/');
    if (dir) writeFileSync(file('link.txt'), link);
    await shot('export');
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: /Shopping list \(CSV\)/ }).click();
    const csv = await dl;
    expect(csv.suggestedFilename()).toMatch(/shopping.csv$/);
    if (dir) await csv.saveAs(file('shopping.csv'));
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await menu.click();
    await page.getByRole('menuitem', { name: /Print \/ PDF/ }).click();
    await expect(page.locator('.print-sheet')).toBeVisible();
    await shot('print');
    await page.locator('.print-todo').scrollIntoViewIfNeeded();
    await shot('todo');
    await page.locator('#print-plants').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot('list');
    if (dir && info.project.name === 'desktop')
      await page.pdf({ path: file('pack.pdf'), printBackground: true });
    const other = await context.newPage();
    await other.goto(link);
    await expect(other.getByAltText('Shared planting plan')).toBeVisible();
    await expect(other.getByRole('button', { name: 'Project menu' })).toHaveCount(0);
    if (dir) await other.screenshot({ path: file('plan.png') });
    await other.getByRole('button', { name: '3D' }).click();
    await expect(other.getByTestId('view3d')).toBeVisible();
    await expect(other.locator('.v3-busy')).toHaveCount(0, { timeout: 20000 });
    if (dir) await other.screenshot({ path: file('3d.png') });
    await other.getByRole('button', { name: 'Make your own copy' }).click();
    await expect(other.getByRole('heading', { name: 'Garden copy' })).toBeVisible({
      timeout: 15000,
    });
    await other.close();
  });
