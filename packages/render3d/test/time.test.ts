import { it, expect } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { growth, seasonLook } from '../src/look';
import { specimen } from '../src/habits';
import stock from '../../../regions/us-mi-se/render/growth.json';
const by = (id: string) => species.find((s) => s.id === id)!;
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
