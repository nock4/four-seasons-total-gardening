import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'block' });
test('Drive uses private storage and checks revisions before replacing', async ({
  page,
  baseURL,
}, info) => {
  const url = new URL(baseURL!);
  url.hostname = 'localhost';
  // Keep the registered test origin even when the preview runs on a parallel port.
  if (url.port !== '4318') {
    url.port = '4318';
    await page.route('http://localhost:4318/**', async (route) => {
      const response = await route.fetch({
        url: route.request().url().replace(url.origin, new URL(baseURL!).origin),
      });
      await route.fulfill({ response });
    });
  }
  const shot = async (name: string) => {
    if (process.env.DRIVE_SHOTS)
      await page.screenshot({
        path: `${process.env.DRIVE_SHOTS}/${info.project.name}-${name}.png`,
        animations: 'disabled',
        scale: 'css',
        fullPage: name === 'privacy',
      });
  };
  let scripts = 0,
    uploads = 0,
    exists = false,
    body = '';
  const file = {
    id: 'demo',
    name: 'Demo yard (invented).fstg.json',
    version: '1',
    modifiedTime: new Date(Date.now() - 86400000).toISOString(),
    appProperties: { garden: 'demo-yard' },
  };
  await page.route('https://accounts.google.com/**', (route) => {
    scripts++;
    return route.fulfill({
      contentType: 'text/javascript',
      body: `window.google={accounts:{oauth2:{initTokenClient:opts=>({requestAccessToken:()=>{window.consents=(window.consents||0)+1;opts.callback({access_token:'mock-only',expires_in:3600,scope:opts.scope})}})}}}`,
    });
  });
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    expect(req.headers().authorization).toBe('Bearer mock-only');
    if (u.pathname.startsWith('/upload/')) {
      const parts = req.postData()!.split(/--fstg_[\w-]+(?:\r\n|$)/);
      const meta = JSON.parse(parts[1]!.split('\r\n\r\n')[1]!);
      if (!exists)
        expect(meta).toMatchObject({
          parents: ['appDataFolder'],
          appProperties: file.appProperties,
          name: file.name,
        });
      body = parts[2]!.split('\r\n\r\n')[1]!;
      expect(JSON.parse(body).site.backdrop).toBeUndefined();
      uploads++;
      exists = true;
      file.version = String(uploads);
    } else if (u.pathname.endsWith('/files')) {
      expect(u.searchParams.get('spaces')).toBe('appDataFolder');
      return route.fulfill({ json: { files: exists ? [file] : [] } });
    } else if (u.searchParams.get('alt') === 'media') return route.fulfill({ body });
    else if (req.method() === 'DELETE') exists = false;
    else if (req.method() === 'PATCH') file.name = req.postDataJSON().name;
    return route.fulfill({ json: file });
  });
  await page.goto(`${url}#/demo`);
  const menu = page.getByRole('button', { name: 'Project menu' });
  const item = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click({ timeout: 6000 });
  const save = 'Save to Google Drive',
    open = 'Open from Google Drive';
  await menu.click();
  expect(scripts).toBe(0);
  if (url.port !== '4318' || process.env.VITE_GOOGLE_CLIENT_ID === '') {
    await expect(item(save)).toHaveCount(0);
    return;
  }
  await expect(item(save)).toBeVisible();
  await shot('menu');
  await item('Aerial photo or your own picture…').click();
  await page.getByTestId('aerial-file').setInputFiles({
    name: 'plan.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 240 } }),
  });
  await page.getByText('Use lot width').click();
  await page.getByLabel('Real length').fill('60');
  await page.getByText('Set scale', { exact: true }).click();
  await expect(page.getByTestId('aerial-dialog')).toHaveCount(0, { timeout: 15000 });
  await menu.click();
  await item('Plan summary').click();
  await page.locator('.drive-files summary').click();
  await shot('files');
  await item(save).click();
  await expect(page.getByRole('button', { name: 'Connect Google Drive and save' })).toBeEnabled();
  const picture = page.getByRole('checkbox', { name: 'Include my aerial/plan picture' });
  await expect(picture).toBeVisible();
  await expect(picture).not.toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Save changes to Drive automatically' }),
  ).not.toBeChecked();
  await expect(page.locator('dialog')).toContainText('Drive settings → Manage apps');
  await shot('save');
  await click('Connect Google Drive and save');
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(uploads).toBe(1);
  await expect(page.getByTestId('summary-saved')).toContainText('and Drive');
  await expect(page.getByText(/To reopen, choose/)).toBeVisible();
  await shot('saved');
  await item(save).click();
  await click('Save');
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(uploads).toBe(2);
  file.version = '3';
  await item(save).click();
  await click('Save');
  await expect(page.getByText('Replace Drive copy')).toBeVisible();
  const sheet = page.locator('dialog');
  await expect(sheet).toContainText(/On Drive: .+\d+:\d\d/);
  await expect(sheet).toContainText(
    `On this ${info.project.name === 'phone' ? 'phone' : 'computer'}: today`,
  );
  await expect(sheet).not.toContainText(/\d+:\d+:\d+/);
  await expect(sheet).toContainText('Your garden in this browser stays as it is');
  await expect(sheet).toContainText(
    /Replaces the Drive copy from .+ with the copy in this browser\./,
  );
  await expect(sheet).toContainText(/today .+ · Newer/);
  await shot('conflict');
  await click('Cancel');
  await expect(sheet).toHaveCount(0);
  file.modifiedTime = new Date(Date.now() + 86400000).toISOString();
  await item(save).click();
  await click('Save');
  await expect(sheet).toContainText(/On Drive: [^·]+ · Newer/);
  expect(uploads).toBe(2);
  await click('Open Drive copy');
  await menu.click();
  await item(open).click();
  await expect(page.getByText('Rename', { exact: true })).toBeVisible();
  await page
    .locator('[role="status"]')
    .filter({ hasText: 'Opened' })
    .first()
    .waitFor({ state: 'hidden' });
  await expect(sheet).toContainText(/On Drive: .+ · open here/);
  await expect(sheet.locator('.drive-entry-actions button.ghost')).toHaveCount(2);
  await expect(sheet).toContainText('Disconnect Google Drive');
  await shot('list');
  page.once('dialog', (d) => d.accept('Front border'));
  await click('Rename');
  await expect(page.locator('dialog')).toContainText('Front border');
  page.once('dialog', async (d) => {
    expect(d.type()).toBe('confirm');
    expect(d.message()).toContain('Front border');
    expect(d.message()).toContain('The copy in this browser is kept.');
    await d.dismiss();
  });
  await click('Delete from Drive');
  await expect(sheet).toContainText('Front border');
  expect(exists).toBe(true);
  page.once('dialog', (d) => d.accept());
  await click('Delete from Drive');
  await expect(page.locator('dialog')).toContainText('No gardens');
  expect(await page.evaluate('window.consents')).toBe(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('mock-only');
  await page.goto(`${url}privacy`);
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  await expect(page.locator('main')).toContainText('Save to Drive or a file to keep a backup');
  await expect(page.locator('main')).toContainText('Access lasts until you close this tab');
  await expect(page.locator('main')).toContainText('We never see your Google password');
  await shot('privacy-viewport');
  await shot('privacy');
  expect(scripts).toBe(1);
});
