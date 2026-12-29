import type { Project } from '@fstg/schemas';
import { careChecked, careEvidence } from '@fstg/engine';
import { useState } from 'preact/hooks';
import { species } from '@fstg/region-us-mi-se';
import { sources } from '../core/care';
import { run, useStore } from './store';
import './noCare.css';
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
        No mowing, weeding or watering after year 2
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
          {missing && (
            <p>“Not sure” gives a tentative match. Check light and soil before buying.</p>
          )}
          <p>
            Water as needed and pull weeds for the first one or two growing seasons.{' '}
            <a href={sources['MSU planting']} target="_blank" rel="noreferrer">
              MSU Extension
            </a>{' '}
            · Checked {careChecked}
          </p>
          {ids.size > 0 ? (
            <p>
              Care after year 2:{' '}
              {cuts.length ? (
                <>
                  cut back dead blades in late winter.{' '}
                  {cuts.map((url) => (
                    <a href={url} target="_blank" rel="noreferrer">
                      {url.includes('Sedges') ? 'Sedges' : 'Grasses'} · {careChecked}{' '}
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
          <details>
            <summary>Left out (not enough data to be sure): {excluded.length} plants</summary>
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
                          {new URL(url).hostname}{' '}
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
