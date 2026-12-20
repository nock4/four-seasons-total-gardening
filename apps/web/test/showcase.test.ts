import { it, expect } from 'vitest';
import { contextFromPack, validate } from '@fstg/engine';
import { objects, rules, species, styles, starters } from '@fstg/region-us-mi-se';
import { showcase } from '../src/core/showcase';
import { previewCommands } from '../src/core/ai';
import { openStarter } from '../src/core/starters';
const ctx = contextFromPack(species, rules, styles, objects, starters);
it('threads a native grass matrix through repeated drifts and scattered accents', () => {
  const p = showcase(ctx);
  const report = validate(p, ctx);
  expect(report.issues.filter((i) => i.severity !== 'info')).toEqual([]);
  const q = report.totals!.quantities;
  for (const id of Object.keys(q))
    expect(species.find((s) => s.id === id)?.nativity.regionNative).toBe(true);
  const share = q['prairie-dropseed']! / Object.values(q).reduce((a, b) => a + b, 0);
  expect(share).toBeGreaterThanOrEqual(0.5);
  expect(share).toBeLessThanOrEqual(0.7);
  expect(p.planting.matrix).toHaveLength(4);
  expect(p.planting.scatter).toHaveLength(4);
  const repeats = p.planting.drifts.filter((d) => d.speciesId === 'culvers-root');
  expect(repeats.some((d) => d.polygon[0]![1] < 15)).toBe(true);
  expect(repeats.some((d) => d.polygon[0]![1] > 24)).toBe(true);
});
it('previews the prairie on another empty bed without importing any site facts', () => {
  const { site, bedIds } = openStarter(starters[0]!, ctx);
  const before = structuredClone(site.site);
  const preview = previewCommands(
    site,
    [{ type: 'applyStarter', starterId: 'prairie-matrix', beds: bedIds }],
    ctx,
  );
  expect(preview?.project.site).toEqual(before);
  expect(site.planting.matrix).toHaveLength(0);
  expect(preview?.project.planting.matrix[0]?.speciesId).toBe('prairie-dropseed');
});
