import { MAX_AI_COMMANDS } from './ai';

const root = 'https://four-seasons-total-gardening.pages.dev/';
const limit = 8192;
const bytes = 65536;
const tooLong = 'This link is too long. Ask for the JSON reply instead and paste it into Ask AI.';
const invalid = 'This garden link is incomplete or unsupported. Ask for the JSON reply instead.';
export interface Payload {
  planning?: {
    constraints?: import('@fstg/engine').Constraints;
    steps: { note: string; count: number }[];
  };
  revision?: string;
  note: string;
  commands: unknown[];
  lot?: [number, number];
}

function inspect(value: unknown, depth = 0): void {
  if (
    depth > 12 ||
    (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 10000)) ||
    (typeof value === 'string' && value.length > 400) ||
    (Array.isArray(value) && value.length > 512)
  )
    throw Error(invalid);
  if (value && typeof value === 'object')
    for (const [key, v] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error(invalid);
      inspect(v, depth + 1);
    }
}
function check(text: string, plan: boolean): Payload {
  const obj = JSON.parse(text);
  inspect(obj);
  const keys = plan ? ['note', 'commands', 'lot'] : ['revision', 'note', 'commands', 'planning'];
  if (
    !obj ||
    Object.keys(obj).some((k) => !keys.includes(k)) ||
    typeof obj.note !== 'string' ||
    !Array.isArray(obj.commands) ||
    (!plan && (typeof obj.revision !== 'string' || !obj.revision)) ||
    (obj.lot !== undefined &&
      (!Array.isArray(obj.lot) ||
        obj.lot.length !== 2 ||
        !obj.lot.every((n: unknown) => typeof n === 'number' && n >= 1 && n <= 200)))
  )
    throw Error(invalid);
  if (obj.commands.length > MAX_AI_COMMANDS)
    throw Error(`A link can contain at most ${MAX_AI_COMMANDS} changes.`);
  if (
    plan &&
    (!obj.commands.some((c: Record<string, string>) => c?.type === 'addBed') ||
      obj.commands.some(
        (c: Record<string, string>) =>
          !['addBed', 'placePlant', 'drawDrift', 'scatter', 'fillMatrix'].includes(c?.type ?? ''),
      ))
  )
    throw Error('A starter plan needs a bed and can contain only beds and plantings.');
  return obj;
}
export function linkText(payload: Payload, kind: 'propose' | 'plan' = 'propose') {
  const text = JSON.stringify(payload);
  if (new TextEncoder().encode(text).length > bytes) throw Error(tooLong);
  check(text, kind === 'plan');
  return text;
}
export async function encodeLink(payload: Payload, kind: 'propose' | 'plan' = 'propose') {
  const text = linkText(payload, kind);
  const compressed = await new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw')),
  ).arrayBuffer();
  const d = btoa(String.fromCharCode(...new Uint8Array(compressed)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const link = `${root}#/${kind}?v=1&d=${d}`;
  if (link.length > limit) throw Error(tooLong);
  return link;
}
export async function decodeLink(link: string) {
  const hash = link.startsWith(root) ? link.slice(root.length) : link;
  if (hash.length + root.length > limit) throw Error(tooLong);
  const m = /^#\/(propose|plan)\?v=1&d=([\w-]+)$/.exec(hash);
  if (!m) throw Error(invalid);
  const plan = m[1] === 'plan';
  let text = '';
  try {
    const raw = atob(m[2]!.replaceAll('-', '+').replaceAll('_', '/'));
    const stream = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > bytes) {
        await reader.cancel();
        throw Error(tooLong);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (e) {
    throw Error(e instanceof Error && e.message === tooLong ? tooLong : invalid, { cause: e });
  }
  try {
    return { plan, payload: check(text, plan) };
  } catch (e) {
    if (e instanceof SyntaxError) throw Error(invalid, { cause: e });
    throw e;
  }
}
