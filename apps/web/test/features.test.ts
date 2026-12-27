import { expect, it } from 'vitest';
import { contextFromPack, executeAll } from '@fstg/engine';
import { species, objects, styles, starters, rules } from '@fstg/region-us-mi-se';
import { newProject, exportProjectText, parseProjectText } from '../src/core/projectFile';
const ctx = contextFromPack(species, rules, styles, objects, starters);
it.each(objects.map((t) => t.id))('edits and round trips %s', (typeId) => {
  const id = 'thing';
  const result = executeAll(
    newProject(),
    [
      { type: 'placeObject', object: { id, typeId, at: [5, 6], rotation: 0 } },
      { type: 'moveItem', id, by: [1, 1] },
      { type: 'rotateItem', id, angle: 0.3 },
    ],
    ctx,
  );
  if (!result.ok) throw Error(result.error);
  const read = parseProjectText(
    exportProjectText(result.project),
    new Set(species.map((s) => s.id)),
  );
  if (!read.ok) throw Error(read.errors.join());
  expect(read.project.objects).toEqual(result.project.objects);
  expect(read.project.objects[0]).toMatchObject({ typeId, at: [6, 7] });
  expect(read.project.objects[0]?.rotation).toBeCloseTo(0.3);
  const removed = executeAll(read.project, [{ type: 'removeItem', id }], ctx);
  expect(removed.ok && removed.project.objects).toEqual([]);
});
