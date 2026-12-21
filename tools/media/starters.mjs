/** Requires cwebp. From repo root: pnpm build, serve apps/web/dist on 127.0.0.1:4397, then
 * CHROMIUM_PATH=... node tools/media/starters.mjs. Rebuild to include the results.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const list = await browser.newPage({ serviceWorkers: 'block' });
  await list.goto('http://127.0.0.1:4397/');
  await list.getByText('Pick a ready-made plan').click();
  await list.locator('[data-starter]').first().waitFor();
  const ids = await list
    .locator('[data-starter]')
    .evaluateAll((cards) => cards.map((c) => c.dataset.starter));
  await list.close();
  for (const id of ids) {
    const page = await browser.newPage({
      viewport: { width: 1600, height: 900 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    await page.goto('http://127.0.0.1:4397/');
    await page.getByText('Pick a ready-made plan').click();
    await page.locator(`[data-starter="${id}"]`).click();
    await page.getByRole('button', { name: 'Open this plan' }).click();
    await page
      .locator('.season-months')
      .locator('..')
      .getByText('Off', { exact: true })
      .click({ timeout: 3000 });
    // Frame the planted beds only. Preserve the plan’s species colours and glyphs.
    await page.locator('svg.plan .bed').first().waitFor();
    await page.evaluate(() => {
      const plan = window.document.querySelector('svg.plan').cloneNode(true);
      const world = plan.querySelector('.world');
      plan.replaceChildren(...plan.querySelectorAll(':scope > defs'), world);
      world
        .querySelectorAll(
          ':scope > :not(.planting):not(.woody),.lawn,text,.existing,.existing + circle',
        )
        .forEach((el) => el.remove());
      window.document.body.replaceChildren(plan);
      plan.style.cssText = 'position:fixed;inset:0;width:1600px;height:900px;background:#f6efda';
      world.removeAttribute('transform');
      world
        .querySelectorAll('.drift,.matrix-ground,.single')
        .forEach((el) => (el.style.fillOpacity = '0.94'));
      const boxes = [...world.querySelectorAll('.bed')].map((el) => el.getBBox());
      const x = Math.min(...boxes.map((b) => b.x)),
        y = Math.min(...boxes.map((b) => b.y));
      const w = Math.max(...boxes.map((b) => b.x + b.width)) - x,
        h = Math.max(...boxes.map((b) => b.y + b.height)) - y;
      // Keep compact beds whole. Angle a continuous central section of long
      // borders so both rows stay visible without compressing the planting.
      const strip = w / h > 3;
      const width = strip ? Math.min(3.7 * h, w * 0.85) : Math.max(w, (h * 16) / 9) * 1.09,
        height = (width * 9) / 16;
      if (strip) world.setAttribute('transform', `rotate(-14 ${x + w / 2} ${y + h / 2})`);
      const unit = width / 1600;
      const clip = window.document.createElementNS(plan.namespaceURI, 'clipPath');
      clip.id = 'bed-outline';
      for (const bed of world.querySelectorAll('.bed')) {
        clip.append(bed.cloneNode());
      }
      plan.querySelector('defs').append(clip);
      world.setAttribute('clip-path', 'url(#bed-outline)');

      // Use the editor’s zoomed-out matrix texture instead of metre-spaced plug
      // marks. Keep the symbol sizes in image pixels and the locations in metres.
      world.querySelectorAll('.matrix-plugs').forEach((plugs) => {
        const texture = plugs.parentNode.querySelector('.matrix-ground').cloneNode();
        texture.removeAttribute('class');
        texture.setAttribute('fill', 'url(#tufts)');
        texture.style.fillOpacity = '0.8';
        plugs.replaceWith(texture);
      });
      for (const tile of plan.querySelectorAll('#tufts,pattern[id^="floret-"]')) {
        const pitch = unit * (tile.id === 'tufts' ? 48 : 36);
        tile.setAttribute('width', pitch);
        tile.setAttribute('height', pitch);
      }
      for (const dot of world.querySelectorAll('.single')) dot.setAttribute('r', 32 * unit);
      // Scale clusters and scatter crosses about their own centres.
      for (const mark of world.querySelectorAll('.dot, circle[fill="transparent"] + path')) {
        const box = mark.getBBox();
        const cx = box.x + box.width / 2,
          cy = box.y + box.height / 2;
        const size = mark.matches('.dot') ? 46 : 28;
        mark.setAttribute(
          'transform',
          `translate(${cx} ${cy}) scale(${(size * unit) / box.width}) translate(${-cx} ${-cy})`,
        );
      }
      for (const line of world.querySelectorAll('.single,.drift,.bed')) {
        line.setAttribute('stroke-width', 4 * unit);
      }
      plan.setAttribute(
        'viewBox',
        [x + (w - width) / 2, y + (h - height) / 2, width, height].join(' '),
      );
    });
    const png = await page.screenshot({ animations: 'disabled' });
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
        { input: png },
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
