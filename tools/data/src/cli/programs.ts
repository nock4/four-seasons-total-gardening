import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { reviewSource } from '../programReview';
import catalog from '../../../../regions/us-mi-se/programs.json';
// pnpm --silent data:programs [previous-report.json] > new-report.json
async function run() {
  const previous: Record<string, string> = {};
  if (process.argv[2])
    for (const row of JSON.parse(readFileSync(process.argv[2], 'utf8')).sources)
      previous[row.url] = row.hash ?? row.previous;
  const sources = [];
  const urls = new Set(catalog.programs.flatMap((p) => p.sources.map((s) => s.url)));
  for (const url of urls) {
    if (!url.startsWith('https://')) throw Error('Expected a public HTTPS source');
    const ids = catalog.programs
      .filter((p) => p.sources.some((s) => s.url === url))
      .map((p) => p.id);
    sources.push({ ids, ...(await reviewSource(url, previous[url])) });
    await delay(1000);
  }
  writeFileSync(
    1,
    JSON.stringify({ reviewedAt: new Date().toISOString(), sources }, null, 2) + '\n',
  );
}
void run();
