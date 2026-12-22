import { expect, it } from 'vitest';
import { woodlotProfile } from '../src/view3d/daylight';
it('limits slope and isolated peak prominence around the entire woodlot, including the join', () => {
  const heights = woodlotProfile().map((p) => p.top);
  const n = heights.length;
  const at = (i: number) => heights[(i + n) % n]!;
  const step = (2 * Math.PI) / n;
  expect(Math.max(...heights.map((h, i) => Math.abs(h - at(i - 1)) / step))).toBeLessThan(3);
  // Neither shoulder half a degree away should leave a tall isolated spire.
  expect(Math.max(...heights.map((h, i) => h - Math.max(at(i - 4), at(i + 4))))).toBeLessThan(
    0.011,
  );
});
