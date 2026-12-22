import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'block' });
test('Drive uses private storage and checks revisions before replacing', async ({
  page,
  baseURL,
}, info) => {
  const url = new URL(baseURL!);
  url.hostname = 'localhost';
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
    modifiedTime: '2026-12-20T15:00:00Z',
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
  await item('Plan summary').click();
  await page.locator('.drive-files summary').click();
  await shot('files');
  await item(save).click();
  await expect(page.getByRole('button', { name: 'Connect Google Drive and save' })).toBeEnabled();
  await shot('consent');
  await click('Connect Google Drive and save');
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(uploads).toBe(1);
  await item(save).click();
  await click('Save');
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(uploads).toBe(2);
  file.version = '3';
  await item(save).click();
  await click('Save');
  await expect(page.getByText('Replace Drive copy')).toBeVisible();
  await shot('conflict');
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
  await shot('list');
  page.once('dialog', (d) => d.accept('Front border'));
  await click('Rename');
  await expect(page.locator('dialog')).toContainText('Front border');
  page.once('dialog', (d) => d.accept());
  await click('Delete');
  await expect(page.locator('dialog')).toContainText('No gardens');
  expect(await page.evaluate('window.consents')).toBe(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('mock-only');
  await page.goto(`${url}privacy`);
  await expect(page.getByRole('heading', { name: 'Privacy' })).toBeVisible();
  await shot('privacy-viewport');
  await shot('privacy');
  expect(scripts).toBe(1);
});
