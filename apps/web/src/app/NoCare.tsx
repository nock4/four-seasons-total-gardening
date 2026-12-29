import type { Project } from '@fstg/schemas';
import { careChecked, careEvidence, fernSoil } from '@fstg/engine';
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
  const [edit, show] = useState(false);
  const missing = fields.some(([key]) => value[key] === undefined);
  const ids = new Set(
    plan
      ? [...plan.planting.matrix, ...plan.planting.scatter]
          .filter((i) => i.id.startsWith('nocare.'))
          .map((i) => i.speciesId)
      : [],
  );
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
        No mowing, weeding or watering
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
            <p>For “Not sure”, we favor plants that suit more conditions. Check before buying.</p>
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
              Care after year 2: no routine mowing, weeding or watering planned for this cover.
              Leave stems standing.
            </p>
          ) : (
            <p>
              Applies to new plans, not existing plants. Native cover replaces lawn across the
              garden.
            </p>
          )}
          <details>
            <summary>Left out: not enough data</summary>
            {species
              .filter((s) => !Object.hasOwn(careEvidence, s.id))
              .map((s) => s.commonName)
              .join(', ')}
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
                      : {fact.why} {id === 'cinnamon-fern' && <a href={fernSoil}>Soil</a>}
                    </p>
                  )
                );
              })}
              NC State Extension · Checked {careChecked}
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
