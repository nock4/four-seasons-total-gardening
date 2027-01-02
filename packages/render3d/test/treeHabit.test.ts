import { expect, it } from 'vitest';
import { species } from '@fstg/region-us-mi-se';
import { Vector3, Color } from 'three';
import { specimen } from '../src/habits';
import { growth } from '../src/look';

const trees = species.filter((s) => s.form.kind === 'tree' && s.nativity.regionNative);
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
    const colour = specimen(s, month, 7, 7)!.geometry.getAttribute('color');
    const c = new Color();
    let pink = 0;
    for (let i = 0; i < colour.count; i++) {
      c.fromBufferAttribute(colour, i);
      expect(c.g).toBeLessThan(c.r);
      if (c.getHexString() === 'cf6fa8') pink++;
    }
    expect(pink).toBeGreaterThan(500);
  }
});
