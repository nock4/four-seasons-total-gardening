import { placedCrops } from './Cultivated';
import { cropStage } from '@fstg/schemas';
import type { Project, Vec2 } from '@fstg/schemas';
import { pointOnSurface, shapeOf } from '@fstg/engine';
import { useMemo } from 'preact/hooks';
import { plantKey, darker, type KeyEntry } from '../core/key';
import { spotConditions } from '../core/plants';
import {
  bloomCalendar,
  gapSuggestions,
  months,
  monthState,
  stateNames,
  type MonthState,
} from '../core/seasons';
import { getState, setState, packSpecies, speciesById } from './store';
import './seasons.css';

import { monthLook } from '@fstg/render3d/look';
export function seasonalKey(entry: KeyEntry, month: number) {
  if (!month) return entry;
  const s = speciesById.get(entry.id);
  const state = monthState(s, month);
  const colour =
    state === 'bloom'
      ? s?.bloom.colour
      : state === 'green'
        ? s?.render.summerColour
        : state === 'standing'
          ? s?.appearance.winterColour
          : undefined;
  return {
    ...entry,
    colour: colour ?? (s ? monthLook(s, month).tint : 'var(--paper-2)'),
    edge: colour ? darker(colour) : 'var(--line-strong)',
  };
}

export const cropLabels: Record<ReturnType<typeof cropStage>, string> = {
  absent: 'Not planted yet',
  young: 'Just planted',
  growing: 'Growing',
  harvest: 'Harvest',
  cleared: 'Cleared for winter',
  unknown: 'No calendar yet',
};

export function SeasonBar({
  project,
  month,
  choose,
}: {
  project: Project;
  month: number;
  choose: (month: number) => void;
}) {
  const entries = useMemo(() => plantKey(project, null, speciesById), [project]);
  if (!entries.length && !project.starter) return null;
  const group = (state: MonthState) =>
    entries.filter((e) => monthState(speciesById.get(e.id), month) === state);
  const blooms = group('bloom');
  const today = new Date().getMonth() + 1;
  return (
    <section class="season-bar" aria-label="Four seasons">
      <div class="season-strip">
        <button onClick={() => choose(today)} aria-pressed={month === today}>
          Today
        </button>
        <select
          aria-label="Plan month"
          value={month}
          onChange={(e) => choose(Number(e.currentTarget.value))}
        >
          <option value="0">All seasons</option>
          {months.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
        <div class="season-months">
          <button class="all-seasons" onClick={() => choose(0)} aria-pressed={!month}>
            All seasons
          </button>
          {months.map((name, i) => (
            <button
              key={name}
              title={name}
              aria-pressed={month === i + 1}
              onClick={() => choose(i + 1)}
            >
              <span aria-hidden="true">{name.slice(0, 3)}</span>
              <span class="sr-only">{name}</span>
            </button>
          ))}
        </div>
        <button disabled={!!getState().aiPreview} onClick={() => setState({ winterBed: 0 })}>
          Winter ink
        </button>
      </div>
      {!!month && (
        <div class="season-key" aria-live="polite" data-testid="month-legend">
          {placedCrops(project)
            .filter((c) => c.harvest)
            .map((c) => (
              <span key={c.id}>
                {c.commonName}: {cropLabels[cropStage(c, month, 1)]}
              </span>
            ))}
          <span class="sr-only">{months[month - 1]}</span>
          {(Object.keys(stateNames) as MonthState[]).map((state) => {
            const n = group(state).length;
            if (!n) return null;
            return (
              <span key={state}>
                <i aria-hidden="true" class={`swatch-${state}`} />
                {state === 'unknown' && [12, 1, 2].includes(month)
                  ? `${n} without winter data`
                  : `${stateNames[state]} (${n})`}
              </span>
            );
          })}
          {!!blooms.length && (
            <div class="season-names">
              {blooms.map((e) => (
                <span key={e.id}>
                  <i
                    data-flower={e.id}
                    style={{ background: speciesById.get(e.id)?.bloom.colour }}
                  />
                  {e.n}. {e.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function BloomNotes({
  project,
  ids,
  polygon,
}: {
  project: Project;
  ids: Iterable<string | undefined>;
  polygon?: Vec2[];
}) {
  const plants = Array.from(ids).flatMap((id) => (id ? (speciesById.get(id) ?? []) : []));
  const { best, gaps } = bloomCalendar(plants);
  const beds = polygon ? [{ polygon, label: '' }] : project.planting.beds;
  const spots = beds.map((b, i) => ({
    name: b.label || `Bed ${i + 1}`,
    spot: spotConditions(project, pointOnSurface(shapeOf(b.polygon))),
  }));
  const name = (m: number) => months[m - 1];
  return (
    <section class="bloom-notes">
      <strong>Best months for bloom:</strong>{' '}
      {best.length ? best.map(name).join(' & ') : 'No blooms recorded'}
      {!!gaps.length && (
        <details>
          <summary>No recorded blooms in {gaps.map(name).join(', ')}</summary>
          {gaps.map((m) => {
            const match = spots
              .map((b) => ({ ...b, picks: gapSuggestions(packSpecies, m, b.spot) }))
              .find((b) => b.picks.length);
            return (
              <p key={m}>
                {name(m)}
                {match && !polygon ? ` in ${match.name}` : ''}: {match && 'Try '}
                {match
                  ? match.picks
                      .map(
                        (s) =>
                          s.commonName + (s.toxic.toxic === null ? ' (toxicity not checked)' : ''),
                      )
                      .join(', ')
                  : 'No match for the recorded conditions.'}
              </p>
            );
          })}
        </details>
      )}
    </section>
  );
}
