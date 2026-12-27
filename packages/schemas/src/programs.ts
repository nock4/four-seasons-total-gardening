import { Type, type Static } from '@sinclair/typebox';
import { Obj, Id, schemaHeader } from './common';
const text = Type.String({ pattern: '\\S' });
const url = Type.String({ pattern: '^https://[a-zA-Z0-9.-]+/[^\\s]*$' });
const date = Type.String({ format: 'date' });
const choice = <T extends string>(...values: T[]) => Type.Union(values.map((v) => Type.Literal(v)));
export const featureNames = [
  'rain',
  'storm',
  'tree',
  'native',
  'milkweed',
  'pollinator',
  'lawn',
] as const;
const place = Type.Optional(Type.String({ pattern: "^[A-Za-z .'-]{1,60}$" }));
export const ProgramInput = Obj({
  location: Type.Optional(Obj({ county: place, municipality: place })),
  features: Type.Optional(Type.Array(choice(...featureNames), { maxItems: 7, uniqueItems: true })),
  audience: Type.Optional(choice('general', 'organization', 'producer')),
});
export type ProgramInput = Static<typeof ProgramInput>;
export const Program = Obj({
  id: Id,
  name: text,
  operator: text,
  type: text,
  area: text,
  town: Type.Optional(text),
  counties: Type.Optional(Type.Array(text)),
  municipalities: Type.Array(text),
  features: Type.Array(choice(...featureNames)),
  amount: text,
  eligibility: text,
  tenure: text,
  requirements: text,
  apply: text,
  timing: text,
  status: choice('active', 'upcoming', 'closed', 'unclear'),
  through: Type.Optional(date),
  evidence: text,
  checked: date,
  url,
  sources: Type.Array(Obj({ id: Type.Integer(), url }), { minItems: 1 }),
  anchor: text,
  audience: choice('general', 'organization', 'producer', 'municipality'),
  window: choice('future', 'listed', 'automatic', 'hold'),
  boundary: text,
});
export type Program = Static<typeof Program>;
export const Programs = Obj(
  { ...schemaHeader('fstg.programs'), programs: Type.Array(Program) },
  { $id: 'https://fstg.dev/schemas/programs.v1.json', title: 'Michigan garden programs v1' },
);
export type Programs = Static<typeof Programs>;
