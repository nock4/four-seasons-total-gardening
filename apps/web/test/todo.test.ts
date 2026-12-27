import { expect, it } from 'vitest';
import ICAL from 'ical.js';
import { cultivatedById, species } from '@fstg/region-us-mi-se';
import { newProject } from '../src/core/projectFile';
import { todo, todoIcs } from '../src/core/todo';

const now = new Date(2026, 11, 18);
const pack = new Map(species.map((s) => [s.id, s]));
it('imports twelve local months as all-day events with intact Unicode, punctuation and sources', () => {
  const p = newProject({ name: '🌱, a; b\\c'.repeat(10) });
  const s = species.find((s) => s.form.kind === 'grass')!;
  p.planting.plants.push({ id: 'one', speciesId: s.id, at: [1, 1] });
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
  expect(new Set(events.map((e) => e.uid)).size).toBe(12);
  expect(events[0]!.summary).toBe(`${p.name}: December to do`);
  expect(events[1]!.startDate.toString()).toBe('2027-01-01');
  expect(events[1]!.endDate.toString()).toBe('2027-01-02');
  for (const event of events) {
    expect(event.startDate.isDate).toBe(true);
    expect(event.description).toContain('https://');
  }
  expect(events[3]!.description).toContain(s.commonName);
  expect(events[5]!.description).toContain('mulch');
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
  expect(list.months.filter((m) => m.jobs.length).map((m) => m.month)).toEqual([5, 7, 8]);
  const ics = todoIcs(list, p, now);
  expect(ics).toContain('Tomato (not native)');
  expect(ics).toContain('After frost');
  expect(ics).not.toContain('Unknown');
  expect(new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent')).toHaveLength(3);
});
