import { useEffect, useRef, useState } from 'preact/hooks';
import { throttleWait, type Place } from '../aerial';

import './Address.css';

type Suggestion = Place & { title: string; detail: string };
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
  const places: Suggestion[] = [];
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
    if (!places.some((r) => r.label === label))
      places.push({
        lat: lat!,
        lon: lon!,
        label,
        title: p.name || street,
        detail: p.name ? label : label.slice(street.length + 2),
      });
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
    const fit = () => {
      const field = input.current,
        popup = menu.current;
      if (!field || !popup) return;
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
        Suggestions by Photon ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
          © OpenStreetMap contributors
        </a>
      </small>
    </div>
  );
}
