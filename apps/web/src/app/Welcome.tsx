/**
 * The short "How to" sheet and the About / credits sheet.
 * Plain words for a first-time gardener on a phone; no network, no tracking.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { photoCredits } from '@fstg/region-us-mi-se';
import { photoCreditText } from '../core/card';
import { speciesById } from './store';
import { seasonal } from './CardPhoto';
import { setState } from './store';

/** Set by older builds' welcome sheet; nothing reads it now (kept so old test setups stay harmless). */
export const WELCOME_KEY = 'fstg.welcomed';
export const REPO_URL = 'https://github.com/nock4/four-seasons-total-gardening';

/** A bottom sheet on phones, a centred card on desktop. Escape or the ✕ closes it. */
export function Sheet(props: {
  id: string;
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // layout effect: the Escape handler is live as soon as the sheet is on screen
  useLayoutEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div class="modal-back" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div
        ref={ref}
        class={`dialog sheet-dialog${props.wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${props.id}-title`}
        tabIndex={-1}
      >
        <div class="sheet-head">
          <h2 id={`${props.id}-title`}>{props.title}</h2>
          <button class="ghost" aria-label="Close" onClick={props.onClose}>
            ✕
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

/** The short how-to. */
export function HelpSheet({ connectorOnly = false }: { connectorOnly?: boolean }) {
  const [copyState, setCopyState] = useState('Copy');
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(import.meta.env.REMOTE_MCP_URL);
      setCopyState('Copied');
    } catch {
      setCopyState('Select the address to copy it.');
    }
  }
  const close = () => setState({ dialog: null });
  return (
    <Sheet
      id="help"
      title={connectorOnly ? 'Use it inside Claude or ChatGPT' : 'How to use it'}
      onClose={close}
    >
      {!connectorOnly && (
        <>
          <button
            class="primary"
            onClick={() => void import('./Learn').then((m) => m.lessonDemo())}
          >
            Take the 2-minute tour
          </button>
          <ol class="help-steps">
            <li>
              <strong>Start.</strong> Choose Design my yard to place a bed and answer four
              questions. Pick a ready-made plan to start with a planted example.
            </li>
            <li>
              <strong>Draw your yard</strong> (Site): the lot, house, paving and trees, then where
              it’s sunny, shady, wet or clay. Tap corners, or type sizes.
            </li>
            <li>
              <strong>Plant</strong>: draw a bed, pick a plant in the Plants tab, then tap or draw
              inside it. Plants that suit the spot come first.
            </li>
            <li>
              <strong>Open</strong> Things to check and Totals for spacing, sun and soil fit, plant
              counts, cost and bloom through the year.
            </li>
            <li>
              <strong>See it in 3D</strong>: Plan → 3D. Walk around, tap a plant to read about it.
            </li>
            <li>
              <strong>Ask an AI</strong> (optional): copy your request, paste it into ChatGPT,
              Claude or Gemini, paste the reply back. You see every change before it happens.
            </li>
            <li>
              <strong>Print</strong>: ⋯ menu → plan sheet, plant list and install sheet.
            </li>
          </ol>
        </>
      )}
      {import.meta.env.REMOTE_MCP_URL && (
        <section>
          {!connectorOnly && <h3>Use it inside Claude or ChatGPT</h3>}
          <ul>
            <li>Claude: Settings → Connectors → Add custom connector.</li>
            <li>
              ChatGPT (paid plans): turn on developer mode in Settings → Apps, then create an app.
            </li>
            <li>Other AI apps that accept connectors: add this address.</li>
          </ul>
          <div class="connector">
            <code tabIndex={0}>{import.meta.env.REMOTE_MCP_URL}</code>
            <button aria-live="polite" onClick={copyAddress}>
              {copyState}
            </button>
          </div>
          <p>
            Leave out your address and photos. Review the plan here before you apply it.{' '}
            <a href="/agents/REMOTE-MCP.md" target="_blank" rel="noreferrer">
              Setup instructions
            </a>
          </p>
        </section>
      )}
      {!connectorOnly && (
        <p class="muted small">
          Undo is always one tap away (↶). Your garden saves in this browser as you go.
        </p>
      )}
      <div class="row end">
        <button class="primary" onClick={close}>
          Got it
        </button>
      </div>
    </Sheet>
  );
}

const DATA_SOURCES: [string, string, string][] = [
  ['USDA PLANTS Database', 'https://plants.usda.gov', 'public domain'],
  [
    'National Wetland Plant List (US Army Corps of Engineers)',
    'https://wetland-plants.sec.usace.army.mil',
    'public domain',
  ],
  [
    'Silvics of North America (US Forest Service)',
    'https://www.srs.fs.usda.gov/pubs/misc/ag_654/table_of_contents.htm',
    'public domain',
  ],
  ['SSURGO soils (USDA NRCS)', 'https://sdmdataaccess.nrcs.usda.gov', 'public domain'],
  ['World Checklist of Vascular Plants (Kew)', 'https://powo.science.kew.org', 'CC BY 4.0'],
  ['NatureServe Explorer', 'https://explorer.natureserve.org', 'CC BY 4.0'],
  ['USA National Phenology Network', 'https://www.usanpn.org', 'CC BY 4.0'],
  [
    'Herbarium records via GBIF (CMU, Harvard, NYBG, Prairie Fen)',
    'https://www.gbif.org',
    'CC BY 4.0 / CC0',
  ],
  ['Caterpillar host-plant records by genus (Dryad)', 'https://datadryad.org', 'CC0'],
  ['Michigan Flora', 'https://michiganflora.net', 'cited by record, nothing copied'],
];

