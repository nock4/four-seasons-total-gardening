import type { Command, Project, Species } from '@fstg/schemas';
import { bbox, withUserPlants, type EngineContext } from '@fstg/engine';
import { plantingRecord } from './record';
import { prepBeds, timeline, type Method } from './prep';
import type { KeyEntry } from './key';
import { localDate } from './observations';

const prepDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function prepLabel(start: string, method: Method | '', now = new Date()) {
  const today = localDate(now);
  if (start >= today) return `Start prep ${prepDate.format(new Date(start))}`;
  if (!method) return 'Prep this spring before planting';
  // A missed summer or fall treatment cannot be squeezed into spring.
  let year = now.getFullYear();
  while (timeline(method, `${year}-05-15`).start < today) year++;
  const next = timeline(method, `${year}-05-15`).start;
  return `Next prep: ${prepDate.format(new Date(next))}. Plan to plant in May ${year}.`;
}

export interface Limits {
  startYear: number;
  budget: number;
  hours: number;
  priority: 'front' | 'impact';
}
export type Schedule = Limits & { moves: [string, number][] };
const prefix = 'Phase plan: ';
export function validLimits(v: Limits) {
  return (
    Number.isInteger(v.startYear) &&
    v.startYear >= 2000 &&
    v.startYear <= 2200 &&
    [v.budget, v.hours].every((x) => Number.isFinite(x) && x >= 0 && x <= 10000000) &&
    !!(v.hours || v.budget) &&
    (v.priority === 'front' || v.priority === 'impact')
  );
}
export function savedSchedule(p: Project): Schedule | undefined {
  const n = p.notes.findLast((n) => n.text.startsWith(prefix));
  if (!n) return;
  try {
    const v = JSON.parse(n.text.slice(prefix.length)) as Schedule;
    if (
      validLimits(v) &&
      Array.isArray(v.moves) &&
      v.moves.every(
        (pair) =>
          Array.isArray(pair) &&
          typeof pair[0] === 'string' &&
          Number.isInteger(pair[1]) &&
          pair[1] > 0 &&
          pair[1] <= 1000,
      )
    )
      return v;
  } catch {
    /* Ignore unrelated or damaged notes. */
  }
}
// Calendar reminders begin on the first of the month.
export function springYear(now = new Date()) {
  return (
    now.getFullYear() + Number(now.getMonth() > 4 || (now.getMonth() === 4 && now.getDate() > 1))
  );
}
export function calendarStart(p: Project, date: string, now = new Date()) {
  return date || `${savedSchedule(p)?.startYear ?? springYear(now)}-05-15`;
}
export function phaseCommand(s: Schedule): Command {
  return {
    type: 'addNote',
    note: { id: 'phases-' + crypto.randomUUID(), text: prefix + JSON.stringify(s) },
  };
}
export function moveBed(s: Schedule, id: string, year: number): Schedule {
  return { ...s, moves: [...new Map(s.moves).set(id, year)] };
}
export function phaseBeds(p: Project, ctx: EngineContext, species: Map<string, Species>) {
  ctx = withUserPlants(ctx, p);
  const prep = prepBeds(p, '');
  const street = p.site.roadEdge?.length ? bbox(p.site.roadEdge) : undefined;
  return plantingRecord(p, ctx, species)
    .map((b, i) => {
      const material = prep[i],
        ft = material?.ft ?? 0,
        cost = material?.items?.cost ?? 0;
      let count = 0,
        low = cost,
        high = cost,
        minutes = ft * 1.2;
      for (const g of b.groups) {
        const sp = ctx.species[g.id]!;
        count += g.count;
        low += g.count * sp.costLow;
        high += g.count * sp.costHigh;
        minutes += g.count * (sp.unit === 'tree' ? 60 : sp.unit === 'shrub' ? 20 : 5);
      }
      const [x, y, r, t] = b.id ? bbox(b.polygon) : ([0, 0, 0, 0] as const);
      const distance = !b.id
        ? Infinity
        : street
          ? Math.hypot(
              Math.max(0, street[0] - r, x - street[2]),
              Math.max(0, street[1] - t, y - street[3]),
            )
          : -t;
      return {
        id: b.id,
        name: material?.name ?? b.name,
        method: material?.s.method ?? ('' as const),
        distance,
        ft,
        count,
        low,
        high,
        hours: Math.ceil(minutes / 60),
        groups: b.groups.map(({ id, count }) => ({ id, count })),
      };
    })
    .filter((b) => b.count || b.method);
}
type Bed = ReturnType<typeof phaseBeds>[number];
export function split(beds: Bed[], s: Schedule) {
  const moves = new Map(s.moves);
  const exceeds = (high: number, hours: number) =>
    !!((s.budget && high > s.budget) || (s.hours && hours > s.hours));
  const make = (year: number) => ({
    year,
    date: s.startYear + year - 1,
    low: 0,
    high: 0,
    hours: 0,
    count: 0,
    ft: 0,
    over: false,
    beds: [] as (Bed & { start: string; over: boolean })[],
  });
  const years = new Map<number, ReturnType<typeof make>>();
  let current = make(1);
  for (const b of [...beds].sort((a, b) =>
    s.priority === 'impact' ? b.ft - a.ft : a.distance - b.distance,
  )) {
    if (current.beds.length && exceeds(current.high + b.high, current.hours + b.hours))
      current = make(current.year + 1);
    current.high += b.high;
    current.hours += b.hours;
    current.beds.push({ ...b, start: '', over: exceeds(b.high, b.hours) });
    const y = moves.get(b.id) ?? current.year,
      row = years.get(y) ?? make(y);
    const spring = `${row.date}-05-15`;
    const start = b.method ? timeline(b.method, spring).start : `${row.date - 1}-10-15`;
    row.beds.push({ ...b, start, over: exceeds(b.high, b.hours) });
    for (const k of ['low', 'high', 'count', 'ft', 'hours'] as const) row[k] += b[k];
    row.over = exceeds(row.high, row.hours);
    years.set(y, row);
  }
  const cheapest = beds.filter((b) => b.count).sort((a, b) => a.low - b.low)[0];
  const warning = beds.some((b) => exceeds(b.high, b.hours))
    ? (s.budget && cheapest && s.budget < cheapest.low
        ? `Even the cheapest planting costs about $${Math.ceil(cheapest.low).toLocaleString('en-US')} at the low end. `
        : '') +
      'A bed exceeds the yearly limit. We can’t split a bed across years. Draw smaller beds or raise the limit.'
    : '';
  return { years: [...years.values()].sort((a, b) => a.year - b.year), warning };
}
export type Phase = ReturnType<typeof split>['years'][number];
export function purchases(key: KeyEntry[], phase?: Phase) {
  if (!phase) return key;
  const counts = new Map<string, number>();
  for (const b of phase.beds)
    for (const g of b.groups) counts.set(g.id, (counts.get(g.id) ?? 0) + g.count);
  return key
    .filter((k) => counts.has(k.id))
    .map((k) => {
      const buy = counts.get(k.id)!;
      return { ...k, buy, count: k.bulb ? buy / 3 : buy };
    });
}
