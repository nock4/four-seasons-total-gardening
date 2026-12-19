import { formPaths } from './forms';
import type { Species, Vec2 } from '@fstg/schemas';
import { direction, halfAngle, winterState, type Cone } from './winter';

type Pen = CanvasRenderingContext2D;
export function drawCone(g: Pen, v: Cone, r: number, k: number) {
  g.save();
  g.translate(...v.at);
  g.rotate(direction(v));
  // The caller clips the entire drawing to the lot. Cut the lit sector out of the wash.
  g.beginPath();
  g.rect(-r, -r, 2 * r, 2 * r);
  g.moveTo(0, 0);
  g.arc(0, 0, r, -halfAngle, halfAngle);
  g.closePath();
  g.fillStyle = '#c3d1dbe0';
  g.fill('evenodd');
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, r, -halfAngle, halfAngle);
  g.closePath();
  g.fillStyle = '#ffcb5345';
  g.fill();
  g.lineWidth = 5 / k;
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
    tag = s?.form.shape?.tags[0];
  g.save();
  g.translate(...at);
  g.scale(r / 12, r / 12);
  g.translate(-12, -12);
  g.lineJoin = g.lineCap = 'round';
  g.fillStyle = g.strokeStyle = '#29363c';
  if (state === 'collapsed') {
    g.lineWidth = 3;
    g.strokeStyle = '#82929a';
    g.stroke(new Path2D('M4 12H20'));
  } else if (state === 'unknown') {
    g.lineWidth = 3;
    g.strokeStyle = '#546675';
    g.setLineDash([0.1, 5]);
    g.beginPath();
    g.arc(12, 12, 8, 0, 2 * Math.PI);
    g.stroke();
  } else if (state === 'bare') {
    g.lineWidth = 1.8;
    g.stroke(new Path2D('M12 22V3M12 16L4 9V6M12 13L19 7V3M12 10L8 5M17 9L22 8M8 13L2 12'));
  } else if (tag) {
    const mark = new Path2D(formPaths[tag]);
    g.lineWidth = 1.6;
    g.fill(mark, 'evenodd');
    g.stroke(mark);
  } else {
    g.beginPath();
    g.arc(12, 12, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
