import { useMemo, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { bbox, months, objectFootprint } from '@fstg/engine';
import type { Vec2 } from '@fstg/schemas';
import { fitProfile, profile, seasonalHeight, transect } from '../core/profile';
import { plantKey } from '../core/key';
import { fmtFtIn, plural } from '../core/units';
import { ctx, setState, speciesById, useStore } from './store';
import { drawSide, scenes, exportSide } from './sideArt';
import { useSideZoom } from './sideZoom';
import { downloadBlob } from './download';
import './side.css';

export function Side() {
  const { session, units, profileCut: cut, sideMonth } = useStore();
  const { project: p, report } = session!;
  const [start, setStart] = useState<Vec2>();
  const [band, setBand] = useState(cut?.band ?? 0.6);
  const [scene, setScene] = useState(0),
    [shift, setShift] = useState(50);
  const [gap, select] = useState(-1);
  const month = cut?.month ?? sideMonth ?? 7;
  const canvas = useRef<HTMLCanvasElement>(null);
  const geometry = useRef<ReturnType<typeof drawSide>>();
  const view = useMemo(() => (cut ? profile(p, ctx, speciesById, cut) : null), [p, cut]);
  const zoom = useSideZoom((offset) => {
    const geo = geometry.current;
    if (!geo || !view) return;
    const at = (offset - geo.x(0)) / geo.scale;
    select(view.gaps.findIndex((t) => at >= t.left && at <= t.right));
  });
  // Frame a new cut once. Switching months must not undo Fit or a manual pan.
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !view) return;
    const width = el.clientWidth - 36;
    const height = el.clientHeight - 101;
    const fit = fitProfile(view, width, height);
    zoom.open(
      width < 715 && view.items.length > 15 && view.items.length * 26 > width
        ? Math.min(6, Math.max(1, Math.min(96, height / fit.top) / fit.scale))
        : 1,
    );
  }, [cut?.a, cut?.b, cut?.band]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [unit, setUnit] = useState(1);
  const drag = useRef<{ id: number; end: 'a' | 'b' }>();
  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const measure = () => setUnit(1 / (svg.getScreenCTM()?.a || 1));
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    measure();
    return () => observer.disconnect();
  }, [!!cut]);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !view) return;
    const draw = () => {
      geometry.current = drawSide(el, view, units, scene, shift, gap, zoom.frame);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [view, scene, shift, units, gap, zoom.frame]);
  const [x, y, r, b] = bbox(p.site.lot),
    width = r - x,
    height = b - y;
  const key = new Map(plantKey(p, report.totals, speciesById).map((k) => [k.id, k.colour]));
  const patch = (poly: Vec2[], fill: string) => (
    <polygon
      points={poly.join(' ')}
      fill={fill}
      stroke="var(--ink)"
      strokeWidth="0.6"
      vectorEffect="non-scaling-stroke"
    />
  );
  const pl = p.planting;
  function point(at: Vec2) {
    select(-1);
    zoom.reset();
    if (!start) {
      setStart(at);
      setState({ profileCut: undefined });
      return;
    }
    const next = { a: start, b: at, band, month };
    if (!transect(next)) return;
    setState({ profileCut: next });
    setStart(undefined);
  }
  const a = cut?.a ?? start;
  const map = (
    <svg
      ref={svgRef}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!cut || !d || e.pointerId !== d.id) return;
        const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(
          e.currentTarget.getScreenCTM()!.inverse(),
        );
        const next = {
          ...cut,
          [d.end]: [Math.min(r, Math.max(x, v.x)), Math.min(b, Math.max(y, v.y))],
        };
        if (transect(next)) {
          select(-1);
          zoom.reset();
          setState({ profileCut: next });
        }
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.id === e.pointerId) drag.current = undefined;
      }}
      class="side-map"
      role="img"
      aria-label="Choose two points on the plan"
      viewBox={`${x - 1} ${y - 1} ${width + 2} ${height + 2}`}
      onClick={(e) => {
        const svg = e.currentTarget;
        const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
        if (v.x >= x - 1 && v.x <= r + 1 && v.y >= y - 1 && v.y <= b + 1) point([v.x, v.y]);
      }}
    >
      {patch(p.site.lot, 'var(--lawn)')}
      {pl.beds.map((t) => patch(t.polygon, 'var(--sage)'))}
      {p.site.hardscape.map((t) => patch(t.polygon, 'var(--paper)'))}
      {p.site.house && patch(p.site.house.footprint, 'var(--blue)')}
      {[...pl.matrix, ...pl.drifts].map((t) =>
        patch(t.polygon, key.get(t.speciesId) ?? 'var(--sage)'),
      )}
      {p.objects.map((o) =>
        patch(objectFootprint(o, ctx.objects?.[o.typeId]), 'var(--line-strong)'),
      )}
      {[
        ...pl.plants,
        ...pl.woody,
        ...p.site.existingTrees.filter((t) => !t.remove),
        ...pl.scatter.flatMap((t) => t.points.map((at) => ({ at, speciesId: t.speciesId }))),
      ].map((t) => {
        const species = speciesById.get(t.speciesId ?? '');
        const tree = species?.form.kind === 'tree' || (!species && 'crownDiameter' in t);
        const bare = tree && !species?.form.evergreen && (month <= 3 || month >= 11);
        return (
          <circle
            class={tree ? 'side-canopy' : undefined}
            cx={t.at[0]}
            cy={t.at[1]}
            r={
              (('crownDiameter' in t ? t.crownDiameter : undefined) ??
                species?.size.spread ??
                0.5) / 2
            }
            fill={bare ? 'none' : (key.get(t.speciesId ?? '') ?? 'var(--sage)')}
            stroke="var(--ink)"
            strokeWidth=".04"
          />
        );
      })}
      {cut && (
        <>
          <polygon points={transect(cut)!.corners.join(' ')} fill="white" opacity=".65" />
          <line
            x1={cut.a[0]}
            x2={cut.b[0]}
            y1={cut.a[1]}
            y2={cut.b[1]}
            stroke="var(--ink)"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2"
          />
        </>
      )}
      {[a, cut?.b].map(
        (pt, i) =>
          pt && (
            <g
              class={cut ? 'side-handle' : undefined}
              onClick={(e) => {
                if (cut) e.stopPropagation();
              }}
              onPointerDown={(e) => {
                if (!cut || drag.current) return;
                drag.current = { id: e.pointerId, end: i ? 'b' : 'a' };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              transform={`translate(${pt.join(' ')}) scale(${unit * 20})`}
            >
              {cut && <rect x="-1.15" y="-1.15" width="2.3" height="2.3" fill="transparent" />}
              <circle r=".58" fill="var(--ink)" />
              <text text-anchor="middle" y=".27" font-size=".8" fill="white">
                {i ? 'B' : 'A'}
              </text>
            </g>
          ),
      )}
    </svg>
  );
  const overview = view && zoom.frame.zoom > 1 ? fitProfile(view, 1000, Infinity) : null;
  const active = view?.gaps[gap];
  const length = (m: number) => fmtFtIn(m, units);
  const count = view?.items.length ?? 0;
  const unknown = view?.items.filter((t) => t.state === 'unknown').length;
  return (
    <main class="side-sheet">
      <div class="side-inner">
        <div class="side-tools">
          <button onClick={() => setState({ dialog: null })}>Back</button>
          {cut && (
            <>
              <select
                aria-label="Side month"
                value={month}
                onChange={(e) => {
                  select(-1);
                  setState({
                    profileCut: { ...cut, month: +e.currentTarget.value },
                    sideMonth: +e.currentTarget.value,
                  });
                }}
              >
                {months.map((m, i) => (
                  <option value={i + 1}>{m}</option>
                ))}
              </select>
              <button
                class="primary"
                onClick={() =>
                  view &&
                  canvas.current &&
                  exportSide(canvas.current, view, units, scene).toBlob((blob) => {
                    if (blob) downloadBlob(`garden-${months[month - 1]}.png`, blob);
                  })
                }
              >
                Save PNG
              </button>
            </>
          )}
        </div>
        {cut && view ? (
          <>
            <canvas
              class="side-art"
              ref={canvas}
              aria-label={`Side view in ${months[month - 1]}`}
              {...zoom.events}
            />
            {overview && (
              <svg
                aria-label="Visible part of the line"
                role="img"
                width="100%"
                height="30"
                viewBox="-4 0 1008 30"
                preserveAspectRatio="none"
              >
                {view.items.map((item) => {
                  const h =
                    item.state === 'collapsed'
                      ? 1
                      : Math.max(2, (22 * (item.height ?? 0)) / overview.top);
                  return (
                    <rect
                      x={overview.x(item.left)}
                      y={26 - h}
                      width={Math.max(1, (item.right - item.left) * overview.scale)}
                      height={h}
                      fill="var(--sage)"
                    />
                  );
                })}
                <rect y="26" width="1000" height="1" fill="var(--ink)" />
                <rect
                  class="side-window"
                  x={500 - (500 + zoom.frame.pan * 1000) / zoom.frame.zoom}
                  y="2"
                  width={1000 / zoom.frame.zoom}
                  height="26"
                  fill="#d1a93a44"
                  stroke="var(--ink)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            <div class="side-info">
              <strong data-testid="side-count">
                {plural(view.items.filter((t) => t.state !== 'block').length, 'plant')} along the
                line
              </strong>
              <div class="side-zoom">
                <button
                  aria-label="Zoom out"
                  disabled={zoom.frame.zoom === 1}
                  onClick={() => zoom.change(1 / 1.5)}
                >
                  −
                </button>
                <button onClick={zoom.reset} disabled={zoom.frame.zoom === 1}>
                  Fit
                </button>
                <button
                  aria-label="Zoom in"
                  disabled={zoom.frame.zoom === 6}
                  onClick={() => zoom.change(1.5)}
                >
                  +
                </button>
              </div>
              {!!unknown && <span>Dotted: {unknown} with no seasonal record</span>}
              {view.items.some((i) => i.height === null) && <span>? Height unknown</span>}
              {view.gaps.length > 0 && (
                <>
                  <span class="side-gap">
                    {active
                      ? `Open view here · ${length(active.right - active.left)}`
                      : `Open above ${length(0.5)}`}
                  </span>
                  <button
                    class="link"
                    onClick={() => {
                      zoom.reset();
                      select((gap + 1) % view.gaps.length);
                    }}
                  >
                    Next gap
                  </button>
                </>
              )}
            </div>
            <div class="side-controls">
              {map}
              <div>
                <button
                  onClick={() => {
                    select(-1);
                    setState({ profileCut: undefined });
                  }}
                >
                  New line
                </button>
                <label>
                  Each side: {length(band)}
                  <input
                    type="range"
                    min="1"
                    max="25"
                    value={Math.round(band * 10)}
                    onInput={(e) => {
                      const value = +e.currentTarget.value / 10;
                      zoom.reset();
                      setBand(value);
                      select(-1);
                      setState({ profileCut: { ...cut, band: value } });
                    }}
                  />
                </label>
                <select
                  aria-label="Illustrated backdrop"
                  value={scene}
                  onChange={(e) => setScene(+e.currentTarget.value)}
                >
                  {scenes.map((s, i) => (
                    <option value={i}>{s}</option>
                  ))}
                </select>
                {!!scene && (
                  <label>
                    Move illustration
                    <input
                      type="range"
                      value={shift}
                      onInput={(e) => setShift(+e.currentTarget.value)}
                    />
                  </label>
                )}
              </div>
              <div class="side-list">
                {view.items.map((t, i) => (
                  <div>
                    <b>{i + 1}</b>
                    <span>
                      {t.species?.commonName ??
                        (t.kind === 'house' ? 'House' : t.kind === 'object' ? 'Object' : 'Plant')}
                      {t.kind === 'patch' ? ' patch' : ''}
                      {t.state !== 'block' && (
                        <>
                          <br />
                          {seasonalHeight(t, length)}
                        </>
                      )}
                      {t.species?.toxic.toxic === true && <strong class="hazard"> · Toxic</strong>}
                      {t.species?.cautions?.map((c) => (
                        <small class="hazard"> · {c.text}</small>
                      ))}
                    </span>
                    <span>
                      {fmtFtIn((t.left + t.right) / 2, units)} from A
                      <small>
                        {t.species?.size.height
                          ? `${length(t.species.size.height)} at maturity`
                          : t.height === null
                            ? 'Height not known'
                            : `${length(t.height)} high`}
                      </small>
                    </span>
                  </div>
                ))}
                {!count && 'No crossings. Try a wider band.'}
              </div>
            </div>
          </>
        ) : (
          <div class="side-picker">
            <p>
              {start
                ? 'Tap the other end of the line.'
                : 'Tap two points to see the garden from the side.'}
            </p>
            {map}
            <button
              onClick={() => {
                pointMiddle();
              }}
            >
              Across the middle
            </button>
          </div>
        )}
      </div>
    </main>
  );
  function pointMiddle() {
    setStart(undefined);
    setState({ profileCut: { a: [x, (y + b) / 2], b: [r, (y + b) / 2], month, band } });
  }
}
