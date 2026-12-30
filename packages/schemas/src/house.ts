import { Type, type Static } from '@sinclair/typebox';
import { Id, Vec2, Obj, Polygon, NonNegMetres } from './common';
const colour = Type.Optional(Type.String({ pattern: '^#[0-9a-fA-F]{6}$' }));
const length = (maximum: number, minimum = 0.1) => Type.Optional(Type.Number({ minimum, maximum }));
const choice = <T extends string>(...values: T[]) =>
  Type.Optional(Type.Union(values.map((v) => Type.Literal(v))));
export const doorFields = {
  at: Vec2,
  width: Type.Optional(NonNegMetres),
  colour,
  sidelight: Type.Optional(Type.Boolean()),
};
export const windowFields = {
  at: Vec2,
  width: Type.Optional(NonNegMetres),
  sill: Type.Optional(NonNegMetres),
  height: length(6),
  frameColour: colour,
  kind: choice('picture', 'standard', 'clerestory', 'bay'),
};
export const appearanceFields = {
  roof: Type.Optional(
    Obj({
      style: choice('flat', 'low-slope', 'gable', 'hip', 'shed'),
      pitch: Type.Optional(Type.Number({ minimum: 0, maximum: 60, description: 'Degrees' })),
      overhang: length(2, 0),
      colour,
    }),
  ),
  walls: Type.Optional(
    Obj({
      material: choice('brick', 'painted-brick', 'siding', 'stucco', 'stone', 'wood'),
      colour,
    }),
  ),
  trimColour: colour,
  storeys: Type.Optional(Type.Integer({ minimum: 1, maximum: 3 })),
  eaveHeight: length(12, 2.3),
  chimneys: Type.Optional(
    Type.Array(Obj({ at: Vec2, width: length(3), height: length(5), colour }), { maxItems: 8 }),
  ),
  garage: Type.Optional(
    Obj({
      kind: choice('garage', 'carport'),
      end: choice('left', 'right'),
      doors: Type.Optional(Type.Integer({ minimum: 1, maximum: 3 })),
      width: length(6, 1.8),
      doorColour: colour,
    }),
  ),
  step: choice('stoop', 'porch'),
};
export const House = Obj({
  footprint: Polygon,
  height: Type.Optional(NonNegMetres),
  ...appearanceFields,
  doors: Type.Array(Obj({ id: Id, ...doorFields }), { default: [] }),
  windows: Type.Array(Obj({ id: Id, ...windowFields }), { default: [] }),
});
export type House = Static<typeof House>;
export function houseLook(h: House) {
  const material = h.walls?.material ?? 'siding';
  const style = h.roof?.style ?? 'hip';
  return {
    material,
    style,
    wall:
      h.walls?.colour ??
      {
        brick: '#a96148',
        'painted-brick': '#fffdf6',
        wood: '#ac7951',
        stone: '#ae9f8e',
        siding: '#b7c5bf',
        stucco: '#ebd7b8',
      }[material],
    trim: h.trimColour ?? '#fffaf0',
    roof: h.roof?.colour ?? '#514f50',
    pitch: h.roof?.pitch ?? { flat: 0, 'low-slope': 6, gable: 32, hip: 25, shed: 14 }[style],
    overhang: h.roof?.overhang ?? 0.45,
    eave:
      h.eaveHeight ??
      (h.storeys
        ? h.storeys * 2.9
        : h.height !== undefined
          ? h.height > 4.5
            ? Math.max(2.6, h.height * 0.65)
            : h.height
          : 2.9),
  };
}
