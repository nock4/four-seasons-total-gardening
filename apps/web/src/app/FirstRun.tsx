/**
 * "Design my yard": find the house on an aerial photo (or pick a lot drawing), tap a spot
 * for one bed and drag its corners, answer 4 questions, then see the plan's summary.
 *
 * Photon suggests addresses and Nominatim handles explicit searches. Labels stay in memory.
 */
import { AddressSearch } from '../core/geo/Address';
import { mapsKey, googleBackdrop, type GoogleSpot } from '../core/geo/google';
import { Satellite } from '../core/geo/Satellite';
import { usePhoto, Pin, CheckHouse, shifted } from '../core/geo/Photo';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Command, Vec2 } from '@fstg/schemas';
import type { Level } from '@fstg/engine';
import { photoCredits } from '@fstg/region-us-mi-se';
import { USGS_IMAGERY_CREDIT, imageKeyFor, makeBackdrop } from '../core/aerial';
import { photoCreditText, photoUrl } from '../core/card';
import {
  FT,
  LOT_DRAWINGS,
  styleChoicesFor,
  bedPolygon,
  bedDims,
  bedSizeText,
  dragCorner,
  drawingHouseCommand,
  drawingSite,
  firstRunCommands,
  moveBed,
  placeBed,
  sunOf,
  type Box,
  type Corner,
  type LotSize,
  type QuizAnswers,
  type SoilPick,
  type StylePick,
  type SunPick,
} from '../core/firstrun';
import { nextGardenName } from '../core/storage';
import { makeProjectId, newProject } from '../core/projectFile';
import { keepAerial } from '../core/geo/session';
import type { AerialPicture } from './Backdrop';
import { flushSave, openProject, run, setState } from './store';
import { rememberWork } from './Summary';
import { PlotPicker, storePlot, type Plot } from './Plot';
import './firstrun.css';

type Step =
  | 'confirm'
  | 'satellite'
  | 'where'
  | 'loading'
  | 'drawings'
  | 'place'
  | 'sun'
  | 'soil'
  | 'style'
  | 'work';
const QUIZ: Step[] = ['sun', 'soil', 'style', 'work'];

const AERIAL_SIDE_M = 60;

interface Photo extends AerialPicture {
  url: string;
  geo: { lat: number; lon: number; locality?: GoogleSpot['locality'] };
}

