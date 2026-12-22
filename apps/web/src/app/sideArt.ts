import { months } from '@fstg/engine';
import { fitProfile, type Profile, type Silhouette } from '../core/profile';
import { fmtLen, type UnitSystem } from '../core/units';
import { grain, herb } from './sidePaper';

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
const limbs =
  'M-4 0L-1 -37L-36 -60L-50 -78L-34 -63L-29 -84L-31 -60L-2 -43L-6 -74L-22 -90L-4 -77L1 -100L0 -73L3 -52L31 -80L37 -97L34 -77L50 -82L31 -76L4 -45L3 -28L5 0Z';
function woods(c: Brush, w: number, h: number, scene: number, shift: number, month: number) {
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
    c.transform(i % 2 ? -1 : 1, 0, Math.sin(i * 3.7) * 0.13, 1, 0, 0);
    if (month > 3 && month < 11) shape(c, crown, i % 2 ? '#788e72' : '#607d77');
    shape(c, limbs, '#514a3d');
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
    shape(c, limbs, '#65523f');
    if (state === 'bloom')
      for (let i = -3; i <= 3; i++) {
        c.fillStyle = s.bloom.colour;
        c.beginPath();
        c.arc(i * 11, -63 + 15 * Math.sin(i + seed), 5, 0, 2 * Math.PI);
        c.fill();
      }
    c.restore();
  } else herb(c, item, w, h, seed);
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
  c.save();
  c.shadowColor = '#402a1933';
  c.shadowOffsetX = 4;
  c.shadowOffsetY = 5;
  c.shadowBlur = 6;
  if (scene) woods(c, w - 36, ground - 36, scene, shift, p.month);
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
  c.restore();
  c.fillStyle = '#765640';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(w - 36, 0);
  for (let i = w - 36; i >= 0; i -= 6) c.lineTo(i, 11 + Math.sin(i * 17) + Math.cos(i * 0.15));
  c.lineTo(0, 11);
  c.fill();
  c.save();
  c.translate(-18, -ground);
  grain(c, w, h);
  c.restore();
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
