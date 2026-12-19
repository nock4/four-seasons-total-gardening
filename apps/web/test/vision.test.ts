import { it, expect } from 'vitest';
import { objects, rules, species, styles } from '@fstg/region-us-mi-se';
import { contextFromPack } from '@fstg/engine';
import { openSession } from '../src/core/session';
import { buildDemo } from '../src/core/demo';
import { drawPlan } from '../src/agent/images';
import { designReview } from '../src/agent/review';
const ctx = contextFromPack(species, rules, styles);
const s = openSession(buildDemo(contextFromPack(species, rules, styles, objects)), ctx);
it('sends identical drawing operations and caption with a visible aerial, address and private label', () => {
  function trace(plan: typeof s) {
    const ops: unknown[] = [];
    const brush = new Proxy(
      {},
      {
        get:
          (_, k) =>
          (...args: unknown[]) =>
            ops.push([String(k), ...args]),
        set: (_, k, v) => {
          ops.push([String(k), v]);
          return true;
        },
      },
    );
    const canvas = { width: 0, height: 0, getContext: () => brush } as unknown as HTMLCanvasElement;
    const result = drawPlan(plan, ctx, {}, canvas);
    expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(1280);
    expect(ops.length).toBeGreaterThan(100);
    return JSON.stringify({ ops, result });
  }
  const copy = structuredClone(s);
  copy.project.name = '123 Example Street';
  copy.project.planting.beds[0]!.label = copy.project.name;
  Object.assign(copy.project.site, {
    address: copy.project.name,
    backdrop: {
      kind: 'aerial',
      imageKey: 'private-image',
      geo: { lat: 42.12345, lon: -82 },
      hidden: false,
      opacity: 1,
    },
  });
  expect(trace(copy) === trace(s)).toBe(true);
  expect(trace(copy)).not.toMatch(/Example Street|private-image|42\.12345|drawImage/);
});
it('cites records, bins real plants and counts only recorded bloom', () => {
  const r = designReview(s, ctx);
  expect(r.layers).toHaveLength(3);
  expect(r.open.unassignedM2).toBeGreaterThan(0);
  expect(r.layers[0]?.fields).toContain('height');
  expect(r.issues.length).toBe(s.report.issues.length);
  for (const [i, m] of r.calendar.entries()) {
    const inBloom = species.filter(
      (p) => s.report.totals?.quantities[p.id] && p.bloom.months.includes(i + 1),
    );
    expect(m.floweringSpecies).toBe(inBloom.length);
    expect(m.recordedGap).toBe(!inBloom.length);
    expect(m.fields).toContain('bloomMonths');
    expect(Object.values(m.colourMassByPlantCount).reduce((a, b) => a + b, 0)).toBe(
      inBloom.reduce((a, p) => a + s.report.totals!.quantities[p.id]!, 0),
    );
  }
});
