import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, UserPlant } from '../../../packages/schemas/src/index';
import { loadRights } from './rights';
export interface Issue {
  number: number;
  body: string | null;
  pull_request?: unknown;
}
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export function intake(
  issues: Issue[],
  root: string,
  date = new Date().toISOString().slice(0, 10),
) {
  const ledger = loadRights();
  const dir = join(root, 'dossiers/suggestions');
  mkdirSync(dir, { recursive: true });
  const read = (name: string) => JSON.parse(readFileSync(join(root, name), 'utf8'));
  const known = new Set<string>();
  function remember(p: UserPlant) {
    for (const n of [p.scientificName, p.commonName]) if (n) known.add(key(n));
  }
  for (const file of ['species.json', 'cultivated.json']) for (const p of read(file)) remember(p);
  for (const d of read('dossiers/dossiers.json')) for (const n of Object.keys(d)) known.add(key(n));
  for (const file of readdirSync(dir))
    if (file.endsWith('.json')) remember(read('dossiers/suggestions/' + file));
  const written: string[] = [];
  for (const issue of issues) {
    if (issue.pull_request || !issue.body) continue;
    const text = issue.body.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? issue.body;
    let p: UserPlant;
    try {
      p = JSON.parse(text);
    } catch {
      continue;
    }
    if (check(UserPlant, p).length || p.photo || p.notes) continue;
    const slug = key(p.scientificName || p.commonName);
    if (!slug || known.has(slug) || known.has(key(p.commonName))) continue;
    // Citation-only leads. A matching host isn't permission to import a trait.
    const sources = p.sources?.map(({ url, accessed }) => ({
      url,
      accessed,
      rights: ledger.datasets
        .filter((d) => URL.canParse(d.url) && new URL(d.url).hostname === new URL(url).hostname)
        .map((d) => ({ id: d.id, status: d.status })),
      use: 'citation-only',
    }));
    const file = join(dir, `${date}-${slug}.json`);
    writeFileSync(
      file,
      JSON.stringify(
        {
          status: 'suggested',
          issue: issue.number,
          commonName: p.commonName,
          scientificName: p.scientificName,
          sources,
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx' },
    );
    written.push(file);
    remember(p);
  }
  return written;
}
