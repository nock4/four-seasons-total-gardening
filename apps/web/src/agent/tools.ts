import { reviewPlan } from '../core/planReview';
import { cultivatedById } from '@fstg/region-us-mi-se';
import { programInput, listPrograms } from '../core/programs';
import { proposeStyle } from '../core/gardenStyle';
import { gardenStyles } from '@fstg/region-us-mi-se';
import { phaseSummary } from './review';
import { startPlan, type Intent, type PlanSession } from '@fstg/engine';
import { progress, finish, addStep, combined } from './planning';
import { phaseCommand, validLimits, phaseBeds, split } from '../core/phases';
import { sitePrep } from '../core/prep';
import { neighbourCheck } from '../core/neighbour';
import { suggestRhythms, rhythms } from '@fstg/engine';
import { findSwaps } from '../core/swaps';
import { Command } from '@fstg/schemas';
import { agentCare, checks, designReview } from './review';
import { picture, affected, perspective, type Perspective, type PlanView } from './images';
import { publicPlants } from '../core/agentCatalog';
import {
  AI_COMMANDS,
  MAX_AI_COMMANDS,
  parseReply,
  revisionOf,
  previewCommands,
  projectSummary,
  diffPlans,
  type AiData,
} from '../core/ai';
import type { Session } from '../core/session';
import type { AiPreview } from '../app/store';