import { YardPhotos } from './YardPhotos';
export function FirstRun() {
  const [yardOpen, setYardOpen] = useState('');
  const [step, setStep] = useState<Step>('where');
  const [spot, setSpot] = useState<GoogleSpot | null>(null);
  const [correction, setCorrection] = useState<Vec2>([0, 0]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [drawing, setDrawing] = useState<LotSize | null>(null);
  const [bed, setBed] = useState<Box | null>(null);
  /** The bed before a tap moved it elsewhere (for "Undo move"). */
  const [prevBed, setPrevBed] = useState<Box | null>(null);
  const [ans, setAns] = useState<Partial<QuizAnswers>>({});
  const loadRun = useRef(0);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const [plot, setPlot] = useState<(Plot & { url: string }) | null>(null);
  useEffect(
    () => () => {
      if (plot) URL.revokeObjectURL(plot.url);
    },
    [plot],
  );
  const usePlot = (p: Plot) => {
    loadRun.current++;
    setPlot({ ...p, url: URL.createObjectURL(p.blob) });
    setDrawing(null);
    setPhoto(null);
    setBusy('');
    setErr('');
    setBed(null);
    setPrevBed(null);
    setStep('place');
  };
  const lot = plot
    ? { w: plot.widthPx * plot.mPerPx, d: plot.heightPx * plot.mPerPx, house: null }
    : drawing
      ? (() => {
          const s = drawingSite(drawing);
          return { w: s.w, d: s.d, house: s.house };
        })()
      : { w: AERIAL_SIDE_M, d: AERIAL_SIDE_M, house: null };

  const [retryAt, setRetryAt] = useState<Photo['geo'] | null>(null);
  const photoFailed = (at: Photo['geo']) => {
    setPhoto(null);
    setRetryAt(at);
    setStep('drawings');
  };
  const loadPhoto = async (at: Photo['geo'], confirmed = false) => {
    setRetryAt(null);
    const me = ++loadRun.current;
    setStep('loading');
    setErr('');
    const got = await import('./Backdrop')
      .then(({ fetchAerial }) => fetchAerial(at, AERIAL_SIDE_M))
      .catch(() => null);
    if (me !== loadRun.current) return; // they moved on (picked a drawing)
    setBusy('');
    if (!got) return photoFailed(at);
    setPlot(null);
    setPhoto({
      ...got,
      url: URL.createObjectURL(got.blob),
      geo: { lat: at.lat, lon: at.lon, locality: at.locality },
    });
    setDrawing(null);
    setBed(null);
    setPrevBed(null);
    setStep(confirmed ? 'place' : 'confirm');
  };

  const useLocation = () => {
    if (!navigator.geolocation) return setErr('This browser can’t share its location.');
    setBusy('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (pos) => void loadPhoto({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => {
        setBusy('');
        setErr('Location is off. Type your address instead.');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const toDrawings = () => {
    loadRun.current++;
    setBusy('');
    setStep('drawings');
  };

  const finish = async (a?: QuizAnswers) => {
    if (a && !bed) return;
    const id = makeProjectId();
    const base = newProject({ id, name: await nextGardenName(), width: lot.w, depth: lot.d });
    const cmds: Command[] = [];
    if (plot) {
      try {
        cmds.push({
          type: 'setBackdrop',
          backdrop: await storePlot(plot, id, [lot.w / 2, lot.d / 2]),
        });
      } catch {
        setErr('Couldn’t save the drawing. Check the space on this device.');
        return;
      }
    }
    if (drawing) cmds.push(drawingHouseCommand(drawing));
    if (spot)
      cmds.push({
        type: 'setBackdrop',
        backdrop: googleBackdrop(id, [lot.w / 2, lot.d / 2], spot.placeId, correction),
      });
    if (photo) {
      const key = imageKeyFor(id);
      await keepAerial({
        key,
        projectId: id,
        blob: photo.blob,
        geo: { lat: photo.geo.lat, lon: photo.geo.lon },
        credit: photo.credit,
      });
      const b = makeBackdrop({
        kind: 'aerial',
        imageKey: key,
        widthPx: photo.img.naturalWidth,
        heightPx: photo.img.naturalHeight,
        mPerPx: photo.req.sideM / photo.img.naturalWidth,
        centre: [lot.w / 2, lot.d / 2],
        credit: photo.credit,
      });
      cmds.push({ type: 'setBackdrop', backdrop: { ...b, opacity: 0.9, locked: true } });
    }
    if (a && bed) cmds.push(...firstRunCommands(bed, a));
    openProject(base);
    if (!run(cmds, a ? 'Plant your first bed' : 'Set yard background')) return;
    if (!a) {
      setState({
        programLocation: photo?.geo.locality ?? spot?.locality,
        mode: 'site',
        tool: 'lot',
        sheetOpen: false,
      });
      void flushSave();
      return;
    }
    rememberWork(id, a.work);
    // frame the new bed (the open fit ran before it existed)
    setState((st) => ({
      programLocation: photo?.geo.locality ?? spot?.locality,
      screen: 'summary',
      mode: 'plant',
      beginner: true,
      fitRev: st.fitRev + 1,
      fitTo: 'auto',
    }));
    void flushSave();
  };

  const pick = <K extends keyof QuizAnswers>(k: K, v: QuizAnswers[K]) => {
    const next = { ...ans, [k]: v };
    setAns(next);
    const i = QUIZ.indexOf(step);
    if (i < QUIZ.length - 1) setStep(QUIZ[i + 1]!);
    else void finish(next as QuizAnswers);
  };

  const back = () => {
    if (step === 'where') return setState({ screen: 'start' });
    if (step === 'confirm' || step === 'satellite' || step === 'loading' || step === 'drawings')
      return toWhere();
    if (step === 'place') return spot || photo || plot ? toWhere() : setStep('drawings');
    const i = QUIZ.indexOf(step);
    setStep(i === 0 ? 'place' : QUIZ[i - 1]!);
  };
  const toWhere = () => {
    loadRun.current++;
    setBusy('');
    setSpot(null);
    setPhoto(null);
    setStep('where');
  };

  const qi = QUIZ.indexOf(step);
  if (yardOpen) return <YardPhotos fresh={yardOpen} onClose={() => setYardOpen('')} />;
  return (
    <div class="start firstrun" data-testid="firstrun">
      <div class="start-inner fr-inner packet">
        <header class="fr-head">
          <button class="ghost fr-back" onClick={back}>
            ← Back
          </button>
          {qi >= 0 && (
            <p class="muted small" aria-live="polite">
              Question {qi + 1} of 4
            </p>
          )}
        </header>
        {qi >= 0 && err && <p role="alert">{err}</p>}
        {qi >= 0 && (
          <ol class="wiz-dots" aria-hidden="true">
            {QUIZ.map((s, i) => (
              <li key={s} class={i === qi ? 'on' : i < qi ? 'done' : ''} />
            ))}
          </ol>
        )}

        {step === 'where' && (
          <section class="fr-where">
            <h1 class="fr-title">Where’s your yard?</h1>

            <AddressSearch
              first
              busy={!!busy}
              pick={(p) => void loadPhoto(p)}
              google={(p) => {
                setSpot(p);
                setPlot(null);
                setDrawing(null);
                setPhoto(null);
                setBed(null);
                setPrevBed(null);
                setStep('satellite');
              }}
            />
            <div class="fr-alt">
              {!mapsKey && (
                <button class="link" disabled={!!busy} onClick={useLocation}>
                  Use my location
                </button>
              )}
              <PlotPicker apply={usePlot} disabled={!!busy} />
              <button
                class="link"
                disabled={!!busy}
                onClick={() => void nextGardenName().then(setYardOpen)}
              >
                Start from photos of my yard
              </button>
              <button class="link" onClick={toDrawings} data-testid="fr-to-drawings">
                Pick a lot size instead
              </button>
            </div>
            {busy && (
              <p class="small" role="status">
                {busy}
              </p>
            )}
            {err && (
              <p class="error small" role="alert">
                {err}
              </p>
            )}
            <p class="muted small fr-privacy">
              {mapsKey
                ? 'This garden saves a Google place ID on this device.'
                : 'Your address is only used to find the photo. It isn’t saved.'}
            </p>
          </section>
        )}

        {step === 'satellite' && spot && (
          <Satellite
            spot={spot}
            placeId={spot.placeId}
            cancel={toWhere}
            confirm={setCorrection}
            plant={(at) => {
              setBed(placeBed(at, lot, null));
              setStep('place');
            }}
          />
        )}
        {step === 'confirm' && photo && (
          <section>
            <CheckHouse
              side={lot.w}
              url={photo.url}
              onCancel={toWhere}
              onPick={(p) => {
                if (p[0] === lot.w / 2 && p[1] === lot.d / 2) setStep('place');
                else void loadPhoto(shifted(photo.geo, lot.w, p), true);
              }}
            />
            <p class="small muted">{photo.credit}</p>
          </section>
        )}
        {step === 'loading' && (
          <section class="fr-loading" aria-busy="true">
            <p role="status">Loading the aerial photo…</p>
            <progress aria-label="Aerial photo" />
            <PlotPicker apply={usePlot} alternative />
            <button onClick={toDrawings}>Choose a lot size</button>
          </section>
        )}

        {step === 'drawings' && (
          <section class="fr-drawings">
            <h1 class="fr-title">Which lot is closest to yours?</h1>
            {retryAt && (
              <div class="fr-note">
                <span role="status">Aerial photo didn't load</span>
                <button onClick={() => void loadPhoto(retryAt)}>Retry</button>
              </div>
            )}
            <PlotPicker apply={usePlot} alternative />
            <div class="fr-lots">
              {(Object.keys(LOT_DRAWINGS) as LotSize[]).map((k) => (
                <button
                  key={k}

                  class="fr-lot"
                  data-testid={`fr-lot-${k}`}
                  onClick={() => {
                    setPlot(null);
                    setDrawing(k);
                    setPhoto(null);
                    setBed(null);
                    setPrevBed(null);
                    setErr('');
                    setStep('place');
                  }}
                >
                  <LotSketch size={k} />
                  <strong>{LOT_DRAWINGS[k].label}</strong>
                  <span>
                    {LOT_DRAWINGS[k].wFt} × {LOT_DRAWINGS[k].dFt} ft
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 'place' && (
          <section class="fr-place">
            {!bed && <h1 class="fr-title">Tap where you’d like a flower bed</h1>}
            {bed ? (
              <>
                <h1 class="fr-title fr-size" data-testid="fr-size">
                  {bedSizeText(bed)}
                </h1>
              </>
            ) : (
              <p class="fr-lede small">
                {photo || plot ? 'Pick a sunny spot in your yard.' : 'Your house is the grey box.'}
              </p>
            )}
            <PlaceMap
              key={plot?.url ?? photo?.url ?? 'drawing'}
              lot={lot}
              google={!!spot}
              photo={photo}
              onPhotoError={photoFailed}
              plotUrl={plot?.url}
              drawing={drawing}
              bed={bed}
              onBed={(b) => {
                setPrevBed(null);
                setBed(b);
              }}
              onReplace={(b) => {
                setPrevBed(bed);
                setBed(b);
              }}
            />
            {photo && !bed && (
              <CheckHouse
                side={lot.w}
                url={photo.url}
                onPick={(point) => void loadPhoto(shifted(photo.geo, lot.w, point), true)}
              />
            )}{' '}
            {photo && <PlotPicker apply={usePlot} alternative />}
            {(prevBed || (photo && bed)) && (
              <button
                class="ghost fr-undo"
                style={{ visibility: prevBed ? 'visible' : 'hidden' }}
                data-testid={prevBed ? 'fr-undo' : undefined}
                onClick={() => {
                  setBed(prevBed);
                  setPrevBed(null);
                }}
              >
                ↶ Undo move
              </button>
            )}
            {photo?.credit === USGS_IMAGERY_CREDIT && (
              <p class="small fr-note" data-testid="fr-lowres">
                Only the low-resolution photo loaded.
              </p>
            )}
            {photo && (
              <p class="muted small fr-credit">
                {photo.credit}. Address search © OpenStreetMap contributors.
              </p>
            )}
            <div class="fr-next">
              <button
                class="primary big"
                disabled={!bed}
                data-testid="fr-next"
                onClick={() => setStep('sun')}
              >
                Next
              </button>
            </div>
            {(photo || spot || plot) && (
              <button
                class="link"
                disabled={!!busy}
                onClick={async () => {
                  setBusy('Saving…');
                  try {
                    await finish();
                  } catch {
                    setErr('Couldn’t save the background. Check the space on this device.');
                  } finally {
                    setBusy('');
                  }
                }}
              >
                Trace the lot and house instead
              </button>
            )}
            {err && <p role="alert">{err}</p>}
          </section>
        )}

        {step === 'sun' && (
          <Quiz
            title="How much sun does that spot get?"
            label="Sun"
            value={ans.sun}
            onPick={(v: SunPick) => pick('sun', v)}
            choices={[
              { value: 'full', title: 'Full sun', text: '6 or more hours of direct sun' },
              { value: 'part', title: 'Part sun', text: '3 to 6 hours, or bright dappled light' },
              { value: 'shade', title: 'Shade', text: 'Less than 3 hours; under big trees' },
              { value: 'unsure', title: 'Not sure', text: 'Assume part sun' },
            ]}
          />
        )}
        {step === 'soil' && (
          <Quiz
            title="What’s the soil like?"
            label="Soil"
            value={ans.soil}
            onPick={(v: SoilPick) => pick('soil', v)}
            choices={[
              { value: 'sandy', title: 'Sandy', text: 'Dries fast; water runs straight through' },
              { value: 'loam', title: 'Ordinary garden soil', text: 'Crumbly and dark' },
              { value: 'clay', title: 'Heavy clay', text: 'Sticky when wet, cracks when dry' },
              { value: 'unknown', title: 'I don’t know', text: 'Assume ordinary soil' },
            ]}
          />
        )}
        {step === 'style' && (
          <StyleQuiz
            sun={sunOf(ans.sun ?? 'unsure')}
            soil={ans.soil ?? 'unknown'}
            value={ans.style}
            onPick={(v) => pick('style', v)}
          />
        )}
        {step === 'work' && (
          <Quiz
            title="How much work do you want?"
            label="Work"
            value={ans.work}
            onPick={(v: Level) => pick('work', v)}
            choices={[
              { value: 'low', title: 'A little', text: 'A spring cut-back and some weeding' },
              { value: 'medium', title: 'Some', text: 'An hour or two a month in summer' },
              {
                value: 'high',
                title: 'Plenty',
                text: 'A few hours a month',
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}

function Quiz<T extends string>(props: {
  title: string;
  label: string;
  value: T | undefined;
  choices: { value: T; title: string; text: string }[];
  onPick: (v: T) => void;
}) {
  const [flash, choose] = useFlash(props.onPick);
  const on = flash ?? props.value;
  return (
    <section class="fr-quiz">
      <h1 class="fr-title">{props.title}</h1>
      <div class="cards fr-cards" role="radiogroup" aria-label={props.label}>
        {props.choices.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={on === c.value}
            class={`choice${flash === c.value ? ' flash' : ''}`}
            onClick={() => choose(c.value)}
          >
            <strong>{c.title}</strong>
            <span>{c.text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Style choices with a photo each: the ones that suit the sun first; rain garden for clay. */
function StyleQuiz(props: {
  sun: 'full' | 'part' | 'shade';
  soil: SoilPick;
  value: StylePick | undefined;
  onPick: (v: StylePick) => void;
}) {
  const order = styleChoicesFor(props.sun, props.soil);
  const [flash, choose] = useFlash<StylePick | 'none'>((v) =>
    props.onPick(v === 'none' ? order[0]!.id : v),
  );
  const on = flash ?? props.value;
  return (
    <section class="fr-quiz">
      <h1 class="fr-title">Which look do you like?</h1>
      <div class="fr-styles" role="radiogroup" aria-label="Style">
        {order.map((s) => {
          const all = photoCredits.photos[s.photo] ?? [];
          const ph = all[s.photoIndex ?? 0] ?? all[0];
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={on === s.id}
              class={`fr-style${flash === s.id ? ' flash' : ''}`}
              onClick={() => choose(s.id)}
            >
              {ph && (
                <img
                  src={photoUrl(ph.file)}
                  alt=""
                  width={ph.width}
                  height={ph.height}
                  loading="lazy"
                  sizes="auto, 45vw"
                  srcset={
                    ph.thumb
                      ? `${photoUrl(ph.thumb)} 160w, ${photoUrl(ph.file)} ${ph.width}w`
                      : undefined
                  }
                  decoding="async"
                />
              )}
              <strong>{s.label}</strong>
              <span>{s.blurb}</span>
              {ph && <small class="fr-cr">{photoCreditText(ph)}</small>}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={on === 'none'}
          class={`choice fr-nopref${flash === 'none' ? ' flash' : ''}`}
          onClick={() => choose('none')}
        >
          <strong>No preference</strong>
        </button>
      </div>
    </section>
  );
}

/** How long a picked answer shows as chosen before the next question. */
const FLASH_MS = 260;

/** Show the tapped answer as chosen for a moment, then move on (one pick only). */
function useFlash<T>(onPick: (v: T) => void): [T | null, (v: T) => void] {
  const [flash, setFlash] = useState<T | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const choose = (v: T) => {
    if (flash !== null) return;
    setFlash(v);
    timer.current = window.setTimeout(() => onPick(v), FLASH_MS);
  };
  return [flash, choose];
}

/** A simple lot drawing: lawn, house, street along the bottom. */
function LotSketch({ size }: { size: LotSize }) {
  const s = drawingSite(size);
  const h = s.house;
  return (
    <svg class="fr-sketch" viewBox={`-1 -1 ${s.w + 2} ${s.d + 6}`} aria-hidden="true">
      <rect x={0} y={0} width={s.w} height={s.d} class="fr-lawn" />
      <rect x={h.x0} y={h.y0} width={h.x1 - h.x0} height={h.y1 - h.y0} class="fr-house" />
      <rect x={-1} y={s.d + 1} width={s.w + 2} height={4} class="fr-street" />
    </svg>
  );
}

const HANDLE_PX = 23; // radius of the touch target: 46 px across
const DOT_PX = 8; // radius of the visible dot: 16 px across

/** A 20 ft bar so the photo has a sense of size. */
function ScaleBar({ pxPerM }: { pxPerM: number }) {
  const ft = pxPerM * FT * 20 > 120 ? 5 : 20;
  return (
    <div class="fr-scale" aria-hidden="true">
      <span class="bar" style={{ width: `${Math.round(ft * FT * pxPerM)}px` }} />
      <span>{ft} ft</span>
    </div>
  );
}

function PlaceMap(props: {
  lot: { w: number; d: number; house: Box | null };
  google: boolean;
  photo: Photo | null;
  onPhotoError: (at: Photo['geo']) => void;
  plotUrl?: string;
  drawing: LotSize | null;
  bed: Box | null;
  onBed: (b: Box) => void;
  /** A tap away from the bed placed it somewhere else. */
  onReplace: (b: Box) => void;
}) {
  const { lot, photo, bed } = props;
  const [ready, setReady] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<null | { kind: 'move' | Corner; from: Vec2; start: Box; id: number }>(null);
  const [pxW, setPxW] = useState(0); // the map's width on screen
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const measure = () => setPxW(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // drawings show the street below the lot
  const image = !!(photo || props.plotUrl);
  const street = image || props.google ? 0 : 3;
  const vbH = lot.d + street;
  // Keep the house in the crop when possible. At distant spots the
  // whole-photo control doubles as a locator, never moving the pin.
  function focusBed(b: Box) {
    if (props.plotUrl) {
      const w = Math.min(lot.w, Math.max(3 * (b.x1 - b.x0), 2 * (b.y1 - b.y0), lot.w / 16));
      const width = Math.min(lot.w, Math.max(w, (2 * (b.y1 - b.y0) * lot.w) / lot.d));
      map.focus((b.x0 + b.x1 - width) / 2, (b.y0 + b.y1 - (width * lot.d) / lot.w) / 2, width);
      return;
    }
    // Leave room for the pin 60 ft away plus a full corner target.
    // Tighten only when adjacent corners would be less than 44 px apart.
    const short = Math.min(b.x1 - b.x0, b.y1 - b.y0);
    const w = Math.min(5.2 * (b.x1 - b.x0), (short * (pxW || 390)) / 44);
    const axis = (a: number, z: number) => {
      const center = (a + z - w) / 2,
        pin = lot.w / 2;
      const origin = Math.min(pin - w * 0.07, Math.max(pin - w * 0.93, center));
      const margin = (HANDLE_PX * w) / (pxW || 390);
      return a - origin >= margin && origin + w - z >= margin ? origin : center;
    };
    map.focus(axis(b.x0, b.x1), axis(b.y0, b.y1), w);
  }
  const map = usePhoto(
    lot.w,
    (at) => {
      // The address pin is a point, not a surveyed footprint. Leave room
      // for a 40 × 30 ft house on first placement only; drags stay free.
      const clearance =
        photo && !bed
          ? {
              x0: lot.w / 2 - 20 * FT,
              x1: lot.w / 2 + 20 * FT,
              y0: lot.d / 2 - 15 * FT,
              y1: lot.d / 2 + 15 * FT,
            }
          : null;
      const b = placeBed(at, lot, lot.house ?? clearance);
      if (bed) props.onReplace(b);
      else props.onBed(b);
      focusBed(b);
    },
    lot.d,
  );
  const zoomed = image && map.view.w < lot.w;
  const view = image ? map.view : { x: 0, y: 0, w: lot.w, h: vbH };
  const scale = pxW / view.w || 10; // px per metre
  const viewRef = useRef(view);
  viewRef.current = view;
  const toPlan = (e: PointerEvent): Vec2 => {
    const r = svg.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [
      v.x + ((e.clientX - r.left) / r.width) * v.w,
      v.y + ((e.clientY - r.top) / r.height) * v.h,
    ];
  };
  const down = (e: PointerEvent, kind: 'move' | Corner | 'tap') => {
    if (drag.current || map.gesturing()) return;
    map.stop();
    e.stopPropagation();
    e.preventDefault();
    const at = toPlan(e);
    if (kind === 'tap' || !bed) {
      const b = placeBed(at, lot, lot.house);

      if (bed) props.onReplace(b);
      else props.onBed(b);
      return;
    }
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind, from: at, start: bed, id: e.pointerId };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const at = toPlan(e);
    props.onBed(
      d.kind === 'move'
        ? moveBed(d.start, [at[0] - d.from[0], at[1] - d.from[1]], lot)
        : dragCorner(
            d.start,
            d.kind,
            [
              (d.kind.endsWith('w') ? d.start.x0 : d.start.x1) + at[0] - d.from[0],
              (d.kind.startsWith('n') ? d.start.y0 : d.start.y1) + at[1] - d.from[1],
            ],
            lot,
          ),
    );
  };
  const up = (e: PointerEvent) => {
    if (!drag.current) {
      if (image) map.events.onPointerUp(e);
      return;
    }
    if (drag.current.id === e.pointerId) drag.current = null;
  };
  const r = HANDLE_PX / scale;
  // Shift the invisible targets outward on small drawings. Keep the dots
  // on the true corners, and resize by displacement, not by finger position.
  const compact = image && bed && Math.min(bed.x1 - bed.x0, bed.y1 - bed.y0) * scale < 80;
  // Offset diagonally by a radius so the hit circles just touch the corners.
  const inset = compact ? r * Math.SQRT1_2 : 0;
  const dx = bed ? Math.max(inset, r + 10 / scale - (bed.x1 - bed.x0) / 2) : 0;
  const dy = bed ? Math.max(inset, r + 10 / scale - (bed.y1 - bed.y0) / 2) : 0;
  const dot = (dx || dy ? 6 : DOT_PX) / scale;
  const overview =
    image && bed && !zoomed && (photo || (bed.x1 - bed.x0) * scale < 90) ? bed : null;
  const pinInFrame = [view.x, view.y].every(
    (p) => Math.abs(p + view.w / 2 - lot.w / 2) < 0.46 * view.w,
  );
  const houseX = lot.w / 2 - view.x - view.w / 2;
  const houseY = lot.d / 2 - view.y - view.h / 2;
  // Follow the ray from the centre to the pin, inset by half the label size.
  const edge =
    Math.max(
      Math.abs(houseX) / Math.max(1, pxW / 2 - 55),
      Math.abs(houseY) / Math.max(1, pxW / 2 - 20),
    ) || 1;
  const corners: [Corner, number, number][] = bed
    ? [
        ['nw', bed.x0, bed.y0],
        ['ne', bed.x1, bed.y0],
        ['sw', bed.x0, bed.y1],
        ['se', bed.x1, bed.y1],
      ]
    : [];
  const h = lot.house;
  const bedPath = bed
    ? `M${bedPolygon(bed)
        .map((p) => p.join(' '))
        .join('L')}Z`
    : '';
  return (
    <>
      {bed && (
        <p class="fr-lede small">
          {overview
            ? 'Tap the bed to edit it or tap a new spot to move it.'
            : 'Drag a corner to resize the bed or the middle to move it.'}
        </p>
      )}
      <div
        style={props.plotUrl ? { maxWidth: `min(100%, ${(55 * lot.w) / lot.d}svh)` } : undefined}
        class={`fr-map${photo ? ' photo' : ' drawing'}`}
      >
        <button
          type="button"
          class="fr-keyboard"
          data-testid="fr-keyboard"
          onClick={() => {
            const b = placeBed([lot.w / 2, lot.d * 0.15], lot, lot.house);
            if (bed) props.onReplace(b);
            else props.onBed(b);
            if (image) focusBed(b);
          }}
          onKeyDown={(e) => {
            if (bed && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault();
              const dx = e.key === 'ArrowLeft' ? -0.3 : e.key === 'ArrowRight' ? 0.3 : 0;
              const dy = e.key === 'ArrowUp' ? -0.3 : e.key === 'ArrowDown' ? 0.3 : 0;
              props.onReplace(moveBed(bed, [dx, dy], lot));
            }
          }}
        >
          {bed ? 'Reset bed. Use arrow keys to move it.' : 'Place a bed'}
        </button>
        <svg
          ref={svg}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          class="fr-svg"
          data-testid="fr-map"
          role="img"
          aria-label={bed ? 'Your yard with the new bed' : 'Your yard: tap to place a bed'}
          onWheel={image ? map.events.onWheel : undefined}
          onPointerDown={(e) => {
            if (!drag.current) {
              if (image) map.events.onPointerDown(e);
              else down(e, 'tap');
            }
          }}
          onPointerMove={(e) => {
            if (image) map.events.onPointerMove(e);
            move(e);
          }}
          onPointerUp={up}
          onPointerCancel={(e) => {
            map.events.onPointerCancel(e);
            drag.current = null;
          }}
        >
          {photo || props.plotUrl ? (
            <image
              onLoad={() => setReady(true)}
              onError={() => photo && props.onPhotoError(photo.geo)}
              href={photo?.url ?? props.plotUrl}
              x={0}
              y={0}
              width={lot.w}
              height={lot.d}
              preserveAspectRatio="none"
            />
          ) : (
            <>
              <rect x={0} y={0} width={lot.w} height={lot.d} class="fr-lawn" />
              {h && (
                <>
                  <rect
                    x={h.x0}
                    y={h.y0}
                    width={h.x1 - h.x0}
                    height={h.y1 - h.y0}
                    class="fr-house"
                  />
                  <text x={(h.x0 + h.x1) / 2} y={(h.y0 + h.y1) / 2} class="fr-label">
                    House
                  </text>
                </>
              )}
              {props.google ? (
                <Pin at={[lot.w / 2, lot.d / 2]} r={6 / scale} />
              ) : (
                <>
                  <rect x={0} y={lot.d} width={lot.w} height={street} class="fr-street" />
                  <text x={lot.w / 2} y={lot.d + street / 2} class="fr-label">
                    Street
                  </text>
                </>
              )}
            </>
          )}

          {bed && (
            <g data-testid="fr-bed">
              <path
                d={bedPath}
                class="fr-bed-halo"
                style={{ strokeWidth: (photo ? 8 : 6) / scale }}
              />
              <path
                d={bedPath}
                class="fr-bed"
                style={{ strokeWidth: 3 / scale }}
                onPointerDown={(e) => {
                  if (overview && !map.gesturing()) {
                    e.stopPropagation();
                    focusBed(bed);
                  } else down(e, 'move');
                }}
              />
              {image && !overview && !compact && (
                <g
                  aria-hidden="true"
                  pointer-events="none"
                  transform={`translate(${(bed.x0 + bed.x1) / 2} ${(bed.y0 + bed.y1) / 2}) scale(${1 / scale})`}
                >
                  <circle r="13" fill="var(--panel)" opacity="0.85" />
                  <path
                    d="M-5 -3h.1 M0 -3h.1 M5 -3h.1 M-5 3h.1 M0 3h.1 M5 3h.1"
                    stroke="var(--ink)"
                    stroke-width="3"
                    stroke-linecap="round"
                  />
                </g>
              )}
              {!image && (bed.x1 - bed.x0) * scale > 96 && (bed.y1 - bed.y0) * scale > 40 && (
                <text
                  x={(bed.x0 + bed.x1) / 2}
                  y={(bed.y0 + bed.y1) / 2}
                  class="fr-bed-label"
                  style={{ fontSize: `${13 / scale}px`, strokeWidth: 3 / scale }}
                >
                  {bedDims(bed)}
                </text>
              )}
              {!overview &&
                corners.map(([c, x, y]) => (
                  <g
                    key={c}
                    class="fr-handle"
                    data-testid={`fr-corner-${c}`}
                    onPointerDown={(e) => down(e, c)}
                  >
                    <circle
                      cx={x + (c.endsWith('w') ? -dx : dx)}
                      cy={y + (c.startsWith('n') ? -dy : dy)}
                      r={r}
                      class="hit"
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={dot}
                      class="dot"
                      style={{ pointerEvents: compact ? 'none' : 'all', strokeWidth: 2 / scale }}
                    />
                  </g>
                ))}
            </g>
          )}
          {photo && pinInFrame && <Pin at={[lot.w / 2, lot.d / 2]} r={6 / scale} />}
        </svg>
        {photo && !ready && (
          <div role="status" class="fr-map-loading">
            Loading the aerial photo…
          </div>
        )}
        {photo && !pinInFrame && (
          <span
            class="fr-direction"
            style={{
              left: `calc(50% + ${houseX / edge}px)`,
              top: `calc(50% + ${houseY / edge}px)`,
            }}
          >
            <svg
              width="16"
              height="16"
              aria-hidden="true"
              style={{ transform: `rotate(${Math.atan2(houseY, houseX)}rad)` }}
            >
              <path d="M2 8h12M8 2l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" />
            </svg>
            Your house
          </span>
        )}
        {!image && <ScaleBar pxPerM={scale} />}
      </div>
      {image && (
        <div class="fr-map-tools">
          <ScaleBar pxPerM={scale} />
          {(zoomed || overview) && (
            <button
              type="button"
              class="fr-whole"
              onClick={() => (overview ? focusBed(overview) : map.reset())}
            >
              {photo && zoomed && bed && (
                <svg aria-hidden="true" width="54" height="54" viewBox={`0 0 ${lot.w} ${lot.d}`}>
                  <image href={photo.url} width={lot.w} height={lot.d} />
                  <rect
                    x={bed.x0}
                    y={bed.y0}
                    width={bed.x1 - bed.x0}
                    height={bed.y1 - bed.y0}
                    stroke="white"
                    fill="black"
                  />
                  <Pin at={[lot.w / 2, lot.d / 2]} r={lot.w / 13} />
                </svg>
              )}
              {overview
                ? 'Zoom to bed'
                : props.plotUrl
                  ? 'Whole drawing'
                  : bed
                    ? 'Whole photo'
                    : 'Show whole photo'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
