import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { newProject } from '../src/core/projectFile';

test('Walk saves a local geometry-only picture without aerial pixels or project metadata', async ({
  page,
}) => {
  await page.goto('/');
  const marker = 'PRIVATE-canary-46';
  const p = newProject({ name: `99 ${marker} Avenue`, id: 'private-test' });
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 100;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ff00ff';
    ctx.fillRect(0, 0, 100, 100);
    return c.toDataURL();
  });
  p.site.backdrop = {
    id: 'secret',
    imageKey: marker,
    kind: 'aerial',
    image,
    widthPx: 100,
    heightPx: 100,
    mPerPx: 0.5,
    offset: [7, 18],
    rotation: 0,
    opacity: 1,
    hidden: false,
    locked: true,
    geo: { lat: 32.123456, lon: -11.987654 },
    credit: marker,
  };
  p.planting.beds.push({
    id: 'front',
    label: marker,
    polygon: [
      [3, 6],
      [11, 6],
      [11, 10],
      [3, 10],
    ],
  });
  p.planting.plants.push({ id: 'grass', at: [7, 8], speciesId: 'little-bluestem' });
  await page.getByTestId('start-import-input').setInputFiles({
    name: 'synthetic.fstg.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  });
  await expect(page.locator('.topbar h1')).toHaveAttribute('title', p.name);
  await page.waitForFunction(
    () =>
      !!(
        window as unknown as { __fstgApp: { getState(): { backdropUrl?: { url: string } } } }
      ).__fstgApp.getState().backdropUrl?.url,
  );
  await page.getByRole('radio', { name: '3D' }).click();
  await page.getByRole('radio', { name: 'Walk' }).click();
  const save = page.getByRole('button', { name: 'Save picture', exact: true });
  if (!(await save.isVisible())) await page.locator('.v3-look summary').first().click();
  await expect(save).toBeEnabled({ timeout: 30000 });
  const camera = await page.evaluate(() => {
    const v = (window as unknown as { __fstg3d: { mode(): string; camera(): { y: number } } })
      .__fstg3d;
    return [v.mode(), v.camera().y];
  });
  expect(camera).toEqual(['walk', 1.6]);
  const network: string[] = [];
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(file.suggestedFilename()).toBe('garden-view.png');
  const bytes = await readFile(await file.path());
  for (const field of [marker, '32.123456', '-11.987654'])
    expect(bytes.includes(field)).toBe(false);
  const chunks = new Set<string>();
  for (let i = 8; i < bytes.length; i += bytes.readUInt32BE(i) + 12)
    chunks.add(bytes.toString('ascii', i + 4, i + 8));
  expect([...chunks]).toEqual(['IHDR', 'IDAT', 'IEND']);
  const stats = await page.evaluate(
    async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      const w = (c.width = img.width),
        h = (c.height = img.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const a = ctx.getImageData(0, 0, w, h).data;
      let leaked = 0;
      const reds = new Set<number>();
      for (let i = 0; i < a.length; i += 4) {
        reds.add(a[i]!);
        if (a[i]! > 215 && a[i + 1]! < 45 && a[i + 2]! > 215) leaked++;
      }
      return { w, h, leaked, tones: reds.size };
    },
    `data:image/png;base64,${bytes.toString('base64')}`,
  );
  expect(stats.w).toBeLessThanOrEqual(1920);
  expect(stats.h).toBeLessThanOrEqual(1080);
  expect(stats.tones).toBeGreaterThan(12);
  expect(stats.leaked).toBe(0);
  expect(network).toEqual([]);
});