const plants = publicPlants();
const options = (key: 'light' | 'moisture' | 'soil') => ({
  type: 'string',
  enum: [...new Set(plants.flatMap((p) => [...p[key]]))],
});
const filters = {
  keystone: { type: 'boolean' },
  light: options('light'),
  moisture: options('moisture'),
  soil: options('soil'),
  height: { type: 'number', minimum: 0 },
  bloomMonth: { type: 'integer', minimum: 1, maximum: 12 },
  text: { type: 'string' },
};
const object = (properties: object = {}, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const proposal = object(
  {
    waitForDecision: {
      type: 'boolean',
      description:
        'If true, delay pictures until Apply or Reject. Otherwise critique the pair while the gardener reviews.',
    },
    note: { type: 'string', maxLength: 400 },
    commands: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_AI_COMMANDS,
      items: { type: 'object', properties: { type: { enum: AI_COMMANDS } }, required: ['type'] },
    },
  },
  ['note', 'commands'],
);
const number = { type: 'number' };
const month = filters.bloomMonth;
const size = { type: 'number', minimum: 0.01, maximum: 10000 };
const vantages = ['front-door', 'street', 'back-patio', 'house-rear', 'overhead'];
const ages = ['year1', 'year3', 'mature'];
const views = ['whole', 'month', 'bed', 'rect', 'winter-ink'];
const finite = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 10000;
const validMonth = (m?: number) => m === undefined || (Number.isInteger(m) && m >= 1 && m <= 12);
const strings = { type: 'array', items: { type: 'string' } };
import { lessons, steps, type Step } from '../core/lesson';
import { plantBrief, yardBrief } from '../core/ai';
const definitions = {
  get_plant_research_brief: [
    'Research one plant for preview. Example: {"name":"Cotinus coggygria","place":"left of my front door"}',
    object(
      {
        name: { type: 'string', minLength: 1, maxLength: 400 },
        place: { type: 'string', maxLength: 400 },
      },
      ['name'],
    ),
  ],
  get_yard_photo_brief: [
    'Return the yard photo request. Attach photos only in your chat. Return JSON for the gardener to paste and preview. Never apply. Example: {}',
    object(),
  ],
  get_lessons: ['Read the demo guide and Learn cards. Example: {}'],
  start_lesson: [
    'Show one coach mark in the open demo only. Example: {"id":"plant"}',
    object({ id: { type: 'string', enum: steps } }, ['id']),
  ],
  start_plan_session: [
    'Start or replace a scratch plan. Budget covers the high estimate for new plants (positive quantity changes per species). Use bed/lawn IDs. Example: {"goal":"More flowers","constraints":{"budget":800},"todo":["Plant the border"]}',
    object(
      {
        goal: { type: 'string' },
        todo: strings,
        constraints: object({
          budget: { type: 'number', minimum: 0 },
          upkeep: { type: 'string', enum: ['low', 'medium', 'high'] },
          keepZones: strings,
          mustInclude: strings,
          avoid: strings,
          kidPetSafe: { type: 'boolean' },
          phase: { type: 'string' },
        }),
      },
      ['goal'],
    ),
  ],
  add_step: [
    'Check one batch on scratch. Fix refused steps before continuing. Example: {"note":"A seat","commands":[{"type":"placeObject","object":{"id":"seat","typeId":"bench","at":[2,3],"rotation":0}}]}',
    object(
      {
        note: { type: 'string' },
        commands: { type: 'array', items: { type: 'object' }, minItems: 1, maxItems: 60 },
      },
      ['note', 'commands'],
    ),
  ],
  get_session_state: ['Read accepted steps, tasks left, checks and budget. Example: {}'],
  finish_session: ['Review the complete proposal and pictures. Never apply. Example: {}'],
  suggest_rhythms: [
    'Compare the same plants and counts. Pin group IDs. Preview one commands array with propose_changes. Example: {"bedId":"walk-bed"}',
    object({ bedId: { type: 'string' }, pins: { type: 'array', items: { type: 'string' } } }, [
      'bedId',
    ]),
  ],
  find_swaps: [
    'Compare Michigan natives by shape, height, bloom and marked conditions. Example: {"itemId":"wild-bergamot-ribbon"}',
    object({ itemId: { type: 'string' } }, ['itemId']),
  ],
  get_phases: [
    'Read estimated annual purchases and prep dates. Bed 0 means outside beds. Example: {}',
  ],
  propose_phasing: [
    'Preview whole beds by year. Set budget in USD or hours. Wait for Apply. Example: {"budget":1200,"startYear":2028}',
    object(
      {
        startYear: { type: 'integer' },
        budget: { type: 'number' },
        hours: { type: 'number' },
        priority: { type: 'string', enum: ['front', 'impact'] },
      },
      ['startYear'],
    ),
  ],
  get_site_prep: ['Read bed preparation, estimated dates, warnings and materials. Example: {}'],
  get_neighbour_check: [
    'Review signs of care, street heights and selected city guidance. Example: {}',
  ],
  get_observations: ['Read dated garden marks by group. No photos or free text. Example: {}'],
  review_plan: [
    'Review Wildlife, Looks and Fit. Offer one proposal through propose_changes for approval. Example: {}',
  ],
  get_design_review: [
    'Check recorded bloom gaps, colour masses, layers and empty space. Example: {}',
  ],
  get_plan_image: [
    'Get a private PNG with data. Use a bed number or rect in metres. Example: {"view":"bed","bed":1,"month":7}',
    object({
      view: { type: 'string', enum: views },
      bed: { type: 'integer', minimum: 1 },
      month,
      rect: object({ x: number, y: number, w: size, h: size }, ['x', 'y', 'w', 'h']),
    }),
  ],
  get_3d_view: [
    'Get an illustrative seasonal PNG. Custom heading in degrees clockwise from north. Example: {"vantage":"front-door","month":7}',
    object(
      {
        vantage: {
          oneOf: [
            { type: 'string', enum: vantages },
            object({ x: number, y: number, heading: number }, ['x', 'y', 'heading']),
          ],
        },
        month,
        plantAge: { type: 'string', enum: ages },
      },
      ['vantage'],
    ),
  ],
  get_plan_summary: ['Read beds, plants, counts and warnings. Example: {}'],
  list_programs: [
    'Browse Michigan garden programs. Use confirmed county or municipality only, never an address. Features rank results, not eligibility. Example: {"location":{"county":"Washtenaw"},"features":["rain"]}',
    programInput,
  ],
  list_plants: [
    'Find public plants by maximum height, month (January = 1), name, growing conditions or keystone genus. See wildlifeEvidence for sources and genus counts. Example: {"light":"full","height":1,"bloomMonth":8}',
    object(filters),
  ],
  get_checks: ['Read plan issues by severity and code. Example: {}'],
  get_totals: ['Read plant counts, estimated USD costs and areas in square metres. Example: {}'],
  get_care_plan: [
    'Read three years of care for pack plants. Planting month defaults to May. Example: {startMonth:9}',
    object({ startMonth: month }),
  ],
  get_bloom_calendar: ['Count species in bloom from January to December. Example: {}'],
  get_allowed_commands: ['Read the allowed change schemas before proposing edits. Example: {}'],
  make_proposal_link: [
    'Return a preview link without changing the garden. Example: {"note":"Add seating","commands":[{"type":"placeObject","object":{"id":"seat","typeId":"bench","at":[2,3],"rotation":0}}]}',
    object(
      {
        note: { type: 'string', maxLength: 400 },
        commands: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_AI_COMMANDS,
          items: { type: 'object' },
        },
      },
      ['note', 'commands'],
    ),
  ],
  preview_style: [
    'Preview native beds and paths. Scope is a bed ID or yard. Only the gardener can apply. Example: {"styleId":"cottage-garden","scope":"yard","seed":42}',
    object(
      {
        styleId: { type: 'string', enum: gardenStyles.filter((c) => c.preview).map((c) => c.id) },
        scope: { type: 'string' },
        noCare: { type: 'boolean' },
        seed: { type: 'integer', minimum: 0 },
      },
      ['styleId', 'scope', 'seed'],
    ),
  ],
  propose_changes: [
    'Preview up to 60 edits. Wait for the gardener; never click Apply. Example: {"note":"Add a bench","commands":[{"type":"placeObject","object":{"id":"seat","typeId":"bench","at":[2,3],"rotation":0}}]}',
    proposal,
  ],
  undo_last_ai_change: [
    'Ask the gardener to undo the latest step, only if it was an AI edit. Example: {}',
  ],
} as const;
export type ToolName = keyof typeof definitions;
export const tools = (Object.keys(definitions) as ToolName[]).map((name) => {
  const [description, inputSchema = object()] = definitions[name];
  const write = [
    'start_plan_session',
    'add_step',
    'finish_session',
    'propose_phasing',
    'preview_style',
    'propose_changes',
    'undo_last_ai_change',
  ].includes(name);
  return {
    name,
    description: `Plan units: metres, x east, y south. ${description}`,
    inputSchema,
    annotations: { readOnlyHint: !write, consequentialHint: write },
  };
});

