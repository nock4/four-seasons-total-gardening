import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { growth, seasonLook } from '../src/look';
import { specimen } from '../src/habits';
import { fineTuftGeometry } from '../src/procedural';
import stock from '../../../regions/us-mi-se/render/growth.json';
const by = (id: string) => species.find((s) => s.id === id)!;
it('keeps a fine July fountain below the late summer seed heads and budgets Low separately', () => {
  const crown = fineTuftGeometry(1, false, true, 'high');
  const blades = crown.getAttribute('position');
  expect(blades.count / 14).toBeGreaterThanOrEqual(150);
  expect(crown.getAttribute('thin').count).toBe(blades.count);
  expect(fineTuftGeometry(1, false, true, 'low').index!.count / 3).toBeLessThanOrEqual(78);
  const width =
    Math.hypot(blades.getX(1) - blades.getX(0), blades.getZ(1) - blades.getZ(0)) *
    by('prairie-dropseed').size.spread;
  expect(width).toBeGreaterThanOrEqual(0.001);
  expect(width).toBeLessThanOrEqual(0.002);
  for (const month of [7, 8, 9]) {
    const model = specimen(by('prairie-dropseed'), month, 1, 0.762, false, 1, true)!;
    expect(model.geometry.boundingBox!.max.y).toBeCloseTo(month === 7 ? 0.67 : 1);
  }
});
it('uses explicit estimates before the pack dimensions, with separate shoot, height and width curves', () => {
  for (const row of Object.values(stock)) expect(row.estimate).toBe(true);
  for (const id of ['red-maple', 'little-bluestem', 'ninebark']) {
    const s = by(id),
      a = growth(s, 'year1'),
      b = growth(s, 'year2'),
      c = growth(s, 'year3');
    expect(c).toEqual({ height: s.size.heightYr3, width: s.size.spreadYr3, shoots: 1 });
    for (const k of ['width', 'height', 'shoots'] as const) {
      expect(a[k]).toBeLessThan(b[k]);
      expect(b[k]).toBeLessThan(c[k]);
    }
    const counts = [a, b, c].map(
      (g) =>
        specimen(s, 7, g.height, g.width, false, g.shoots)!.geometry.getAttribute('position').count,
    );
    expect(counts[0]!).toBeLessThan(counts[2]!);
  }
});
it('keeps January litter low and does not promote standing stems to seed heads', () => {
  for (const s of species) {
    const w = seasonLook(s, 'winter');
    if (w.heads) expect(s.appearance.winterInterest).toBe('standing stems and seed heads');
    if (w.litter) {
      expect(w.standing).toBe(false);
      const mesh = specimen(s, 1, w.height, 0.4)!;
      expect(mesh.geometry.boundingBox!.max.y).toBeLessThan(0.1);
    }
  }
  expect(seasonLook(by('christmas-fern'), 'winter').leaf).toBeTruthy();
});

it('varies nursery stock and covers roughly half the year-three crown area in year two', () => {
  const sizes = ['little-bluestem', 'culvers-root', 'prairie-dropseed', 'sky-blue-aster'].map(
    (id) => {
      const s = by(id);
      expect((growth(s, 'year2').width / growth(s, 'year3').width) ** 2).toBeCloseTo(0.45);
      return growth(s, 'year1').height;
    },
  );
  expect(new Set(sizes).size).toBeGreaterThan(2);
});
it('builds solid border specimens through the seasons', () => {
  for (const id of [
    'marsh-blazing-star',
    'rattlesnake-master',
    'showy-goldenrod',
    'sky-blue-aster',
    'culvers-root',
  ])
    for (const month of [1, 3, 5, 7, 9, 11]) {
      const g = specimen(by(id), month, 1, 0.5, false, 1, true)!.geometry;
      expect(g.getAttribute('position').count).toBeGreaterThan(36);
      expect(g.boundingBox!.max.y).toBeCloseTo(1);
    }
});

it('keeps transmission off flower spikes and pins the clump base', () => {
  const g = specimen(by('culvers-root'), 7, 1.5, 0.8)!.geometry;
  const mask = g.getAttribute('thin'),
    pos = g.getAttribute('position');
  let leaves = 0;
  for (let i = 0; i < mask.count; i++) {
    if (pos.getY(i) > 1.35) expect(mask.getX(i)).toBe(0);
    if (mask.getX(i) > 0) leaves++;
  }
  expect(leaves).toBeGreaterThan(0);
});
