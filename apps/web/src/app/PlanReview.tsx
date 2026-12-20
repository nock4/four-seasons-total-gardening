import { useMemo } from 'preact/hooks';
import { validate, type PlanSession } from '@fstg/engine';
import { finish } from '../agent/planning';
import { affected, picture } from '../agent/images';
import { combined } from '../agent/planning';
import { catalog } from '../agent/review';
import type { AiData } from '../core/ai';

export function PlanReview({ plan, data }: { plan: PlanSession; data: AiData }) {
  const { audit, review } = useMemo(() => finish(plan, data), [plan, data]);
  const pair = useMemo(() => {
    const rect = affected(plan.base, plan.project, combined(plan, data).diff);
    return [
      picture({ project: plan.base, report: validate(plan.base, data.ctx) }, data.ctx, { rect }),
      picture(plan, data.ctx, { rect }),
    ];
  }, [plan, data]);
  return (
    <section class="plan-review small">
      <strong>Steps{plan.constraints?.phase ? ` · ${plan.constraints.phase}` : ''}</strong>
      <ol>
        {plan.steps.map((step) => (
          <li>{step.note}</li>
        ))}
      </ol>
      <strong>Constraint check</strong>
      {audit.map((a) => (
        <div class={a.ok ? '' : 'warn'}>
          {a.ok ? '✓' : '✗'} {a.label}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginBlock: 8 }}>
        {pair.map((p, i) => (
          <div style={{ flex: 1, minWidth: 0 }}>
            {i ? 'After' : 'Before'}
            <img
              style={{ width: '100%', display: 'block' }}
              alt={p.caption}
              src={'data:image/png;base64,' + p.image.data}
            />
          </div>
        ))}
      </div>
      <strong>Plant cautions</strong>
      {review.records.map((r) => (
        <div>
          {catalog.get(r.id)?.common ?? r.id}: {r.toxicity}{' '}
          {Array.isArray(r.cautions)
            ? r.cautions.map((c) => c.text).join(' ')
            : 'Cautions not checked.'}
        </div>
      ))}
    </section>
  );
}
