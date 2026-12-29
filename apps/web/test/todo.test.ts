import { expect, it } from 'vitest';
import ICAL from 'ical.js';
import { cultivatedById, species } from '@fstg/region-us-mi-se';
import { newProject } from '../src/core/projectFile';
import { todo, todoIcs } from '../src/core/todo';

const now = new Date(2026, 11, 18);
const pack = new Map(species.map((s) => [s.id, s]));
it('imports months with jobs as all-day events with intact Unicode, punctuation and sources', () => {
  const p = newProject({ name: '🌱, a; b\\c'.repeat(10) });
  const s = species.find((s) => s.form.kind === 'grass')!;
  p.planting.plants.push({ id: 'one', speciesId: s.id, at: [1, 1] });
  expect(JSON.stringify(todo(p, pack, [], now))).not.toContain('Cut grasses');
  const list = todo(p, pack, [], now);
  expect(list.months[0]).toMatchObject({ month: 12, year: 2026 });
  expect(list.months[1]).toMatchObject({ month: 1, year: 2027 });
  const ics = todoIcs(list, p, now);
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  for (const line of ics.split('\r\n')) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(line).not.toMatch(/[\r\n]/);
  }
  const events = new ICAL.Component(ICAL.parse(ics))
    .getAllSubcomponents('vevent')
    .map((c) => new ICAL.Event(c));
  expect(new Set(events.map((e) => e.uid)).size).toBe(11);
  expect(events[0]!.summary).toBe(`${p.name}: December to do`);
  expect(events[1]!.startDate.toString()).toBe('2027-01-01');
  expect(events[1]!.endDate.toString()).toBe('2027-01-02');
  for (const event of events) {
    expect(event.startDate.isDate).toBe(true);
    expect(event.description).toContain('https://');
  }
  expect(events[3]!.description).toContain(s.commonName);
  expect(events[4]!.description).toContain('mulch');
});
it('uses crop months without inferring native care or filling gaps', () => {
  const p = newProject();
  p.options.includeNonNative = true;
  const tomato = cultivatedById.get('solanum-lycopersicum')!;
  const list = todo(
    p,
    pack,
    [tomato, { ...tomato, commonName: 'Unknown', sowing: null, harvest: null }],
    now,
  );
  expect(list.missing).toEqual(['Unknown (not native)']);
  expect(list.months.filter((m) => m.jobs.length).map((m) => m.month)).toEqual([3, 5, 7, 8]);
  const ics = todoIcs(list, p, now);
  expect(ics).toContain('Tomato (not native)');
  expect(ics).toContain('After last frost');
  expect(ics).not.toContain('Unknown');
  expect(new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent')).toHaveLength(4);
});

it('uses recorded bloom and the planting calendar, not a blanket June bulb job', () => {
  const p = newProject();
  const s = species.find((s) => s.commonName === 'Michigan lily')!;
  p.planting.plants.push({ id: 'one', speciesId: s.id, at: [1, 1] });
  const schedule = (date: string) =>
    todo(p, pack, [], now, date).months.flatMap((m) =>
      m.jobs.map((j) => ({ ...j, month: m.month })),
    );
  expect(schedule('2026-05-01').filter((j) => j.detail.includes('Second summer'))).toHaveLength(2);
  expect(schedule('2027-05-01').some((j) => j.detail.includes('Second summer'))).toBe(false);
  const jobs = schedule('2027-05-20');
  expect(jobs.filter((j) => j.title.includes('bulb')).map((j) => j.month)).toEqual([9]);
  expect(jobs.filter((j) => j.title.includes('new plants')).map((j) => j.month)).toEqual([
    5, 6, 7, 8,
  ]);
  expect(jobs.filter((j) => j.detail.includes('first several weeks'))).toHaveLength(1);
  expect(jobs.filter((j) => j.detail.includes('weedings'))).toHaveLength(0);
  expect(JSON.stringify(schedule(''))).not.toMatch(/May preview|last year’s stems|sedges/);
  p.planting.beds.push({
    id: 'small',
    polygon: [
      [0, 0],
      [3, 0],
      [3, 3],
      [0, 3],
    ],
  });
  expect(schedule('2027-05-20').filter((j) => j.detail.includes('weedings'))).toHaveLength(1);
  expect(
    schedule('2027-09-01')
      .filter((j) => j.title.includes('new plants'))
      .map((j) => j.month),
  ).toEqual([9]);
  expect(schedule('2025-05-01').some((j) => j.title.includes('new plants'))).toBe(false);
});

it('opens each sourced window once, including a still-open April window', () => {
  const crops = [
    'solanum-lycopersicum',
    'capsicum-annuum',
    'solanum-melongena',
    'solanum-tuberosum',
    'cucumis-sativus',
  ].map((id) => cultivatedById.get(id)!);
  const starts = (date: Date) =>
    todo(newProject(), new Map(), crops, date).months.flatMap((m) =>
      m.jobs
        .filter((j) => j.title === 'Start indoors')
        .map((j) => [m.month, j.plants[0], j.detail, j.refs[0]]),
    );
  const source = expect.stringContaining('extension.umaine.edu');
  expect(starts(now)).toEqual([
    [3, 'Pepper (not native)', 'Mar 6–Mar 20 (8–10 weeks before last frost)', source],
    [3, 'Eggplant (not native)', 'Mar 13–Mar 20 (8–9 weeks before last frost)', source],
    [3, 'Tomato (not native)', 'Mar 20–Apr 3 (6–8 weeks before last frost)', source],
    [4, 'Cucumber (not native)', 'Apr 24–May 1 (2–3 weeks before last frost)', source],
  ]);
  expect(starts(new Date(2027, 3, 1))[0]?.slice(0, 2)).toEqual([4, 'Tomato (not native)']);
});
