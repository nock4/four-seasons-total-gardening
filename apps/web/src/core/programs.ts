import data from '../../../../regions/us-mi-se/programs.json';
import { assertValid, Programs, ProgramInput, check, type Program } from '@fstg/schemas';
export const programInput = ProgramInput;
export const notice = 'Check details with the program; not financial or legal advice.';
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
export function matches({ location = {}, features = [], audience = 'general' }: ProgramInput) {
  const county = norm(location.county).replace(/ county$/, '');
  const city = norm(location.municipality);
  function score(p: Program) {
    return (
      (p.area === 'Michigan' ? 0 : 100) +
      (p.municipalities.length ? 10 : 0) +
      p.features.filter((f) => features.includes(f)).length * 3 +
      (p.type === 'service' || p.type === 'trees' ? 2 : 0) -
      (p.type === 'sale' || p.type === 'training' ? 1 : 0)
    );
  }
  return published()
    .filter((p) => {
      if (p.audience !== audience) return false;
      if (p.area === 'Michigan') return true;
      if (p.municipalities.length && !p.municipalities.some((m) => norm(m) === city)) return false;
      if (!county) return !!p.municipalities.length;
      return (p.counties ?? [p.area]).some((c) => norm(c) === county);
    })
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
export function listPrograms(input: unknown) {
  if (check(ProgramInput, input).length)
    return { error: 'Use a Michigan county or municipality, not an address.' };
  return { notice, programs: matches(input as ProgramInput) };
}
