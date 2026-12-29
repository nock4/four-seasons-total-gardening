import type { Project } from '@fstg/schemas';
import { species, cultivated } from '@fstg/region-us-mi-se';
import { parseProjectText } from './projectFile';
const prefix = '#/garden/1/';
const max = 32768,
  bytes = 256 * 1024;
const tooLong =
  'Too large for a link (32,768 characters or 256 KB before compression). Export a project file instead.';
const invalid = 'This garden link is incomplete or unsupported.';
function clean(p: Project) {
  if (p.userPlants?.length)
    throw Error('For gardens with custom plants, share a project file instead.');
  const { backdrop: _b, photoSurvey: _s, ...site } = p.site;
  return { ...p, site, id: 'shared', name: 'Shared garden', notes: [] };
}
export async function shareGarden(p: Project, root: string) {
  const file = new Blob([JSON.stringify(clean(p), (k, v) => (k === 'label' ? undefined : v))]);
  if (file.size > bytes) throw Error(tooLong);
  const data = await new Response(
    file.stream().pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer();
  if (data.byteLength > max) throw Error(tooLong);
  const link =
    root +
    prefix +
    btoa(String.fromCharCode(...new Uint8Array(data)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  if (link.length > max) throw Error(tooLong);
  return link;
}
export async function readGarden(hash: string) {
  if (hash.length > max || !hash.startsWith(prefix)) throw Error(invalid);
  const raw = atob(hash.slice(prefix.length).replaceAll('-', '+').replaceAll('_', '/'));
  const reader = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  const out = new Uint8Array(bytes);
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.length > bytes) {
      await reader.cancel();
      throw Error(tooLong);
    }
    out.set(value, size);
    size += value.length;
  }
  const parsed = parseProjectText(
    new TextDecoder('utf8', { fatal: true }).decode(out.subarray(0, size)),
    new Set([...species, ...cultivated].map((s) => s.id)),
  );
  if (!parsed.ok) throw Error(invalid);
  return clean(parsed.project);
}
