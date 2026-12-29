import type { Project } from '@fstg/schemas';
import {
  careChecked as checkedISO,
  careEvidence,
  carePublisher,
  careStillFits,
  tentativeCare,
} from '@fstg/engine';
import { useState } from 'preact/hooks';
import { species } from '@fstg/region-us-mi-se';
import { sources } from '../core/care';
import { ctx, run, useStore } from './store';
import './noCare.css';
const careChecked = new Date(checkedISO).toLocaleDateString('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});
type Defaults = Project['site']['defaults'];
const fields = [
  [
    'sunHours',
    'Direct sun each day',
    [
      [2, 'Under 3 hours'],
      [4, '3 to 5 hours'],
      [7, '6 hours or more'],
    ],
  ],
  [
    'texture',
    'What does damp soil feel like?',
    [
      ['sand', 'Gritty, like sand'],
      ['loam', 'Crumbly loam'],
      ['clay', 'Sticky clay'],
    ],
  ],
  [
    'drainage',
    'After rain, does water drain away?',
    [
      ['well', 'Quickly'],
      ['moderate', 'Slowly'],
      ['poor', 'Puddles stay'],
    ],
  ],
  [
    'moisture',
    'Between rains, the soil is…',
    [
      ['dry', 'Dry'],
      ['medium', 'Slightly damp'],
      ['wet', 'Wet'],
    ],
  ],
] as const;
export function CareSetting({
  value,
  onChange,
  plan,
}: {
  value: Defaults;
  onChange: (d: Defaults) => void;
  plan?: Project;
}) {
  const excluded = species.filter((s) => !Object.hasOwn(careEvidence, s.id));
  const [edit, show] = useState(false);
  const missing = fields.some(([key]) => value[key] === undefined);
  const ids = new Set(
    plan
      ? [...plan.planting.matrix, ...plan.planting.scatter]
          .filter((i) => i.id.startsWith('nocare.'))
          .map((i) => i.speciesId)
      : [],
  );
  const cuts = [...new Set([...ids].flatMap((id) => careEvidence[id]?.cut ?? []))];
  return (
    <div class="no-care">
      <label class="crop-option">
        <input
          type="checkbox"
          checked={!!value.noCare}
          onChange={(e) => {
            const noCare = e.currentTarget.checked;
            show(noCare && missing);
            onChange({ ...value, noCare });
          }}
        />
        No mowing, weeding or watering once established
      </label>
      {value.noCare && (
        <div class="care-site">
          <button aria-expanded={edit} onClick={() => show(!edit)}>
            {edit ? 'Done with site details' : 'Site details'}
          </button>
          {edit && (
            <>
              <div class="care-fields">
                {fields.map(([key, name, choices]) => (
                  <label key={key}>
                    {name}
                    <select
                      value={value[key] ?? ''}
                      onChange={(e) => {
                        const v = e.currentTarget.value,
                          d = { ...value };
                        if (!v) delete d[key];
                        else Object.assign(d, { [key]: key === 'sunHours' ? Number(v) : v });
                        onChange(d);
                      }}
                    >
                      <option value="">Not sure</option>
                      {choices.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <a
                href="https://hgic.clemson.edu/factsheet/soil-texture-analysis-the-jar-test/"
                target="_blank"
                rel="noreferrer"
              >
                Check soil in a jar · Clemson Extension
              </a>{' '}
              · Checked {careChecked}
            </>
          )}
          {missing && <p>{tentativeCare}</p>}
          <p>
            Plan on watering and weeding for the first one or two seasons. Occasional weeding may
            still be needed.{' '}
            <a href={sources['MSU planting']} target="_blank" rel="noreferrer">
              MSU Extension
            </a>{' '}
            · Checked {careChecked}
          </p>
          {plan && ids.size > 0 && !careStillFits(plan, ctx) ? (
            <p>Site conditions changed. Recheck the planting before relying on this schedule.</p>
          ) : ids.size > 0 ? (
            <p>
              Native cover:{' '}
              {cuts.length ? (
                <>
                  cut back dead blades in late winter.{' '}
                  {cuts.map((url) => (
                    <a href={url} target="_blank" rel="noreferrer">
                      {carePublisher(url)} · {careChecked}{' '}
                    </a>
                  ))}
                </>
              ) : (
                'no routine jobs planned for this cover.'
              )}
            </p>
          ) : (
            <p>
              New plans use native cover where we have a match. Existing plants keep their usual
              care.
            </p>
          )}
          {ids.has('prairie-smoke') && (
            <p>
              Prairie smoke needs a moist spring. Skip it if spring is dry.{' '}
              <a href={careEvidence['prairie-smoke']!.url} target="_blank" rel="noreferrer">
                UW Extension · {careChecked}
              </a>
            </p>
          )}
          <details>
            <summary>Across the catalog: {excluded.length} plants without a care review</summary>
            {excluded.map((s) => s.commonName).join(', ')}
          </details>
          {!!ids.size && (
            <details>
              <summary>Why these plants?</summary>
              {Array.from(ids).map((id) => {
                const fact = careEvidence[id];
                return (
                  fact && (
                    <p key={id}>
                      <a href={fact.url} target="_blank" rel="noreferrer">
                        {species.find((s) => s.id === id)?.commonName}
                      </a>
                      : {fact.why}{' '}
                      {fact.refs.map((url) => (
                        <a href={url} target="_blank" rel="noreferrer">
                          {carePublisher(url)}{' '}
                        </a>
                      ))}
                    </p>
                  )
                );
              })}
              Checked {careChecked}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
export function NoCare({ plan }: { plan?: Project }) {
  const p = useStore().session!.project;
  return (
    <CareSetting
      value={p.site.defaults}
      plan={plan ?? p}
      onChange={(value) => run([{ type: 'setSiteFact', fact: 'defaults', value }], 'Site details')}
    />
  );
}
