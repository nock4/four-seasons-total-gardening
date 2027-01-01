/**
 * The plant card's photo: primary photo at the top, tap to see the second, credit below.
 * `eager` loads at once (the desktop Inspector: a lazy image inside a scrolling panel could
 * wait to load). A photo that fails is skipped; if none load, the whole box (and its
 * credit) collapses rather than leaving an empty frame.
 */
import { useState } from 'preact/hooks';
import type { Species, SeasonalCredits, SpeciesPhoto } from '@fstg/schemas';
import seasons from '../../../../regions/us-mi-se/photos/seasonal.json';
import { photoCredits } from '@fstg/region-us-mi-se';
import { photoAltText, photoCreditText, photoUrl } from '../core/card';
import './cardPhoto.css';

export const seasonal = (seasons as unknown as SeasonalCredits).photos;
export function CardPhoto({
  s,
  eager = false,
}: {
  s: Pick<Species, 'id' | 'commonName' | 'scientificName'>;
  eager?: boolean;
}) {
  const stages = seasonal[s.id];
  const all: SpeciesPhoto[] = stages
    ? [...stages].sort((a, b) => a.month - b.month)
    : (photoCredits.photos[s.id] ?? []);
  const label = (x: SpeciesPhoto) => {
    const t = stages?.find((y) => y.file === x.file);
    return !t
      ? ''
      : t.stage === 'flower'
        ? 'Flowers'
        : t.stage === 'fruit'
          ? 'Fruit'
          : new Date(2000, t.month - 1).toLocaleString('en-US', { month: 'short' });
  };
  const [i, setI] = useState(0);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const photos = all.filter((x) => !failed.includes(x.file));
  if (photos.length === 0) return null;
  const n = i % photos.length;
  const p = photos[n]!;
  const img = (
    <img
      src={photoUrl(p.file)}
      alt={photoAltText(s)}
      width={p.width}
      height={p.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed((f) => [...f, p.file])}
    />
  );
  return (
    <figure class="card-photo" data-testid="card-photo">
      {photos.length > 1 ? (
        <button
          type="button"
          class="card-photo-btn"
          onClick={() => setI(n + 1)}
          title="Tap for the next photo"
          aria-label={`${n + 1}/${photos.length} ${photoAltText(s)}: show next photo`}
        >
          {img}
          {!stages && (
            <span class="card-photo-count" aria-hidden="true">
              {n + 1}/{photos.length}
            </span>
          )}
        </button>
      ) : (
        img
      )}
      {stages && photos.length > 1 && (
        <div class="card-photo-stages">
          {photos.map((x, j) => (
            <button key={x.file} type="button" aria-pressed={j === n} onClick={() => setI(j)}>
              {label(x)}
            </button>
          ))}
        </div>
      )}
      <figcaption class="muted small" data-testid="photo-credit" aria-live="polite">
        <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" title={p.credit}>
          {photoCreditText(p)}
        </a>
      </figcaption>
    </figure>
  );
}
