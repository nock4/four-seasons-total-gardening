import type { YardSize } from '@fstg/schemas';

export type Method = 'exact' | 'paces' | 'cars' | 'houses' | 'about' | 'aerial' | 'skip';
export function yardSize(
  method: Method,
  raw: string,
  units: 'ft' | 'm',
  axis: 'width' | 'depth',
  backdrop: boolean,
): YardSize | undefined {
  if (method === 'skip') return { kind: 'skip' };
  if (method === 'aerial') return backdrop ? { kind: 'aerial' } : undefined;
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(raw.trim().replace(',', '.'))) return;
  const n = Number(raw.replace(',', '.'));
  if (method === 'houses')
    return n >= 1 && n <= 100
      ? { kind: 'estimate', method, axis, houseWidths: n, uncertainty: 25 }
      : undefined;
  const factor = method === 'paces' ? 0.75 : method === 'cars' ? 4.5 : units === 'ft' ? 0.3048 : 1;
  const metres = n * factor;
  if (metres < 10 || metres > 200) return;
  return {
    kind: method === 'exact' ? 'exact' : 'estimate',
    method,
    axis,
    metres,
    uncertainty: method === 'exact' ? 5 : method === 'paces' ? 15 : 25,
  };
}
export function sizeHint(size: YardSize) {
  if (!size.axis) return '';
  const distance = size.houseWidths
    ? `${size.houseWidths} times the house width`
    : `${Number(size.metres!.toFixed(4))} m`;
  return `Lot ${size.axis} ${distance} (${size.method}, ±${size.uncertainty}%)`;
}
export function sizeBanner(size?: YardSize) {
  const prefix = 'Sizes estimated from photos';
  if (!size) return prefix;
  if (size.kind === 'skip') return 'Photo estimates may be off by half or more';
  if (size.kind === 'aerial') return `${prefix} and your site plan`;
  const source =
    size.method === 'paces' ? 'paced' : size.kind === 'exact' ? 'measured' : 'approximate';
  return `${prefix} and your ${source} ${size.axis}`;
}
