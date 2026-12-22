import { phaseBeds, savedSchedule, split } from '../core/phases';
import type { Project as Garden } from '@fstg/schemas';
export function phaseSummary(p: Garden, ctx: EngineContext) {
  const s = savedSchedule(p);
  if (!s) return { years: [] };
  const { years, warning } = split(phaseBeds(p, ctx, publicSpecies), s);
  return {
    years: years.map(({ year, date, count, low, high, hours, over, beds }) => ({
      year,
      date,
      count,
      low,
      high,
      hours,
      over,
      beds: beds.map((b) => ({
        bed: p.planting.beds.findIndex((x) => x.id === b.id) + 1,
        start: b.start,
      })),
    })),
    belowMinimum: !!warning,
  };
}
import { sitePrep } from '../core/prep';
import { neighbourCheck } from '../core/neighbour';
import { species } from '@fstg/region-us-mi-se';
import { careFor, careYears, sources, spring, fall, plugs, mulch } from '../core/care';
import {
  area,
  bbox,
  compute,
  contains,
  pointOnSurface,
  rhythmPreference,
  shapeOf,
  type EngineContext,
} from '@fstg/engine';
import type { Project, ValidationReport, Vec2 } from '@fstg/schemas';
import { publicPlants } from '../core/agentCatalog';
import { winterItems, tally, views } from '../core/winter';
import { months } from '../core/seasons';

// Never expose private plant names or planting notes through the browser tools.
const publicSpecies = new Map(species.map((s) => [s.id, s]));
export function agentCare(p: Project, startMonth: number) {
  const plan = careFor(p, publicSpecies);
  return {
    startMonth,
    scope:
      'Pack species only. Sleep, creep and leap are rules of thumb. Usual flowering months are not guarantees.',
    sources,
    checked: 'Dec 2026',
    flowers: plan.flowers,
    years: careYears(plan, startMonth),
  };
}
export const catalog = new Map(publicPlants().map((p) => [p.id, p]));
export const checks = (report: ValidationReport) =>
  report.issues.map(({ code, severity, itemId, message }) => ({
    code,
    severity,
    itemId,
    // These three engine messages interpolate private bed labels.
    message:
      (
        {
          I_FEW_KINDS: 'Few plants match this bed’s light and water.',
          W_STARTER_FEW: 'Few plants match this bed’s growing conditions.',
          W_STARTER_TALL: 'A plant exceeds this bed’s height limit.',
        } as Record<string, string>
      )[code] ?? message,
  }));
const round = (x: number) => Math.round(x * 100) / 100;
export function designReview(
  { project: p, report }: { project: Project; report: ValidationReport },
  ctx: EngineContext,
) {
  const c = compute(p, ctx);
  const quantities = Object.entries(report.totals?.quantities ?? {})
    .filter(([, n]) => n > 0)
    .map(([id, count]) => ({ record: catalog.get(id), count }));
  const calendar = months.map((month, i) => {
    const inFlower = quantities.filter((q) => q.record?.bloomMonths.includes(i + 1));
    const colours = new Map<string, number>();
    for (const { record, count } of inFlower) {
      const colour = record?.flowerColour ?? 'unknown';
      colours.set(colour, (colours.get(colour) ?? 0) + count);
    }
    return {
      month,
      fields: ['bloomMonths', 'flowerColour', 'totals.quantities'],
      recordedGap: !inFlower.length,
      floweringSpecies: inFlower.length,
      colourMassByPlantCount: Object.fromEntries(colours),
    };
  });
  const samples: { speciesId: string; at: Vec2 }[] = [...c.points, ...p.planting.woody];
  for (const group of [...c.matrix, ...c.drifts])
    if (group.count && group.shape.length)
      samples.push({ speciesId: group.speciesId, at: pointOnSurface(group.shape) });
  const layers = p.planting.beds.map((b, i) => {
    const shape = shapeOf(b.polygon);
    const [, top, , bottom] = bbox(b.polygon);
    const groups = [new Set<string>(), new Set<string>(), new Set<string>()];
    const formMix: Record<string, number> = {};
    for (const q of samples)
      if (contains(shape, q.at))
        for (const tag of catalog.get(q.speciesId)?.shape?.tags ?? ['unknown'])
          formMix[tag] = (formMix[tag] ?? 0) + 1;
    for (const q of samples)
      if (contains(shape, q.at))
        groups[Math.min(2, Math.floor((3 * (bottom - q.at[1])) / (bottom - top)))]?.add(
          q.speciesId,
        );
    return {
      bed: i + 1,
      formMix,
      fields: ['height', 'at', 'polygon'],
      frontToBack: groups.map((ids) => {
        const heights = [...ids].flatMap((id) => catalog.get(id)?.height ?? []);
        return {
          heightRangeM: heights.length
            ? [Math.min(...heights), Math.max(...heights)]
            : ids.size
              ? 'unknown'
              : 'empty',
          unknown: ids.size - heights.length,
        };
      }),
    };
  });
  const items = winterItems(c);
  return {
    yearOne: { spring, fall, plugs, mulch, flowers: careFor(p, publicSpecies).flowers },
    designPreference: rhythmPreference(p) ?? null,
    winterStructure: {
      method:
        'January records including estimates. One per plant, tree or planted group. 60 degree cones by representative point, no occlusion. Unknown is not absence.',
      counts: tally(items),
      views: views(p).map((v, i) => ({ view: i + 1, counts: tally(items, v) })),
    },
    issues: checks(report),
    sitePrep: sitePrep(p),
    phases: phaseSummary(p, ctx),
    neighbour: neighbourCheck(p, ctx),
    observations: agentObservations(p),
    calendar,
    layers,
    layerMethod:
      'South to north thirds on the plan, not inferred street frontage. Count each form tag (including estimates) once per sample. One sample per drift or matrix and each placed plant.',
    open: {
      fields: ['site.lot', 'beds', 'lawn', 'hardscape', 'paths', 'objects'],
      unassignedM2: round(area(c.remainder)),
      lawnM2: round(area(c.lawn)),
    },
    records: quantities.map(({ record, count }) => ({
      id: record?.id ?? 'unknown',
      count,
      height: record?.height ?? 'unknown',
      flowerColour: record?.flowerColour ?? 'unknown',
      bloomMonths: record?.bloomMonths.length ? record.bloomMonths : 'unknown',
      toxicity: record?.toxicity ?? 'Not checked',
      cautions: record?.cautions ?? 'unknown',
    })),
  };
}

import { agentObservations } from '../core/observations';
