import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkRights, loadRights } from './rights';
import { inatTaxonId } from './photos/sources';
import type { PoliteClient } from './http';

const overrides = JSON.parse(
  readFileSync(new URL('../photo-overrides.json', import.meta.url), 'utf8'),
).inatTaxa as Record<string, string[]>;
const greatLakes = '29,31,20,35,32,38,6883';
export const refreshMs = 31 * 86400000;
export interface Plant {
  id: string;
  scientificName: string;
  synonyms?: string[];
}

// At 20 records, no single sighting can put a month over the 10% threshold.
export function summarize(raw: unknown) {
  const bins = (raw as { results?: { month_of_year?: Record<string, number> } } | null)?.results
    ?.month_of_year;
  if (!bins || Array.isArray(bins) || Object.keys(bins).length !== 12)
    throw new Error('Incomplete iNaturalist histogram');
  const counts = Array.from({ length: 12 }, (_, i) => {
    const v = bins[String(i + 1)];
    if (v === undefined || !Number.isSafeInteger(v) || v < 0)
      throw new Error('Invalid iNaturalist bin');
    return v;
  });
  const n = counts.reduce((a, b) => a + b, 0);
  const months = n < 20 ? [] : counts.flatMap((v, i) => (v * 10 >= n ? [i + 1] : []));
  return { counts, n, months };
}
export async function collect(client: PoliteClient, s: Plant) {
  const ledger = loadRights();
  for (const field of ['bloom.months', 'fruit.months']) {
    const decision = checkRights(ledger, 'fstg-inat-phenology', field, 'api-facet');
    if (!decision.allowed) throw new Error(decision.reason);
  }
  const taxa = [];
  for (const name of overrides[s.id] ?? [s.scientificName]) {
    const t = await inatTaxonId(client, {
      id: s.id,
      scientificName: name,
      synonyms: overrides[s.id] ? [] : (s.synonyms ?? []),
      flowering: false,
      fruiting: false,
    });
    if (!t) throw new Error(`Unresolved taxon: ${name}`);
    taxa.push(t);
  }
  const ids = taxa.map((t) => t.id).join(',');
  async function histogram(term: string, place: string) {
    const params = new URLSearchParams({
      taxon_id: ids,
      place_id: place,
      quality_grade: 'research',
      term_id: '12',
      term_value_id: term,
      interval: 'month_of_year',
    });
    const url = `https://api.inaturalist.org/v1/observations/histogram?${params}`;
    const { snap, body } = await client.get(url, `inat-hist-v1-${ids}-${place}-${term}`, {
      maxAgeMs: refreshMs,
    });
    if (snap.url !== url) throw new Error('Unexpected histogram URL');
    return { url, retrieved: snap.fetchedAt, ...summarize(JSON.parse(body.toString())) };
  }
  async function phase(value: string) {
    const michigan = await histogram(value, '29');
    return michigan.n >= 20
      ? { michigan }
      : {
          michigan,
          status: 'not enough Michigan sightings',
          greatLakes: await histogram(value, greatLakes),
        };
  }
  return { id: s.id, taxa, flowering: await phase('13'), fruiting: await phase('14') };
}
export type Phenology = Awaited<ReturnType<typeof collect>>;

// The committed evidence also guards a cold cache on another machine.
export async function refresh(client: PoliteClient, s: Plant, dir: string, now = Date.now()) {
  const path = join(dir, 'phenology', `${s.id}.json`);
  if (existsSync(path)) {
    const prior = JSON.parse(readFileSync(path, 'utf8')) as Phenology;
    const samples = [prior.flowering, prior.fruiting].flatMap((p) => [
      p.michigan,
      ...(p.greatLakes ? [p.greatLakes] : []),
    ]);
    if (samples.every((h) => now - Date.parse(h.retrieved) < refreshMs)) return null;
  }
  return { path, data: await collect(client, s) };
}

export function compare(current: number[], sample: Phenology['flowering']['michigan']) {
  if (sample.n < 20) return 'not enough Michigan sightings';
  if (!current.length || !sample.months.length) return 'not comparable';
  if (current.length === sample.months.length && current.every((m) => sample.months.includes(m)))
    return 'agree';
  // A narrower peak inside a longer garden season is not a contradiction.
  const inside = current.reduce((total, m) => total + (sample.counts[m - 1] ?? 0), 0);
  return inside * 2 < sample.n ? 'disagree' : 'shifted';
}
