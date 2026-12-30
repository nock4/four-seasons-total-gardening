import { YardReply, assertValid, type YardSize, type Vec2, type Command } from '@fstg/schemas';
import {
  area,
  bbox,
  difference,
  distanceToLine,
  distanceToShape,
  intersection,
  isSimple,
  shapeOf,
} from '@fstg/engine';
import { extractJson } from './ai';

export function parseYard(text: string): YardReply {
  if (text.length > 65536) throw Error('Keep the reply under 65,536 characters.');
  const raw = extractJson(text);
  if (!raw) throw Error('Paste the whole JSON reply.');
  const y = assertValid<YardReply>(YardReply, raw, 'Yard reply');
  const bounds = (p: Vec2[]) => {
    if (p.some((v) => v.some((n) => !Number.isFinite(n) || Math.abs(n) > 500)))
      throw Error('Use metres near [0,0].');
    const [a, b, c, d] = bbox(p);
    return [c - a, d - b];
  };
  const ring = (p: Vec2[], name: string, min: number) => {
    if (
      bounds(p).some((n) => n < min || n > 200) ||
      !isSimple(p) ||
      area(shapeOf(p)) < (min * min) / 2
    )
      throw Error(`${name}: use a simple outline, ${min}–200 m wide and deep.`);
    return shapeOf(p);
  };
  const lot = ring(y.lot.polygon, 'Lot', 10);
  function inside(p: Vec2[], name: string, min: number) {
    const s = ring(p, name, min);
    if (area(difference(s, lot)) > 0) throw Error(`${name} must fit inside the lot.`);
    return s;
  }
  const house = y.house && inside(y.house.polygon, 'House', 2);
  if (y.house) {
    const edge = [...y.house.polygon, y.house.polygon[0]!];
    for (const { at } of [...y.house.doors, ...(y.house.windows ?? [])]) {
      bounds([at]);
      if (distanceToLine(at, edge) > 0.001) throw Error('Put each door on a house edge.');
    }
  }
  for (const w of y.house?.gardenWalls ?? []) inside(w.polygon, 'Garden wall', 0.01);
  for (const c of y.house?.chimneys ?? []) {
    bounds([c.at]);
    if (house && distanceToShape(house, c.at) > 0.001) throw Error('Put the chimney on the house.');
  }
  for (const [i, h] of y.hardscape.entries()) {
    const s = inside(h.polygon, `${h.kind} ${i + 1}`, 0.1);
    if (house && area(intersection(house, s)) > 0)
      throw Error(`${h.kind} ${i + 1} overlaps the house.`);
  }
  for (const at of [...y.trees, ...y.marks]
    .map((t) => t.at)
    .concat(y.fences.flatMap((f) => f.line))) {
    bounds([at]);
    if (distanceToShape(lot, at) > 0.001)
      throw Error('Keep trees, marks and fences inside the lot.');
  }
  return y;
}
export function yardCommands(
  y: YardReply,
  observationsConfirmed = false,
  size?: YardSize,
): Command[] {
  const {
    polygon,
    confidence,
    appearanceConfidence,
    doors = [],
    windows = [],
    ...look
  } = y.house ?? ({} as NonNullable<YardReply['house']>);
  void confidence;
  void appearanceConfidence;
  return [
    { type: 'setSiteFact', fact: 'lot', value: y.lot.polygon },
    {
      type: 'setSiteFact',
      fact: 'house',
      value: y.house
        ? {
            ...look,
            footprint: polygon!,
            windows: windows.map(({ confidence, ...w }, i) => {
              void confidence;
              return { ...w, id: `photo-window-${i}` };
            }),
            doors: doors.map(({ confidence, ...d }, i) => {
              void confidence;
              return { ...d, id: `photo-door-${i}` };
            }),
          }
        : null,
    },
    {
      type: 'setSiteFact',
      fact: 'existingTrees',
      value: y.trees.map(({ at, crownDiameter }, i) => ({
        at,
        crownDiameter,
        id: `photo-tree-${i}`,
      })),
    },
    {
      type: 'setSiteFact',
      fact: 'hardscape',
      value: y.hardscape.map(({ kind, polygon }, i) => ({
        kind,
        polygon,
        id: `photo-surface-${i}`,
      })),
    },
    {
      type: 'setSiteFact',
      fact: 'photoSurvey',
      value: {
        estimated: true,
        ...(size && { size }),
        marks: y.marks,
        fences: y.fences,
        observationsConfirmed,
      },
    },
  ];
}
