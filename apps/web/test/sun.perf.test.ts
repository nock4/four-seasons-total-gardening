import { expect, it } from 'vitest';
import { contextFromPack } from '@fstg/engine';
import { objects, rules, species, starters, styles } from '@fstg/region-us-mi-se';
import { buildDemo } from '../src/core/demo';
import { REGION_DEFAULT_PLACE } from '../src/core/sun';
import { bedSunHours, castersOf } from '../src/core/shadow';

// Run alone (pnpm test:perf), not alongside the geometry-heavy suites.
it('keeps the six-month demo sun study within budget', { timeout: 20000 }, () => {
  const p = buildDemo(contextFromPack(species, rules, styles, objects, starters));
  const casters = castersOf(
    p,
    new Map(species.map((s) => [s.id, s])),
    new Map(objects.map((o) => [o.id, o])),
  );
  const study = () => {
    const start = performance.now();
    for (let month = 4; month <= 9; month++) bedSunHours(p, casters, REGION_DEFAULT_PLACE, month);
    return performance.now() - start;
  };
  study(); // Warm the sampler before measuring.
  const samples = Array.from({ length: 5 }, study).sort((a, b) => a - b);
  console.info('Sun study (ms)', samples.map(Math.round));
  expect(samples[2]).toBeLessThan(process.env.CI ? 1200 : 300);
});
