import { Buffer } from 'node:buffer';
/** Requires cwebp. From repo root: pnpm build, serve apps/web/dist on 127.0.0.1:4397, then
 * CHROMIUM_PATH=... node tools/media/starters.mjs. Rebuild to include the results.
 * Each fresh page starts in July, Year 3 with the viewer's afternoon light.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

// Walk positions in lot metres, then yaw and pitch in radians.
const views = {
  'sunny-front-border': [3, 14.6, -1.2, -0.23],
  'part-sun-foundation': [2, 10.8, -1.11, -0.34],
  'dry-shade-side-yard': [11.7, 9.1, 1, -0.3],
  'rain-garden': [2.1, 7.5, -0.96, -0.28],
  'salt-tolerant-hellstrip': [0.5, 10.2, -1.15, -0.39],
  'small-pollinator-patch': [1.9, 5.2, -0.83, -0.47],
  'prairie-matrix': [12.9, 13.6, 1.16, -0.21],
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  for (const [id, pose] of Object.entries(views)) {
    const page = await browser.newPage({
      viewport: { width: 1600, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    await page.addInitScript(() => window.localStorage.setItem('fstg.quality3d', 'high'));
    await page.goto('http://127.0.0.1:4397/');
    await page.getByText('Pick a ready-made plan').click();
    await page.locator(`[data-starter="${id}"]`).click();
    await page.getByRole('button', { name: 'Open this plan' }).click();
    await page.getByRole('radio', { name: '3D' }).click();
    await page.addStyleTag({
      content: '.v3-canvas {width:1600px !important;height:900px !important;}',
    });
    await page.waitForFunction(() => window.__fstg3d?.ready());
    const png = await page.evaluate(async (pose) => {
      const viewer = window.__fstg3d;
      if (!viewer.free(pose.slice(0, 2))) throw Error('Camera outside walkable area');
      viewer.walkTo(...pose);
      const image = new window.Image();
      image.src = viewer.snapshot();
      await image.decode();
      if (image.width < 1600 || image.width * 9 !== image.height * 16)
        throw Error(`Unexpected render size ${image.width}x${image.height}`);
      return image.src.split(',')[1];
    }, pose);
    for (const width of [800, 1600]) {
      const data = execFileSync(
        'cwebp',
        [
          '-quiet',
          '-noalpha',
          '-resize',
          String(width),
          '0',
          '-size',
          width === 800 ? '85000' : '112000',
          '-pass',
          '8',
          '-o',
          '-',
          '--',
          '-',
        ],
        { input: Buffer.from(png, 'base64') },
      );
      if (data.length > 120000) throw Error(`Image exceeds budget: ${data.length}`);
      writeFileSync(`apps/web/public/media/${id}${width === 1600 ? '@2x' : ''}.webp`, data);
    }
    console.log(id);
    await page.close();
  }
} finally {
  await browser.close();
}
