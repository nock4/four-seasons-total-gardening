import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Command, Species } from '@fstg/schemas';
import { findSwaps, swapItems } from '../core/swaps';
import { MONTHS } from '../core/plants';
import { fmtFtIn } from '../core/units';
import { previewCommands, diffPlans } from '../core/ai';
import { useStore, setState, ctx, allSpecies, toast } from './store';
import { FormMark } from './FormMark';
import './shapeSwap.css';
function heightChange(diff: number, feet: boolean) {
  const amount = Math.round(Math.abs(diff) * (feet ? 1 / 0.0254 : 100));
  return amount
    ? `${amount} ${feet ? 'in' : 'cm'} ${diff > 0 ? 'taller' : 'shorter'}`
    : 'Same height';
}
function shapeCopy(plant: Species, tag: string | undefined, near: string[]) {
  if (!tag) return 'Shape not checked.';
  const label = (t: string) => (t === 'button' ? 'round-button' : t.replaceAll('-', ' '));
  const contrasts = [...new Set(near)]
    .filter((t) => t !== tag)
    .map((t) =>
      t === 'tuft' ? 'grassy tufts' : t === 'groundcover' ? 'groundcover' : `${label(t)}s`,
    );
  const same = tag === plant.form.shape?.tags[0];
  return (
    (same
      ? `Same ${label(tag)} shape as ${plant.commonName}`
      : `The new shape is ${label(tag)} rather than ${label(plant.form.shape?.tags[0] ?? 'unknown')}`) +
    (contrasts.length
      ? `; ${same ? 'keeps contrast' : 'contrasts'} with nearby ${contrasts.join(' and ')}`
      : '') +
    '.'
  );
}

export function ShapeSwap({ plant, item }: { plant: Species; item?: string }) {
  const st = useStore(),
    session = st.session!;
  const [target, choose] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  const result = target ? findSwaps(session.project, target) : null;
  useLayoutEffect(() => {
    if (result) ref.current?.showModal();
  }, [target]);
  if (!plant.form.shape || !session) return null;
  const items = swapItems(session.project).filter((i) => i.speciesId === plant.id);
  const start = items.find((i) => i.id === (item ?? st.selected)) ?? items[0];
  const facts = (s: { height: number; bloom: number[] }) =>
    `${fmtFtIn(s.height, st.units)} tall · ${s.bloom.map((m) => MONTHS[m - 1]).join(', ') || 'Bloom not recorded'}`;
  function propose(to: string, name: string, safety: string) {
    if (st.aiPreview) return;
    const commands: Command[] = [{ type: 'swapSpecies', ids: [target], to }];
    const after = previewCommands(session.project, commands, ctx);
    if (!after) return toast('Could not preview this swap.', 'error');
    choose('');
    setState({
      infoId: null,
      selected: null,
      sheetOpen: false,
      view: 'plan',
      panel: 'details',
      tool: 'select',
      toast: null,
      aiPreview: {
        ...after,
        commands,
        note: `${plant.commonName} to ${name}`,
        swapSafety: safety,
        fixes: [],
        stale: false,
        diff: diffPlans(session, after, allSpecies, ctx),
      },
    });
  }
  return (
    <>
      <div class="shape-line small">
        <FormMark plant={plant} size={33} />
        <span>
          {plant.form.shape.tags.join(' / ')}
          {plant.form.shape.src === 'estimate' ? ' (estimate)' : ''}
        </span>
        {start && !st.aiPreview && (
          <button class="ghost" title="Sold out at the nursery?" onClick={() => choose(start.id)}>
            Find a swap
          </button>
        )}
      </div>
      {result && (
        <dialog
          class="shape-swap"
          aria-label="Find a swap"
          ref={ref}
          onCancel={() => choose('')}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div class="swap-head">
            <h2>Find a swap</h2>
            <button class="ghost" onClick={() => choose('')}>
              Close
            </button>
          </div>
          <section>
            <strong>
              <FormMark plant={plant} size={35} /> {plant.commonName}
            </strong>
            {items.length > 1 && (
              <select
                aria-label="Plant group"
                value={target}
                onChange={(e) => choose(e.currentTarget.value)}
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.id}
                  </option>
                ))}
              </select>
            )}
            <p>
              {facts(result.original)} · {result.original.safety}
            </p>
            <p>
              {result.candidates.length} Michigan options · Scroll to compare. Shapes and wildlife
              badges may be estimates.
              {result.unknown.length > 0 && ` Not marked: ${result.unknown.join(', ')}.`}
            </p>
            {result.neighbours.length > 0 && (
              <p>Neighbours on the right: {result.neighbours.map((n) => n.name).join(', ')}.</p>
            )}
          </section>
          {!result.candidates.length && <p>No match for the marked conditions.</p>}
          {result.candidates.map((c) => (
            <section key={c.id} class="swap-choice">
              <div class="shape-strip">
                <span>
                  <FormMark tag={c.shape?.tags[0]} size={46} />
                </span>
                {result.neighbours.map((n) => (
                  <FormMark key={n.name} tag={n.shape.tags[0]} size={36} />
                ))}
                <strong>{c.name}</strong>
              </div>
              <p>
                {shapeCopy(
                  plant,
                  c.shape?.tags[0],
                  result.neighbours.map((n) => n.shape.tags[0]!),
                )}
              </p>
              <p>{facts(c)}</p>
              <p>
                {[
                  heightChange(c.height - plant.size.height, st.units === 'ft'),
                  ...result.original.bloom
                    .filter((m) => !c.bloom.includes(m))
                    .map((m) => `no ${MONTHS[m - 1]} bloom recorded`),
                  ...c.added.map((b) => `adds ${b.label}`),
                  ...c.lost.map((b) => `loses ${b.label}`),
                ].join(' · ')}
              </p>
              <p class="swap-risk">{c.safety}</p>
              <button class="primary" onClick={() => propose(c.id, c.name, c.safety)}>
                Preview swap
              </button>
            </section>
          ))}
        </dialog>
      )}
    </>
  );
}
