import { createHash } from 'node:crypto';
export async function reviewSource(url: string, previous?: string, request = fetch) {
  try {
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    const { status } = response;
    if (!response.ok) {
      await response.body?.cancel();
      return { url, status, review: 'Check status or redirect', previous };
    }
    const bytes = await response.arrayBuffer();
    const hash = createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
    return {
      url,
      status,
      hash,
      previous,
      review: !bytes.byteLength
        ? 'Empty'
        : !previous
          ? 'Baseline'
          : previous !== hash
            ? 'Changed'
            : 'Unchanged',
    };
  } catch {
    return { url, previous, review: 'Request failed' };
  }
}
