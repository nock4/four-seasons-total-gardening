import { Tip } from './Tip';
import { useEffect, useState } from 'preact/hooks';
import { ringToVecs, buffer, centroid, shapeOf } from '@fstg/engine';
import {
  groups,
  observations,
  marks,
  matches,
  localDate,
  suggestion,
  observation,
  validDate,
  type Mark,
  type Period,
} from '../core/observations';
import { cleanPhoto, photo } from '../core/sightingPhoto';
import { polyPath } from '../core/sketch';
import { run, useStore, setState, speciesById, getState } from './store';

function Snapshot({ id }: { id: string }) {
  const [src, set] = useState('');
  useEffect(() => {
    let active = true,
      url = '';
    void photo(id)
      .then((b) => {
        if (active && b) {
          url = URL.createObjectURL(b);
          set(url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return src ? <img width="140" src={src} alt="Photo from this visit" /> : null;
}
export function ObservationLayer({ k }: { k: number }) {
  const st = useStore();
  const filter = st.observationFilter;
  if (!filter) return null;
  const p = st.session!.project;
  const rows = observations(p).filter((o) => matches(o.date, filter.period, filter.date));
  return (
    <g pointer-events="none" aria-label="Observations">
      {groups(p).map((g) => {
        const seen = rows.filter((o) => o.targetId === g.id);
        if (!seen.length || st.hidden.includes(g.id)) return null;
        const shape = 'polygon' in g ? shapeOf(g.polygon) : null;
        const point = 'at' in g ? g.at : 'points' in g ? g.points[0] : centroid(shape!);
        if (!point) return null;
        const spread = seen.some((o) => o.mark === 'Spreading past here');
        return (
          <g key={g.id} stroke="#793923" fill="none">
            <title>{seen.map((o) => o.date + ' ' + o.mark).join(', ')}</title>
            {spread && (
              <g
                data-testid="spread-trace"
                stroke-width={2.3 / k}
                stroke-dasharray={`${6 / k} ${3 / k}`}
              >
                {shape
                  ? buffer(shape, Math.max(0.25, 6 / k)).map((r) => (
                      <path d={polyPath(ringToVecs(r))} />
                    ))
                  : ('points' in g ? g.points : [point]).map((at) => (
                      <circle cx={at[0]} cy={at[1]} r={0.6 + 6 / k} />
                    ))}
              </g>
            )}
            <g transform={`translate(${point.join(' ')}) scale(${1 / k})`}>
              <circle r="10" fill="#f8f3e7" />
              <path d="M-5 0L-1 5L6 -6" stroke-width="2.7" />
            </g>
          </g>
        );
      })}
    </g>
  );
}
export function ObservationSheet() {
  const st = useStore(),
    p = st.session!.project,
    list = groups(p),
    rows = observations(p),
    today = localDate();
  const [target, setTarget] = useState(st.selected ?? '');
  const group = list.find((g) => g.id === target) ?? list[0];
  const [logging, log] = useState(st.dialog === 'log');
  const [mark, pick] = useState<Mark>();
  const [date, setDate] = useState(today);
  const [note, write] = useState('');
  const [file, attach] = useState<File>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [anchor, filterDate] = useState(st.observationFilter?.date ?? today);
  const [period, filter] = useState<Period>(st.observationFilter?.period ?? 'Week');
  const close = () => setState({ dialog: null });
  const plant = (sid: string) => speciesById.get(sid)?.commonName ?? sid;
  const key = `fstg.follow-up.${p.id}`;
  const [previous] = useState<string[]>(() => {
    try {
      return (localStorage.getItem(key) ?? '').split(',').filter(Boolean);
    } catch {
      return [];
    }
  });
  const recent = rows
    .filter((o, i) => rows.findIndex((r) => r.targetId === o.targetId) === i)
    .slice(0, 3);
  const last = [
    ...previous.flatMap((id) => rows.filter((o) => o.targetId === id).slice(0, 1)),
    ...recent,
  ]
    .filter((o, i, all) => all.findIndex((a) => a.targetId === o.targetId) === i)
    .slice(0, 3);
  const prompted = last.map((o) => o.targetId).join(',');
  useEffect(() => {
    if (!logging) {
      try {
        localStorage.setItem(key, prompted);
      } catch {
        /* storage disabled: use recent visits */
      }
    }
  }, [key, prompted, logging]);
  const visible = rows.filter((o) => matches(o.date, period, anchor));
  async function save() {
    if (!group || !mark || busy) return;
    wait(true);
    fail('');
    try {
      const id = 'sighting-' + crypto.randomUUID();
      if (file) await photo(id, await cleanPhoto(file));
      if (getState().session?.project !== p || getState().dialog !== st.dialog) return;
      if (run([observation(id, group.id, group.speciesId, date, mark, note)], 'Log what I see')) {
        filterDate(date);
        filter('Week');
        setState({ observationFilter: { period: 'Week', date } });
        log(false);
        pick(undefined);
        write('');
        attach(undefined);
      } else fail('Could not save this visit.');
    } catch {
      fail('Could not save the photo. Try a smaller image or clear the file.');
    } finally {
      wait(false);
    }
  }
  return (
    <div class="modal-back">
      <div class="dialog field-book" role="dialog" aria-modal="true" aria-label="Observations">
        <header>
          <h2>{logging ? 'Log what I see' : 'Observations'}</h2>
          <button onClick={close}>Close</button>
        </header>
        {logging && <Tip feature="log" />}
        {!group ? (
          <p>Plant a group on the plan to start your log.</p>
        ) : logging ? (
          <>
            <label>
              Planted group
              <select value={group.id} onChange={(e) => setTarget(e.currentTarget.value)}>
                {list.map((g, i) => (
                  <option value={g.id}>
                    {i + 1}. {plant(g.speciesId)} · {g.id}
                  </option>
                ))}
              </select>
            </label>
            <div class="field-marks">
              {marks.map((m) => (
                <button aria-pressed={m === mark} onClick={() => pick(m)}>
                  {m}
                </button>
              ))}
            </div>
            <label>
              Date
              <input
                type="date"
                value={date}
                max={today}
                onInput={(e) => setDate(e.currentTarget.value)}
              />
            </label>
            <label>
              Note (optional)
              <textarea
                maxLength={1000}
                value={note}
                onInput={(e) => write(e.currentTarget.value)}
              />
            </label>
            <label>
              Photo (optional, only on this device)
              <input
                type="file"
                accept="image/*"
                onChange={(e) => attach(e.currentTarget.files?.[0])}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button
              class="primary"
              disabled={busy || !mark || !validDate(date) || date > today}
              onClick={save}
            >
              {busy ? 'Saving…' : 'Save observation'}
            </button>
          </>
        ) : (
          <>
            <section class="visit">
              <h3>This week</h3>
              {last.length ? (
                last.map((o) => (
                  <button
                    onClick={() => {
                      setTarget(o.targetId);
                      log(true);
                    }}
                  >
                    {plant(o.species)} · {o.date}
                    <br />
                    {o.mark}. What changed?
                  </button>
                ))
              ) : (
                <p>Which patch caught your eye?</p>
              )}
            </section>
            <button class="primary" onClick={() => log(true)}>
              Log what I see
            </button>
            <div class="field-marks">
              <select
                aria-label="Show observations by"
                value={period}
                onChange={(e) => filter(e.currentTarget.value as Period)}
              >
                {(['Week', 'Month', 'All'] as const).map((x) => (
                  <option>{x}</option>
                ))}
              </select>
              <input
                aria-label="Visit date"
                type="date"
                value={anchor}
                disabled={period === 'All'}
                onInput={(e) => {
                  if (validDate(e.currentTarget.value)) filterDate(e.currentTarget.value);
                }}
              />
            </div>
            <button
              onClick={() =>
                setState({
                  dialog: null,
                  observationFilter: { period, date: anchor },
                  sheetOpen: false,
                  selected: null,
                  view: 'plan',
                })
              }
            >
              Show on plan ({visible.length})
            </button>
            {st.observationFilter && (
              <button onClick={() => setState({ dialog: null, observationFilter: null })}>
                Hide observations
              </button>
            )}
            {!visible.length && <p>No visits in this period.</p>}
            {visible.map((o) => (
              <article key={o.id}>
                <strong>
                  {plant(o.species)} · {o.date}
                </strong>
                <p>
                  {o.mark}
                  {o.note && <>: {o.note}</>}
                </p>
                {o.mark === 'First flower' && (
                  <p>
                    Planned bloom:{' '}
                    {speciesById
                      .get(o.species)
                      ?.bloom.months.map((m) =>
                        new Date(2020, m - 1).toLocaleString('en-US', { month: 'short' }),
                      )
                      .join(', ') || 'Not checked'}{' '}
                    · First flower: {o.date}
                  </p>
                )}
                {suggestion(o.mark) && (
                  <p>
                    <em>{suggestion(o.mark)}</em>
                  </p>
                )}
                <Snapshot id={o.id} />
              </article>
            ))}
            <small>
              Tell your AI what you saw this week. Connected agents can read dated marks, not your
              notes or photos.
            </small>
          </>
        )}
      </div>
    </div>
  );
}
