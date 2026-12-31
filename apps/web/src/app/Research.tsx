import { useState, useEffect } from 'preact/hooks';
const nudges = new Set<string>();
export function queueSuggestion(id: string) {
  try {
    if (!localStorage.getItem('suggest:' + id)) nudges.add(id);
  } catch {
    /* optional */
  }
}
import type { UserPlant } from '@fstg/schemas';
import { suggestion } from '../core/userPlants';
import { toast } from './store';
export function Research({ plant: p, preview = false }: { plant: UserPlant; preview?: boolean }) {
  const [show, setShow] = useState(!preview && nudges.has(p.id));
  useEffect(() => {
    if (show) {
      nudges.delete(p.id);
      try {
        localStorage.setItem('suggest:' + p.id, '1');
      } catch {
        /* optional */
      }
    }
  }, [show, p.id]);
  const { json, url, copy } = suggestion(p);
  const link = (i: number) => {
    const s = p.sources?.[i];
    return (
      s && (
        <a target="_blank" rel="noreferrer" href={s.url}>
          {s.publisher || s.title || new URL(s.url).hostname} · {s.accessed}
        </a>
      )
    );
  };
  return (
    <section class="small" style={{ overflowWrap: 'anywhere' }}>
      {show && (
        <p>
          Others could use this plant.{' '}
          <a href={url} target="_blank" rel="noreferrer">
            Suggest it for everyone
          </a>{' '}
          <button aria-label="Dismiss suggestion" onClick={() => setShow(false)}>
            ×
          </button>
        </p>
      )}
      {preview && (
        <strong>
          {p.commonName} · {p.scientificName} · not reviewed
        </strong>
      )}
      {p.hazards?.map((h) => (
        <p>
          <strong>{h.text}</strong> {link(h.sourceIndex)}
        </p>
      ))}
      {p.researchedBy && (
        <>
          {!p.hazards?.length && <p>Safety: Not checked yet</p>}
          {p.nativity && (
            <p>
              {p.researchedBy === 'ai' ? 'Your AI says' : 'Your entry'}:{' '}
              {
                {
                  'michigan-native': 'Michigan native',
                  'us-native': 'US native',
                  'not-native': 'Not native',
                  unknown: 'Native range unknown',
                }[p.nativity.status]
              }
              . {p.nativity.note} {p.citations?.nativity?.map(link)}
            </p>
          )}
          {p.sources?.map((_, i) => (
            <p>
              {Object.entries(p.citations ?? {})
                .filter(([k, v]) => k !== 'nativity' && k !== 'hazards' && v.includes(i))
                .map(([k]) => {
                  const value = p[k as keyof UserPlant];
                  return `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${Array.isArray(value) ? value.join(', ') : value}${typeof value === 'number' ? ' m' : ''}`;
                })
                .join(' · ')}{' '}
              {link(i)}
            </p>
          ))}
        </>
      )}
      {!preview && (
        <>
          <p>
            A person reviews public suggestions on GitHub. Only plant details and sources are
            shared, not your garden, notes or photo.
          </p>
          {copy && (
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(json)
                  .then(() => toast('Copied. Paste into the plant record.'))
              }
            >
              Copy suggestion
            </button>
          )}
          <a href={url} target="_blank" rel="noreferrer">
            Suggest this plant for everyone
          </a>{' '}
          ·{' '}
          <a
            download={`${p.id.slice(5)}.fstg-plant.json`}
            href={'data:application/json;charset=utf-8,' + encodeURIComponent(json)}
          >
            Download plant file
          </a>
        </>
      )}
    </section>
  );
}
