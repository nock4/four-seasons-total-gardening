import type { Species, Vec2 } from '@fstg/schemas';
import { direction, halfAngle, winterState, type Cone } from './winter';

type Pen = CanvasRenderingContext2D;
export function drawCone(g: Pen, v: Cone, r: number, k: number) {
  g.save();
  g.translate(...v.at);
  g.rotate(direction(v));
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, r, -halfAngle, halfAngle);
  g.closePath();
  g.fillStyle = '#eab44044';
  g.fill();
  g.lineWidth = 3 / k;
  g.strokeStyle = '#98641a';
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 12 / k, 0, 2 * Math.PI);
  g.fillStyle = '#a64b30';
  g.fill();
  g.restore();
}
// Local pen coordinates run from -10 to 10. Negative space splits the winter foliage.
export function winterMark(g: Pen, s: Species | undefined, at: Vec2, r: number) {
  const state = winterState(s),
    kind = s?.form.kind;
  if (state === 'unknown') return;
  g.save();
  g.translate(...at);
  g.scale(r / 10, r / 10);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = g.fillStyle = '#29363c';
  const line = (d: string, width = 1) => {
    g.lineWidth = width;
    g.stroke(new Path2D(d));
  };
  if (state === 'collapsed') {
    g.strokeStyle = '#b5bdc1';
    line('M-9 3 Q-4 0 1 5 L8 1 M-6 6 Q-2 4 6 6');
  } else if (state === 'bare') {
    const tree = kind === 'tree';
    if (tree) line('M0 9 Q-2 1 1 -6', 2);
    for (let i = -3; i <= 3; i++) {
      g.save();
      g.translate(0, tree ? 1 : 8);
      g.rotate(i * 0.39);
      g.scale(1, tree ? 1 : 1.55);
      line('M0 0 Q-1 -4 1 -8 M0 -4 L-3 -7 M0 -3 L3 -5', 0.83);
      line('M-2 -6 L-2 -8 M2 -4 L4 -4 M0 -6 L2 -7', 0.48);
      g.restore();
    }
  } else if (state === 'foliage') {
    g.fill(
      new Path2D(
        kind === 'tree'
          ? 'M0 -11 L5 -3 L3 -3 L8 2 L5 2 L10 8 L-9 8 L-5 2 L-8 3 L-3 -4 L-5 -3Z'
          : 'M-10 6 Q-11 -2 -7 -1 Q-4 -10 0 -6 Q6 -9 7 -1 Q11 0 9 6 Q0 9 -10 6',
      ),
    );
    g.strokeStyle = '#edf2ef';
    line('M-6 4 l4 -2 M-4 0 l3 -2 M2 0 l3 2 M1 4 l4 2', 0.68);
  } else {
    if (kind === 'grass' || kind === 'sedge')
      for (let i = -4; i <= 4; i++)
        line(`M0 8 Q${i} ${-9 + Math.abs(i) * 2} ${i * 2.4} ${-5 + Math.abs(i) * 2}`, 1.12);
    for (const [x, y] of [
      [-6, -5],
      [1, -9],
      [6, -3],
    ] as const) {
      line(`M${x * 0.36} 8 Q0 1 ${x} ${y}`);
      if (state === 'seedheads') {
        g.beginPath();
        g.ellipse(x, y, 1.25, 2.3, x * 0.1, 0, Math.PI * 2);
        g.fill();
      } else line(`M${x * 0.51} 0 l${x < 0 ? -3 : 3} -3`, 0.74);
    }
  }
  g.restore();
}
