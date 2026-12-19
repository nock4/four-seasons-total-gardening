import { expect, it } from 'vitest';
import { PlantShape, check } from '../src';
import pack from '../../../regions/us-mi-se/species.json';

it('classifies every Michigan pack entry with provenance', () => {
  for (const plant of pack) expect(check(PlantShape, plant.form.shape), plant.id).toEqual([]);
});
it('requires one or two distinct forms with evidence or rationale', () => {
  for (const tags of [[], ['ball'], ['tuft', 'tuft'], ['tuft', 'spire', 'button']])
    expect(check(PlantShape, { tags, src: 'estimate', reason: 'blades' })).not.toEqual([]);
  for (const src of ['estimate', 'sourced'])
    expect(check(PlantShape, { tags: ['tree'], src })).not.toEqual([]);
});
