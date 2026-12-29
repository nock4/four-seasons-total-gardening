import data from '../../../../regions/us-mi-se/programs.json';
import { assertValid, Programs, ProgramInput, check, type Program } from '@fstg/schemas';
export const programInput = ProgramInput;
export const notice = 'Check details with the program.';
// Coverage in the picker stays Michigan-wide, even for national organizations.
export function programArea(p: Program) {
  return ['mi-72', 'mi-13', 'mi-48', 'mi-12', 'mi-15', 'mi-212'].includes(p.id)
    ? 'National'
    : p.area;
}
export type Feature = Program['features'][number];
const rows = assertValid<Programs>(Programs, data).programs;
export function published(
  today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Detroit' }),
  catalog = rows,
) {
  return catalog.filter(
    (p) =>
      (p.status === 'active' || p.status === 'upcoming') &&
      p.window !== 'hold' &&
      (!p.through || today <= p.through) &&
      p.checked &&
      p.url &&
      p.sources.some((s) => s.url === p.url),
  );
}
const norm = (value = '') => value.trim().toLowerCase();
// Nearby listings, not a determination of municipal boundaries or eligibility.
export const regionalCities: Record<string, string> = {
  'Grand Rapids': 'Kent',
  Lansing: 'Ingham',
  Kalamazoo: 'Kalamazoo',
  'Traverse City': 'Grand Traverse',
  Marquette: 'Marquette',
};
function nearby(location: ProgramInput['location'] = {}) {
  const city = norm(location.municipality);
  return (
    norm(location.county).replace(/ county$/, '') ||
    norm(Object.entries(regionalCities).find(([name]) => norm(name) === city)?.[1])
  );
}
export function nurseries(location: ProgramInput['location']) {
  const county = nearby(location);
  return published()
    .filter((p) => p.type === 'nursery' && p.town && norm(p.area) === county)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, town, url, checked }) => ({ name, town, url, checked }));
}
export function matches({ location = {}, features = [], audience = 'general' }: ProgramInput) {
  const county = nearby(location);
  const city = norm(location.municipality);
  function score(p: Program) {
    return (
      (p.area === 'Michigan' ? 0 : 100) +
      (p.municipalities.length ? 10 : 0) +
      p.features.filter((f) => features.includes(f)).length * 3 +
      (p.type === 'service' || p.type === 'trees' ? 5 : 0) -
      (p.type === 'sale' || p.type === 'training' ? 1 : 0)
    );
  }
  const candidates = published().filter((p) => {
    if (p.type === 'nursery' || p.audience !== audience) return false;
    if (p.area === 'Michigan') return true;
    if (p.municipalities.length && !p.municipalities.some((m) => norm(m) === city)) return false;
    if (!county) return !!p.municipalities.length;
    return (p.counties ?? [p.area]).some((c) => norm(c) === county);
  });
  // The two Grand Rapids listings point to the same application. Prefer the latest check.
  const unique = new Map<string, Program>();
  for (const p of candidates) {
    const key = `${p.name}|${p.url}`;
    const earlier = unique.get(key);
    if (!earlier || earlier.checked < p.checked) unique.set(key, p);
  }
  return [...unique.values()].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
export function listPrograms(input: unknown) {
  if (check(ProgramInput, input).length)
    return { error: 'Use a Michigan county or municipality, not an address.' };
  const query = input as ProgramInput;
  return { notice, programs: matches(query), nurseries: nurseries(query.location) };
}
