import { it, expect } from 'vitest';
import { contextFromPack } from '@fstg/engine';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
import { labelRail } from '../src/app/sideArt';
import { seasonalHeight, profile, profileState, fitProfile, type Cut } from '../src/core/profile';
const ctx = contextFromPack(species, rules, styles, objects);
const plants = new Map(species.map((s) => [s.id, s]));
const cut: Cut = { a: [0, 0], b: [10, 0], band: 0.6, month: 7 };
function yard() {
  const p = structuredClone(demo) as unknown as Project;
  delete p.site.house;
  p.site.existingTrees = [];
  p.objects = [];
  p.planting = {
    beds: [],
    matrix: [],
    woody: [],
    drifts: [],
    plants: [],
    scatter: [],
    paths: [],
    rainGardens: [],
    lawn: [],
  };
  return p;
}
it('clips the rotated footprint, not its centre, and respects the band and ends', () => {
  const p = yard();
  p.objects = [
    {
      id: 'f',
      at: [4, 2],
      rotation: Math.PI / 2,
      typeId: 'fence',
      params: { length: 4, depth: 0.2, height: 2 },
    },
  ];
  p.site.existingTrees = [
    { id: 'outside', at: [11, 0], crownDiameter: 1 },
    { id: 'side', at: [8, 1], crownDiameter: 1, height: 3 },
  ];
  const result = profile(p, ctx, plants, cut)!;
  expect(result.items).toHaveLength(2);
  expect(result.items[0]).toMatchObject({ height: 2, left: 3.9, right: 4.1 });
  expect(result.gaps).toHaveLength(3);
  expect(profile(p, ctx, plants, { ...cut, band: 0.2 })!.items).toHaveLength(1);
  expect(profile(p, ctx, plants, { ...cut, b: cut.a })).toBeNull();
});
it('uses one scale and keeps mature dimensions, opening a gap for collapsed stems only', () => {
  const p = yard(),
    s = plants.get('cardinal-flower')!;
  p.planting.plants = [{ id: 'one', at: [3, 0], speciesId: s.id }];
  const result = profile(p, ctx, plants, cut)!;
  expect(result.items[0]).toMatchObject({ height: s.size.height, spread: s.size.spread });
  const { x, scale } = fitProfile(result, 550, 200);
  expect(x(3) - x(2)).toBeCloseTo(scale);
  expect(scale).toBe(50);
  const long = fitProfile({ ...result, length: 100 }, 550, 200);
  expect(long.x(0)).toBeGreaterThanOrEqual(0);
  expect(long.x(100)).toBeCloseTo(550);
  expect(result.gaps).toHaveLength(2);
  expect(profile(p, ctx, plants, { ...cut, month: 1 })!.gaps).toEqual([{ left: 0, right: 10 }]);
});
it('never labels a missing or collapsed winter plant with a current height', () => {
  const describe = (id: string) =>
    seasonalHeight(
      {
        kind: 'plant',
        height: 1,
        spread: 1,
        left: 0,
        right: 1,
        species: plants.get(id),
        state: profileState(plants.get(id), 1),
      },
      (n) => `${n} m`,
    );
  expect(describe('cardinal-flower')).toBe('died back');
  expect(describe('missing')).toBe('not known');
  expect(describe('swamp-milkweed')).toBe('standing, ~1 m');
  expect(describe('red-maple')).toBe('bare, ~1 m');
});
it('fans coincident crossings into one bounded rail without shared leaders', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({
    left: i * 0.1,
    right: i * 0.1 + 0.2,
    height: 1,
    spread: 0.2,
    kind: 'plant' as const,
    state: 'green' as const,
  }));
  const { placed, y } = labelRail(
    { length: 11, month: 7, band: 1, items, gaps: [] },
    (m) => m * 30,
    30,
    300,
    180,
  );
  expect(y).toBe(-56);
  expect(placed.length).toBeGreaterThan(9);
  for (const [i, l] of placed.entries()) {
    expect(l.at).toBeGreaterThanOrEqual(i ? placed[i - 1]!.at + 26 : 0);
    expect(l.at).toBeLessThanOrEqual(300);
    expect(Math.abs(l.at - l.anchor)).toBeLessThanOrEqual(13);
    if (i) expect(l.anchor).toBeGreaterThan(placed[i - 1]!.anchor);
  }
});
it('distinguishes missing records from winter evidence and bloom', () => {
  for (const [id, state] of [
    ['little-bluestem', 'seedheads'],
    ['wild-bergamot', 'stems'],
    ['red-maple', 'bare'],
    ['cardinal-flower', 'collapsed'],
    ['christmas-fern', 'green'],
  ] as const)
    expect(profileState(plants.get(id), 1)).toBe(state);
  expect(profileState(undefined, 1)).toBe('unknown');
  expect(profileState(plants.get('wild-bergamot'), 7)).toBe('bloom');
});
