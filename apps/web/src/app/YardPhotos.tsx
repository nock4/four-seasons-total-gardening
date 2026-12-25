import { useState, useRef, useLayoutEffect } from 'preact/hooks';
import { bbox, executeAll } from '@fstg/engine';
import type { YardReply, Vec2 } from '@fstg/schemas';
import { loadByo } from './AskAI';
import { askWithKey, visionEnabled, yardBrief } from '../core/ai';
import { parseYard, yardCommands } from '../core/yard';
import { newProject } from '../core/projectFile';
import { Sheet } from './Welcome';
import { fitYard, prepareYard, nearestEdge } from '../core/yardFit';
import { layoutLabels } from '../core/labels';
import { SurveyMarks, markLabels } from './SurveyMarks';
import { BackdropLayer } from './Backdrop';
import { copyText } from './download';
import { ctx, getState, openProject, run, setState } from './store';
import './yard.css';

export function YardPhotos({ fresh = false, onClose }: { fresh?: boolean; onClose: () => void }) {
  const [base] = useState(() =>
    fresh ? newProject({ name: 'My garden' }) : getState().session!.project,
  );
  const [measurement, measure] = useState('');
  const [copied, copy] = useState(false);
  const [fixed, fix] = useState(false);
  const [text, paste] = useState('');
  const [error, fail] = useState('');
  const [draft, show] = useState<YardReply | null>(null);
  const [confirmed, confirm] = useState(false);
  const [units, setUnits] = useState(getState().units);
  const [revision, refit] = useState(0);
  const width = measurement.trim()
    ? Number(measurement.replace(',', '.')) * (units === 'ft' ? 0.3048 : 1)
    : undefined;
  const valid = width === undefined || (width >= 10 && width <= 200);
  const brief = yardBrief(width && valid ? `Lot width ${Number(width.toFixed(4))} m` : '');
  const site = base.site;
  function align(by: 'lot' | 'house' | 'turn') {
    if (!draft) return;
    try {
      const target =
        by === 'turn'
          ? draft.lot.polygon
          : by === 'house' && site.house
            ? site.house.footprint
            : site.lot;
      show(fitYard(draft, target, by === 'house', by === 'turn'));
      refit(revision + 1);
      fail('');
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function check(reply: string, apply = false) {
    try {
      if (!valid) throw Error('Enter a lot width between 10 and 200 metres.');
      const y = apply ? parseYard(reply) : prepareYard(reply, width);
      const cmds = yardCommands(y, confirmed);
      const result = executeAll(base, cmds, ctx);
      if (!result.ok) throw Error(result.error);
      if (!apply) {
        show(y);
        fail('');
        return;
      }
      if (fresh) openProject(base);
      else if (getState().session?.project !== base)
        throw Error('The plan changed. Reopen the sketch.');
      if (run(cmds, 'Apply yard sketch')) {
        onClose();
        setState({
          fitRev: getState().fitRev + 1,
          fitTo: 'lot',
          sheetOpen: false,
          selected: null,
          draft: [],
          tool: 'select',
        });
      }
    } catch (e) {
      fail((e as Error).message);
      fix(false);
    }
  }
  return (
    <Sheet
      id="yard"
      title={draft ? 'Check the sketch' : 'Start from photos of my yard'}
      onClose={onClose}
      wide
    >
      <div class="yard-flow">
        {!draft ? (
          <>
            <div>
              <strong>1. Take the photos</strong>
              <br />
              One from each yard corner, one from the back door and one showing a door, garage door
              or tape measure for scale.
            </div>
            <div>
              <label for="yard-width">Lot width (optional)</label>
              <div class="yard-width">
                <input
                  id="yard-width"
                  value={measurement}
                  inputMode="decimal"
                  maxLength={12}
                  placeholder={units === 'ft' ? 'e.g. 60' : 'e.g. 18'}
                  onInput={(e) => {
                    measure(e.currentTarget.value);
                    copy(false);
                  }}
                />
                <select
                  aria-label="Lot width units"
                  value={units}
                  onChange={(e) => {
                    setUnits(e.currentTarget.value === 'ft' ? 'ft' : 'm');
                    copy(false);
                  }}
                >
                  <option value="ft">ft</option>
                  <option value="m">m</option>
                </select>
              </div>
            </div>
            {!valid && (
              <div role="alert">
                {units === 'ft' ? 'Use 33 to 656 feet.' : 'Use 10 to 200 metres.'}
              </div>
            )}
            <button
              class="primary"
              disabled={!valid}
              onClick={() => void copyText(brief).then(copy)}
            >
              {copied ? 'Copied ✓' : 'Copy message for your AI'}
            </button>
            <details>
              <summary>What gets copied</summary>
              <textarea readOnly value={brief} />
            </details>
            <div>
              <strong>2. Send the message</strong>
              <br />
              Paste it into ChatGPT, Claude or Gemini and attach the photos.
            </div>
            <label>
              <strong>3. Paste the whole reply</strong>
              <textarea
                value={text}
                maxLength={65537}
                onInput={(e) => {
                  paste(e.currentTarget.value);
                  fail('');
                  confirm(false);
                }}
              />
            </label>
            <button class="primary" disabled={!text.trim() || !valid} onClick={() => check(text)}>
              Preview on plan
            </button>
            {valid && (
              <KeyPhotos
                brief={brief}
                receive={(reply) => {
                  paste(reply);
                  confirm(false);
                  check(reply);
                }}
              />
            )}
          </>
        ) : (
          <>
            <div>
              Scale:{' '}
              {draft.scale.reference === 'door' && draft.house?.doors.length ? (
                <span class="yard-door">Door</span>
              ) : (
                draft.scale.reference
              )}{' '}
              ({draft.scale.metres} m)
              {draft.scale.reference !== 'door' && draft.house?.doors.length ? (
                <span class="yard-door">Door</span>
              ) : null}
              <br />
              Tap a shape, then drag its green dots.
            </div>
            {!fresh && site.backdrop && (
              <div class="row">
                <button onClick={() => align('lot')}>
                  Fit to {site.backdrop.kind === 'aerial' ? 'aerial' : 'plot plan'}
                </button>
                {site.house && draft.house && (
                  <button onClick={() => align('house')}>Fit to house</button>
                )}
                <button onClick={() => align('turn')}>Turn 180°</button>
              </div>
            )}
            <Sketch
              key={revision}
              initial={draft}
              update={(y) => {
                show(y);
                fail('');
              }}
              fresh={fresh}
            />
            <details>
              <summary>How the sizes were estimated</summary>
              {draft.scale.evidence && <p>{draft.scale.evidence}</p>}
              {[
                draft.scale,
                draft.lot,
                draft.house,
                ...(draft.house?.doors ?? []),
                ...draft.hardscape,
                ...draft.trees,
                ...draft.fences,
                ...draft.marks,
              ].map(
                (v, i) =>
                  v && (
                    <div>
                      {['Scale', 'Lot', 'House'][i] ??
                        ('kind' in v
                          ? v.kind
                          : 'crownDiameter' in v
                            ? 'Tree'
                            : 'line' in v
                              ? 'Fence'
                              : 'Door')}
                      : {v.confidence}
                    </div>
                  ),
              )}
            </details>
            {draft.marks.some((m) => ['sun', 'shade', 'wet'].includes(m.kind)) && (
              <label class="yard-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirm(e.currentTarget.checked)}
                />{' '}
                Sun, shade and wet spots look right to me
              </label>
            )}
            {!fresh && (
              <div>
                Replaces the lot, house, openings, hardscape, trees and earlier photo marks.
                Plantings stay in place.
              </div>
            )}
            <div class="row">
              <button
                onClick={() => {
                  show(null);
                  fail('');
                }}
              >
                Back to reply
              </button>
              <button class="primary" onClick={() => check(JSON.stringify(draft), true)}>
                Apply sketch
              </button>
            </div>
          </>
        )}
        {error && (
          <>
            <div role="alert">{error}</div>
            <button
              onClick={() =>
                void copyText(
                  `Fix this yard reply: ${error}. Return the whole corrected JSON object.`,
                ).then(fix)
              }
            >
              {fixed ? 'Copied ✓' : 'Copy fix message'}
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
function Sketch({
  initial: y,
  update,
  fresh,
}: {
  initial: YardReply;
  update: (y: YardReply) => void;
  fresh: boolean;
}) {
  const [[x, z, r, b]] = useState(() => bbox(y.lot.polygon));
  const svg = useRef<SVGSVGElement>(null);
  const [size, resize] = useState([320, 320] as Vec2);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) resize([entry.contentRect.width, entry.contentRect.height]);
    });
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);
  const unit = Math.max((r - x) / Math.max(1, size[0] - 56), (b - z) / Math.max(1, size[1] - 56));
  const [selected, select] = useState(-1);
  const drag = useRef<((q: Vec2) => void) | null>(null);
  const polygons = [y.lot, ...(y.house ? [y.house] : []), ...y.hardscape];
  const handles = polygons[selected]?.polygon ?? [];
  const left = (x + r - size[0] * unit) / 2,
    top = (z + b - size[1] * unit) / 2;
  const screen = ([u, v]: Vec2): Vec2 => [(u - left) / unit, (v - top) / unit];
  const survey = { ...y, estimated: true, observationsConfirmed: false };
  const labels = layoutLabels(markLabels(survey, screen), {
    viewport: [3, 3, size[0] - 3, size[1] - 3],
    obstacles: handles.map((p) => {
      const [u, v] = screen(p);
      return [u - 7, v - 7, u + 7, v + 7];
    }),
  });
  function start(p: Vec2) {
    const shared = [
      ...polygons.flatMap((o) => o.polygon),
      ...y.fences.flatMap((f) => f.line),
    ].filter((q) => q[0] === p[0] && q[1] === p[1]);
    const house = y.house;
    const doors = house?.doors.map((d) => nearestEdge(d.at, house.polygon));
    drag.current = (q) => {
      for (const v of shared) {
        v[0] = q[0];
        v[1] = q[1];
      }
      if (house && shared.some((v) => house.polygon.includes(v)))
        doors?.forEach(({ i, t }, j) => {
          const a = house.polygon[i]!,
            c = house.polygon[(i + 1) % house.polygon.length]!;
          house.doors[j]!.at = [a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1])];
        });
      update({ ...y });
    };
  }
  return (
    <svg
      ref={svg}
      class="yard-preview"
      aria-label="Yard preview"
      viewBox={`${left} ${top} ${size[0] * unit} ${size[1] * unit}`}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
          e.currentTarget.getScreenCTM()!.inverse(),
        );
        drag.current([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {!fresh && <BackdropLayer />}
      {polygons.map((o, i) => (
        <g>
          <polygon
            data-testid={i === 0 ? 'yard-lot' : o === y.house ? 'yard-house' : 'yard-surface'}
            points={o.polygon.join(' ')}
            stroke={selected === i ? '#23593b' : '#504733'}
            stroke-width={unit * (selected === i ? 2.5 : 1.2)}
            fill={i === 0 ? '#95af7240' : o === y.house ? '#ab7355cc' : '#cec5b7'}
            onClick={() => select(i)}
            style={{ cursor: 'pointer' }}
          />
          {i === 0 && <SurveyMarks survey={survey} unit={unit} lot={y.lot.polygon} />}
        </g>
      ))}
      <g pointer-events="none">
        {y.trees.map((t) => (
          <circle cx={t.at[0]} cy={t.at[1]} r={t.crownDiameter / 2} fill="#507d53aa" />
        ))}
        {y.house?.doors.map((d) => (
          <circle
            cx={d.at[0]}
            cy={d.at[1]}
            r={unit * 4.5}
            fill="#523222"
            stroke="white"
            stroke-width={unit}
          />
        ))}
        <g transform={`translate(${left} ${top}) scale(${unit})`}>
          {labels.map((l) => (
            <g>
              {l.leaderFrom && (
                <line x1={l.at[0]} y1={l.at[1]} x2={l.x} y2={l.y} stroke="#504733" />
              )}
              <text
                x={l.x}
                y={l.y + 4}
                fill="#392e21"
                stroke="#fff9ea"
                stroke-width="3"
                paint-order="stroke"
                text-anchor="middle"
                style={{ fontSize: '13px' }}
              >
                {l.text}
              </text>
            </g>
          ))}
        </g>
      </g>
      {handles.map((p) => (
        <circle
          data-testid="yard-corner"
          cx={p[0]}
          cy={p[1]}
          r={unit * 5}
          fill="#23593b"
          stroke="transparent"
          stroke-width={unit * 34}
          style={{ cursor: 'grab' }}
          onPointerDown={(e) => {
            const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              e.currentTarget.getScreenCTM()!.inverse(),
            );
            const dist = ([a, b]: Vec2) => Math.hypot(a - q.x, b - q.y);
            start(handles.reduce((best, v) => (dist(v) < dist(best) ? v : best)));
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
        />
      ))}
    </svg>
  );
}

// Re-encode pixels only. No filename, geotag, project data or stored attachment.
async function photoPixels(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15000000)
    throw Error('Choose JPEG, PNG or WebP photos under 15 MB each.');
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    image.close();
  }
}
function KeyPhotos({ brief, receive }: { brief: string; receive: (text: string) => void }) {
  const [settings] = useState(loadByo);
  const [key, change] = useState(settings.key);
  const [files, choose] = useState<File[]>([]);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    fail('');
    try {
      const images: string[] = [];
      for (const f of files) images.push(await photoPixels(f));
      receive(await askWithKey({ ...settings, key }, brief, fetch, images));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Use my own API key instead</summary>
      {visionEnabled(settings) && typeof createImageBitmap === 'function' ? (
        <>
          <label>
            OpenAI key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onInput={(e) => change(e.currentTarget.value)}
            />
          </label>
          <label>
            Choose up to six photos
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => choose(Array.from(e.currentTarget.files ?? []))}
            />
          </label>
          <button
            disabled={!key.trim() || !files.length || files.length > 6 || busy}
            onClick={() => void send()}
          >
            {busy
              ? 'Sending…'
              : `Send photos and request to OpenAI (${settings.model}, charges may apply)`}
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <p>Photo input isn’t available with these settings. Use the copy and paste steps above.</p>
      )}
    </details>
  );
}
