import type { Vec2 } from '@fstg/schemas';
import { calibrate } from './aerial';

export function plotScale(a: Vec2, b: Vec2, metres: number) {
  if (!Number.isFinite(metres) || Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return null;
  return calibrate({ mPerPx: 1, offset: [0, 0] }, a, b, metres)?.mPerPx || null;
}

// Inverse warp: map each output pixel (unit square) back to the photograph.
// Reject crossed or collapsed corners before dividing by the projective denominator.
export function homography(points: Vec2[]) {
  const [a, b, c, d] = points;
  if (!a || !b || !c || !d) return null;
  for (let i = 0; i < 4; i++) {
    const p = points[i]!,
      q = points[(i + 1) % 4]!,
      r = points[(i + 2) % 4]!;
    if ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) <= 0) return null;
  }
  const x = b[0] - c[0],
    y = b[1] - c[1],
    s = d[0] - c[0],
    t = d[1] - c[1];
  const dx = a[0] - b[0] + c[0] - d[0],
    dy = a[1] - b[1] + c[1] - d[1];
  const det = x * t - s * y,
    g = (dx * t - s * dy) / det,
    h = (x * dy - dx * y) / det;
  return (u: number, v: number): Vec2 => {
    const k = 1 + g * u + h * v;
    return [
      (a[0] * (1 - u - v) + b[0] * (1 + g) * u + d[0] * (1 + h) * v) / k,
      (a[1] * (1 - u - v) + b[1] * (1 + g) * u + d[1] * (1 + h) * v) / k,
    ];
  };
}

export function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}
export function flatten(src: HTMLCanvasElement, points: Vec2[]) {
  const map = homography(points);
  if (!map) return null;
  const edge = points.map(([x, y], i) => {
    const q = points[(i + 1) % 4]!;
    return Math.hypot(x - q[0], y - q[1]);
  });
  // Approximate paper aspect from opposite sides. Calibrate after correcting.
  const out = sheet((edge[0]! + edge[2]!) / 2, (edge[1]! + edge[3]!) / 2);
  const ctx = out.getContext('2d')!,
    img = ctx.createImageData(out.width, out.height);
  const { width: w, height: h } = src,
    data = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  let i = 0;
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const [u, v] = map((x + 0.5) / out.width, (y + 0.5) / out.height);
      const j =
        4 *
        (Math.min(h - 1, Math.max(0, Math.floor(v))) * w +
          Math.min(w - 1, Math.max(0, Math.floor(u))));
      for (let c = 0; c < 4; c++) img.data[i++] = data[j + c]!;
    }
  ctx.putImageData(img, 0, 0);
  return out;
}

export function level(src: HTMLCanvasElement, a: Vec2, b: Vec2) {
  const angle = -Math.atan((b[1] - a[1]) / (b[0] - a[0]));
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle));
  const out = sheet(src.width * c + src.height * s, src.width * s + src.height * c);
  const ctx = out.getContext('2d')!;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(angle);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

export async function readPlot(file: File, page = 1) {
  const max = 2048;
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc = (
      await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    ).default;
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
      useWasm: false,
      maxImageSize: 32_000_000,
    });
    try {
      const doc = await task.promise;
      const p = await doc.getPage(page);
      const { width, height } = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({ scale: max / Math.max(width, height) });
      const canvas = sheet(viewport.width, viewport.height);
      await p.render({ canvas, viewport }).promise;
      return { canvas, pages: doc.numPages };
    } finally {
      await task.destroy();
    }
  }
  if (
    !/^image\/(png|jpeg|webp|gif|heic|heif)$/i.test(file.type) &&
    !(file.type === '' && /\.(png|jpe?g|webp|heic|heif)$/i.test(file.name))
  )
    throw Error('Unsupported picture');
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = sheet(img.naturalWidth * scale, img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, pages: 1 };
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
