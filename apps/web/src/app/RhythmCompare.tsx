import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { bedCoverage, compute, suggestRhythms, rhythms } from '@fstg/engine';
import { drawPlan } from '../agent/images';
import { previewCommands, diffPlans } from '../core/ai';
import { plantKey } from '../core/key';
import { useStore, setState, ctx, allSpecies, speciesById } from './store';
import './rhythm.css';

export function RhythmCompare({ bedId }: { bedId: string }) {
  const st = useStore(),
    session = st.session!,
    p = session.project;
  const bed = p.planting.beds.findIndex((b) => b.id === bedId) + 1;
  const [pins, pin] = useState<string[]>([]),
    [selected, choose] = useState('echo');
  const dialog = useRef<HTMLDialogElement>(null),
    rail = useRef<HTMLDivElement>(null);
  const { groups, plans, cards, key, fixed, legend } = useMemo(() => {
    const locked = st.locked.length
      ? suggestRhythms(p, ctx, bedId)
          .groups.filter((g) => st.locked.includes(g.id))
          .map((g) => g.id)
      : [];
    const fixed = [...pins, ...locked];
    const { groups, alternatives, counts } = suggestRhythms(p, ctx, bedId, fixed);
    const key = plantKey(p, session.report.totals, speciesById);
    const legend = Object.entries(counts).map(([id, count]) => ({
      id,
      count,
      entry: key.find((e) => e.id === id)!,
    }));
    const current = compute(p, ctx);
    const plans = alternatives.map((a) => {
      const after = previewCommands(p, a.commands, ctx)!;
      const next = compute(after.project, ctx);
      const held = groups
        .filter((g) => {
          if (
            fixed.includes(g.id) ||
            a.commands.some((cmd) => cmd.type === 'removeItem' && cmd.id === g.id)
          )
            return false;
          const floor = current.matrix.find((m) => m.id === g.id);
          return (
            !floor ||
            JSON.stringify(floor.shape) ===
              JSON.stringify(next.matrix.find((m) => m.id === g.id)?.shape)
          );
        })
        .map((g) => {
          const s = speciesById.get(g.speciesId);
          return `${s?.commonName ?? 'Custom plant'}: ${p.planting.woody.some((w) => w.id === g.id) ? 'woody plant' : g.speciesId.startsWith('user:') ? 'custom plant' : 'no other fit at this spacing and site'}`;
        });
      const matrix = next.matrix.some((m) => m.count && counts[m.speciesId]);
      return {
        ...a,
        after,
        held,
        text:
          a.rhythm === 'scatter' && matrix
            ? 'Flowers in pockets through the groundcover'
            : rhythms[a.rhythm],
      };
    });
    const cards = [
      { id: 'now', text: 'Your planting today', plan: session, held: [] },
      ...plans.map((a) => ({ id: a.rhythm, text: a.text, plan: a.after, held: a.held })),
    ].map((card) => ({ ...card, coverage: bedCoverage(card.plan.project, ctx, bedId) }));
    return { groups, plans, cards, key, fixed, legend };
  }, [session, bedId, pins, st.locked]);
  const active = cards.some((c) => c.id === selected) ? selected : 'now';
  const picked = plans.find((a) => a.rhythm === active);
  function select(id: string) {
    choose(id);
    const el = rail.current;
    if (el && el.scrollWidth > el.clientWidth)
      el.scrollLeft = cards.findIndex((c) => c.id === id) * (el.clientWidth + 10);
  }
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useLayoutEffect(() => {
    dialog.current
      ?.querySelectorAll('canvas')
      .forEach((el, i) =>
        drawPlan(cards[i]!.plan, ctx, { bed }, el, undefined, st.units, { key, pins: fixed }),
      );
    select(active);
  }, [cards, bed]);
  const close = () => setState({ rhythmBed: undefined });
  function preview() {
    if (!picked || st.aiPreview) return;
    const { after, commands, rhythm } = picked;
    setState({
      rhythmBed: undefined,
      selected: null,
      sheetOpen: false,
      view: 'plan',
      panel: 'details',
      tool: 'select',
      toast: null,
      aiPreview: {
        ...after,
        rhythmBed: bedId,
        commands,
        note: `${rhythm[0]!.toUpperCase() + rhythm.slice(1)} · Same plants and counts`,
        fixes: [],
        stale: false,
        diff: diffPlans(session, after, allSpecies, ctx),
      },
    });
  }
  return (
    <dialog
      class="rhythm"
      aria-label="Try another rhythm"
      ref={dialog}
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div class="swap-head">
        <h2>{p.planting.beds[bed - 1]?.label || `Bed ${bed}`} · Rhythm</h2>
        <button class="ghost" onClick={close}>
          Close
        </button>
      </div>
      {plans.length ? (
        <>
          <div class="rhythm-tabs">
            {cards.map((c) => (
              <button key={c.id} aria-pressed={active === c.id} onClick={() => select(c.id)}>
                {c.id}
              </button>
            ))}
          </div>
          <div
            class="rhythm-plans"
            ref={rail}
            onScroll={(e) => {
              const el = e.currentTarget;
              const card = cards[Math.round(el.scrollLeft / (el.clientWidth + 10))];
              if (card) choose(card.id);
            }}
          >
            {cards.map(({ id, text, coverage, held }) => (
              <button key={id} aria-pressed={id === active} onClick={() => select(id)}>
                <span class="rhythm-title">
                  <em>{id}</em>
                  <span>{coverage}% planted</span>
                </span>
                <canvas aria-label={text} />
                <span class="rhythm-counts">
                  {legend.map(({ id, entry, count }) => (
                    <span key={id} title={entry.name} aria-label={`${count} ${entry.name}`}>
                      <i style={{ background: entry.colour, borderColor: entry.edge }} />
                      {count}
                    </span>
                  ))}
                </span>
                <span>{text}</span>
                {coverage < cards[0]!.coverage - 10 && <strong>More bare ground than now</strong>}
                {held.map((reason) => (
                  <small key={reason}>Stayed in place: {reason}</small>
                ))}
              </button>
            ))}
          </div>
          <div class="rhythm-choice">
            {picked ? (
              <button class="primary" onClick={preview}>
                Preview {picked.rhythm}
              </button>
            ) : (
              <button onClick={close}>Keep this plan</button>
            )}
            <span>Same plants and counts</span>
          </div>
        </>
      ) : (
        <p>This bed only fits one good arrangement.</p>
      )}
      {groups.length > 0 && (
        <>
          <h3>Pin a group to keep it in place</h3>
          <div class="rhythm-pins">
            {groups.map((g) => {
              const on = fixed.includes(g.id),
                s = speciesById.get(g.speciesId),
                entry = key.find((e) => e.id === g.speciesId)!;
              return (
                <button
                  key={g.id}
                  disabled={st.locked.includes(g.id)}
                  aria-pressed={on}
                  onClick={() => pin(on ? pins.filter((id) => id !== g.id) : [...pins, g.id])}
                >
                  <i style={{ background: entry.colour, borderColor: entry.edge }} />
                  {on ? 'Pinned · ' : ''}
                  {g.count} {s?.commonName ?? 'Custom plant'}
                  {s?.toxic.toxic ? ' · Toxic' : ''}
                  {s?.cautions?.length ? ` · ${s.cautions.join(', ')}` : ''}
                </button>
              );
            })}
          </div>
        </>
      )}
    </dialog>
  );
}
