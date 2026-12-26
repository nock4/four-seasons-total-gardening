import { Type, type Static } from '@sinclair/typebox';
const text = Type.String({ minLength: 1 });
const percent = Type.Integer({ minimum: 0, maximum: 100 });
export const GardenStyle = Type.Object({
  id: text,
  name: text,
  family: text,
  description: text,
  fidelity: Type.Integer({ minimum: 0, maximum: 3 }),
  note: text,
  preview: Type.Boolean(),
  rules: Type.Object({
    geometry: text,
    path: text,
    surface: text,
    beds: text,
    edging: text,
    focus: text,
    layers: Type.Array(text),
    density: text,
    lawnPct: percent,
    matrixPct: percent,
  }),
  roles: Type.Record(Type.String(), Type.Array(text)),
});
export type GardenStyle = Static<typeof GardenStyle>;
export const GardenCatalogue = Type.Object({
  version: Type.Literal(1),
  cards: Type.Array(GardenStyle),
});