interface Host {
  startLesson?: (id: Step) => boolean;
  proposal?: (s: PlanSession) => Promise<Record<string, unknown>>;
  session(): Session | null;
  picture?: typeof picture;
  data: AiData;
  review(p: AiPreview, signal?: AbortSignal): Promise<string> | null;
  requestUndo(): boolean;
}
const invalid = { error: 'Invalid input. Check the tool schema.' };
export { search as searchPublicPlants, filters as plantFilters };
function search(f: Record<string, unknown>, include = false) {
  const extra = include
    ? [...cultivatedById.values()].map((c) => ({
        id: c.id,
        common: c.commonName,
        latin: c.scientificName,
        light: c.light.levels,
        moisture: c.moisture ?? [],
        soil: c.soil.textures ?? [],
        height: c.size.height,
        bloomMonths: c.bloom.months,
        deer: null,
        category: c.category,
        nativity: c.nativity,
        cautions: c.cautions,
        invasiveStatus: c.invasiveStatus,
        sources: c.sources,
        harvest: c.harvest,
        sowing: c.sowing,
      }))
    : [];
  for (const key of ['light', 'moisture', 'soil'] as const) {
    if (key in f && !filters[key].enum.some((v) => v === f[key])) return invalid;
  }
  const { height, bloomMonth, text } = f;
  if (
    height !== undefined &&
    (typeof height !== 'number' || !Number.isFinite(height) || height < 0)
  )
    return invalid;
  if (
    bloomMonth !== undefined &&
    (typeof bloomMonth !== 'number' ||
      !Number.isInteger(bloomMonth) ||
      bloomMonth < 1 ||
      bloomMonth > 12)
  )
    return invalid;
  if (text !== undefined && typeof text !== 'string') return invalid;
  if (f.keystone !== undefined && typeof f.keystone !== 'boolean') return invalid;
  return {
    plants: [...plants, ...extra].filter(
      (p) =>
        (f.keystone === undefined ||
          f.keystone === ('wildlifeEvidence' in p && !!p.wildlifeEvidence?.keystone)) &&
        (['light', 'moisture', 'soil'] as const).every(
          (key) => !(key in f) || p[key].some((v) => v === f[key]),
        ) &&
        (height === undefined || p.height <= height) &&
        (bloomMonth === undefined || p.bloomMonths.includes(bloomMonth)) &&
        (!text || `${p.id} ${p.common} ${p.latin}`.toLowerCase().includes(text.toLowerCase())),
    ),
  };
}

