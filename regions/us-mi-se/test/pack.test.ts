import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ObjectType, RegionPack, RegionRule, Species, Style, check } from '@fstg/schemas';
import { contextFromPack } from '@fstg/engine';
import { manifest, objects, rules, species, styles } from '../index';
import sellers from '../buy/nurseries.json';

it('links to the River City chapter rather than an expired fundraiser', () => {
  const chapter = sellers.find((s) => s.name === 'Wild Ones River City');
  expect(chapter?.url).toBe('https://rivercitygrandrapids.wildones.org/');
  expect(chapter?.sources).not.toContainEqual(expect.stringContaining('2024-native-plant-sale'));
});

it.each(['oswego-tea', 'michigan-lily'])('cites the summer bloom window for %s', (id) => {
  const plant = species.find((s) => s.id === id)!;
  const citation = plant.fieldCitations?.['bloom.months'];
  expect(plant.bloom.months).toEqual([7, 8]);
  expect(citation?.citations).toHaveLength(2);
  expect(manifest.sources.some((s) => s.id === citation?.src)).toBe(true);
  expect(plant.traitReview?.['bloom.months']?.src).toBe(citation?.src);
});

const TRAIT_GROUPS = [
  'form',
  'size',
  'light',
  'water',
  'soil',
  'bloom',
  'appearance',
  'wildlife',
  'deer',
  'spreadHabit',
  'edible',
  'toxic',
  'cost',
] as const;

