import { Tip } from './Tip';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { bbox, compute, contains, pointOnSurface, shapeOf } from '@fstg/engine';
import type { Command, Species, Vec2 } from '@fstg/schemas';
import { drawPlan } from '../agent/images';
import { accents, views, winterItems, tally } from '../core/winter';
import { winterMark } from '../core/ink';
import { spotConditions } from '../core/plants';
import { nextId } from '../core/edit';
import { previewCommands, diffPlans } from '../core/ai';
import { useStore, setState, run, ctx, packSpecies, allSpecies } from './store';
import './winter.css';

function Ghost({ plant }: { plant: Species }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const g = ref.current!.getContext('2d')!;
    g.clearRect(0, 0, 80, 80);
    winterMark(g, plant, [40, 40], 35);
  }, [plant]);
  return <canvas width={80} height={80} ref={ref} />;
}
export function Winter() {
  const st = useStore(),
    session = st.session!,
    p = session.project,
    house = p.site.house;
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [bed, focus] = useState(st.winterBed ?? 0),
    b = p.planting.beds[bed - 1];
  const saved = views(p);
  const [id, select] = useState(saved.at(-1)?.id ?? '');
  const cone = saved.find((v) => v.id === id);
  const [spot, mark] = useState<Vec2 | null>(null);
  const [origin, aim] = useState<Vec2 | null>(null);
  const [mode, setMode] = useState<'window' | 'accent' | 'idle'>('idle');
  const [name, rename] = useState('kitchen window');
  const [hint, say] = useState('');
  const frame = useRef({ x: 0, y: 0, k: 1 });
  const close = () => setState({ winterBed: undefined });
  const options = spot ? accents(packSpecies, spotConditions(p, spot)) : [];
  const c = compute(p, ctx),
    items = winterItems(c),
    counts = tally(items, cone);
  const openings = [...(house?.windows ?? []), ...(house?.doors ?? [])];
  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const [a, d, r, t] = bbox(b ? [...b.polygon, ...(cone ? [cone.at] : [])] : p.site.lot);
    const rect = b ? { x: a - 0.8, y: d - 0.8, w: r - a + 1.6, h: t - d + 1.6 } : undefined;
    const {
      summary: {
        rect: { x, y, w, h },
      },
    } = drawPlan(session, ctx, { view: 'winter-ink', rect }, el, cone, st.units);
    const k = 1200 / Math.max(w, h);
    frame.current = { x, y, k };
    const g = el.getContext('2d')!;
    for (const point of [origin, spot])
      if (point) {
        g.beginPath();
        g.arc(...point, 21 / k, 0, 2 * Math.PI);
        g.strokeStyle = '#a23921';
        g.lineWidth = 5 / k;
        g.stroke();
      }
  }, [session, b, cone, spot, origin, st.units]);
  function change(next: typeof mode) {
    setMode(next);
    mark(null);
    aim(null);
    say('');
  }
  function save(at: Vec2, toward: Vec2) {
    const id = nextId(p, 'view');
    if (
      run(
        [{ type: 'addNote', note: { id, at, viewToward: toward, text: name.trim() || 'window' } }],
        'Save window view',
      )
    ) {
      select(id);
      change('idle');
    }
  }
  function start(at: Vec2) {
    if (b) save(at, pointOnSurface(shapeOf(b.polygon)));
    else aim(at);
  }
  function tap(at: Vec2) {
    say('');
    if (mode === 'window') {
      if (origin) {
        if (Math.hypot(origin[0] - at[0], origin[1] - at[1]) > 0.1) save(origin, at);
        return;
      }
      let nearest: Vec2 | undefined,
        dist = 1.4;
      const poly = house?.footprint ?? [];
      poly.forEach(([x, y], i) => {
        const [u, v] = poly[(i + 1) % poly.length]!,
          dx = u - x,
          dy = v - y;
        const f = Math.max(
          0,
          Math.min(1, ((at[0] - x) * dx + (at[1] - y) * dy) / (dx * dx + dy * dy || 1)),
        );
        const q: Vec2 = [x + f * dx, y + f * dy],
          m = Math.hypot(q[0] - at[0], q[1] - at[1]);
        if (m < dist) {
          dist = m;
          nearest = q;
        }
      });
      if (nearest) start(nearest);
      else say('Tap closer to the house edge.');
      return;
    }
    if (
      !contains(b ? shapeOf(b.polygon) : c.beds, at) ||
      contains(c.hard, at) ||
      contains(c.house, at) ||
      contains(c.pathUnion, at)
    ) {
      mark(null);
      say('Choose a spot inside a planting bed.');
      return;
    }
    setMode('accent');
    mark(at);
  }
  function propose(s: Species) {
    if (!spot || st.aiPreview) return;
    const commands: Command[] = [
      { type: 'placePlant', speciesId: s.id, id: nextId(p, 'accent'), at: spot },
    ];
    const after = previewCommands(p, commands, ctx);
    if (!after) return say('Try another spot.');
    setState({
      winterBed: undefined,
      aiPreview: {
        ...after,
        commands,
        winterAccent: true,
        note: `Winter accent: ${s.commonName}`,
        diff: diffPlans(session, after, allSpecies, ctx),
        fixes: [],
        stale: false,
      },
      toast: null,
      view: 'plan',
      sheetOpen: false,
      panel: 'details',
      selected: null,
      tool: 'select',
    });
  }
  return (
    <dialog
      class="winter"
      ref={dialog}
      aria-label="Winter ink"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2>Winter ink</h2>
        <select
          aria-label="Winter bed"
          value={bed}
          onChange={(e) => {
            focus(+e.currentTarget.value);
            change('idle');
          }}
        >
          <option value={0}>Whole plan</option>
          {p.planting.beds.map((q, i) => (
            <option value={i + 1}>{q.label || `Bed ${i + 1}`}</option>
          ))}
        </select>
        <button onClick={close}>Done</button>
      </header>
      <Tip feature="winter" />
      <div class="winter-layout">
        <div class="snow">
          <canvas
            ref={canvas}
            aria-label="January plan"
            onClick={(e) => {
              const el = e.currentTarget,
                r = el.getBoundingClientRect(),
                { x, y, k } = frame.current;
              tap([
                x + (((e.clientX - r.left) * el.width) / r.width - 16) / k,
                y + (((e.clientY - r.top) * el.height) / r.height - 60) / k,
              ]);
            }}
          />
        </div>
        <section>
          <div class="winter-key">
            <span>● Still standing</span>
            <span>
              <i /> Flattened
            </span>
            <span>
              <i class="dots" /> No winter record yet
            </span>
          </div>
          <p aria-live="polite">
            {cone ? `In view from the ${cone.text}` : 'Whole plan'}:{' '}
            <strong>
              {counts.bare + counts.foliage + counts.seedheads + counts.stems} standing
            </strong>
            , {counts.collapsed} flattened, {counts.unknown} no record.
          </p>
          <small>
            Each patch or single plant counts once, even if the same kind grows elsewhere. January
            records include estimates. {cone && 'The gold wedge counts marks by their centres.'}{' '}
            Views don’t account for obstacles.
          </small>
          {saved.length > 0 && (
            <select
              aria-label="Saved views"
              value={id}
              onChange={(e) => select(e.currentTarget.value)}
            >
              <option value="">Hide cone</option>
              {saved.map((v, i) => (
                <option value={v.id}>
                  {i + 1}. {v.text}
                </option>
              ))}
            </select>
          )}
          {house && (
            <button
              aria-pressed={mode === 'window'}
              onClick={() => {
                change(mode === 'window' ? 'idle' : 'window');
                select('');
              }}
            >
              View from a window
            </button>
          )}
          {mode === 'window' && (
            <>
              <input
                aria-label="View name"
                maxLength={60}
                value={name}
                onInput={(e) => rename(e.currentTarget.value)}
              />
              {!origin && openings.length > 0 && (
                <select
                  aria-label="House opening"
                  onChange={(e) => {
                    const q = openings.find((o) => o.id === e.currentTarget.value);
                    if (q) start(q.at);
                  }}
                >
                  <option value="">Choose a window or door</option>
                  {openings.map((o) => (
                    <option value={o.id}>{o.id}</option>
                  ))}
                </select>
              )}
              <small>
                {origin
                  ? 'Tap the garden to aim and save.'
                  : b
                    ? 'Choose an opening to save a view toward this bed.'
                    : 'Pick an opening or tap the house edge.'}
              </small>
            </>
          )}
          <button
            aria-pressed={mode === 'accent'}
            onClick={() => change(mode === 'accent' ? 'idle' : 'accent')}
          >
            Try a winter accent here
          </button>
          {mode === 'accent' &&
            (!spot ? (
              <small>Tap a spot in a bed.</small>
            ) : options.length ? (
              <>
                <small>Tap to preview. Toxicity not checked.</small>
                <div class="ghosts">
                  {options.map((s) => (
                    <button key={s.id} onClick={() => propose(s)}>
                      <Ghost plant={s} />
                      {s.commonName}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <small>No match. Check the sun and soil here.</small>
            ))}
          {hint && <small role="status">{hint}</small>}
        </section>
      </div>
    </dialog>
  );
}
