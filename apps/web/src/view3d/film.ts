import type { Season } from '@fstg/render3d';
const fps = 24;
const seasons: Season[] = ['spring', 'summer', 'fall', 'winter'];
export function videoType() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return;
  return ['video/mp4;codecs=avc1.420028', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(
    (t) => MediaRecorder.isTypeSupported(t),
  );
}
type Progress = (percent: number) => void;
// Stage compressed frames, not raw pixels. Seasonal rebuilds and slow GPUs must
// never block the recorder clock. Dissolve matching poses over one second.
export async function film(
  canvas: HTMLCanvasElement,
  prepare: (season: Season) => Promise<void>,
  draw: (t: number) => void,
  signal: AbortSignal,
  progress: Progress,
  seconds = 24,
) {
  const mimeType = videoType();
  if (!mimeType) throw new Error('Video recording unavailable');
  const output = document.createElement('canvas');
  output.width = canvas.width;
  output.height = canvas.height;
  const ctx = output.getContext('2d', { alpha: false })!;
  const frames: Blob[] = [];
  const count = seconds * fps,
    span = count / 4,
    fade = Math.min(span / 2, fps);
  for (const [index, season] of seasons.entries()) {
    signal.throwIfAborted();
    await prepare(season);
    const start = Math.max(0, index * span - Math.floor(fade / 2)),
      end = (index + 1) * span;
    for (let i = start; i < Math.min(count, end + Math.ceil(fade / 2)); i++) {
      signal.throwIfAborted();
      const previous = frames[i];
      if (previous) {
        const bitmap = await createImageBitmap(previous);
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        ctx.globalAlpha = (i - start + 1) / (fade + 1);
      }
      draw(i / (count - 1));
      ctx.drawImage(canvas, 0, 0);
      ctx.globalAlpha = 1;
      frames[i] = await new Promise<Blob>((resolve, reject) =>
        output.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Frame unavailable'))),
          'image/jpeg',
          0.92,
        ),
      );
      progress(Math.floor((75 * Math.min(end, i + 1)) / count));
    }
  }
  signal.throwIfAborted();
  const stream = output.captureStream(
    typeof CanvasCaptureMediaStreamTrack !== 'undefined' &&
      typeof CanvasCaptureMediaStreamTrack.prototype.requestFrame === 'function'
      ? 0
      : fps,
  );
  try {
    const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    let failed = false;
    recorder.onerror = () => {
      failed = true;
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    // Paint the first frame before starting: captureStream may sample immediately.
    let start = 0;
    for (const [i, frame] of frames.entries()) {
      signal.throwIfAborted();
      const bitmap = await createImageBitmap(frame);
      if (i) await delay(start + (i * 1000) / fps - performance.now());
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      if (!i) {
        recorder.start();
        start = performance.now();
      }
      if (failed || recorder.state === 'inactive') throw new Error('Encoder stopped');
      track.requestFrame?.();
      progress(75 + Math.floor((25 * i) / count));
    }
    await delay(1000 / fps);
    recorder.stop();
    await stopped;
    if (failed || !chunks.length) throw new Error('No video');
    const { pace } = await import('./pace');
    return pace(new Blob(chunks, { type: mimeType.split(';')[0] }), count, fps);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}
function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}
