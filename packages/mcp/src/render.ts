import { createCanvas, Path2D } from '@napi-rs/canvas';
import { drawPlan, type picture } from '../../../apps/web/src/agent/images';

// The browser's agent renderer uses Canvas 2D, including SVG paths for winter marks.
if (!globalThis.Path2D) Object.assign(globalThis, { Path2D });
export const render: typeof picture = (plan, ctx, view) => {
  const canvas = Object.assign(createCanvas(1, 1), { dataset: {} });
  const info = drawPlan(plan, ctx, view, canvas as unknown as HTMLCanvasElement);
  return {
    ...info,
    image: {
      type: 'image',
      mimeType: 'image/png',
      width: canvas.width,
      height: canvas.height,
      data: canvas.toBuffer('image/png').toString('base64'),
    },
  };
};
