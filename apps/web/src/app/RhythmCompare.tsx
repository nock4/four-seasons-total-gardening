import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { suggestRhythms, rhythms } from '@fstg/engine';
import { drawPlan } from '../agent/images';
import { previewCommands, diffPlans } from '../core/ai';
import { useStore, setState, ctx, allSpecies } from './store';
import './rhythm.css';

export function RhythmCompare({ bedId }: { bedId: string }) {
  const st = useStore(),
    session = st.session!,
    p = session.project;
  const bed = p.planting.beds.findIndex((b) => b.id === bedId) + 1;
  const [pins, pin] = useState<string[]>([]),
    [selected, choose] = useState('echo');
  const dialog = useRef<HTMLDialogElement>(null);
  const { groups, plans } = useMemo(() => {
    const { groups, alternatives } = suggestRhythms(p, ctx, bedId, [
      ...pins,
      ...st.locked.filter((id) => p.planting.drifts.some((d) => d.id === id)),
    ]);
    return {
      groups,
      plans: alternatives.map((a) => ({ ...a, after: previewCommands(p, a.commands, ctx)! })),
    };
  }, [p, bedId, pins, st.locked]);
  const cards = [
    { id: 'now', text: 'Your planting today', plan: session },
    ...plans.map((a) => ({ id: a.rhythm, text: rhythms[a.rhythm], plan: a.after })),
  ];
  const picked = plans.find((a) => a.rhythm === selected);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useLayoutEffect(() => {
    dialog.current
      ?.querySelectorAll('canvas')
      .forEach((el, i) => drawPlan(cards[i]!.plan, ctx, { bed }, el, undefined, st.units));
  }, [plans, bed]);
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
        commands,
        note: `${rhythms[rhythm]}. Same plants and counts.`,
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
          <div class="rhythm-plans">
            {cards.map(({ id, text }) => (
              <button key={id} aria-pressed={id === selected} onClick={() => choose(id)}>
                <em>{id}</em>
                <canvas aria-label={text} />
                <span>{text}</span>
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
              const on = pins.includes(g.id);
              const s = allSpecies.find((s) => s.id === g.speciesId);
              return (
                <button
                  key={g.id}
                  aria-pressed={on}
                  onClick={() => {
                    pin(on ? pins.filter((id) => id !== g.id) : [...pins, g.id]);
                    choose('echo');
                  }}
                >
                  {on ? 'Pinned · ' : ''}
                  {g.count} {s?.commonName ?? 'Custom plant'}
                  {s?.toxic.toxic ? ' · Toxic' : ''}
                </button>
              );
            })}
          </div>
        </>
      )}
    </dialog>
  );
}
