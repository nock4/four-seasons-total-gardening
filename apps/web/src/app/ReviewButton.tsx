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
          set(reviewPlan(session, ctx));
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
          {result &&
            (['Wildlife', 'Looks', 'Fit'] as const).map((section) => (
              <details key={section} open={section === 'Wildlife'}>
                <summary>
                  {section}
                  {section === 'Fit' && result.findings.some((f) => f.severity === 'warning')
                    ? ' · Check conditions'
                    : ''}
                </summary>
                {result.findings
                  .filter((f) => f.section === section)
                  .map(({ severity, sentence, why, sources, proposal }, index) => (
                    <article key={index}>
                      <small class={severity === 'warning' ? 'warn' : 'muted'}>
                        {
                          {
                            warning: 'Check',
                            suggestion: 'Suggestion',
                            strength: 'Strength',
                            note: 'Note',
                          }[severity]
                        }
                      </small>
                      <strong>{sentence}</strong>
                      <p>{why}</p>
                      <details class="small">
                        <summary>Sources</summary>
                        {sources.map((r, j) => (
                          <div key={j}>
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
                      {proposal && (
                        <button
                          onClick={() => {
                            const after = previewCommands(session.project, proposal.commands, ctx);
                            if (!after) return;
                            dialog.current?.close();
                            setState({
                              sheetOpen: false,
                              view: 'plan',
                              selected: null,
                              tool: 'select',
                              panel: 'details',
                              toast: null,
                              aiPreview: {
                                ...after,
                                ...proposal,
                                reviewFix: true,
                                swapSafety: proposal.safety,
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
              </details>
            ))}
        </dialog>
      )}
    </>
  );
}
