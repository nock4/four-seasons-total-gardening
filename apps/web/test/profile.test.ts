import { it, expect } from 'vitest';
import { contextFromPack } from '@fstg/engine';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
import { labelRail, leader } from '../src/app/sideRail';
import { personReference } from '../src/app/sideArt';
import { fmtLen } from '../src/core/units';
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
it('draws the same 1.7 m person the caption describes from Fit to maximum zoom', () => {
  for (const base of [5, 21, 50]) {
    for (const zoom of [1, 1.5, 2.25, 3.375, 5.0625, 6]) {
      const scale = base * zoom;
      for (const unit of ['ft', 'm'] as const) {
        const { figure, caption } = personReference(scale, unit);
        const metres = (170 * figure) / scale;
        expect(metres).toBeCloseTo(1.7);
        expect(caption).toBe(`Person ${fmtLen(metres, unit)}`);
        expect(caption).toBe(unit === 'ft' ? 'Person 5.6 ft' : 'Person 1.7 m');
      }
    }
  }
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
function checkClearance(labels: ReturnType<typeof labelRail>, width: number, ground: number) {
  for (const label of labels) {
    expect(ground + label.y - 10.5).toBeGreaterThanOrEqual(12);
    // The drawing origin is 18px inside the canvas on each side.
    expect(18 + Math.min(label.at, width - label.at) - 10.5).toBeGreaterThanOrEqual(16);
    for (const end of label.ends) {
      const path = leader(label, end);
      for (const [i, [x, y]] of path.slice(1).entries()) {
        const [a, b] = path[i]!;
        const dx = x - a,
          dy = y - b;
        for (const other of labels) {
          if (other === label) continue;
          const t = Math.max(
            0,
            Math.min(1, ((other.at - a) * dx + (other.y - b) * dy) / (dx * dx + dy * dy || 1)),
          );
          const distance = Math.hypot(a + t * dx - other.at, b + t * dy - other.y);
          expect(distance - 10 - 1).toBeGreaterThanOrEqual(4);
        }
      }
    }
  }
}
it('separates the clipped right edge of a zoomed cut by plant height', () => {
  const items = [136, 171, 220, 221, 263, 277, 323, 330, 330, 330].map((x, i) => ({
    left: x - 1,
    right: x + 1,
    height: [60, 72, 12, 169, 97, 12, 72, 72, 169, 169][i]!,
    kind: 'plant' as const,
    state: 'green' as const,
    spread: 2,
  }));
  const view = { length: 400, month: 7, band: 1, items, gaps: [] };
  for (const scale of [1, 1.5, 3, 6]) {
    const labels = labelRail(view, (m) => m, scale, 330, 211);
    expect(labels).toHaveLength(10);
    checkClearance(labels, 330, 211);
    if (scale === 1) {
      expect(labels[7]!.y).toBeGreaterThan(labels[8]!.y);
      expect(labels[7]!.at).toBe(labels[9]!.at);
    }
  }
});
it('keeps coincident numbers distinct and groups overflow without losing crossings', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({
    left: i * 0.1,
    right: i * 0.1 + 0.2,
    height: 1,
    spread: 0.2,
    kind: 'plant' as const,
    state: 'green' as const,
  }));
  const view = { length: 11, month: 7, band: 1, items, gaps: [] };
  const groups = labelRail(view, (m) => m * 30, 30, 300, 180);
  expect(groups[0]!.text).toBe('1–17');
  expect(groups.flatMap((g) => g.ends.map((t) => t.number))).toEqual(items.map((_, i) => i + 1));
  for (let n = 1; n <= 15; n++) {
    const crossings = items.slice(0, n).map(() => items[0]!);
    const placed = labelRail({ ...view, items: crossings }, (m) => m * 30, 30, 260, 180);
    checkClearance(placed, 260, 180);
    expect(placed.map((l) => l.text)).toEqual(crossings.map((_, i) => String(i + 1)));
    expect(new Set(placed.map((l) => l.y)).size).toBeLessThanOrEqual(2);
    for (const [i, l] of placed.entries()) {
      expect(l.at).toBeGreaterThanOrEqual(14);
      expect(l.at).toBeLessThanOrEqual(246);
      if (n === 10) expect(new Set(placed.map((v) => v.y)).size).toBe(2);

      for (const prev of placed.slice(0, i))
        expect(Math.hypot(l.at - prev.at, l.y - prev.y)).toBeGreaterThan(20);
    }
  }
  const patch = { ...items[0]!, kind: 'patch' as const, right: 4, spread: 1 };
  const visible = labelRail(
    { ...view, items: [items[0]!, patch] },
    (m) => m * 30 - 85,
    30,
    300,
    180,
  );
  expect(visible).toEqual([
    { text: '2', at: 20, y: -56, ends: [{ number: 2, anchor: 20, tip: -30 }] },
  ]);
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
