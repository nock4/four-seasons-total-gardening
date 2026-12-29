import { useState, useRef, useLayoutEffect } from 'preact/hooks';
import { reviewPlan } from '../core/planReview';
import { previewCommands } from '../core/ai';
import { useStore, setState, ctx } from './store';
import './review.css';
export function ReviewButton() {
  const st = useStore(),
    dialog = useRef<HTMLDialogElement>(null);
  const [result, set] = useState<ReturnType<typeof reviewPlan>>();
  useLayoutEffect(() => {
    if (result) dialog.current?.showModal();
  }, [result]);
  const session = st.session;
  if (!session || st.aiPreview) return null;
  return (
    <>
      <button
        onClick={() => {
          set(reviewPlan(session, ctx, st.units));
        }}
      >
        Review my plan
      </button>
      {result && (
        <dialog
          class="garden-review"
          ref={dialog}
          aria-label="Plan review"
          onClose={() => set(undefined)}
        >
          <header>
            <h2>Plan review</h2>
            <button onClick={() => dialog.current?.close()}>Close</button>
          </header>
          {result.findings.map(({ section, severity, sentence, why, sources, proposal }, index) => (
            <article key={index}>
              <small class={severity === 'warning' ? 'warn' : 'muted'}>
                {
                  {
                    warning: 'Check',
                    suggestion: 'Suggestion',
                    strength: 'Strength',
                    note: 'Note',
                  }[severity]
                }{' '}
                · {section}
              </small>
              <strong>{sentence}</strong>
              <p>{why}</p>
              {sources.slice(0, 1).map((r) => (
                <div class="small muted">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.source}
                    </a>
                  ) : (
                    r.source
                  )}
                  {r.checked && ` · checked ${r.checked}`}
                </div>
              ))}
              {sources.length > 1 && (
                <details class="small">
                  <summary>More sources</summary>
                  {sources.slice(1).map((r) => (
                    <div>
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer">
                          {r.source}
                        </a>
                      ) : (
                        r.source
                      )}
                      {r.checked && ` · checked ${r.checked}`}
                    </div>
                  ))}
                </details>
              )}
              {proposal && (
                <button
                  onClick={() => {
                    const after = previewCommands(session.project, proposal.commands, ctx);
                    if (!after) return;
                    dialog.current?.close();
                    setState({
                      sheetOpen: false,
                      sunStudy: null,
                      view: 'plan',
                      selected: null,
                      tool: 'select',
                      panel: 'details',
                      toast: null,
                      aiPreview: {
                        ...after,
                        ...proposal,
                        reviewFix: true,

                        fixes: [],
                        stale: false,
                      },
                    });
                  }}
                >
                  Fix it
                </button>
              )}
            </article>
          ))}
        </dialog>
      )}
    </>
  );
}
