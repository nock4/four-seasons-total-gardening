import type { Species } from '@fstg/schemas';
import { MONTHS } from '../core/plants';
import { sourceName } from '../core/card';

function facts(s: Species) {
  const { keystone: k, caterpillarHost: h, birdFood: b } = s.wildlifeEvidence ?? {};
  const items: { label: string; source: string; url: string; checked: string }[] = [];
  if (k) {
    items.push({ ...k, label: `Keystone genus: ${k.genus}` });
    if (k.lepidoptera)
      items.push({ ...k, label: `${k.lepidoptera.count} caterpillar species (genus count)` });
    if (k.specialistBees) items.push({ ...k, label: `Specialist bees collect ${k.genus} pollen` });
  }
  if (h && !k?.lepidoptera)
    items.push({
      ...h,
      label: s.scientificName.startsWith('Asclepias ')
        ? 'Monarch caterpillars feed on this plant'
        : 'Caterpillars feed on this plant',
    });
  if (b)
    items.push({
      ...b,
      label: `${b.seasons.map((x, i) => (i ? x : x === 'fall' ? 'Fall' : 'Winter')).join(' and ')} ${b.food} for birds`,
    });
  return items;
}
function Links({ plant }: { plant: Species }) {
  return (
    <>
      {facts(plant).map(({ label, url, source, checked }, i) => (
        <span key={label}>
          {i > 0 ? ' · ' : ''}
          <a href={url} target="_blank" rel="noreferrer" title={`${source} · checked ${checked}`}>
            {label}
          </a>
        </span>
      ))}
    </>
  );
}
export function WildlifeCard({ plant }: { plant: Species }) {
  const e = plant.wildlifeEvidence;
  if (!e)
    return (
      <div class="wide" data-testid="wildlife-card">
        <dt>Wildlife</dt>
        <dd>Not checked yet</dd>
      </div>
    );
  return (
    <div class="wide" data-testid="wildlife-card">
      <dt>Wildlife</dt>
      <dd>
        <Links plant={plant} />
        {e.keystone && (
          <div class="small muted">
            <a
              href="https://nwf.org/Magazines/National-Wildlife/2022/April-May/Conservation/Keystone-Plants"
              target="_blank"
              rel="noreferrer"
            >
              Keystone plants
            </a>{' '}
            support far more caterpillars than most. Birds feed them to their young. The count
            covers the whole {e.keystone.genus} group.
          </div>
        )}
        <details class="small">
          <summary>Sources</summary>
          {[e.keystone, e.caterpillarHost, e.birdFood].map(
            (c) =>
              c && (
                <div key={c.url}>
                  <a href={c.url} target="_blank" rel="noreferrer">
                    {c.source}
                    {'ecoregion' in c ? ` · ${c.ecoregion}` : ''}
                  </a>{' '}
                  · checked {c.checked}
                </div>
              ),
          )}
        </details>
      </dd>
    </div>
  );
}
export function WildlifeTotals({ plants }: { plants: Species[] }) {
  const natives = plants.filter((p) => p.nativity.regionNative);
  if (!natives.length) return null;
  const known = natives.filter((p) => p.wildlifeEvidence);
  const k = known.filter((p) => p.wildlifeEvidence?.keystone).length;
  const h = known.filter((p) => p.wildlifeEvidence?.caterpillarHost).length;
  const winter = known.filter((p) => p.wildlifeEvidence?.birdFood?.seasons.includes('winter'));
  const months = new Set(natives.flatMap((s) => s.bloom.months.filter((m) => m >= 4 && m <= 10)));
  return (
    <section data-testid="wildlife-totals">
      <h3>Wildlife</h3>
      <p>
        {k} native {k === 1 ? 'species in a keystone genus' : 'species in keystone genera'} · {h}{' '}
        with caterpillar host records
      </p>
      <p>
        Native blooms (Apr–Oct, estimate):{' '}
        {months.size === 7
          ? 'every month'
          : `none listed for ${MONTHS.slice(3, 10)
              .filter((_, i) => !months.has(i + 4))
              .join(', ')}`}
        .
        <br />
        Winter seed or fruit for birds:{' '}
        {winter.map((s) => s.commonName).join(', ') || 'none documented'}.
      </p>
      <details class="small">
        <summary>Plants and sources</summary>
        {natives.map((s) => (
          <p key={s.id}>
            <strong>{s.commonName}</strong>{' '}
            {s.wildlifeEvidence ? <Links plant={s} /> : 'Wildlife: not checked yet'}
            {s.bloom.months.length > 0 && (
              <span>
                {' '}
                · {s.bloom.months.map((m) => MONTHS[m - 1]).join(', ')} (
                {s.bloom.src === 'fstg-kit' ? 'FSTG bloom calendar' : sourceName(s.bloom.src)})
                {s.fieldCitations?.['bloom.months']?.citations.map((c) => (
                  <a key={c.url} href={c.url} target="_blank" rel="noreferrer">
                    {' '}
                    {c.accessed}
                  </a>
                ))}
              </span>
            )}
          </p>
        ))}
      </details>
    </section>
  );
}