describe('region pack us-mi-se', () => {
  const sourceIds = new Set(manifest.sources.map((s) => s.id));

  it('manifest is schema-valid', () => {
    expect(check(RegionPack, manifest)).toEqual([]);
  });

  it('every species is schema-valid (no unknown fields)', () => {
    const bad = species.flatMap((s) =>
      check(Species, s).map((e) => `${s.id}${e.path}: ${e.message}`),
    );
    expect(bad).toEqual([]);
  });

  it('ids are unique, and at least 80 species', () => {
    expect(species.length).toBeGreaterThanOrEqual(80);
    expect(new Set(species.map((s) => s.id)).size).toBe(species.length);
    expect(new Set(species.map((s) => s.scientificName)).size).toBe(species.length);
  });

  it('every trait cites a known source or is an estimate', () => {
    const bad: string[] = [];
    for (const s of species) {
      for (const g of TRAIT_GROUPS) {
        const src = (s[g] as { src: string }).src;
        if (src !== 'estimate' && !sourceIds.has(src)) bad.push(`${s.id}.${g}: ${src}`);
      }
      if (s.size.yr3Src !== 'estimate' && !sourceIds.has(s.size.yr3Src))
        bad.push(`${s.id}.size.yr3Src`);
    }
    expect(bad).toEqual([]);
  });

  it('safety: never "not toxic" without a high-confidence source; unknown says "Not checked yet"', () => {
    const bad: string[] = [];
    for (const s of species) {
      const c = s.fieldCitations?.['toxic.toxic'];
      if (s.toxic.toxic === false && !(s.toxic.src !== 'estimate' && c?.confidence === 'high'))
        bad.push(`${s.id}: toxic false without a high-confidence source`);
      if (s.toxic.toxic === null && !/^Not checked yet/.test(s.toxic.note ?? ''))
        bad.push(`${s.id}: unknown toxicity must say Not checked yet`);
      if (s.toxic.toxic === true && !s.toxic.note && s.toxic.src !== 'estimate')
        bad.push(`${s.id}: a hazard needs its text`);
    }
    expect(bad).toEqual([]);
  });

  it('separates ingestion and contact hazards from physical injury', () => {
    const get = (id: string) => species.find((s) => s.id === id)!;
    expect(get('butterfly-milkweed').toxic.note).toMatch(/clear sap/);
    expect(get('virginia-creeper').toxic.note).toMatch(/berries can be fatal/);
    expect(get('canada-wildrye').toxic.toxic).toBeNull();
    expect(get('canada-wildrye').cautions?.[0]?.text).toMatch(/dogs.*eyes/);
    for (const id of ['butterfly-milkweed', 'virginia-creeper', 'canada-wildrye']) {
      const key = id === 'canada-wildrye' ? 'cautions' : 'toxic.toxic';
      expect(get(id).fieldCitations?.[key]?.citations[0]).toMatchObject({
        url: expect.stringMatching(/^https:\/\/plants\.ces\.ncsu\.edu\//),
        accessed: '2026-12-31',
      });
    }
  });

  it('nativity has evidence from a known source', () => {
    for (const s of species) {
      expect(s.nativity.evidence.length, s.id).toBeGreaterThan(0);
      for (const e of s.nativity.evidence)
        expect(sourceIds.has(e.source), `${s.id} ${e.source}`).toBe(true);
      if (s.nativity.regionNative) expect(s.nativity.status).toBe('region-native');
    }
  });

  it('American smoketree is labelled US native, not Michigan native, and excluded from native filters', () => {
    const smoke = species.find((s) => s.scientificName === 'Cotinus obovatus')!;
    expect(smoke.nativity.status).toBe('us-native');
    expect(smoke.nativity.regionNative).toBe(false);
    expect(smoke.nativity.label).toBe('US native, not Michigan native');
    const michiganNative = species.filter((s) => s.nativity.regionNative);
    expect(michiganNative.some((s) => s.id === smoke.id)).toBe(false);
    expect(michiganNative.length).toBe(species.length - 2);
    const sweet = species.find((s) => s.id === 'sweet-black-eyed-susan')!;
    expect(sweet.nativity).toMatchObject({ status: 'us-native', regionNative: false });
    expect(sweet.nativity.evidence[0]?.url).toBe('https://michiganflora.net/record/438');
    expect(JSON.stringify(styles)).not.toContain(sweet.id);
  });

  it('styles, rules and objects are schema-valid and reference real species', () => {
    const ids = new Set(species.map((s) => s.id));
    expect(styles).toHaveLength(6);
    for (const st of styles) {
      expect(check(Style, st), st.id).toEqual([]);
      const refs = [
        ...st.matrixSpecies,
        ...st.scatterSpecies,
        ...st.pools.flatMap((p) => p.species),
        ...st.keyPlants.map((k) => k.id),
      ];
      for (const r of refs) expect(ids.has(r), `${st.id} -> ${r}`).toBe(true);
      const f = st.fractions;
      expect(f.matrix + f.drifts + f.woody).toBeCloseTo(1, 6);
    }
    for (const r of rules) {
      expect(check(RegionRule, r), r.id).toEqual([]);
      expect(r.checkYourCity).toBe(true);
    }
    for (const o of objects) expect(check(ObjectType, o), o.id).toEqual([]);
  });

  it('matches the species values used by the golden fixtures', () => {
    const dir = join(import.meta.dirname, '..', '..', '..', 'fixtures', 'golden');
    const byId = new Map(species.map((s) => [s.id, s]));
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const fx = JSON.parse(readFileSync(join(dir, f), 'utf8')) as {
        species: Record<
          string,
          {
            spacing: number;
            spread: number;
            height: number;
            maxHeight: number;
            unit: string;
            costLow: number;
          }
        >;
      };
      for (const [id, v] of Object.entries(fx.species)) {
        const s = byId.get(id);
        expect(s, `${f}: ${id} missing from pack`).toBeDefined();
        expect(s!.size.spacing).toBeCloseTo(v.spacing, 3);
        expect(s!.size.spread).toBeCloseTo(v.spread, 3);
        expect(s!.size.maxHeight).toBeCloseTo(v.maxHeight, 3);
        expect(s!.form.unit).toBe(v.unit);
        expect(s!.cost.low).toBe(v.costLow);
      }
    }
  });

  it('builds an engine context', () => {
    const ctx = contextFromPack(species, rules);
    expect(Object.keys(ctx.species)).toHaveLength(species.length);
  });
});
