import { useState, useRef } from 'preact/hooks';
import { bbox, executeAll } from '@fstg/engine';
import type { YardReply, Vec2 } from '@fstg/schemas';
import { yardBrief } from '../core/ai';
import { parseYard, yardCommands } from '../core/yard';
import { newProject } from '../core/projectFile';
import { Sheet } from './Welcome';
import { SurveyMarks } from './SurveyMarks';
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
  const brief = yardBrief(measurement);
  function check(reply: string, apply = false) {
    try {
      const y = parseYard(reply);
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
              Take one photo from each corner and one from the back door. Include a door, garage
              door or tape measure for scale.
            </div>
            <label>
              One measurement (optional)
              <input
                value={measurement}
                maxLength={80}
                placeholder="Back door is 36 inches wide"
                onInput={(e) => {
                  measure(e.currentTarget.value);
                  copy(false);
                }}
              />
            </label>
            <button class="primary" onClick={() => void copyText(brief).then(copy)}>
              {copied ? '✓ Copied' : '1. Copy the request'}
            </button>
            <details>
              <summary>What gets copied</summary>
              <textarea readOnly value={brief} />
            </details>
            <div>
              2. Paste into ChatGPT, Claude or Gemini and attach your photos there. The API key form
              takes text only.
            </div>
            <label>
              3. Paste the reply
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
            <button class="primary" disabled={!text.trim()} onClick={() => check(text)}>
              Preview on plan
            </button>
          </>
        ) : (
          <>
            <div>
              Estimated from photos using {draft.scale.reference} ({draft.scale.metres} m). Drag
              corners to adjust.
            </div>
            <Sketch
              initial={draft}
              update={(y) => {
                show(y);
                fail('');
              }}
              fresh={fresh}
            />
            <details>
              <summary>Estimate confidence</summary>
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
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirm(e.currentTarget.checked)}
                />{' '}
                I checked the sun, shade or wet spots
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
              {fixed ? '✓ Copied' : 'Copy fix message'}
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
  const unit = Math.max(r - x, b - z) / 300;
  const drag = useRef<Vec2 | null>(null);
  const polygons = [y.lot, ...(y.house ? [y.house] : []), ...y.hardscape];
  return (
    <svg
      aria-label="Yard preview"
      viewBox={`${x - unit * 22} ${z - unit * 22} ${r - x + unit * 44} ${b - z + unit * 44}`}
      style={{
        width: '100%',
        height: 'min(39vh,360px)',
        touchAction: 'none',
        background: '#efe9d6',
      }}
      onPointerMove={(e) => {
        const p = drag.current;
        if (!p) return;
        const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(
          e.currentTarget.getScreenCTM()!.inverse(),
        );
        p[0] = Math.round(q.x * 10) / 10;
        p[1] = Math.round(q.y * 10) / 10;
        update({ ...y });
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {!fresh && <BackdropLayer />}
      {polygons.map((o) => (
        <polygon
          points={o.polygon.join(' ')}
          stroke="#504733"
          stroke-width={unit * 1.5}
          fill={o === y.lot ? '#95af7240' : o === y.house ? '#ab7355cc' : '#cec5b7'}
        />
      ))}
      {y.trees.map((t) => (
        <circle cx={t.at[0]} cy={t.at[1]} r={t.crownDiameter / 2} fill="#507d53aa" />
      ))}
      <SurveyMarks survey={{ ...y, estimated: true, observationsConfirmed: false }} />
      {y.house?.doors.map((d) => (
        <circle cx={d.at[0]} cy={d.at[1]} r={unit * 5} fill="#523222" />
      ))}
      {polygons.flatMap((o) =>
        o.polygon.map((p) => (
          <circle
            data-testid="yard-corner"
            cx={p[0]}
            cy={p[1]}
            r={unit * 5}
            fill="#23593b"
            stroke="transparent"
            stroke-width={unit * 15}
            style={{ cursor: 'grab' }}
            onPointerDown={(e) => {
              drag.current = p;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
          />
        )),
      )}
    </svg>
  );
}
