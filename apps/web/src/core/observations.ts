import type { Project, Command } from '@fstg/schemas';
export const marks = [
  'First flower',
  'In full bloom',
  'Still standing (winter)',
  'Flopped',
  'Spreading past here',
  'Gap / died',
  'Weeds here',
] as const;
export type Mark = (typeof marks)[number];
export function groups({ planting: b }: Project) {
  return [...b.drifts, ...b.matrix, ...b.scatter, ...b.woody, ...b.plants];
}
export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function validDate(date: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date)
  );
}
export function observation(
  id: string,
  targetId: string,
  speciesId: string,
  date: string,
  mark: Mark,
  note: string,
): Command {
  if (!validDate(date) || !marks.includes(mark)) throw Error('Check the date and mark.');
  return {
    type: 'addNote',
    note: { id, targetId, text: [date, speciesId, mark, note.trim()].join('\n') },
  };
}
// Existing target notes travel through ordinary save, validation and undo. Never serialize a photo.
export function observations(p: Project) {
  const plants = new Map(groups(p).map((g) => [g.id, g.speciesId]));
  return p.notes
    .flatMap(({ id, targetId, text }) => {
      if (!targetId || !id.startsWith('sighting-')) return [];
      const [date, species, raw, ...lines] = text.split('\n');
      const mark = marks.find((m) => m === raw);
      if (!date || !validDate(date) || !species || !mark || plants.get(targetId) !== species)
        return [];
      return [{ id, targetId, species, mark, date, note: lines.join('\n') }];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function agentObservations(p: Project) {
  return observations(p)
    .filter((o) => !o.species.startsWith('user:'))
    .map(({ targetId, species, date, mark }) => ({ targetId, species, date, mark }));
}
export function suggestion(mark: Mark) {
  if (mark === 'Spreading past here')
    return 'Spreading past the edge: keep it, or bring back the gaps?';
  if (mark === 'Flopped') return 'Would a taller neighbour help support these stems?';
  return '';
}
export type Period = 'Week' | 'Month' | 'All';
export function matches(date: string, period: Period, anchor: string) {
  if (period === 'All') return true;
  if (period === 'Month') return date.slice(0, 7) === anchor.slice(0, 7);
  const start = new Date(anchor);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return Date.parse(date) >= +start && Date.parse(date) < +start + 604800000;
}
