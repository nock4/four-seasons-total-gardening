import type { Command, Project, ValidationReport } from '@fstg/schemas';
import { speciesOf } from './compute';
import { validate } from './check';
import { executeAll } from './execute';
import { area, bufferLine, contains, intersection, shapeOf } from './geom';
import { objectFootprint } from './objects';
import { withUserPlants, type EngineContext } from './traits';

export interface Constraints {
  budget?: number;
  keepZones?: string[];
  mustInclude?: string[];
  avoid?: string[];
  kidPetSafe?: boolean;
  upkeep?: 'low' | 'medium' | 'high';
  phase?: string;
}
export interface Intent {
  goal: string;
  constraints?: Constraints;
  todo?: string[];
}
export interface Step {
  note: string;
  commands: Command[];
}
export interface PlanSession extends Intent {
  base: Project;
  baseCounts: Record<string, number>;
  addedHigh: number;
  project: Project;
  report: ValidationReport;
  steps: Step[];
}
const text = (x: unknown) => typeof x === 'string' && !!x.trim() && x.length <= 500;
const list = (x: unknown) => Array.isArray(x) && x.length <= 60 && x.every(text);
export function startPlan(p: Project, intent: Intent, ctx: EngineContext): PlanSession {
  const { goal, constraints: c = {}, todo = [] } = intent;
  const zones = [...p.planting.beds, ...p.planting.lawn];
  if (
    !text(goal) ||
    !list(todo) ||
    todo.length > 12 ||
    !c ||
    typeof c !== 'object' ||
    Array.isArray(c) ||
    Object.keys(c).some(
      (k) =>
        !['budget', 'keepZones', 'mustInclude', 'avoid', 'kidPetSafe', 'upkeep', 'phase'].includes(
          k,
        ),
    ) ||
    (c.budget !== undefined && (!Number.isFinite(c.budget) || c.budget < 0)) ||
    (c.upkeep !== undefined && !['low', 'medium', 'high'].includes(c.upkeep)) ||
    (c.kidPetSafe !== undefined && typeof c.kidPetSafe !== 'boolean') ||
    (c.phase !== undefined && !text(c.phase)) ||
    [c.keepZones, c.mustInclude, c.avoid].some((x) => x !== undefined && !list(x))
  )
    throw Error('Check the goal, constraints and list of up to 12 steps.');
  for (const id of c.keepZones ?? [])
    if (!zones.some((z) => z.id === id)) throw Error(`Unknown bed or lawn: ${id}. Use its id.`);
  for (const id of [...(c.mustInclude ?? []), ...(c.avoid ?? [])])
    if (!Object.hasOwn(ctx.species, id)) throw Error(`Unknown plant: ${id}. Use a catalog id.`);
  const report = validate(p, ctx);
  return {
    goal,
    constraints: c,
    todo,
    base: p,
    baseCounts: report.totals!.quantities,
    addedHigh: 0,
    project: p,
    report,
    steps: [],
  };
}
// Compare the ordered contents, not just target IDs: moves in either direction,
// generated drifts, swaps and changes to fill priority all count.
function contents(p: Project, id: string, ctx: EngineContext) {
  const b = p.planting;
  const zone = [...b.beds, ...b.lawn].find((z) => z.id === id);
  if (!zone) return '';
  const mask = shapeOf(zone.polygon);
  const hits = (s: ReturnType<typeof shapeOf>) => area(intersection(mask, s)) > 0;
  const inside = (at: Project['objects'][number]['at']) => contains(mask, at);
  const items = [...b.beds, ...b.lawn, ...b.drifts, ...b.matrix, ...b.rainGardens].filter((v) =>
    hits(shapeOf(v.polygon)),
  );
  const objects = p.objects.filter(
    (o) => inside(o.at) || hits(shapeOf(objectFootprint(o, ctx.objects?.[o.typeId]))),
  );
  const local = [
    ...items,
    ...objects,
    ...b.paths.filter((v) => hits(bufferLine(v.line, v.width / 2))),
    ...b.plants.filter((v) => inside(v.at)),
    ...b.woody.filter((v) => inside(v.at)),
    ...b.scatter.filter((v) => v.points.some(inside)),
  ];
  return JSON.stringify([
    zone,
    local,
    p.notes.filter((n) => (n.at && inside(n.at)) || local.some((v) => v.id === n.targetId)),
  ]);
}
const dollars = (n: number) => '$' + n.toLocaleString('en-US');
export const planDelta = (s: PlanSession) => s.addedHigh;
export function auditPlan(s: PlanSession) {
  const { constraints: c = {}, report } = s;
  const t = report.totals!;
  const delta = planDelta(s);
  const audit: { label: string; ok: boolean; estimate?: boolean }[] = [
    {
      label: 'Site facts unchanged',
      ok: JSON.stringify(s.base.site) === JSON.stringify(s.project.site),
    },
  ];
  audit.push({
    label: Object.entries(t.quantities).some(([id, n]) => n > (s.baseCounts[id] ?? 0))
      ? `New plants: +${dollars(delta)} (high estimate)${c.budget === undefined ? '' : ' of your ' + dollars(c.budget)}`
      : 'No new plants',
    ok: c.budget === undefined || delta <= c.budget,
    estimate: delta > 0,
  });
  for (const id of c.keepZones ?? []) audit.push({ label: `Kept ${id} unchanged`, ok: true });
  for (const id of c.mustInclude ?? [])
    audit.push({ label: `Include ${id}`, ok: (t.quantities[id] ?? 0) > 0 });
  for (const id of c.avoid ?? [])
    audit.push({ label: `Leave out ${id}`, ok: !(t.quantities[id] ?? 0) });
  if (c.kidPetSafe)
    audit.push({
      label: 'No flagged or unchecked plants added. Not a safety guarantee.',
      ok: true,
    });
  if (c.upkeep)
    audit.push({
      label: `Generator upkeep: ${c.upkeep}. Hand placements not rated.`,
      ok: true,
      estimate: true,
    });
  return audit;
}
export function advance(s: PlanSession, step: Step, ctx: EngineContext): PlanSession {
  if (
    !text(step.note) ||
    !step.commands.length ||
    s.steps.length >= 12 ||
    s.steps.reduce((n, v) => n + v.commands.length, step.commands.length) > 60
  )
    throw Error(
      'Use a short note and at least one command per step. Limit: 12 steps, 60 commands total.',
    );
  const c = s.constraints ?? {};
  let { project, report } = s;
  const commands: Command[] = [];
  // Keep per-command comparisons for protected zones and pet constraints.
  if (
    !c.keepZones?.length &&
    !c.kidPetSafe &&
    step.commands.every((cmd) => cmd.type === 'placePlant')
  ) {
    const r = executeAll(project, step.commands, ctx);
    if (!r.ok) throw Error(r.error ?? 'Check these plants.');
    project = r.project;
    report = r.report;
    commands.push(...step.commands);
  } else
    for (const raw of step.commands) {
      const cmd =
        c.upkeep && (raw.type === 'applyStarter' || raw.type === 'applyStyle')
          ? { ...raw, upkeep: c.upkeep }
          : raw;
      const r = executeAll(project, [cmd], ctx);
      if (!r.ok) throw Error(r.error ?? 'Check this command.');
      if (JSON.stringify(r.project.site) !== JSON.stringify(project.site))
        throw Error('Leave site facts unchanged.');
      for (const id of c.keepZones ?? [])
        if (contents(project, id, ctx) !== contents(r.project, id, ctx))
          throw Error(`Leave ${id} unchanged. Work outside this bed or lawn.`);
      if (c.kidPetSafe) {
        const changed = (p: Project) => [
          ...p.planting.plants,
          ...p.planting.woody,
          ...p.planting.scatter,
          ...p.planting.drifts,
          ...p.planting.matrix,
        ];
        const old = new Set(changed(project).map((x) => JSON.stringify(x)));
        const blocked = new Set<string>();
        for (const v of changed(r.project)) {
          const toxic = ctx.species[v.speciesId]?.toxic;
          if (!old.has(JSON.stringify(v)) && toxic !== false)
            blocked.add(`${v.speciesId}: toxicity ${toxic ? 'flagged' : '? not checked'}`);
        }
        if (blocked.size) throw Error(`Pick another plant.\n${[...blocked].join('\n')}\n`);
      }
      commands.push(cmd);
      project = r.project;
      report = r.report;
    }
  // Displaced plants do not pay for new ones. Count positive changes per species.
  const priced = withUserPlants(ctx, project);
  const addedHigh =
    Object.entries(report.totals!.quantities).reduce((sum, [id, n]) => {
      const sp = speciesOf(priced, id);
      return (
        sum +
        Math.max(0, n - (s.baseCounts[id] ?? 0)) *
          Math.round(sp.costHigh * 100) *
          (sp.unit === 'bulb' && project.options.bulbTrios ? 3 : 1)
      );
    }, 0) / 100;
  const next = {
    ...s,
    project,
    report,
    addedHigh,
    steps: [...s.steps, { note: step.note, commands }],
  };
  if (c.budget !== undefined && planDelta(next) > c.budget)
    throw Error(
      `Over budget: high estimate ${dollars(planDelta(next))} for this change. Reduce it to ${dollars(c.budget)} or less.`,
    );
  for (const id of c.avoid ?? [])
    if (report.totals!.quantities[id]) throw Error(`Leave out ${id}.`);
  return next;
}