/** Results cross a JSON boundary even for page JS. Never hand out a live store or schema reference. */
export function createAgent(host: Host) {
  let scratch: PlanSession | undefined;
  const render = host.picture ?? picture;
  async function invoke(
    name: ToolName,
    input: unknown = {},
    signal?: AbortSignal,
  ): Promise<unknown> {
    const def = tools.find((t) => t.name === name);
    if (
      !def ||
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some((k) => !Object.hasOwn(def.inputSchema.properties, k))
    )
      return invalid;
    if (name === 'get_plant_research_brief') {
      const { name: q, place } = input as Record<string, unknown>;
      if (
        typeof q !== 'string' ||
        !q.trim() ||
        q.length > 400 ||
        (place !== undefined && (typeof place !== 'string' || place.length > 400))
      )
        return invalid;
      return { brief: plantBrief(q, place, host.session()?.project) };
    }
    if (name === 'get_yard_photo_brief') return { brief: yardBrief() };
    if (name === 'get_lessons') return { steps: [...steps], cards: structuredClone(lessons) };
    if (name === 'start_lesson') {
      const id = (input as { id: Step }).id;
      if (!steps.includes(id)) return invalid;
      return host.startLesson?.(id)
        ? { opened: id }
        : { error: 'Open the demo yard and close any preview first.' };
    }
    if (name === 'get_allowed_commands')
      return {
        limit: MAX_AI_COMMANDS,
        schemas: AI_COMMANDS.map((type) =>
          Command.anyOf.find((c) => c.properties.type.const === type),
        ),
      };
    if (name === 'list_plants')
      return search(
        input as Record<string, unknown>,
        host.session()?.project.options.includeNonNative,
      );
    if (name === 'list_programs') return listPrograms(input);
    const s = host.session();
    if (!s) return { error: 'Open a garden first.' };
    const { project, report } = s;
    switch (name) {
      case 'start_plan_session':
      case 'add_step':
      case 'get_session_state':
      case 'finish_session': {
        try {
          if (name === 'start_plan_session')
            scratch = startPlan(project, input as Intent, host.data.ctx);
          if (!scratch || scratch.base !== project)
            return { error: 'Start a plan session for this garden first.' };
          const previous = scratch;
          if (name === 'add_step') scratch = addStep(previous, input, host.data);
          if (name !== 'finish_session') return progress(scratch, previous);
          const result = finish(scratch, host.data);
          if (result.violations.length)
            return { ...result, error: 'Resolve the remaining constraints first.' };
          const pair =
            typeof document === 'undefined' && !host.picture
              ? {}
              : { before: render(s, host.data.ctx), after: render(scratch, host.data.ctx) };
          if (host.proposal) return { ...result, ...pair, ...(await host.proposal(scratch)) };
          if (!host.review(combined(scratch, host.data), signal))
            return { error: 'Close any other preview and try again.' };
          return { ...result, ...pair, status: 'preview' };
        } catch (e) {
          return { error: (e as Error).message };
        }
      }
      case 'get_plan_summary':
        return { summary: projectSummary(project, report, host.data) };
      case 'get_checks':
        return { issues: checks(report) };
      case 'suggest_rhythms': {
        const { bedId, pins = [] } = input as Record<string, unknown>;
        const bed = project.planting.beds.findIndex((b) => b.id === bedId) + 1;
        if (
          !bed ||
          typeof bedId !== 'string' ||
          !Array.isArray(pins) ||
          !pins.every((id) => typeof id === 'string')
        )
          return invalid;
        const { groups, counts, alternatives } = suggestRhythms(
          project,
          host.data.ctx,
          bedId,
          pins,
        );
        if (groups.some((g) => g.speciesId.startsWith('user:')))
          return { error: 'Compare custom plants in the garden instead.' };
        return {
          groups,
          counts,
          message: alternatives.length ? undefined : 'This bed only fits one good arrangement',
          alternatives: alternatives.map((a) => ({
            ...a,
            description: rhythms[a.rhythm],
            image: render(previewCommands(project, a.commands, host.data.ctx)!, host.data.ctx, {
              bed,
            }).image,
          })),
        };
      }
      case 'find_swaps': {
        const { itemId } = input as Record<string, unknown>;
        return typeof itemId === 'string' ? (findSwaps(project, itemId) ?? invalid) : invalid;
      }
      case 'get_phases':
        return phaseSummary(project, host.data.ctx);
      case 'propose_phasing': {
        const {
          startYear,
          budget = 0,
          hours = 0,
          priority = 'front',
        } = input as Record<string, unknown>;
        if (
          typeof startYear !== 'number' ||
          typeof budget !== 'number' ||
          typeof hours !== 'number' ||
          (priority !== 'front' && priority !== 'impact')
        )
          return invalid;
        const schedule = {
          startYear,
          budget,
          hours,
          priority: priority as 'front' | 'impact',
          moves: [],
        };
        if (!validLimits(schedule)) return invalid;
        const { years } = split(
          phaseBeds(project, host.data.ctx, new Map(host.data.species.map((x) => [x.id, x]))),
          schedule,
        );
        if (!years.length) return invalid;
        const note =
          'Phase plan from ' +
          startYear +
          ' · ' +
          (budget ? '$' + budget + ' ' : '') +
          (hours ? hours + ' h ' : '') +
          'per year. ' +
          years
            .map(
              (y) =>
                y.date +
                ': ' +
                y.count +
                ' plants, up to $' +
                Math.ceil(y.high) +
                (y.over ? ' (over limit)' : ''),
            )
            .join('; ');
        return invoke(
          'propose_changes',
          { note: note.slice(0, 400), commands: [phaseCommand(schedule)] },
          signal,
        );
      }
      case 'get_site_prep':
        return sitePrep(project);
      case 'get_neighbour_check':
        return neighbourCheck(project, host.data.ctx);
      case 'get_observations':
        return { observations: agentObservations(s.project) };
      case 'review_plan':
        return reviewPlan(s, host.data.ctx);
      case 'get_design_review':
        return designReview(s, host.data.ctx);
      case 'get_plan_image': {
        const opt = input as PlanView;
        const { view, bed, rect, month } = opt;
        if (
          !validMonth(month) ||
          (view !== undefined && !views.includes(view)) ||
          (view === 'winter-ink' && month !== undefined && month !== 1) ||
          (view === 'month' && !month) ||
          (view === 'bed' && !bed) ||
          (view === 'rect' && !rect) ||
          (bed !== undefined &&
            (!Number.isInteger(bed) ||
              bed < 1 ||
              bed > project.planting.beds.length ||
              rect !== undefined)) ||
          (rect !== undefined &&
            (!rect ||
              Object.keys(rect).length !== 4 ||
              ![rect.x, rect.y, rect.w, rect.h].every(finite) ||
              rect.w < 0.01 ||
              rect.h < 0.01))
        )
          return invalid;
        return render(s, host.data.ctx, opt);
      }
      case 'get_3d_view': {
        const opt = input as Perspective;
        const { vantage: v, month, plantAge } = opt;
        if (
          !validMonth(month) ||
          (plantAge !== undefined && !ages.includes(plantAge)) ||
          (typeof v === 'string'
            ? !vantages.includes(v)
            : !v || Object.keys(v).length !== 3 || ![v.x, v.y, v.heading].every(finite))
        )
          return invalid;
        try {
          return await perspective(s, host.data.ctx, opt);
        } catch {
          return { error: '3D unavailable. Try get_plan_image instead.' };
        }
      }
      case 'get_totals': {
        const t = report.totals;
        return {
          totals: t
            ? {
                ...t,
                quantities: Object.fromEntries(
                  Object.entries(t.quantities).filter(([id]) => plants.some((p) => p.id === id)),
                ),
              }
            : null,
        };
      }
      case 'get_care_plan': {
        const { startMonth = 5 } = input as { startMonth?: number };
        return Number.isInteger(startMonth) && startMonth >= 1 && startMonth <= 12
          ? agentCare(project, startMonth)
          : invalid;
      }
      case 'get_bloom_calendar':
        return { counts: report.totals?.bloomMonths ?? null };
      case 'undo_last_ai_change':
        return {
          status:
            s.past.at(-1)?.label.startsWith('AI: ') && host.requestUndo() ? 'undone' : 'declined',
        };
      case 'preview_style': {
        const { styleId, scope, seed } = input as Record<string, unknown>;
        if (typeof styleId !== 'string' || typeof scope !== 'string' || typeof seed !== 'number')
          return invalid;
        const opt = (input as Record<string, unknown>).noCare === true;
        const base = opt
          ? {
              ...project,
              site: { ...project.site, defaults: { ...project.site.defaults, noCare: true } },
            }
          : project;
        const plan = proposeStyle(base, host.data.ctx, styleId, scope, seed);
        if (plan?.care && !plan.care.chosen.length)
          return { status: 'unavailable', note: plan.note, care: plan.care };
        if (opt && plan)
          plan.commands.unshift({
            type: 'setSiteFact',
            fact: 'defaults',
            value: base.site.defaults,
          });
        if (!plan) return invalid;
        const after = previewCommands(project, plan.commands, host.data.ctx);
        if (!after) return invalid;
        const decision = host.review(
          {
            ...after,
            note: plan.note,
            commands: plan.commands,
            fixes: [],
            stale: false,
            diff: diffPlans(s, after, host.data.species, host.data.ctx),
          },
          signal,
        );
        return { status: decision ? 'preview' : 'unavailable', note: plan.note, care: plan.care };
      }
      case 'make_proposal_link':
      case 'propose_changes': {
        const { note, commands } = input as Record<string, unknown>;
        if (
          typeof note !== 'string' ||
          note.length > 400 ||
          !Array.isArray(commands) ||
          !commands.length
        )
          return invalid;
        const parsed = parseReply(JSON.stringify({ note, commands }), project, host.data);
        if (!parsed.ok)
          return { error: `Check the allowed commands, ids and ${MAX_AI_COMMANDS}-command limit.` };
        if (name === 'make_proposal_link') {
          const { encodeLink } = await import('../core/links');
          try {
            return { link: await encodeLink({ revision: revisionOf(project), note, commands }) };
          } catch (e) {
            return { error: e instanceof Error ? e.message : 'Give the JSON reply instead.' };
          }
        }
        const after = previewCommands(project, parsed.commands, host.data.ctx);
        if (!after) return invalid;
        const { waitForDecision } = input as Record<string, unknown>;
        if (waitForDecision !== undefined && typeof waitForDecision !== 'boolean') return invalid;
        const diff = diffPlans(s, after, host.data.species, host.data.ctx);
        const rect = affected(project, after.project, diff);
        const pair =
          typeof document === 'undefined'
            ? {}
            : {
                before: picture(s, host.data.ctx, { rect }),
                after: picture(after, host.data.ctx, { rect }),
              };
        const decision = host.review(
          {
            ...after,
            commands: parsed.commands,
            note: parsed.note,
            fixes: parsed.fixes,
            stale: parsed.stale,
            diff,
          },
          signal,
        );
        if (!decision) return { status: 'unavailable' };
        return {
          ...pair,
          displaced: diff.displaced ?? undefined,
          status: waitForDecision ? await decision : 'preview',
        };
      }
    }
  }
  return async (
    name: ToolName,
    input?: unknown,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> => {
    try {
      return JSON.parse(JSON.stringify(await invoke(name, structuredClone(input), signal)));
    } catch {
      return { ...invalid };
    }
  };
}

import { agentObservations } from '../core/observations';
