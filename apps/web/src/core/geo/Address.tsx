import { useEffect, useRef, useState } from 'preact/hooks';
import { googleSession, mapsKey, type Choice, type GoogleSpot } from './google';
import { matchesNumber, michigan, throttleWait, type Place } from '../aerial';

import './Address.css';

type Suggestion = (Place | Choice) & { title: string; detail: string };
let last: number | null = null;
let unavailable = false;
async function suggest(q: string, signal: AbortSignal) {
  const query = new URLSearchParams({
    q,
    limit: '5',
    lat: '42.73',
    lon: '-84.55',
    lang: 'en',
    bbox: [michigan.west, michigan.south, michigan.east, michigan.north].join(','),
  });
  const response = await fetch(`https://photon.komoot.io/api/?${query}`, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'origin',
  });
  if (!response.ok) throw new Error('No suggestions');
  const data = (await response.json()) as {
    features: { properties: Record<string, string>; geometry: { coordinates: number[] } }[];
  };
  const places: Suggestion[] = [];
  for (const feature of data.features) {
    const p = feature.properties;
    const [lon, lat] = feature.geometry.coordinates;
    if (
      p.countrycode !== 'US' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      !p.street ||
      !matchesNumber(q, p.housenumber ?? '')
    )
      continue;
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const label = [
      street,
      p.city || p.district || p.county,
      [p.state, p.postcode].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ');
    if (!places.some((r) => r.label === label))
      places.push({
        locality: /^(MI|Michigan)$/i.test(p.state)
          ? { county: p.county, municipality: p.city }
          : undefined,
        lat: lat!,
        lon: lon!,
        label,
        title: p.name || street,
        detail: p.name ? label : label.slice(street.length + 2),
      });
  }
  return places;
}

