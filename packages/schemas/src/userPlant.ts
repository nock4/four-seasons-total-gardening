/**
 * A plant someone added for their own garden ("Add a plant"). It lives in the project file
 * only, never in a region pack: it is unreviewed, never counted as native, and its safety
 * (toxic / edible) is never checked. Traits are whatever the gardener typed.
 */
import { Type, type Static } from '@sinclair/typebox';
import { HexColour, LightLevel, Moisture, Month, Obj, SoilTexture } from './common';
import { PlantKind } from './species';

/** `user:` plus a lower-case slug of the common name, e.g. "user:blue-false-indigo". */
export const UserPlantId = Type.String({
  pattern: '^user:[a-z0-9][a-z0-9._-]{0,58}$',
  description: 'user: plus a lower-case slug',
});

const sourceIndex = Type.Integer({ minimum: 0, maximum: 11 });
const refs = Type.Optional(
  Type.Array(sourceIndex, { minItems: 1, maxItems: 12, uniqueItems: true }),
);
const short = Type.String({ minLength: 1, maxLength: 200 });
export const UserPlant = Obj({
  edited: Type.Optional(
    Type.Array(
      Type.Union(
        [
          'commonName',
          'scientificName',
          'kind',
          'light',
          'water',
          'height',
          'spread',
          'soil',
          'bloomMonths',
          'bloomColour',
        ].map((k) => Type.Literal(k)),
      ),
      { uniqueItems: true },
    ),
  ),
  sources: Type.Optional(
    Type.Array(
      Obj({
        url: Type.String({ pattern: '^https?://[^\\s]+$', maxLength: 1500 }),
        title: Type.Optional(short),
        publisher: Type.Optional(short),
        accessed: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
      }),
      { maxItems: 12 },
    ),
  ),
  citations: Type.Optional(
    Obj({
      commonName: refs,
      scientificName: refs,
      kind: refs,
      height: refs,
      spread: refs,
      light: refs,
      water: refs,
      soil: refs,
      bloomMonths: refs,
      bloomColour: refs,
      nativity: refs,
      hazards: refs,
    }),
  ),
  nativity: Type.Optional(
    Obj({
      status: Type.Union([
        Type.Literal('michigan-native'),
        Type.Literal('us-native'),
        Type.Literal('not-native'),
        Type.Literal('unknown'),
      ]),
      note: short,
    }),
  ),
  hazards: Type.Optional(Type.Array(Obj({ text: short, sourceIndex }), { maxItems: 12 })),
  researchedBy: Type.Optional(Type.Union([Type.Literal('ai'), Type.Literal('person')])),
  id: UserPlantId,
  commonName: Type.String({ minLength: 1, maxLength: 80 }),
  scientificName: Type.Optional(Type.String({ maxLength: 120 })),
  kind: PlantKind,
  /** Mature height and spread, metres. */
  height: Type.Number({ minimum: 0, maximum: 60 }),
  spread: Type.Number({ minimum: 0, maximum: 40 }),
  light: Type.Array(LightLevel, { minItems: 1, uniqueItems: true }),
  water: Type.Array(Moisture, { minItems: 1, uniqueItems: true }),
  /** Soils it takes; empty = not given. */
  soil: Type.Array(SoilTexture, { uniqueItems: true }),
  bloomMonths: Type.Array(Month, { uniqueItems: true }),
  bloomColour: HexColour,
  notes: Type.Optional(Type.String({ maxLength: 1000 })),
  /** A small picture from this device (data: URL); it is never uploaded. */
  photo: Type.Optional(Type.String({ maxLength: 600_000, pattern: '^data:image/' })),
});
export type UserPlant = Static<typeof UserPlant>;

/** Cross-field checks after structural validation, including imported gardens. */
export function researchError(p: UserPlant): string | undefined {
  const sources = p.sources ?? [];
  for (const s of sources) {
    const date = new Date(s.accessed);
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== s.accessed)
      return 'Use a valid access date.';
    if (!URL.canParse(s.url)) return 'Invalid source URL.';
    const u = new URL(s.url);
    if (u.username || u.password) return 'Remove source credentials.';
  }
  const c = p.citations ?? {};
  if (
    Object.values(c)
      .flat()
      .some((i) => !sources[i])
  )
    return 'Citation does not point to a source.';
  if (p.nativity && p.nativity.status !== 'unknown' && !c.nativity) return 'Cite the native range.';
  for (const h of p.hazards ?? []) {
    if (!sources[h.sourceIndex]) return 'Cite each hazard.';
    if (
      /\b(?:safe|harmless|non[ -]?toxic|not (?:known to be )?(?:toxic|poisonous)|no (?:known )?(?:toxicity|hazards?))\b/i.test(
        h.text,
      )
    )
      return 'Only report hazards, never safety verdicts.';
  }
  if (p.researchedBy === 'ai') {
    for (const k of [
      'height',
      'spread',
      'light',
      'water',
      'soil',
      'bloomMonths',
      'bloomColour',
    ] as const) {
      if (
        !p.edited?.includes(k) &&
        !c[k] &&
        !(
          (k === 'soil' && !p.soil.length) ||
          (k === 'bloomMonths' && !p.bloomMonths.length) ||
          (k === 'bloomColour' && p.bloomColour === '#8a9a5b')
        )
      )
        return `Cite ${k}.`;
    }
  }
  return undefined;
}
