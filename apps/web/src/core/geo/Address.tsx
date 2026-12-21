import { useEffect, useRef, useState } from 'preact/hooks';
import { throttleWait, type Place } from '../aerial';

let last: number | null = null;
let unavailable = false;
async function suggest(q: string, signal: AbortSignal) {
  const query = new URLSearchParams({ q, limit: '5', lat: '42.73', lon: '-84.55', lang: 'en' });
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
  const places: Place[] = [];
  for (const feature of data.features) {
    const p = feature.properties;
    const [lon, lat] = feature.geometry.coordinates;
    if (p.countrycode !== 'US' || !Number.isFinite(lat) || !Number.isFinite(lon) || !p.street)
      continue;
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const label = [
      street,
      p.city || p.district || p.county,
      [p.state, p.postcode].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ');
    if (!places.some((r) => r.label === label)) places.push({ lat: lat!, lon: lon!, label });
  }
  return places;
}

export function Address({
  id,
  value,
  change,
  pick,
  busy,
}: {
  id: string;
  value: string;
  change: (text: string) => void;
  pick: (place: Place) => void;
  busy: boolean;
}) {
  const [items, setItems] = useState<Place[]>([]);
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
          const results = await suggest(q, ctl.signal);
          if (!ctl.signal.aborted) setItems(results);
        } catch {
          if (!ctl.signal.aborted) unavailable = true;
        }
      },
      Math.max(400, throttleWait(last, Date.now())),
    );
    ctl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  };
  const choose = (p: Place) => {
    close();
    change(p.label);
    pick(p);
  };
  const open = items.length > 0;
  const list = `${id}-list`;
  return (
    <div class="field" style={{ minWidth: 0 }}>
      <label for={id}>{id === 'fr-address' ? 'Your address' : 'Address'}</label>
      <input
        type="text"
        id={id}
        data-testid={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={list}
        aria-activedescendant={active < 0 ? undefined : `${id}-${active}`}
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
        style={{
          maxHeight: '30svh',
          overflowY: 'auto',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow)',
          background: 'var(--panel)',
        }}
      >
        {items.map((p, i) => (
          <div
            key={p.label}
            role="option"
            id={`${id}-${i}`}
            aria-selected={active === i}
            style={{
              padding: '12px',
              cursor: 'pointer',
              minHeight: '44px',
              color: active === i ? 'var(--panel)' : 'var(--ink)',
              background: active === i ? 'var(--ink)' : 'transparent',
              borderBottom: '1px solid var(--line)',
            }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(p)}
          >
            {p.label}
          </div>
        ))}
      </div>
      <small class="muted">
        Suggestions by Photon ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
          © OpenStreetMap contributors
        </a>
      </small>
    </div>
  );
}
