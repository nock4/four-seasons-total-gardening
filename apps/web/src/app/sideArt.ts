import { months } from '@fstg/engine';
import { fitProfile, type Profile, type Silhouette } from '../core/profile';
import { fmtLen, type UnitSystem } from '../core/units';
import { darker } from '../core/key';

type Brush = CanvasRenderingContext2D;
const ink = '#3a3530',
  paper = '#f8f3e7';
export const scenes = ['No backdrop', 'Southern oak opening', 'Northern hardwood edge'];
function shape(c: Brush, d: string, colour: string) {
  c.fillStyle = colour;
  c.fill(new Path2D(d));
}
const crown =
  'M-50 -36Q-51 -52 -41 -54Q-47 -70 -28 -74Q-28 -91 -10 -88Q-2 -100 17 -90Q34 -91 34 -74Q50 -73 46 -56Q56 -42 39 -34L20 -30L4 -34L-22 -29Z';
function woods(c: Brush, w: number, h: number, scene: number, shift: number) {
  const n = scene === 1 ? 4 : 14;
  c.save();
  c.globalAlpha = 0.16;
  for (let i = -2; i < n + 2; i++) {
    c.save();
    c.translate((w * (i + 0.4 + shift / 100 + Math.sin(i * 17) * 0.13)) / n, 0);
    c.scale(
      (scene === 1 ? 0.0026 : 0.00125) * w * (1 + 0.14 * Math.sin(i * 5)),
      h * (0.0078 + 0.0017 * Math.sin(i * 2)),
    );
    shape(c, crown, i % 2 ? '#788e72' : '#607d77');
    shape(c, 'M-4 0L-1 -34L-30 -60L0 -40L12 -77L5 -39L35 -54L3 -32L5 0Z', '#514a3d');
    c.restore();
  }
  c.restore();
}
function sprig(c: Brush, item: Silhouette, w: number, h: number, seed: number) {
  const { state, species: s } = item;
  c.save();
  if (!h) {
    if (item.height === null) c.fillText('?', 0, -5);
    c.restore();
    return;
  }
  if (state === 'block') {
    c.fillStyle = item.kind === 'house' ? '#b9c8d3' : '#beaa90';
    c.fillRect(-w / 2, -h, w, h);
    c.strokeRect(-w / 2, -h, w, h);
    c.restore();
    return;
  }
  if (state === 'unknown') {
    c.setLineDash([1, 3]);
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.strokeStyle = '#655948';
    c.beginPath();
    c.ellipse(0, -h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    return;
  }
  const leaf = s?.render.summerColour ?? '#87976d';
  const winter = s?.appearance.winterColour ?? '#927458';
  if (state === 'collapsed') {
    c.fillStyle = winter;
    c.fillRect(-w / 2, -2, w, 2);
    c.restore();
    return;
  }
  const woody = s?.form.kind === 'tree' || s?.form.kind === 'shrub';
  if (woody) {
    c.save();
    c.scale(w / 100, h / 100);
    if (state === 'green' || state === 'bloom') {
      c.save();
      c.scale(1, 1.06);
      shape(c, crown, leaf);
      c.restore();
      if (s?.form.kind === 'shrub') shape(c, 'M-45 -42 Q-55 -15 -33 -4L34 -4Q54 -14 42 -50Z', leaf);
    }
    shape(
      c,
      'M-4 0L-1 -37L-36 -60L-50 -78L-34 -63L-29 -84L-31 -60L-2 -43L-6 -74L-22 -90L-4 -77L1 -100L0 -73L3 -52L31 -80L37 -97L34 -77L50 -82L31 -76L4 -45L3 -28L5 0Z',
      '#65523f',
    );
    c.restore();
    if (state !== 'bloom') {
      c.restore();
      return;
    }
  }
  const growing = state === 'bloom' || state === 'green';
  for (let j = -3; j <= 3; j++) {
    const x = (w * j) / 7,
      y = -h * (j === 0 ? 1 : 0.87 - 0.03 * Math.abs(j) + 0.1 * Math.sin(j * 7 + seed));
    c.strokeStyle = growing ? darker(leaf, 0.25) : darker(winter, 0.32);
    c.lineWidth = Math.min(2, Math.max(0.7, w / 36));
    if (!woody) {
      c.beginPath();
      c.moveTo(x * 0.22, 0);
      c.quadraticCurveTo(x * 1.1, y * 0.5, x, y);
      c.stroke();
      if (growing) {
        c.save();
        c.scale(w / 100, h / 100);
        const tip = j * 16;
        c.fillStyle = j % 2 ? leaf : darker(leaf, 0.19);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(tip * 0.6 - 10, -18, tip, -58 + 12 * Math.sin(seed + j));
        c.quadraticCurveTo(tip * 0.75 + 8, -12, 0, 0);
        c.fill();
        c.restore();
      }
    }
    if (state === 'bloom' || state === 'seedheads') {
      const r = Math.min(w * 0.105, h * 0.087);
      c.fillStyle = state === 'bloom' ? s!.bloom.colour : winter;
      c.lineWidth = 0.6;
      c.strokeStyle = ink;
      c.beginPath();
      c.ellipse(x, y + r, r, r * 0.8, j * 0.1, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}
export function drawSide(
  canvas: HTMLCanvasElement,
  p: Profile,
  u: UnitSystem,
  scene: number,
  shift: number,
  gap: number,
) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  canvas.width = w * 3;
  canvas.height = h * 3;
  const c = canvas.getContext('2d')!;
  c.scale(3, 3);
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  const ground = h - 59;
  const { scale, x, person } = fitProfile(p, w - 36, ground - 49);
  c.translate(18, ground);
  c.font = '14px "Schibsted Grotesk", sans-serif';
  c.textAlign = 'center';
  c.strokeStyle = ink;
  if (scene) woods(c, w - 36, ground - 36, scene, shift);
  const active = p.gaps[gap];
  if (active) {
    c.fillStyle = '#e6c25477';
    c.fillRect(x(active.left), -ground + 38, (active.right - active.left) * scale, ground - 38);
  }
  c.save();
  c.translate(person, 0);
  c.scale(scale / 100, scale / 100);
  shape(
    c,
    'M-13 0L-15 -77L-19 -125L-9 -141L-6 -145Q-23 -170 1 -170Q22 -170 8 -145L18 -136L24 -87L18 -82L11 -119L14 -75L9 -8L19 0L1 0L-2 -67L-6 0Z',
    ink,
  );
  c.restore();
  for (const [seed, item] of [...p.items]
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0))
    .entries()) {
    const width = (item.right - item.left) * scale;
    const count =
      item.kind === 'patch' && item.spread
        ? Math.max(1, Math.min(150, Math.ceil(width / (item.spread * scale))))
        : 1;
    const size =
      item.kind === 'patch' && item.spread ? Math.min(width, item.spread * scale) : width;
    for (let i = 0; i < count; i++) {
      c.save();
      c.translate(x(item.left) + size / 2 + ((width - size) * i) / Math.max(count - 1, 1), 0);
      sprig(c, item, size, (item.height ?? 0) * scale, seed + i);
      c.restore();
    }
  }
  c.fillStyle = ink;
  c.fillRect(0, 0, w - 36, 1.5);
  for (const [i, g] of p.gaps.entries()) {
    c.fillStyle = i === gap ? '#9f6713' : '#d1a93a';
    c.fillRect(x(g.left), 2, (g.right - g.left) * scale, 4);
  }
  c.fillStyle = ink;
  for (const [at, label] of [
    [0, 'A'],
    [p.length, 'B'],
  ] as const)
    c.fillText(label, x(at), 22);
  const unit = u === 'ft' ? 0.3048 : 1;
  const bar =
    ([1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5].find((v) => v * unit * scale < w * 0.2) ??
      0.25) * unit;
  c.textAlign = 'left';
  c.fillRect(0, 40, bar * scale, 2);
  for (const t of [0, bar * scale]) c.fillRect(t, 36, 1, 9);
  c.fillText(fmtLen(bar, u), bar * scale + 8, 46);
  c.textAlign = 'right';
  c.fillText(`Person ${fmtLen(1.7, u)}`, w - 36, 46);
  c.textAlign = 'left';
  c.fillText(`${months[p.month - 1]} · ${fmtLen(p.length, u)}`, 0, 25 - ground);
  if (p.items.some((i) => i.state === 'unknown')) {
    c.font = '12px sans-serif';
    c.fillText('Dotted: no seasonal record', 0, 42 - ground);
  }
  if (scene) {
    c.textAlign = 'right';
    c.font = '12px sans-serif';
    c.fillText(`${scenes[scene]} · illustration`, w - 36, 25 - ground, w - 158);
  }
  return { x: (d: number) => 18 + x(d), scale };
}
