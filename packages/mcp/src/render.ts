import { createCanvas, Path2D } from '@napi-rs/canvas';
import { drawPlan, type picture } from '../../../apps/web/src/agent/images';
import { catalog } from '../../../apps/web/src/agent/review';

// The browser's agent renderer uses Canvas 2D, including SVG paths for winter marks.
if (!globalThis.Path2D) Object.assign(globalThis, { Path2D });
export const render: typeof picture = (plan, ctx, view) => {
  const map = Object.assign(createCanvas(1, 1), { dataset: {} });
  const info = drawPlan(plan, ctx, view, map as unknown as HTMLCanvasElement);
  const { beds, rect, legend } = info.summary;
  const rows = [
    ...beds.map((n) => ({
      text: `${String(n).padStart(2, '0')}  ${plan.project.planting.beds[n - 1]?.label || `Bed ${n}`}`,
      colour: '',
    })),
    ...legend.slice(0, 10).map((row) => {
      const { plant, colour } = row as { plant: string; colour: string };
      return { text: catalog.get(plant)?.common ?? 'Unknown plant', colour };
    }),
  ];
  const canvas = createCanvas(
    Math.max(600, map.width),
    map.height + 82 + 34 * Math.ceil(Math.min(40, rows.length) / 2),
  );
  const g = canvas.getContext('2d');
  g.fillStyle = '#f8f3e7';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(map, 0, 0);
  const k = 1200 / Math.max(rect.w, rect.h);
  const m = 10 ** Math.floor(Math.log10(230 / k));
  g.fillStyle = '#3a3530';
  g.font = 'bold 22px sans-serif';
  g.fillRect(20, map.height + 24, k * m, 5);
  g.fillText(`${Number(m.toPrecision(2))} m`, 34 + k * m, map.height + 34);
  rows.slice(0, 40).forEach(({ text, colour }, i) => {
    const x = 20 + ((i % 2) * canvas.width) / 2,
      y = map.height + 76 + 34 * Math.floor(i / 2);
    if (colour) {
      g.fillStyle = colour;
      g.fillRect(x, y - 18, 20, 20);
    }
    g.fillStyle = '#3a3530';
    g.font = colour ? '20px sans-serif' : 'bold 20px sans-serif';
    g.fillText(text, x + (colour ? 30 : 0), y, canvas.width / 2 - 65);
  });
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