function Address({
  predictions,
  id,
  value,
  change,
  pick,
  busy,
}: {
  predictions: ReturnType<typeof googleSession>;
  id: string;
  value: string;
  change: (text: string) => void;
  pick: (place: Place | Choice) => void;
  busy: boolean;
}) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const pending = useRef<AbortController | null>(null);
  const close = () => {
    pending.current?.abort();
    setItems([]);
    setActive(-1);
  };
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (busy) close();
  }, [busy]);
  const edit = (text: string) => {
    close();
    change(text);
    const q = text.trim();
    if (q.length < 4 || unavailable || busy) return;
    const ctl = new AbortController();
    pending.current = ctl;
    const timer = setTimeout(
      async () => {
        last = Date.now();
        try {
          const results = mapsKey
            ? (await predictions(q)).map((p) => ({
                ...p,
                title: p.label.split(',')[0]!,
                detail: p.label.split(',').slice(1).join(','),
              }))
            : await suggest(q, ctl.signal);
          if (!ctl.signal.aborted) setItems(results);
        } catch {
          if (!mapsKey && !ctl.signal.aborted) unavailable = true;
        }
      },
      Math.max(400, throttleWait(last, Date.now())),
    );
    ctl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  };
  const choose = (p: Place | Choice) => {
    close();
    input.current?.blur();
    pick(p);
  };
  const open = items.length > 0;
  const list = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const sheet = input.current?.closest<HTMLElement>('.aerial-dialog');
    const fit = () => {
      const field = input.current,
        popup = menu.current;
      if (!field || !popup) return;
      if (sheet) {
        const height = viewport?.height ?? window.innerHeight;
        const bottom = (viewport?.offsetTop ?? 0) + height;
        sheet.style.marginBottom = `${Math.max(0, window.innerHeight - bottom)}px`;
        sheet.style.maxHeight = `${height - 24}px`;
        popup.style.maxHeight = `${Math.min(400, height * 0.5)}px`;
        field.parentElement?.scrollIntoView({ block: 'nearest' });
        return;
      }
      const rect = field.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const below = top + (viewport?.height ?? window.innerHeight) - rect.bottom;
      const above = rect.top - top;
      const up = below < 150 && above > below;
      popup.dataset.up = String(up);
      popup.style.maxHeight = `${Math.max(64, Math.min(320, (up ? above : below) - 10))}px`;
      popup.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      sheet?.style.removeProperty('margin-bottom');
      sheet?.style.removeProperty('max-height');
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
    };
  }, [open]);
  return (
    <div class="field" style={{ minWidth: 0 }}>
      <label for={id}>{id === 'fr-address' ? 'Your address' : 'Address'}</label>
      <div class="address-anchor">
        <input
          ref={input}
          type="text"
          id={id}
          data-testid={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={list}
          aria-activedescendant={active < 0 ? undefined : `${id}-${active}`}
          disabled={busy}
          value={value}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Street, town, state"
          style={{ fontSize: '17px' }}
          onInput={(e) => edit(e.currentTarget.value)}
          onBlur={close}
          onKeyDown={(e) => {
            if (e.isComposing) return;
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
            if (!open) return;
            if (e.key === 'Enter' && active >= 0) {
              e.preventDefault();
              choose(items[active]!);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const i =
                e.key === 'ArrowDown'
                  ? (active + 1) % items.length
                  : active <= 0
                    ? items.length - 1
                    : active - 1;
              setActive(i);
              document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        <div
          role="listbox"
          id={list}
          aria-label="Addresses"
          hidden={!open}
          ref={menu}
          class="address-options"
        >
          {mapsKey && open && <small role="presentation">Google Maps</small>}
          {items.map((p, i) => (
            <div
              key={p.label}
              role="option"
              id={`${id}-${i}`}
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
              >
                <path d="M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>
                <strong>{p.title}</strong>
                <small>{p.detail}</small>
              </span>
            </div>
          ))}
        </div>
      </div>
      <small class="muted">
        {mapsKey ? (
          'Google Maps receives your address as you type and the map views you open.'
        ) : (
          <>
            Suggestions by Photon ·{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
              © OpenStreetMap contributors
            </a>
          </>
        )}
      </small>
    </div>
  );
}

export function AddressSearch({
  first = false,
  busy,
  pick,
  google,
}: {
  first?: boolean;
  busy: boolean;
  pick: (p: Place) => void;
  google: (spot: GoogleSpot) => void;
}) {
  const [q, setQ] = useState('');
  const [predictions] = useState(() => googleSession());
  const [results, setResults] = useState<(Place | Choice)[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const current = useRef(0);
  useEffect(
    () => () => {
      current.current++;
    },
    [],
  );
  const choose = async (p: Place | Choice) => {
    setQ(p.label);
    setResults([]);
    setError('');
    if (!('pick' in p)) return pick(p);
    const id = ++current.current;
    setStatus('Finding your house…');
    try {
      const spot = await p.pick();
      if (id === current.current) google(spot);
    } catch {
      setError('Couldn’t open that address. Search again.');
    } finally {
      setStatus('');
    }
  };
  const search = async () => {
    const input = q.trim();
    setResults([]);
    setError('');
    if (input.length < 4) return setError('Type a street address with the town.');
    const id = ++current.current;
    setStatus('Searching…');
    try {
      const list = mapsKey
        ? await predictions(input)
        : await (await import('../../app/Backdrop')).lookUp(input);
      if (id !== current.current) return;
      setResults(list.slice(0, 5));
      if (!list.length) setError('No matching address. Check the house number, town and ZIP code.');
    } catch {
      setError('Couldn’t search right now. Check your connection.');
    } finally {
      setStatus('');
    }
  };
  const disabled = busy || !!status;
  return (
    <>
      <form
        class={first ? 'fr-search' : 'aerial-search'}
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) void search();
        }}
      >
        <Address
          predictions={predictions}
          id={first ? 'fr-address' : 'aerial-address'}
          value={q}
          busy={disabled}
          change={(text) => {
            setQ(text);
            setResults([]);
            setError('');
          }}
          pick={choose}
        />
        <button
          class={first ? 'primary big' : 'primary'}
          type="submit"
          disabled={disabled}
          onMouseDown={(e) => {
            // Don't collapse the sheet under a pointer before the click lands.
            if (!first && e.currentTarget.form?.querySelector('[aria-expanded="true"]'))
              e.preventDefault();
          }}
        >
          {first ? 'Show my yard' : 'Search'}
        </button>
      </form>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {!!results.length && (
        <ul class="aerial-results" aria-label="Matches">
          {results.map((r, i) => (
            <li key={i}>
              <button disabled={disabled} data-testid="aerial-use" onClick={() => void choose(r)}>
                {r.label}
              </button>
            </li>
          ))}
          {mapsKey && <li>Google Maps</li>}
        </ul>
      )}
    </>
  );
}
