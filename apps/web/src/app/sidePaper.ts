import type { Silhouette } from '../core/profile';
import { darker } from '../core/key';

type Brush = CanvasRenderingContext2D;
let tile: HTMLCanvasElement | undefined;
// Fixed flecks stay put as the month or framing changes.
export function grain(c: Brush, w: number, h: number) {
  if (!tile) {
    tile = document.createElement('canvas');
    tile.width = tile.height = 160;
    const g = tile.getContext('2d')!;
    let seed = 73;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    for (let i = 0; i < 6800; i++) {
      g.fillStyle = i % 2 ? '#fffdf426' : '#5a382312';
      g.fillRect(random() * 160, random() * 160, random() * 2 + 0.3, 0.8);
    }
  }
  c.save();
  c.fillStyle = c.createPattern(tile, 'repeat')!;
  c.fillRect(0, 0, w, h);
  c.restore();
}

// Normalised paper cuts, with the centre stalk reaching the recorded height.
const heads = {
  spire: 'M-3 0L-5 -6L-3 -8L-4 -13L-1 -26L2 -22L3 -15L5 -13L4 -9L6 -7L4 -1Z',
  plume: 'M0 0L-8 -12L-4 -10L-7 -19L-2 -15L0 -25L2 -16L6 -19L5 -11L9 -14L5 -5Z',
  umbel: 'M0 0L-16 -7L-14 -11L-8 -11L-6 -13L3 -12L8 -13L10 -10L15 -11L17 -7Z',
  daisy: 'M0 -3L-10 0L-7 -5L-15 -4L-10 -9L-3 -9L1 -13L4 -10L12 -9L15 -5L6 -6L9 -1Z',
  button: 'M0 0L-8 -2L-10 -8L-7 -14L-1 -16L6 -15L10 -10L9 -5L5 -1Z',
  pod: 'M0 0Q-13 -5 -5 -22Q6 -11 0 0Z',
};
export function herb(c: Brush, item: Silhouette, w: number, h: number, seed: number) {
  const { species: s, state } = item;
  if (!s) return;
  const tags = s.form.shape?.tags ?? [];
  const grass = s.form.kind === 'grass' || tags.includes('tuft');
  const live = state === 'green' || state === 'bloom';
  const colour = live ? s.render.summerColour : (s.appearance.winterColour ?? '#927458');
  const shade = darker(colour, 0.24);
  const pods = (state === 'stems' || state === 'seedheads') && s.id.endsWith('-milkweed');
  const form = pods
    ? 'pod'
    : grass
      ? 'plume'
      : tags.includes('spire')
        ? 'spire'
        : tags.includes('umbel')
          ? 'umbel'
          : tags.includes('daisy')
            ? 'daisy'
            : tags.includes('plume')
              ? 'plume'
              : 'button';
  const head = state === 'bloom' || state === 'seedheads' || pods;
  const depth = { spire: 26, plume: 25, umbel: 13, daisy: 13, button: 16, pod: 22 }[form];
  c.scale(w / 100, h / 100);
  if (grass) {
    for (let j = -8; j <= 8; j++) {
      const tip = j * 6,
        bend = tip * 1.1,
        rise = 86 - 4 * Math.abs(j) + 9 * Math.sin(j * 4 + seed);
      c.fillStyle = j % 3 ? colour : shade;
      c.beginPath();
      c.moveTo(j, 0);
      c.quadraticCurveTo(tip * 0.4 - 6, -rise, bend, -rise * 0.72);
      c.quadraticCurveTo(tip * 0.54 + 4, -rise * 0.84, j + 9, 0);
      c.fill();
    }
  }
  for (let j = -2; j <= 2; j++) {
    const x = j * 16,
      y = (head ? depth : 0) - (j === 0 ? 100 : 85 - 5 * Math.abs(j) + 7 * Math.sin(j * 3 + seed));
    c.strokeStyle = shade;
    c.lineWidth = Math.min(8, Math.max(3.5, 140 / w));
    c.beginPath();
    c.moveTo(x * 0.18, 0);
    c.quadraticCurveTo(x * 1.08, y * 0.53, x, y);
    c.stroke();
    if (live && !grass) {
      for (let n = 1; n <= 4; n++) {
        c.save();
        c.translate(x * (0.18 + 0.27 * n), y * n * 0.19);
        c.scale((j + n) % 2 ? -1 : 1, 1);
        c.fillStyle = n % 2 ? shade : colour;
        c.fill(new Path2D('M0 0Q4 -15 20 -13L16 -5L9 1Z'));
        c.restore();
      }
    }
    if (head) {
      c.save();
      c.translate(x, y);
      c.fillStyle = state === 'bloom' ? s.bloom.colour : colour;
      const path = new Path2D(heads[form]);
      c.fill(path);
      c.lineWidth = 1;
      c.strokeStyle = '#47392999';
      c.stroke(path);
      c.restore();
    }
  }
}
