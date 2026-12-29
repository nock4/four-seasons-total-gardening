import { NoCare } from './NoCare';
import { Inclusion, placedCrops, Warnings } from './Cultivated';
import { useMemo, useRef, useState, useLayoutEffect } from 'preact/hooks';
import { gardenStyles } from '@fstg/region-us-mi-se';
import { bbox, objectFootprint, incompleteSite } from '@fstg/engine';
import type { GardenStyle, Project } from '@fstg/schemas';
import { outline, proposeStyle, styleAvailable, careStyles } from '../core/gardenStyle';
import { previewCommands } from '../core/ai';
import { publicPlants } from '../core/agentCatalog';
import { safetyLines } from '../core/safetyLines';
import { ctx, run, setState, useStore } from './store';
import { PlanCanvas } from './PlanCanvas';
import { lazy, Suspense } from 'preact/compat';
import './tryStyle.css';
const Scene = lazy(async () => ({ default: (await import('./View3D')).View3D }));
const looks: Record<string, string> = {
  'cottage-garden': 'Packed, informal flower beds along the walk.',
  'courtyard-garden': 'A paved sitting area enclosed by fences and low flower beds.',
  'gravel-garden': 'Small islands of plants and boulders in pale gravel.',
  meadow: 'Grasses and wildflowers in one loose sweep, with a mown path.',
  'mixed-planting': 'A deep border with shrubs at the back and flowers and grasses in front.',
  'new-perennial-planting': 'Broad waves of flowers and grasses repeat along a gravel path.',
  'prairie-garden': 'Tall native grasses and flowers that stand through winter.',
  'shade-garden': 'Stepping stones through ferns and wild ginger to a bench.',
  'wildlife-garden': 'Berry bushes and wildflowers around a birdbath and a pile of logs.',
  woodland: 'A walk through layered trees and shrubs.',
};
const families = [...new Set(gardenStyles.map((c) => c.family))].sort();
function Thumbnail({ p, card, scope }: { p: Project; card: GardenStyle; scope: string }) {
  const layout = useMemo(() => outline(p, ctx, card, scope, 1), [p, card, scope]);
  const [x, y, r, b] = bbox(p.site.lot);
  return (
    <svg aria-hidden="true" viewBox={`${x} ${y} ${r - x} ${b - y}`}>
      <polygon fill="#d6dcb9" points={p.site.lot.join(' ')} />
      {p.site.house && <polygon fill="#75695b" points={p.site.house.footprint.join(' ')} />}
      {p.site.hardscape.map((h) => (
        <polygon key={h.id} points={h.polygon.join(' ')} fill="#ab9b88" />
      ))}
      {p.planting.beds.map((h) => (
        <polygon key={h.id} points={h.polygon.join(' ')} fill="#939b73" />
      ))}
      {layout?.gravel.map((h) => (
        <polygon key={h.id} points={h.polygon.join(' ')} fill="#d0bda1" />
      ))}
      {layout?.beds.map((h) => (
        <polygon
          key={h.id}
          points={h.polygon.join(' ')}
          fill={
            card.id === 'meadow' ? '#849458' : card.id === 'prairie-garden' ? '#ab753e' : '#49664a'
          }
        />
      ))}
      {layout?.paths.map((q) => (
        <polyline
          key={q.id}
          points={q.line.join(' ')}
          stroke="#fcf2dd"
          stroke-width={q.width}
          fill="none"
        />
      ))}
      {layout?.crowns.map(({ at, radius }, i) => (
        <circle
          key={i}
          cx={at[0]}
          cy={at[1]}
          r={radius}
          fill="#86a16a"
          stroke="#243d2a"
          stroke-width={0.18}
        />
      ))}
      {layout?.clips.map(({ at, diameter }, i) => (
        <rect
          key={'clip' + i}
          x={at[0] - diameter / 2}
          y={at[1] - diameter / 2}
          width={diameter}
          height={diameter}
          fill="#233c20"
        />
      ))}
      {layout?.features.map((o) =>
        ['fence', 'edging', 'water-channel'].includes(o.typeId) ? (
          <polygon
            key={o.id}
            points={objectFootprint(o, ctx.objects?.[o.typeId]).join(' ')}
            fill={o.typeId === 'water-channel' ? '#477c90' : '#6c5441'}
            stroke="#6c5441"
            stroke-width={0.24}
          />
        ) : (
          <circle
            key={o.id}
            cx={o.at[0]}
            cy={o.at[1]}
            r={0.65}
            fill={o.typeId === 'birdbath' ? '#477c90' : '#6c5441'}
          />
        ),
      )}
      {p.site.existingTrees.map((t) => (
        <circle key={t.id} cx={t.at[0]} cy={t.at[1]} r={t.crownDiameter / 2} fill="#6b844d" />
      ))}
    </svg>
  );
}
export function TryStyle() {
  const st = useStore(),
    p = st.session!.project;
  const [family, filter] = useState('');
  const [card, pick] = useState<GardenStyle>();
  const [last, remember] = useState<string>();
  const [seed, reseed] = useState(1);
  const [current, compare] = useState(false);
  const [three, view] = useState(false);
  const [scope, select] = useState(p.planting.beds.find((b) => b.id === st.selected)?.id ?? 'yard');
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => setState({ dialog: null });
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  const ranked = useMemo(() => careStyles(p, ctx, scope), [p, scope]);
  const rank = (c: GardenStyle) => (ranked.includes(c.id) ? ranked.indexOf(c.id) : 100);
  const uncertain = !!p.site.defaults.noCare && incompleteSite(p.site.defaults);
  const curated = uncertain || ranked.length > 0;
  const suggested = (c: GardenStyle) =>
    uncertain ? c.id === 'meadow' || c.id === 'mixed-planting' : ranked.includes(c.id);
  const proposal = useMemo(() => {
    if (!card || !styleAvailable(p, card)) return null;
    const plan = proposeStyle(p, ctx, card.id, scope, seed);
    if (!plan) return null;
    const after = previewCommands(p, plan.commands, ctx);
    if (!after) return null;
    const g = after.project.planting;
    const ids = new Set(
      [...g.drifts, ...g.woody, ...g.matrix, ...g.plants, ...g.scatter].map((i) => i.speciesId),
    );
    return { ...plan, after, warnings: safetyLines(publicPlants().filter((s) => ids.has(s.id))) };
  }, [p, scope, seed, card]);
  const project = current ? p : (proposal?.after.project ?? p);
  return (
    <dialog class="try-style" ref={dialog} aria-label="Try a style" onCancel={close}>
      <header>
        {card ? (
          <button
            onClick={() => {
              remember(card.id);
              pick(undefined);
              compare(false);
              view(false);
            }}
          >
            Styles
          </button>
        ) : (
          <h2>Try a style</h2>
        )}
        {!card && (
          <>
            <select
              aria-label="Style group"
              value={family}
              onChange={(e) => filter(e.currentTarget.value)}
            >
              <option value="">
                {curated ? (uncertain ? 'Layouts' : 'Site matches') : 'All styles'}
              </option>
              {curated && <option value="other">Other styles</option>}
              {families.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            {p.planting.beds.length > 0 && (
              <select
                aria-label="Area"
                value={scope}
                onChange={(e) => select(e.currentTarget.value)}
              >
                <option value="yard">Open yard</option>
                {p.planting.beds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label ?? b.id}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
        {proposal && (
          <>
            <button aria-pressed={current} onClick={() => compare(true)}>
              Current
            </button>
            <button aria-pressed={!current} onClick={() => compare(false)}>
              Style
            </button>
            <button onClick={() => view(!three)}>{three ? 'Plan' : '3D'}</button>
          </>
        )}
        <button onClick={close}>Cancel</button>
      </header>
      <Inclusion />
      <NoCare plan={project} />
      {!card ? (
        <div class={curated && !family ? 'style-grid compact' : 'style-grid'}>
          {gardenStyles
            .filter((c) =>
              !family
                ? !curated || suggested(c)
                : family === 'other'
                  ? !suggested(c)
                  : c.family === family,
            )
            .sort((a, b) => rank(a) - rank(b) || Number(b.preview) - Number(a.preview))
            .map((c) => (
              <button
                key={c.id}
                aria-current={
                  (uncertain ? undefined : (ranked[0] ?? last)) === c.id ? 'true' : undefined
                }
                data-testid={`try-${c.id}`}
                onClick={() => pick(c)}
              >
                {styleAvailable(p, c) ? (
                  <Thumbnail p={p} card={c} scope={scope} />
                ) : (
                  <span class="style-placeholder" aria-hidden="true" />
                )}
                <strong>{c.name}</strong>
                {ranked[0] === c.id && c.id === 'bog-garden' && (
                  <small>For a rain garden, see ready-made plans.</small>
                )}
                <small>
                  {!styleAvailable(p, c)
                    ? 'Preview not ready'
                    : !p.site.defaults.noCare
                      ? (looks[c.id] ?? c.note)
                      : uncertain
                        ? 'Layout only'
                        : ranked[0] === c.id
                          ? 'Best fit for this site'
                          : ranked.includes(c.id)
                            ? 'Also fits this site'
                            : 'Too few matching plants here'}
                </small>
              </button>
            ))}
        </div>
      ) : proposal ? (
        <>
          <div class="stage style-stage" data-seed={seed}>
            {three ? (
              <Suspense fallback="Loading 3D…">
                <Scene preview={project} />
              </Suspense>
            ) : (
              <div inert style={{ position: 'absolute', inset: 0 }}>
                <PlanCanvas month={7} preview={project} />
              </div>
            )}
          </div>
          {placedCrops(project).length > 0 && (
            <div class="crop-preview">
              {placedCrops(project).map((c) => (
                <div key={c.id}>
                  <strong>{c.commonName} · Non-native</strong>
                  <Warnings c={c} />
                </div>
              ))}
            </div>
          )}
          <footer>
            <div aria-live="polite">
              {proposal.note}
              {three && (uncertain ? '' : ' · July, mature size')}
              {!proposal.care && (
                <small class="style-note">
                  {card.roles.drift
                    ? card.note
                    : placedCrops(project).length
                      ? null
                      : looks[card.id]
                        ? 'Michigan native plants only.'
                        : card.note}
                </small>
              )}
            </div>
            <div class="style-actions">
              <button
                onClick={() => {
                  reseed(seed + 1);
                  compare(false);
                }}
              >
                Regenerate
              </button>
              <button
                class="primary"
                disabled={current || uncertain || !!(proposal.care && !proposal.care.chosen.length)}
                onClick={() => {
                  if (run(proposal.commands, card.name)) {
                    // Keep the preview's age. Year three would immediately clear annual rows.
                    setState({
                      selected: null,
                      fitRev: st.fitRev + 1,
                      age: 'mature',
                      ...(card.id === 'rosarium' ? { shell: { ...st.shell, numbers: true } } : {}),
                    });
                    close();
                  }
                }}
              >
                Apply
              </button>
            </div>
            <div class="style-warnings">
              {proposal.warnings.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
          </footer>
        </>
      ) : (
        <article>
          <h2>{card.name}</h2>
          <p>{card.description}</p>
          {!(p.options.includeNonNative && card.id === 'kitchen-garden') && <p>{card.note}</p>}
          {styleAvailable(p, card) ? (
            <>
              <p role="status">This style doesn’t fit here. Try another area or style.</p>
              {p.planting.beds.length > 0 && (
                <label>
                  Area{' '}
                  <select value={scope} onChange={(e) => select(e.currentTarget.value)}>
                    <option value="yard">Open yard</option>
                    {p.planting.beds.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label ?? b.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            'Preview not ready'
          )}
        </article>
      )}
    </dialog>
  );
}
