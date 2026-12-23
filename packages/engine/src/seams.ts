import type { Vec2 } from '@fstg/schemas';
import {
  area,
  bbox,
  buffer,
  difference,
  intersection,
  hasHoles,
  isSimple,
  outerRings,
  shapeOf,
  type Shape,
} from './geom';
import { K } from './constants';
import type { Rng } from './rng';

// Cut the same curved line out of both neighbours. Later cuts terminate on
// earlier ones, giving three-way seams without matching independent splines.
export function blocks(open: Shape, rng: Rng): Vec2[][] {
  const result: Vec2[][] = [];
  const [x, y, X, Y] = bbox(outerRings(open).flat());
  const alongX = X - x > Y - y;
  function split(g: Shape, depth: number) {
    const size = area(g);
    if (size < 1 || result.length >= 60) return;
    const rings = outerRings(g);
    const [a, b, c, d] = bbox(rings.flat());
    if (depth && (depth >= 10 || size < rng.range(2.8, 6.6))) {
      if (!hasHoles(g))
        for (const ring of rings) {
          const s = shapeOf(ring);
          if (area(s) > 1 && isSimple(ring) && area(buffer(s, -K.HALF_MIN_WIDTH)) > 0)
            result.push(ring);
        }
      return;
    }
    // Keep the first meadow seam parallel to the walk. Prefer longer cells along it.
    const vertical = depth === 0 ? !alongX : c - a > (d - b) * (alongX ? 1.65 : 0.61);
    const [lo, hi, start, end] = vertical ? [a, c, b, d] : [b, d, a, c];
    const vec = (u: number, v: number): Vec2 => (vertical ? [u, v] : [v, u]);
    const phase = rng.range(0, 6.28),
      lean = rng.range(-0.23, 0.23);
    const cut = depth ? rng.range(0.32, 0.68) : 0.65;
    const line = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      return vec(
        lo +
          (hi - lo) * cut +
          Math.min(hi - lo, end - start) * (0.075 * Math.sin(phase + t * 6) + lean * (t - 0.5)),
        start - 0.1 + t * (end - start + 0.2),
      );
    });
    const mask = shapeOf([...line, vec(lo - 1, end + 1), vec(lo - 1, start - 1)]);
    split(intersection(g, mask), depth + 1);
    if (depth) split(difference(g, mask), depth + 1);
  }
  if (open.length) split(open, 0);
  return result;
}
