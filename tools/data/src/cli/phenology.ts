// pnpm exec tsx tools/data/src/cli/phenology.ts [--offline] > compare.md
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PoliteClient } from '../http';
import { writeAtomic } from '../evidence';
import { compare, refresh, type Phenology } from '../phenology';
import { formatJson, loadPack, packPaths } from '../run';

const paths = packPaths();
const client = new PoliteClient({ offline: process.argv.includes('--offline') });
function show(p: Phenology['flowering']) {
  return [p.michigan, p.greatLakes]
    .map((h, i) =>
      h
        ? `${i ? 'GL' : 'MI'} ${h.months.join(',') || '–'} [n=${h.n}](${h.url}) ${h.retrieved.slice(0, 10)} (${h.counts.join('/')})`
        : '',
    )
    .filter(Boolean)
    .join('; ');
}
console.log(`# Michigan iNaturalist sightings

Research grade. Counts run January to December. Main months each hold at least 10% of annotations at n ≥ 20, so a single sighting cannot qualify. Below 20: not enough Michigan sightings. GL (Michigan, Ohio, Indiana, Illinois, Wisconsin, Minnesota and Ontario) is context only. Fruit has no month field in the pack.

Agree = same months; disagree = a majority of sightings outside the pack; shifted = other differences, including narrower peaks. Only consider changes for disagreements corroborated by a cited source or n ≥ 100 (at least ten records per main month). Observer effort varies; these are not garden start/end dates.

Species | Pack bloom | Comparison | Flowering | Fruiting
---|---|---|---|---`);
for (const s of loadPack(paths)) {
  const update = await refresh(client, s, paths.evidenceDir);
  if (update) writeAtomic(update.path, await formatJson(update.data));
  const data =
    update?.data ??
    (JSON.parse(
      readFileSync(join(paths.evidenceDir, 'phenology', `${s.id}.json`), 'utf8'),
    ) as Phenology);
  const current = (s.bloom as { months: number[] }).months;
  console.log(
    [
      s.id,
      current.join(',') || '–',
      compare(current, data.flowering.michigan),
      show(data.flowering),
      show(data.fruiting),
    ].join(' | '),
  );
}
