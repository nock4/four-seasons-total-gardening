// Chromium's fragmented, video-only MP4 records wall-clock jitter even for
// requestFrame(). Replace only timestamps, never offsets or compressed data.
// Other layouts, codecs with composition offsets, dropped frames: keep original.
export async function pace(blob: Blob, count: number, fps: number) {
  if (blob.type !== 'video/mp4') return blob;
  const bytes = await blob.arrayBuffer(),
    v = new DataView(bytes);
  const read = (i: number) => v.getUint32(i);
  const stamp = (i: number, n: number) => v.setBigUint64(i, BigInt(n));
  const boxes = new Map<string, number[]>();
  function scan(start: number, end: number, depth = 0): boolean {
    if (depth > 6) return false;
    for (let pos = start; pos < end;) {
      if (pos + 8 > end) return false;
      const next = pos + read(pos);
      if (next <= pos + 7 || next > end) return false;
      const name = String.fromCharCode(...new Uint8Array(bytes, pos + 4, 4));
      const list = boxes.get(name) ?? [];
      list.push(pos + 8);
      boxes.set(name, list);
      if (
        ['moov', 'trak', 'mdia', 'moof', 'traf', 'mfra'].includes(name) &&
        !scan(pos + 8, next, depth + 1)
      )
        return false;
      pos = next;
    }
    return true;
  }
  const all = (name: string) => boxes.get(name) ?? [];
  if (!scan(0, bytes.byteLength) || all('sidx').length) return blob;
  const one = (name: string) => (all(name).length === 1 ? all(name)[0] : undefined);
  const mv = one('mvhd'),
    tk = one('tkhd'),
    md = one('mdhd'),
    index = one('tfra');
  const runs = all('trun'),
    times = all('tfdt');
  if (!mv || !tk || !md || !index || !runs.length || times.length !== runs.length) return blob;
  try {
    if (
      [mv, tk, md, index, ...times].some((p) => v.getUint8(p) !== 1) ||
      read(index + 8) !== 63 ||
      read(index + 12) !== runs.length
    )
      return blob;
    const step = read(md + 20) / fps;
    if (!Number.isInteger(step) || !step) return blob;
    let frame = 0;
    for (const [i, p] of runs.entries()) {
      const n = read(p + 4);
      if (read(p) !== 0x01000305 || read(p - 8) !== 24 + n * 8 || frame + n > count) return blob;
      stamp(times[i]! + 4, frame * step);
      stamp(index + 16 + i * 28, frame * step);
      for (let j = 0; j < n; j++) v.setUint32(p + 16 + j * 8, step);
      frame += n;
    }
    if (frame !== count) return blob;
    const duration = Math.round((count * read(mv + 20)) / fps);
    stamp(mv + 24, duration);
    stamp(tk + 28, duration);
    stamp(md + 24, count * step);
    return new Blob([bytes], { type: blob.type });
  } catch {
    return blob;
  }
}
