// From repo root with local web server on E2E_PORT and ImageMagick installed:
// CHROMIUM_PATH=... node tools/compare-photos.mjs OUT [wild-bergamot 7]
/* global structuredClone, requestAnimationFrame */
import { Buffer } from 'node:buffer';
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const [out, id, when] = process.argv.slice(2);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const root = 'regions/us-mi-se/';
const photos = read(root + 'photos/seasonal.json').photos;
const species = read(root + 'species.json')
  .concat(read(root + 'cultivated.json'))
  .filter((s) => (id ? s.id === id : s.nativity.regionNative));
if (!out || !species.length || (id && !/^(?:[1-9]|1[012])$/.test(when)))
  throw Error('Expected OUT [species-id month]');
mkdirSync(out, { recursive: true });
const save = (file, data) => writeFileSync(join(out, file), data);
const yard = read('apps/web/src/demo-yard.json');
const results = [];
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${process.env.E2E_PORT ?? 4398}/`);
  await page.waitForFunction(() => window.fstgAgent && window.__fstgApp);
  for (const s of species) {
    const bloom = s.bloom?.months ?? [];
    const peak = bloom[Math.floor(bloom.length / 2)] ?? 7;
    const months = id ? [Number(when)] : [...new Set([peak, 10])];
    const frames = await page.evaluate(
      async ({ s, months, yard }) => {
        const h = s.size.height || 1,
          d = Math.max(3, Math.min(6, h * 2.2)),
          x = 1 + d / 2,
          y = 10.6 + d / 2;
        const vantage = {
          x: Math.min(23.5, x + Math.max(2.4, h * 1.35, s.size.spread * 0.95)),
          y,
          heading: 270,
        };
        yard.options = { ...yard.options, includeNonNative: true };
        yard.site.existingTrees = [];
        const p = yard.planting;
        for (const k in p) if (Array.isArray(p[k])) p[k] = [];
        p.beds = [
          {
            id: 'b',
            polygon: [
              [0.5, 10],
              [13, 10],
              [13, 17.8],
              [0.5, 17.8],
            ],
          },
        ];
        const capture = async (suffix) => {
          yard.id = `audit-${s.id}-${suffix}`;
          await window.__fstgApp.openProject(structuredClone(yard));
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          const images = [];
          for (const month of months) {
            const r = await window.fstgAgent.callTool('get_3d_view', {
              vantage,
              month,
              plantAge: 'mature',
            });
            if (!r.image?.data) throw Error(JSON.stringify(r).slice(0, 300));
            images.push(r.image.data);
          }
          return images;
        };
        const empty = await capture('empty');
        if (['shrub', 'tree'].includes(s.form.kind))
          p.woody = [{ id: 'w1', speciesId: s.id, at: [x, y] }];
        else
          p.drifts = [
            {
              id: 'd',
              speciesId: s.id,
              polygon: [
                [1, 10.6],
                [1 + d, 10.6],
                [1 + d, 10.6 + d],
                [1, 10.6 + d],
              ],
              count: Math.max(6, Math.min(30, Math.round((d / (s.size.spacing || 0.5)) ** 2))),
            },
          ];
        return { empty, plant: await capture('plant') };
      },
      { s, months, yard },
    );
    for (const [i, m] of months.entries()) {
      const options = photos[s.id] ?? [];
      const rank = (p) =>
        Math.abs(m - p.month) +
        (m === 10 && p.stage === 'fall' ? -2 : bloom.includes(m) && p.stage === 'flower' ? -3 : 0);
      const ref = options.sort((a, b) => rank(a) - rank(b))[0];
      if (!ref) throw Error('No reference for ' + s.id);
      const file = `${s.id}-${m}.jpg`,
        photo = root + 'photos/' + ref.file;
      const render = Buffer.from(frames.plant[i], 'base64');
      const raw = (input) =>
        execFileSync('magick', ['-', '-resize', '200x150!', '-depth', '8', 'rgb:-'], { input });
      const rendered = stats(raw(render), raw(Buffer.from(frames.empty[i], 'base64'))),
        observed = stats(raw(readFileSync(photo)));
      const missing =
        ref.stage === 'flower' &&
        bloom.includes(m) &&
        ['red', 'blue', 'purple', 'pink', 'yellow', 'white'].some(
          (k) => observed.share[k] > 0.06 && rendered.share[k] < 0.005,
        );
      const score =
        Math.round(
          50 *
            Object.keys(observed.share).reduce(
              (v, k) => v + Math.abs(observed.share[k] - rendered.share[k]),
              0,
            ),
        ) + (missing ? 20 : 0);
      const row = {
        id: s.id,
        month: m,
        summerProxy: !bloom.length && m === 7,
        ref,
        rendered,
        observed,
        missing,
        score,
        flag: missing || score >= 65,
        file,
      };
      execFileSync(
        'magick',
        [
          '-',
          '-resize',
          '640x480^',
          '-gravity',
          'center',
          '-extent',
          '640x480',
          photo,
          '+append',
          join(out, file),
        ],
        { input: render },
      );
      results.push(row);
      save(file + '.json', JSON.stringify(row, null, 2));
      console.log(file, score, rendered.pixels);
    }
  }
} finally {
  await b.close();
}
results.sort((a, b) => b.score - a.score);
save('stats.json', JSON.stringify(results, null, 2));
save(
  'report.md',
  `# Render vs photo: review queue\n\n${results.length} comparisons. Left: mature plant in synthetic bed. Right: credited field photo (see adjacent JSON). Month numbers are render / observation. Peak proxy: middle listed bloom month; July foliage for plants without bloom data. Nearest available reference, preferring bloom annotations or autumn; differences in date, framing, shadows and background can dominate. No renderer changes.\n\nScore: histogram distance in percentage points plus 20 for a possible missing flower colour (>6% photo, <0.5% render). Flag at 65 or missing colour. Render mask: difference from empty bed; photo: centre 60%. Low pixel counts need manual inspection.\n\n` +
    results
      .slice(0, 20)
      .map(
        (r) =>
          `- [${r.id}](${r.file}) ${r.month}/${r.ref.month}: ${r.score}, ${r.rendered.top} vs ${r.observed.top}${r.missing ? ', check flower hue' : ''} ([source](${r.ref.sourceUrl}), ${r.ref.author}, ${r.ref.license})`,
      )
      .join('\n') +
    '\n',
);
function stats(rgb, empty) {
  const share = {
    red: 0,
    orange: 0,
    yellow: 0,
    green: 0,
    blue: 0,
    purple: 0,
    pink: 0,
    white: 0,
    neutral: 0,
  };
  let pixels = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const x = (i / 3) % 200,
      y = Math.floor(i / 600);
    if (
      empty
        ? Math.max(...[0, 1, 2].map((j) => Math.abs(rgb[i + j] - empty[i + j]))) < 25
        : x < 40 || x >= 160 || y < 30 || y >= 120
    )
      continue;
    const r = rgb[i],
      g = rgb[i + 1],
      b = rgb[i + 2],
      v = Math.max(r, g, b),
      d = v - Math.min(r, g, b);
    const hue =
      (360 + 60 * (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d)) % 360;
    const key =
      v < 38 || d / v < 0.17
        ? v > 200
          ? 'white'
          : 'neutral'
        : hue < 15 || hue >= 345
          ? 'red'
          : hue < 40
            ? 'orange'
            : hue < 70
              ? 'yellow'
              : hue < 175
                ? 'green'
                : hue < 250
                  ? 'blue'
                  : hue < 300
                    ? 'purple'
                    : 'pink';
    share[key]++;
    pixels++;
  }
  for (const k in share) share[k] /= pixels || 1;
  return {
    pixels,
    share,
    top: pixels ? Object.keys(share).sort((a, b) => share[b] - share[a])[0] : 'empty',
  };
}
