/** From root: pnpm exec tsx tools/data/src/photos/seasons.ts <empty staging directory>
 * Review before copying seasonal.json and its WebPs into the pack. */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PoliteClient } from '../http';
import { inatCandidates, type InatObs } from './sources';
import { emptyCredits, photoRecord, sha256, storePhoto, writeCredits } from './store';
const out = process.argv[2];
if (!out) throw Error('Need staging directory');
mkdirSync(out, { recursive: true });
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const pack = 'regions/us-mi-se';
type Plant = {
  id: string;
  commonName: string;
  scientificName: string;
  form: { kind: string; evergreen?: boolean };
  bloom: { months: number[] };
};
const natives: Plant[] = read(`${pack}/species.json`);
const garden: Plant[] = read(`${pack}/cultivated.json`);
const overrides = read('tools/data/photo-overrides.json');
const client = new PoliteClient({ maxPerHost: 1800, offline: process.argv.includes('--offline') });
const cache = { maxAgeMs: 30 * 86400000 };
const credits = emptyCredits('us-mi-se', new Date().toISOString().slice(0, 10));
const slots = { flower: 3, fruit: 4, fall: 5, spring: 6 } as const;
type Stage = keyof typeof slots;
const stages = Object.keys(slots) as Stage[];
function matches(o: InatObs, stage: Stage) {
  const m = Number(o.observed_on?.slice(5, 7));
  if (!m) return false;
  if (stage === 'spring') return [4, 5].includes(m);
  if (stage === 'fall') return [10, 11, 12, 1, 2, 3].includes(m);
  return o.annotations?.some(
    (a) =>
      a.controlled_attribute_id === 12 &&
      a.controlled_value_id === (stage === 'flower' ? 13 : 14) &&
      (a.vote_score ?? 0) >= 0,
  );
}
let total = 0;
for (const s of [
  ...natives,
  ...garden.sort(
    (a, b) => Number(b.id === 'cotinus-coggygria') - Number(a.id === 'cotinus-coggygria'),
  ),
]) {
  const names: string[] = overrides.inatTaxa[s.id] ?? [s.scientificName];
  const chosen = new Map<Stage, string>();
  // The most popular observations are often summer flowers. Search for autumn
  // colour separately before accepting a calendar-only photo from either area.
  const deciduous =
    s.form.evergreen === false && ['tree', 'shrub', 'vine', 'berry'].includes(s.form.kind);
  const searches = (deciduous ? [true, false] : [false]).flatMap((leaves) =>
    names.map((name) => ({ name, leaves })),
  );
  for (const { name, leaves } of searches) {
    for (const local of [true, false]) {
      if (chosen.size === 4 || (leaves && chosen.has('fall'))) break;
      const params = new URLSearchParams({
        taxon_name: name,
        quality_grade: 'research',
        photo_license: 'cc0,cc-by',
        photos: 'true',
        captive: 'false',
        order_by: 'votes',
        per_page: '32',
        ...(leaves ? { term_id: '36', term_value_id: '39', month: '10,11' } : {}),
        ...(local ? { place_id: '29' } : { swlat: '30', nelat: '60', swlng: '-180', nelng: '180' }),
      });
      const queryUrl = `https://api.inaturalist.org/v1/observations?${params}`;
      const { body, snap } = await client.get(
        queryUrl,
        `season-${sha256(Buffer.from(queryUrl))}`,
        cache,
      );
      const rows: InatObs[] = JSON.parse(body.toString()).results;
      for (const stage of stages) {
        if (chosen.has(stage) || (leaves && stage !== 'fall')) continue;
        const month = (o: InatObs) => Number(o.observed_on?.slice(5, 7));
        const priority = (o: InatObs) =>
          stage === 'fall'
            ? Math.abs(10 - month(o))
            : stage === 'flower'
              ? Number(!s.bloom?.months?.includes(month(o)))
              : 0;
        for (const o of rows
          .filter(
            (o) =>
              o.quality_grade === 'research' &&
              matches(o, stage) &&
              (!leaves ||
                o.annotations?.some(
                  (a) =>
                    a.controlled_attribute_id === 36 &&
                    a.controlled_value_id === 39 &&
                    (a.vote_score ?? 0) >= 0,
                )),
          )
          .sort((a, b) => priority(a) - priority(b))) {
          const [c] = inatCandidates(
            [o],
            [name],
            stage,
            local ? 'Michigan' : 'Northern Hemisphere',
          );
          if (
            !c ||
            !['CC0-1.0', 'CC-BY-4.0'].includes(c.license) ||
            !c.credit ||
            c.author === 'unknown' ||
            [...chosen.values()].includes(c.key) ||
            overrides.skip[s.id]?.some((k: string) => k === c.key || k === c.obsKey) ||
            !c.imageUrl.startsWith('https://inaturalist-open-data.s3.amazonaws.com/photos/')
          )
            continue;
          const raw = await client.get(c.imageUrl, `season-${c.key}`, cache);
          const stored = storePhoto(raw.snap.path, out, s.id, slots[stage]);
          total += statSync(join(out, stored.file)).size + statSync(join(out, stored.thumb)).size;
          const record = {
            ...photoRecord(
              c,
              stored,
              chosen.size ? 'secondary' : 'primary',
              s,
              raw.snap.fetchedAt.slice(0, 10),
            ),
            stage,
            month: month(o),
            queryUrl,
            queried: snap.fetchedAt.slice(0, 10),
          };
          (credits.photos[s.id] ??= []).push(record);
          chosen.set(stage, c.key);
          break;
        }
      }
    }
  }
  writeCredits(join(out, 'seasonal.json'), credits);
  console.log(s.id, ...chosen.keys(), total);
}
