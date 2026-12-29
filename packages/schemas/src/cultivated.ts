import { Type, type Static } from '@sinclair/typebox';
import { Obj } from './common';
import { Species } from './species';
const s = Species.properties;
const text = Type.String({ minLength: 1 });
const nullable = Type.Union([text, Type.Null()]);
const month = Type.Integer({ minimum: 1, maximum: 12 });
const months = Type.Array(month, { uniqueItems: true });
const count = Type.Integer({ minimum: 0 });
const range = Type.Union([Type.Tuple([count, count]), Type.Null()]);
const metres = Type.Number({ exclusiveMinimum: 0 });
const bounds = Type.Tuple([metres, metres]);
const sources = Type.Array(Type.String({ pattern: '^https?://' }), { minItems: 1 });
const codes = Type.Record(Type.String(), text);
/** Separate from Species: no fabricated defaults for price, tolerance or wildlife value. */
export const Cultivated = Obj({
  schema: Type.Literal('fstg.cultivated'),
  version: Type.Literal(1),
  reviewer: Type.Literal('vivi-auto'),
  id: s.id,
  scientificName: s.scientificName,
  commonName: s.commonName,
  synonyms: s.synonyms,
  nativity: Obj({
    ...s.nativity.properties,
    regionNative: Type.Literal(false),
    label: Type.Literal('Not native'),
  }),
  native: Type.Literal(false),
  category: Type.Union([
    Type.Literal('ornamental'),
    Type.Literal('vegetable'),
    Type.Literal('herb'),
    Type.Literal('fruit'),
  ]),
  annual: Type.Union([Type.Boolean(), Type.Null()]),
  archetype: text,
  hardiness: nullable,
  form: Obj({ ...s.form.properties, evergreen: Type.Optional(Type.Boolean()) }),
  size: s.size,
  matureMetres: Obj({ height: bounds, spread: bounds }),
  spacingBasis: text,
  light: s.light,
  moisture: Type.Union([s.water.properties.levels, Type.Null()]),
  soil: Type.Partial(s.soil),
  bloom: Type.Omit(s.bloom, ['colour']),
  bloomSeason: Type.Array(text),
  // A named food use is not a safety verdict for the whole plant.
  food: Type.Optional(
    Obj({
      parts: text,
      url: Type.String({ pattern: '^https://' }),
      checked: Type.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }),
    }),
  ),
  edible: Obj({ ...s.edible.properties, edible: Type.Null() }),
  toxic: Obj({ ...s.toxic.properties, toxic: Type.Union([Type.Literal(true), Type.Null()]) }),
  hazards: Obj({ people: text, pets: text }),
  cautions: Type.Required(Type.Pick(Species, ['cautions'])).properties.cautions,
  fieldCitations: s.fieldCitations,
  sources,
  invasiveStatus: Obj({
    checked: Type.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }),
    michigan: Type.Union([Type.Literal('no-name-match'), Type.Literal('screened')]),
    warning: Type.Optional(text),
    warningSources: Type.Optional(sources),
    sources,
    midwestFlags: Type.Array(Obj({ name: text, law: codes, lists: codes })),
  }),
  midwestFlag: Type.Boolean(),
  sowing: Type.Union([
    Type.Null(),
    Obj({
      zone: text,
      month: Type.Union([month, Type.Null()]),
      window: nullable,
      season: nullable,
      succession: nullable,
      indoors: Type.Optional(
        Obj({
          weeksBeforeLastFrost: Type.Tuple([count, count]),
          url: Type.String({ pattern: '^https://' }),
          checked: Type.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }),
        }),
      ),
    }),
  ]),
  harvest: Type.Union([
    Type.Null(),
    Obj({
      months,
      days: range,
      basis: nullable,
      firstYears: range,
      firstMonths: Type.Optional(count),
      monthScope: Type.Optional(text),
      fallDaysAfterEmergence: Type.Optional(count),
      fallMonths: Type.Optional(months),
    }),
  ]),
});
export type Cultivated = Static<typeof Cultivated>;
/** Month numbers are one-based. A missing calendar isn't evidence of dormancy. */
export function cropStage(plant: Cultivated, m: number, year = 1) {
  if (plant.annual && (year > 1 || m === 12 || m <= 2)) return 'cleared';
  const start = plant.sowing?.month;
  const harvest = plant.harvest;
  if (harvest?.firstYears && year < harvest.firstYears[0]) return 'growing';
  if (harvest?.months.includes(m) || harvest?.fallMonths?.includes(m)) return 'harvest';
  if (!plant.annual || !start) return 'unknown';
  if (m < start) return 'absent';
  if (m === start) return 'young';
  const end = Math.max(...(harvest?.months ?? []), ...(harvest?.fallMonths ?? []));
  return end > 0 && m > end ? 'cleared' : 'growing';
}
