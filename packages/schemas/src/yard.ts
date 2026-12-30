import { Type, type Static } from '@sinclair/typebox';
import { Level3, Obj, Vec2 } from './common';

import { appearanceFields, doorFields, windowFields } from './house';
const confidence = Level3;
const polygon = Type.Array(Vec2, { minItems: 3, maxItems: 24 });
const kinds = (...names: string[]) => Type.Union(names.map((n) => Type.Literal(n)));
const marks = Type.Array(
  Obj({
    kind: kinds('bed', 'existing plant', 'lawn', 'sun', 'shade', 'wet'),
    at: Vec2,
    diameter: Type.Number({ minimum: 0.1, maximum: 200 }),
    confidence,
  }),
  { maxItems: 80 },
);
const fences = Type.Array(
  Obj({ line: Type.Array(Vec2, { minItems: 2, maxItems: 24 }), confidence }),
  { maxItems: 20 },
);
const scale = Obj({
  evidence: Type.Optional(Type.String({ maxLength: 512 })),
  reference: kinds('door', 'garage door', 'tape', 'other'),
  metres: Type.Number({ minimum: 0.05, maximum: 200 }),
  confidence,
});
export const YardReply = Obj({
  scale,
  lot: Obj({ polygon, confidence }),
  house: Type.Optional(
    Obj({
      polygon,
      confidence,
      ...appearanceFields,
      appearanceConfidence: Type.Optional(confidence),
      windows: Type.Optional(Type.Array(Obj({ ...windowFields, confidence }), { maxItems: 64 })),
      doors: Type.Array(Obj({ ...doorFields, confidence }), { maxItems: 16 }),
    }),
  ),
  hardscape: Type.Array(
    Obj({ kind: kinds('drive', 'walk', 'patio', 'deck'), polygon, confidence }),
    { maxItems: 32 },
  ),
  trees: Type.Array(
    Obj({ at: Vec2, crownDiameter: Type.Number({ minimum: 0.3, maximum: 40 }), confidence }),
    { maxItems: 64 },
  ),
  fences,
  marks,
});
export type YardReply = Static<typeof YardReply>;
// Observations are not plant IDs, editable beds or growing conditions.
export const YardSize = Obj({
  kind: kinds('exact', 'estimate', 'aerial', 'skip'),
  method: Type.Optional(kinds('exact', 'paces', 'cars', 'houses', 'about')),
  axis: Type.Optional(kinds('width', 'depth')),
  metres: Type.Optional(Type.Number({ minimum: 10, maximum: 200 })),
  houseWidths: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
  uncertainty: Type.Optional(Type.Union([Type.Literal(5), Type.Literal(15), Type.Literal(25)])),
});
export type YardSize = Static<typeof YardSize>;
export const PhotoSurvey = Obj({
  size: Type.Optional(YardSize),
  marks,
  fences,
  estimated: Type.Boolean(),
  observationsConfirmed: Type.Boolean(),
});
