import { test, expect } from '@playwright/test';
import { formPaths } from '../src/core/forms';
test('ink forms share a ground line', async ({ page }, info) => {
  await page.setContent(
    `<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#f8f3e7;color:#3a3530;font:15px monospace;margin:5vw auto;text-align:center}main{display:grid;grid-template-columns:repeat(3,1fr);max-width:1050px;margin:auto;row-gap:32px}svg{display:block;width:min(25vw,128px);margin:0 auto 8px}</style><h1>Plant shapes</h1><main>${Object.entries(
      formPaths,
    )
      .map(
        ([name, d]) =>
          `<section><svg viewBox="0 0 24 24"><path d="M0 22H24" stroke="#a9b7a0" stroke-width=".3"/><path d="${d}" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" fill-rule="evenodd"/></svg>${name}</section>`,
      )
      .join('')}</main>`,
  );
  const bases = await page.locator('path:last-child').evaluateAll((paths) =>
    paths.map((p) => {
      const box = (p as SVGPathElement).getBBox();
      return box.y + box.height;
    }),
  );
  expect(bases).toHaveLength(12);
  for (const base of bases) expect(base).toBeCloseTo(22);
  if (process.env.VISION_SHOTS)
    await page.screenshot({
      scale: 'css',
      path: `${process.env.VISION_SHOTS}/shots/${info.project.name}-forms.png`,
    });
});
