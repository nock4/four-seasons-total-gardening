import type { Vec2 } from '@fstg/schemas';
import { useEffect, useRef, useState } from 'preact/hooks';
import { flatten, level, plotScale, readPlot, sheet } from '../core/plot';
import { FT } from '../core/firstrun';
import { imageKeyFor, makeBackdrop } from '../core/aerial';
import { saveBackdropImage } from '../core/storage';
import './plot.css';

export interface Plot {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  mPerPx: number;
}
export async function storePlot({ blob, ...size }: Plot, projectId: string, centre: Vec2) {
  const key = imageKeyFor(projectId);
  await saveBackdropImage({ key, projectId, blob });
  return {
    ...makeBackdrop({ ...size, kind: 'photo', imageKey: key, centre }),
    locked: true,
    opacity: 0.9,
  };
}

type Mode = 'scale' | 'crop' | 'paper';
export function PlotPicker({
  lotWidth,
  apply,
  alternative,
  disabled,
}: {
  lotWidth?: number;
  apply: (p: Plot) => Promise<void> | void;
  alternative?: boolean;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <button
        class="link plot-open"
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {alternative ? 'Use a plot plan instead' : 'Upload a plot plan or drawing'}
      </button>
      <input
        type="file"
        hidden
        data-testid="aerial-file"
        accept="image/*,application/pdf,.pdf,.heic,.heif"
        ref={input}
        onChange={(e) => {
          setFile(e.currentTarget.files?.[0] ?? null);
          e.currentTarget.value = '';
        }}
      />
      {file && <Editor lotWidth={lotWidth} file={file} close={() => setFile(null)} apply={apply} />}
    </>
  );
}
function Editor({
  file,
  lotWidth,
  close,
  apply,
}: {
  lotWidth: number | undefined;
  file: File;
  close: () => void;
  apply: (p: Plot) => Promise<void> | void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1),
    [pages, setPages] = useState(1);
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<Mode>('scale');
  const [points, setPoints] = useState<Vec2[]>([]);
  const drag = useRef<number | null>(null);
  const lens = useRef<HTMLCanvasElement>(null);
  const touch = matchMedia('(pointer: coarse), (max-width: 600px)').matches;
  const magnify = ([x, y]: Vec2) => {
    const el = lens.current;
    if (!touch || !el || !source || !preview.current) return;
    el.style.display = 'block';
    el.style.left = x > source.width / 2 ? '6px' : 'calc(100% - 102px)';
    el.style.top = y > source.height / 2 ? '6px' : 'max(6px, 100% - 102px)';
    const span = (32 * source.width) / preview.current.clientWidth;
    const g = el.getContext('2d')!;
    g.clearRect(0, 0, 192, 192);
    g.drawImage(source, x - span / 2, y - span / 2, span, span, 0, 0, 192, 192);
    g.beginPath();
    g.moveTo(65, 96);
    g.lineTo(127, 96);
    g.moveTo(96, 65);
    g.lineTo(96, 127);
    g.lineWidth = 7;
    g.strokeStyle = 'white';
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#923819';
    g.stroke();
  };
  const endDrag = () => {
    drag.current = null;
    if (lens.current) lens.current.style.display = 'none';
  };
  const [length, setLength] = useState(''),
    [unit, setUnit] = useState('ft');
  const [err, setErr] = useState(''),
    [busy, setBusy] = useState(false);
  const [straight, setStraight] = useState(false);
  const reset = (m: Mode) => {
    setPoints([]);
    setStraight(false);
    setErr('');
    setMode(m);
  };
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    setSource(null);
    reset('scale');
    setLength('');
    void readPlot(file, page)
      .then(({ canvas, pages }) => {
        if (active) {
          setSource(canvas);
          setPages(pages);
        }
      })
      .catch(() => {
        if (active) setErr('Can’t open this file. Try a PNG, JPG, WebP or unlocked PDF.');
      });
    return () => {
      active = false;
    };
  }, [file, page]);
  useEffect(() => {
    if (source) preview.current?.getContext('2d')?.drawImage(source, 0, 0);
  }, [source]);
  const w = source?.width ?? 1,
    h = source?.height ?? 1;
  const [a, b] = points;
  const m = a && b ? plotScale(a, b, Number(length) * (unit === 'ft' ? FT : 1)) : null;

  const valid = m && m * w >= 15 * FT && m * h >= 10 * FT && m * Math.max(w, h) <= 2000;
  const save = async () => {
    if (!valid || !source || !m || !a || !b) return;
    setBusy(true);
    try {
      const result = straight ? level(source, a, b) : source;
      const blob = await new Promise<Blob | null>((resolve) => result.toBlob(resolve));
      if (!blob) throw Error();
      await apply({ blob, mPerPx: m, widthPx: result.width, heightPx: result.height });
      close();
    } catch {
      setErr('Couldn’t save this drawing. Check the space on this device.');
      setBusy(false);
    }
  };
  const edit = () => {
    if (!source || !a || !b) return;
    if (mode === 'paper') {
      const out = flatten(source, points);
      if (!out) return setErr('Start at the top left and tap clockwise around the paper.');
      setSource(out);
    } else {
      const out = sheet(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      out.getContext('2d')!.drawImage(source, -Math.min(a[0], b[0]), -Math.min(a[1], b[1]));
      setSource(out);
    }
    reset('scale');
    setLength('');
  };
  const pos = (e: PointerEvent): Vec2 => {
    const r = preview.current!.getBoundingClientRect();
    return [
      Math.max(0, Math.min(w, (w * (e.clientX - r.left)) / r.width)),
      Math.max(0, Math.min(h, (h * (e.clientY - r.top)) / r.height)),
    ];
  };
  const count = mode === 'paper' ? 4 : 2;
  return (
    <dialog
      ref={dialog}
      class="plot-editor"
      aria-labelledby="plot-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div class="plot-row">
        <h2 id="plot-heading">
          {mode === 'scale'
            ? 'Set the scale'
            : mode === 'crop'
              ? 'Crop the drawing'
              : 'Fix perspective'}
        </h2>
        <button class="ghost" disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
      {pages > 1 && (
        <label>
          Page{' '}
          <select
            disabled={busy}
            aria-label="Page"
            value={page}
            onChange={(e) => setPage(Number(e.currentTarget.value))}
          >
            {Array.from({ length: pages }, (_, i) => (
              <option value={i + 1}>{i + 1}</option>
            ))}
          </select>{' '}
          of {pages}
        </label>
      )}
      {!source && !err && <p role="status">Opening on this device…</p>}
      {source && (
        <>
          <p>
            {mode === 'paper'
              ? 'Tap the four corners of the paper, clockwise from the top left.'
              : mode === 'crop'
                ? 'Drag across the area to keep, from one corner to the opposite corner.'
                : a && b && a[0] === 0 && b[0] === w
                  ? 'Check the length against your drawing. Drag the dots to the lot edges.'
                  : b
                    ? 'Drag the dots to adjust the line, then enter its real length.'
                    : 'Tap both ends of a line you know the length of, or drag from one end to the other.'}
          </p>
          <div
            class="plot-pad"
            style={{ width: `min(100%, ${(43 * w) / h}svh)` }}
            data-testid="plot-pad"
            onPointerDown={(e) => {
              if (!e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const point = pos(e),
                ratio = e.currentTarget.getBoundingClientRect().width / w;
              const hit = points.findIndex(
                ([x, y]) => Math.hypot(x - point[0], y - point[1]) * ratio < (touch ? 24 : 18),
              );
              magnify(points[hit] ?? point);
              if (hit >= 0) {
                drag.current = hit;
                return;
              }
              const prev = points.length === count ? [] : points;
              setPoints([...prev, point]);
              drag.current = prev.length === 0 && count === 2 ? 1 : prev.length;
              setErr('');
            }}
            onPointerMove={(e) => {
              const i = drag.current;
              if (i === null || !e.isPrimary) return;
              const p = pos(e);
              magnify(p);
              setPoints((old) => {
                if (
                  i === 1 &&
                  old.length === 1 &&
                  (Math.hypot(old[0]![0] - p[0], old[0]![1] - p[1]) *
                    preview.current!.clientWidth) /
                    w <
                    5
                )
                  return old;
                const next = old.slice();
                next[i] = p;
                return next;
              });
            }}
            onPointerUp={endDrag}
            onLostPointerCapture={endDrag}
          >
            <canvas width={w} height={h} ref={preview} />
            {touch && (
              <canvas
                class="plot-loupe"
                aria-hidden="true"
                width={192}
                height={192}
                ref={lens}
                style={{ display: 'none' }}
              />
            )}
            <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
              {mode === 'crop' && a && b ? (
                <rect
                  x={Math.min(a[0], b[0])}
                  y={Math.min(a[1], b[1])}
                  width={Math.abs(a[0] - b[0])}
                  height={Math.abs(a[1] - b[1])}
                />
              ) : (
                <polyline
                  points={(count === 4 && points.length === 4
                    ? [...points, points[0]]
                    : points
                  ).join(' ')}
                />
              )}
            </svg>
            {points.map(([x, y], i) => (
              <button
                aria-label={`Point ${i + 1}`}
                style={{ left: `${(100 * x) / w}%`, top: `${(100 * y) / h}%` }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 10 : 1;
                  if (!e.key.startsWith('Arrow')) return;
                  e.preventDefault();
                  const next = points.slice();
                  next[i] = [
                    Math.min(
                      w,
                      Math.max(
                        0,
                        x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
                      ),
                    ),
                    Math.min(
                      h,
                      Math.max(
                        0,
                        y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0),
                      ),
                    ),
                  ];
                  setPoints(next);
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {mode === 'scale' ? (
            <>
              <div class="plot-row plot-tools">
                {lotWidth && lotWidth > 0 ? (
                  <button
                    class="link"
                    onClick={() => {
                      reset('scale');
                      setLength(String(Number((lotWidth / (unit === 'ft' ? FT : 1)).toFixed(3))));
                      setPoints([
                        [0, h / 2],
                        [w, h / 2],
                      ]);
                    }}
                  >
                    Use lot width from this garden
                  </button>
                ) : null}
                <button class="link" onClick={() => reset('crop')}>
                  Crop
                </button>
                <button class="link" onClick={() => reset('paper')}>
                  Fix perspective
                </button>
              </div>
              <div class="plot-row">
                <label for="plot-length">Real length</label>
                <input
                  id="plot-length"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={length}
                  onInput={(e) => setLength(e.currentTarget.value)}
                />
                <select
                  aria-label="Unit"
                  value={unit}
                  onChange={(e) => setUnit(e.currentTarget.value)}
                >
                  <option>ft</option>
                  <option>m</option>
                </select>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={straight}
                  onChange={(e) => setStraight(e.currentTarget.checked)}
                />{' '}
                Rotate the drawing to level this line
              </label>
              {length && b && !valid && (
                <p role="alert">
                  Check the length and points. The drawing should cover at least 15 × 10 ft and at
                  most 2 km per side.
                </p>
              )}
              <button class="primary big" disabled={!valid || busy} onClick={() => void save()}>
                Set scale
              </button>
            </>
          ) : (
            <div class="plot-row">
              <button onClick={() => reset('scale')}>Back</button>
              <button
                class="primary"
                disabled={
                  points.length !== count ||
                  !a ||
                  !b ||
                  (mode === 'crop' && (Math.abs(a[0] - b[0]) < 4 || Math.abs(a[1] - b[1]) < 4))
                }
                onClick={edit}
              >
                {mode === 'crop' ? 'Apply crop' : 'Flatten paper'}
              </button>
            </div>
          )}
        </>
      )}
      {err && <p role="alert">{err}</p>}
    </dialog>
  );
}