/** Every plant photo with its author, licence and source page (from photos/credits.json). */
function PhotoCreditsList() {
  const rows = [...Object.entries(photoCredits.photos), ...Object.entries(seasonal)].flatMap(
    ([id, list]) =>
      list.map((p, i) => ({ id, i, p, name: speciesById.get(id)?.commonName ?? p.alt })),
  );
  if (rows.length === 0) return null;
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.i - b.i);
  return (
    <>
      <h3>Plant photos</h3>
      <p class="small">
        Plant photos are by iNaturalist and Wikimedia Commons contributors, used under CC0, CC BY or
        public domain terms. Each card links to the original.
      </p>
      <details class="small photo-credits" data-testid="photo-credits">
        <summary>All {rows.length} photo credits</summary>
        <ul>
          {rows.map(({ i, p, name }) => (
            <li key={p.file}>
              {name}
              {i > 0 ? ` (${i + 1})` : ''}:{' '}
              <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">
                {photoCreditText(p)}
              </a>{' '}
              <span class="muted">
                (
                <a href={p.licenseUrl} target="_blank" rel="noopener noreferrer">
                  licence
                </a>
                )
              </span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** Credits, data sources, licences and the privacy promise. */
import { MapPrivacy } from './Privacy';
export function AboutSheet() {
  const close = () => setState({ dialog: null });
  return (
    <Sheet id="about" title="About" onClose={close} wide>
      <p>
        For a yard sketch, only your chosen AI receives the photos. The planner keeps the outline
        and marks you accept.
      </p>
      <p>
        Four Seasons Total Gardening is free and open source (MIT).{' '}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          Source code on GitHub
        </a>
        .
      </p>
      <p>
        The naturalistic matrix takes inspiration from Piet Oudolf’s planting. He didn’t design or
        endorse these plans.
      </p>
      <h3>Your privacy</h3>
      <p class="small">
        No accounts, no ads, no analytics, no tracking. Gardens stay in this browser unless you
        export them, share them or save to your own Google Drive.{' '}
        <a href="/privacy" target="_blank" rel="noopener">
          Privacy
        </a>
      </p>
      <p class="small" data-testid="aerial-privacy">
        <MapPrivacy />
      </p>
      <h3>Aerial photos and address search</h3>
      <p class="small">
        Imagery: USDA NAIP imagery via USGS The National Map (public domain), with USGS The National
        Map Imagery Only as a fallback (public domain). Address search:{' '}
        <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener noreferrer">
          OpenStreetMap Nominatim
        </a>
        ; data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          OpenStreetMap contributors
        </a>
        , ODbL.
      </p>
      <h3>Plant facts</h3>
      <p class="small">
        Plant facts marked “estimate” are still being checked. Toxicity and edibility show “Not
        checked yet” until a source confirms them. Always check before eating or planting near pets
        and children.
      </p>
      <h3>3D plants</h3>
      <p class="small">
        <a
          href="https://github.com/SamG-Coder/ProcThreeTree"
          target="_blank"
          rel="noopener noreferrer"
        >
          TreeGen
        </a>{' '}
        by SamG-Coder (MIT);{' '}
        <a href="https://github.com/maxliebscher/WeedsJS" target="_blank" rel="noopener noreferrer">
          WeedsJS
        </a>{' '}
        by Max Liebscher (MIT, optional trial);{' '}
        <a href="https://threejs.org" target="_blank" rel="noopener noreferrer">
          three.js
        </a>{' '}
        (MIT).
      </p>
      <h3>Type</h3>
      <p class="small" data-testid="font-credits">
        Headings in{' '}
        <a
          href="https://github.com/yellow-type-foundry/xanhmono"
          target="_blank"
          rel="noopener noreferrer"
        >
          Xanh Mono
        </a>{' '}
        by Yellow Type Foundry; text in{' '}
        <a
          href="https://github.com/schibsted/schibsted-grotesk"
          target="_blank"
          rel="noopener noreferrer"
        >
          Schibsted Grotesk
        </a>{' '}
        by the Schibsted-Grotesk Project Authors. Both SIL Open Font License 1.1, served from this
        app.
      </p>
      <h3>Plant data sources</h3>
      <ul class="small about-sources">
        {DATA_SOURCES.map(([name, url, lic]) => (
          <li key={name}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {name}
            </a>{' '}
            <span class="muted">({lic})</span>
          </li>
        ))}
      </ul>
      <p class="small">
        3D surface textures from <a href="https://polyhaven.com/">Poly Haven</a> (CC0): gravel by
        Dario Barresi, wood by Dimitrios Savva and Rico Cilliers, concrete by Rob Tuytel.
      </p>
      <PhotoCreditsList />
      <p class="muted small">
        Full list with versions and licence texts: THIRD_PARTY.md in the source code.
      </p>
      <div class="row end">
        <button class="primary" onClick={close}>
          Close
        </button>
      </div>
    </Sheet>
  );
}
