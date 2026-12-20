import { bbox } from '@fstg/engine';
import type { plantingRecord } from '../core/record';
import credits from '../core/seedlings.json';
type Beds = ReturnType<typeof plantingRecord>;
function BedMap({ bed }: { bed: Beds[number] }) {
  const points = [...bed.polygon, ...bed.groups.flatMap((g) => [...g.points, ...g.areas.flat(2)])];
  if (!points.length) return null;
  const [x, y, r, b] = bbox(points);
  const radius = Math.max(1, r - x, b - y) / 24;
  // Move crowded numbers, not the plant locations. Leader lines point back to each mark.
  const used: number[][] = [];
  function place(ax: number, ay: number) {
    for (let i = 0; i < 90; i++) {
      const offset = i === 0 ? 0 : radius * (1 + Math.ceil(i / 16));
      const angle = (i * Math.PI) / 8;
      const cx = ax + offset * Math.cos(angle),
        cy = ay + offset * Math.sin(angle);
      if (
        cx < x ||
        cx > r ||
        cy < y ||
        cy > b ||
        used.some(([u, v]) => Math.hypot(cx - u!, cy - v!) < 2.2 * radius)
      )
        continue;
      used.push([cx, cy]);
      return { cx, cy };
    }
    return { cx: ax, cy: ay };
  }
  return (
    <svg
      class="bed-map"
      role="img"
      aria-label={bed.name}
      viewBox={`${x - radius * 1.5} ${y - radius * 1.5} ${r - x + 3 * radius} ${b - y + 3 * radius}`}
    >
      <polygon
        points={bed.polygon.join(' ')}
        fill="var(--panel)"
        stroke="currentColor"
        stroke-width={radius * 0.1}
      />
      {[...bed.groups]
        .sort((a, b) => Number(b.background) - Number(a.background))
        .map((g) =>
          g.areas.map((area) => (
            <path
              d={area.map((ring) => 'M' + ring.join(' ') + 'Z').join(' ')}
              fill-rule="evenodd"
              stroke={g.edge}
              stroke-width={radius * 0.08}
              data-background={g.background || undefined}
              fill={g.colour}
            />
          )),
        )}
      {bed.groups.map((g) =>
        [...g.anchors, ...g.points].map(([ax, ay]) => {
          const { cx, cy } = place(ax, ay);
          return (
            <g>
              {(cx !== ax || cy !== ay) && (
                <>
                  <line
                    x1={ax}
                    y1={ay}
                    x2={cx}
                    y2={cy}
                    stroke="currentColor"
                    stroke-width={radius * 0.1}
                  />
                  <circle cx={ax} cy={ay} r={radius * 0.22} />
                </>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                stroke={g.edge}
                stroke-width={radius * 0.18}
                fill="white"
              />
              <text x={cx} y={cy + radius * 0.42} text-anchor="middle" font-size={radius * 1.25}>
                {g.n}
              </text>
            </g>
          );
        }),
      )}
    </svg>
  );
}
export function RecordPages({
  beds,
  prefix,
  tags,
  date,
}: {
  beds: Beds;
  prefix: string;
  tags: boolean;
  date: string;
}) {
  return (
    <div class={tags ? 'tag-grid' : ''}>
      {beds.map((b) => {
        const rows = b.groups.map((g) => {
          const key = prefix + JSON.stringify([b.id, g.id]);
          const text = localStorage.getItem(key) || '';
          return (
            <div class="plant-row" key={key}>
              <strong>
                {!tags && g.background ? (
                  <span class="fill-key" style={{ background: g.colour, borderColor: g.edge }} />
                ) : (
                  `#${g.n} `
                )}
                {g.name}
              </strong>{' '}
              × {g.count}
              <br />
              <em>{g.latin}</em>
              {!tags && g.background && <div>fills the rest of the bed</div>}
              <br />
              {tags && (
                <span>
                  {b.name} · {date} {text}
                </span>
              )}
              {g.safety && (
                <div class="small">
                  {g.safety === 'Toxicity warning' ? (
                    <strong class="warn">{g.safety}</strong>
                  ) : (
                    g.safety
                  )}
                </div>
              )}
              {!tags && (
                <>
                  <input
                    class="no-print"
                    aria-label={`Tag for ${g.name}`}
                    placeholder="Optional tag text"
                    maxLength={50}
                    value={text}
                    onInput={(e) => {
                      localStorage.setItem(key, e.currentTarget.value);
                      e.currentTarget.nextElementSibling!.textContent = e.currentTarget.value;
                    }}
                  />
                  <span class="print-tag">{text}</span>
                </>
              )}
            </div>
          );
        });
        return tags ? (
          rows
        ) : (
          <section class="sheet" key={b.id}>
            <h2>{b.name}</h2>
            <div class="record-grid">
              <div>
                <div class="map-heading">
                  <strong>↑ N</strong>
                  <span>{b.landmark}</span>
                </div>
                <BedMap bed={b} />
              </div>
              <div>{rows.length ? rows : 'Nothing planted yet.'}</div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
export function Guide({ beds, open }: { beds: Beds; open: () => void }) {
  const plants = new Map(beds.flatMap((b) => b.groups.map((g) => [g.id, g] as const)));
  return (
    <section class="sheet">
      <h2>Seedling or weed?</h2>
      <p>
        Match the spot to the numbered map and tag. If you’re unsure, leave the plant until you can
        identify it.
      </p>
      <button class="no-print" onClick={open}>
        What I planted where
      </button>
      {[...plants.values()].map((g) => {
        const photo =
          g.latin === 'Echinacea purpurea'
            ? credits.photos['seedling-echinacea-purpurea'][0]
            : undefined;
        return (
          <div class="plant-row">
            <strong>
              #{g.n} {g.name}
            </strong>{' '}
            · <em>{g.latin}</em>
            <div class="small">
              {g.safety === 'Toxicity warning' ? (
                <strong class="warn">{g.safety}</strong>
              ) : (
                g.safety
              )}
            </div>
            {photo ? (
              <figure>
                <img
                  style={{ maxWidth: '100%' }}
                  src={`./photos/${photo.file}`}
                  alt={`${photo.alt} seedling`}
                />
                <figcaption>
                  <a href={photo.sourceUrl}>{photo.author}</a> ·{' '}
                  <a href={photo.licenseUrl}>{photo.license}</a> · checked Dec 2026
                </figcaption>
              </figure>
            ) : (
              <p>No seedling photo yet — use your planting record</p>
            )}
          </div>
        );
      })}
    </section>
  );
}
