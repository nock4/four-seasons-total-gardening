import { it, expect, vi } from 'vitest';
import { execute, executeAll, contextFromPack } from '@fstg/engine';
import { species, rules, styles, objects } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import demo from '../src/demo-yard.json';
import {
  observation,
  observations,
  agentObservations,
  suggestion,
  matches,
} from '../src/core/observations';
import { cleanPhoto } from '../src/core/sightingPhoto';
it('adds a target note with an exact inverse, no photo bytes or private text in agent output', () => {
  const p = demo as unknown as Project;
  const ctx = contextFromPack(species, rules, styles, objects);
  const r = execute(
    p,
    observation(
      'sighting-1',
      'drift-bergamot',
      'wild-bergamot',
      '2026-06-30',
      'First flower',
      'private note',
    ),
    ctx,
  );
  expect(r.ok).toBe(true);
  expect(observations(r.project)[0]?.note).toBe('private note');
  expect(JSON.stringify(agentObservations(r.project))).not.toContain('private');
  expect(JSON.parse(JSON.stringify(r.project)).notes.at(-1)).toEqual({
    id: 'sighting-1',
    targetId: 'drift-bergamot',
    text: '2026-06-30\nwild-bergamot\nFirst flower\nprivate note',
  });
  expect(executeAll(r.project, r.inverse, ctx).project).toEqual(p);
});
it('follows calendar weeks across months and only offers choices', () => {
  expect(matches('2026-06-30', 'Week', '2026-07-01')).toBe(true);
  expect(matches('2026-06-30', 'Month', '2026-07-01')).toBe(false);
  expect(suggestion('Flopped')).toContain('?');
  expect(suggestion('Spreading past here')).toContain('keep');
  expect(suggestion('Gap / died')).toBe('');
});
it('saves only the pixel encoder output, not the EXIF-bearing original', async () => {
  const drawImage = vi.fn();
  const pixels = new Blob(['pixels']);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 20, height: 10, close: vi.fn() }));
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ drawImage }),
      toBlob: (cb: (b: Blob) => void) => cb(pixels),
    }),
  });
  try {
    expect(await cleanPhoto(new Blob(['Exif GPS']))).toBe(pixels);
    expect(drawImage).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
