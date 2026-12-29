import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { cultivated, objects, styles, starters, rules, species } from '@fstg/region-us-mi-se';
import { contextFromPack, executeAll } from '@fstg/engine';
import { newProject } from '../src/core/projectFile';
import { proposeStyle } from '../src/core/gardenStyle';
import { openSession } from '../src/core/session';
import { showcase } from '../src/core/showcase';
import { reviewPlan } from '../src/core/planReview';
const ctx = contextFromPack(species, rules, styles, objects, starters, cultivated);
for (const id of ['bad', 'showcase', 'prairie-garden', 'kitchen-garden'])
  it(`reviews ${id} without edits`, () => {
    let p = newProject({ id, name: id, width: 15.24, depth: 36.576, seed: 1 });
    if (id === 'bad') {
      p.site.defaults.sunHours = 1;
      p.site.defaults.noCare = true;
      p.planting.beds.push({
        id: 'bed',
        polygon: [
          [1, 1],
          [6, 1],
          [6, 5],
          [1, 5],
        ],
      });
      p.planting.drifts.push({
        id: 'patch',
        speciesId: 'common-milkweed',
        count: 3,
        polygon: [
          [2, 2],
          [5, 2],
          [5, 4],
          [2, 4],
        ],
      });
    } else if (id === 'showcase') p = showcase(ctx);
    else {
      p.options.includeNonNative = id === 'kitchen-garden';
      const plan = proposeStyle(p, ctx, id, 'yard', 1)!;
      const after = executeAll(p, plan.commands, ctx);
      if (!after.ok) throw Error(after.error);
      p = after.project;
    }
    const original = structuredClone(p),
      session = openSession(p, ctx);
    const { findings } = reviewPlan(session, ctx);
    expect(p).toEqual(original);
    expect(new Set(findings.map((f) => f.section))).toEqual(
      new Set(id === 'kitchen-garden' ? ['Looks', 'Fit'] : ['Wildlife', 'Looks', 'Fit']),
    );
    expect(findings.every((f) => f.sources.length && f.why)).toBe(true);
    if (id === 'bad') {
      expect(findings.some((f) => f.sentence.includes('hours of sun'))).toBe(true);
      expect(findings.some((f) => f.proposal?.commands[0]?.type === 'updateItem')).toBe(false);
      expect(reviewPlan(session, ctx).findings).toEqual(findings);
    }
    if (id === 'kitchen-garden')
      expect(findings.some((f) => f.sentence.includes('(not native)'))).toBe(true);
    if (id === 'bad') {
      expect(findings[0]?.severity).toBe('warning');
      expect(JSON.stringify(findings)).not.toMatch(/widely spaced|Try repeating|Planting 1/);
    }
    if (id === 'kitchen-garden')
      expect(JSON.stringify(findings)).not.toMatch(/native bloom|flowers up close|two clear rows/);
    if (id === 'prairie-garden') {
      const fix = findings.find((f) => f.sentence.includes('No native blooms'))?.proposal;
      expect(fix?.note).not.toContain('miterwort');
      expect(fix?.note).toMatch(
        /^April native blooms: none → none. May native blooms: none → Foxglove/,
      );
      expect(fix?.diff.checks[1]).toBe(fix?.diff.checks[0]);
      expect(fix?.loss).toMatch(/blooms .*\d+ plantings? remain/);
      const sunny = structuredClone(p);
      sunny.site.defaults.sunHours = 8;
      for (const f of reviewPlan(openSession(sunny, ctx), ctx).findings) {
        const cmd = f.proposal?.commands[0];
        if (cmd?.type !== 'swapSpecies') continue;
        const next = species.find((s) => s.id === cmd.to)!;
        expect(next.light.levels).toContain('full');
      }
    }
    if (id === 'showcase') {
      expect(
        findings.some((f) =>
          f.sentence.includes(
            'Rudbeckia (Black-eyed Susan, Orange coneflower, Sweet black-eyed Susan)',
          ),
        ),
      ).toBe(true);
      const fix = findings.find((f) => f.sentence.includes('No native blooms'))?.proposal;
      expect(fix?.reviewMonth).toBe(4);
      expect(fix?.note).toMatch(/^April native blooms: none →/);
      expect(fix?.loss).toBeTruthy();
      expect(fix?.heightChange).toContain('→');
    }
    if (process.env.REVIEW_SHOTS) {
      writeFileSync(`${process.env.REVIEW_SHOTS}/${id}.json`, JSON.stringify(p));
      writeFileSync(
        `${process.env.REVIEW_SHOTS}/${id}.txt`,
        findings.map((f) => f.sentence + ' ' + (f.proposal?.note ?? '')).join('\n'),
      );
    }
  });
