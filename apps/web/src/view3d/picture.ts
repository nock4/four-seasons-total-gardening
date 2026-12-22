import * as T from 'three';

// Re-encode only pixels and retain no ancillary chunks, including browser metadata.
async function png(canvas: HTMLCanvasElement) {
  const image = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG unavailable'))), 'image/png'),
  );
  const data = new DataView(await image.arrayBuffer());
  const chunks = [image.slice(0, 8)];
  for (let i = 8; i < data.byteLength;) {
    const end = i + 12 + data.getUint32(i);
    const kind = String.fromCharCode(...new Uint8Array(data.buffer, i + 4, 4));
    if (['IHDR', 'IDAT', 'IEND'].includes(kind)) chunks.push(image.slice(i, end));
    i = end;
  }
  return new Blob(chunks, { type: 'image/png' });
}

/** Render a new still, not a copy of the editor canvas. Borrow only approved
 * procedural roots synchronously; never reparent them or clone their caches. */
export function picture(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  roots: T.Object3D[],
  fog: T.FogExp2,
) {
  const scene = new T.Scene();
  scene.fog = fog;
  scene.children = roots;
  const h = Math.max(1, Math.round(Math.min(1080, 1920 / camera.aspect)));
  const w = Math.max(1, Math.min(1920, Math.round(h * camera.aspect)));
  const target = new T.WebGLRenderTarget(w, h, { colorSpace: T.SRGBColorSpace });
  const previous = renderer.getRenderTarget();
  const pixels = new Uint8Array(w * h * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const frame = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    frame.data.set(pixels.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
  ctx.putImageData(frame, 0, 0);
  return png(canvas);
}
