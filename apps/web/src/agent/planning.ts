import {
  planDelta,
  advance,
  auditPlan,
  startPlan,
  type PlanSession,
  type Intent,
} from '@fstg/engine';
import type { Project } from '@fstg/schemas';
import { parseReply, checkCount, diffPlans, type AiData } from '../core/ai';
export function combined(plan: PlanSession, data: AiData) {
  const base = startPlan(plan.base, plan, data.ctx);
  return {
    plan,
    project: plan.project,
    report: plan.report,
    commands: plan.steps.flatMap((v) => v.commands),
    note: plan.goal,
    fixes: [],
    stale: false,
    diff: diffPlans(base, plan, data.species, data.ctx),
  };
}
import { checks, designReview } from './review';
export function addStep(s: PlanSession, input: unknown, data: AiData) {
  const step = input as Record<string, unknown>;
  if (
    !step ||
    typeof step.note !== 'string' ||
    !Array.isArray(step.commands) ||
    Object.keys(step).some((k) => !['note', 'commands'].includes(k))
  )
    throw Error('Give each step a note and commands.');
  const parsed = parseReply(JSON.stringify(step), s.project, data, 'advance');
  if (!parsed.ok) throw Error(parsed.errors.join(' '));
  return advance(s, { note: step.note, commands: parsed.commands }, data.ctx);
}
export function replay(base: Project, intent: Intent, steps: unknown, data: AiData) {
  let s = startPlan(base, intent, data.ctx);
  if (!Array.isArray(steps) || !steps.length || steps.length > 12)
    throw Error('Send one goal and 1–12 ordered steps.');
  for (const step of steps) {
    try {
      s = addStep(s, step, data);
    } catch (e) {
      throw Error(
        `Step ${s.steps.length + 1} stopped. ${(e as Error).message} Send all steps again in one reply.`,
        { cause: e },
      );
    }
  }
  return s;
}
export function progress(s: PlanSession, previous = s) {
  const totals = s.report.totals!;
  const audit = auditPlan(s);
  return {
    goal: s.goal,
    constraints: s.constraints,
    completed: s.steps.map((v) => v.note),
    remaining: s.todo?.slice(s.steps.length),
    totals,
    budgetUsed: Math.max(0, planDelta(s)),
    checks: checks(s.report),
    checksDelta: checkCount(s.report, s.project) - checkCount(previous.report, previous.project),
    audit,
    violations: audit.filter((a) => !a.ok).map((a) => a.label),
  };
}
export function finish(s: PlanSession, data: AiData) {
  if (!s.steps.length) throw Error('Add a step first.');
  const state = progress(s, startPlan(s.base, s, data.ctx));
  return { ...state, review: designReview(s, data.ctx) };
}
