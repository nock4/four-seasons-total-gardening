import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { Vector3, Color } from 'three';
import { specimen } from '../src/habits';
import { growth } from '../src/look';

const trees = species.filter((s) => s.form.kind === 'tree' && s.nativity.regionNative);
it.each([
  ['american-hophornbeam', 'e0da94', [7, 8, 9]],
  ['chokecherry', '42192d', [7, 8]],
  ['chokecherry', 'f4efe6', [5]],
  ['red-maple', 'b8322a', [3, 4]],
] as const)('%s shows %s clusters only in season', (id, hex, months) => {
  const s = trees.find((s) => s.id === id)!;
  const c = new Color();
  for (const far of [true, false]) {
    for (const m of [months[0] - 1, ...months, months[months.length - 1]! + 1]) {
      const rgb = specimen(s, m, s.size.height, s.size.spread, far)!.geometry.getAttribute('color');
      let matches = 0;
      for (let i = 0; i < rgb.count; i += 3) {
        if (c.fromBufferAttribute(rgb, i).getHexString() === hex) matches++;
      }
      expect(matches > 100).toBe(months.some((month) => month === m));
    }
  }
});
it.each(trees)('$id has a fitted, rooted winter skeleton and a bounded summer crown', (s) => {
  for (const age of ['year3', 'mature'] as const) {
    const { height: h, width: w } = growth(s, age);
    for (const far of [false, true]) {
      const counts = [1, 7].map((m) => {
        const g = specimen(s, m, h, w, far, 1, undefined, age)!.geometry;
        const box = g.boundingBox!,
          size = box.getSize(new Vector3());
        expect(box.min.y).toBeCloseTo(0);
        expect(size.y).toBeCloseTo(h);
        expect(size.x).toBeCloseTo(w);
        expect(size.z).toBeCloseTo(w);
        const centers = g.getAttribute('branchCenter');
        if (m === 1 && !s.form.evergreen) {
          expect(centers.count).toBe(g.getAttribute('position').count);
          let forks = 0;
          for (let i = 0; i < centers.count; i++) {
            const radius = centers.getW(i);
            if (radius > 0 && radius < 0.5) forks++;
          }
          expect(forks).toBeGreaterThan(100);
        } else expect(centers).toBeUndefined();
        const count = g.getAttribute('position').count / 3;
        expect(count).toBeGreaterThan(300);
        expect(count).toBeLessThan(far ? 15500 : 55000);
        return count;
      });
      if (s.form.evergreen) expect(counts[0]).toBe(counts[1]);
      else expect(counts[0]).toBeLessThan(counts[1]!);
    }
  }
});
it('keeps redbud flowers on wood before leaf-out in both bloom months', () => {
  const s = trees.find((s) => s.id === 'eastern-redbud')!;
  for (const month of [4, 5]) {
    const geometry = specimen(s, month, 7, 7)!.geometry;
    const colour = geometry.getAttribute('color');
    const centers = geometry.getAttribute('branchCenter');
    const c = new Color();
    let pink = 0;
    for (let i = 0; i < colour.count; i++) {
      c.fromBufferAttribute(colour, i);
      expect(c.g).toBeLessThan(c.r);
      if (c.getHexString() === 'cf6fa8') {
        pink++;
        expect(centers.getW(i)).toBeGreaterThan(1);
      } else if (c.getHexString() === '624239') {
        expect(centers.getW(i)).toBeLessThan(0.5);
      }
    }
    expect(pink).toBeGreaterThan(500);
  }
});
