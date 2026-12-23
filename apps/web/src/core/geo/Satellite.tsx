import { useEffect, useRef, useState } from 'preact/hooks';
import type { Vec2 } from '@fstg/schemas';
import { toMercator, groundPerMercator } from '../aerial';
import { shifted } from './Photo';
import { loadMaps, reopen, type Position, type GoogleSpot } from './google';

function delta(origin: Position, at: Position): Vec2 {
  const [x, y] = toMercator(origin.lat, origin.lng),
    [u, v] = toMercator(at.lat, at.lng),
    k = groundPerMercator(origin.lat);
  return [(u - x) * k, (y - v) * k];
}
function position(origin: Position, by: Vec2) {
  const { lat, lon } = shifted({ lat: origin.lat, lon: origin.lng }, 0, by);
  return { lat, lng: lon };
}
/** Keep the official map and its attribution outside the printable SVG and image store. */
export function Satellite({
  spot,
  placeId,
  initial,
  beds = [],
  confirm,
  cancel,
  plant,
}: {
  spot?: GoogleSpot;
  placeId: string;
  initial?: Vec2;
  beds?: Vec2[][];
  confirm: (by: Vec2) => void;
  cancel: () => void;
  plant?: (at: Vec2) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false),
    [failed, setFailed] = useState(false);
  const [by, setBy] = useState<Vec2>(initial ?? [0, 0]);
  const [placing, setPlacing] = useState(false);
  const onPlant = useRef(plant);
  onPlant.current = plant;
  const house = useRef<Position | null>(null);
  useEffect(() => {
    let dead = false;
    const cleanup: (() => void)[] = [];
    const timer = setTimeout(() => {
      if (!dead) setFailed(true);
    }, 20000);
    async function start() {
      const sdk = await loadMaps();
      const [{ Map, Polygon }, { AdvancedMarkerElement }, { origin, viewport }] = await Promise.all(
        [sdk.importLibrary('maps'), sdk.importLibrary('marker'), spot ?? reopen(placeId)],
      );
      if (dead || !host.current) return;
      const center = position(origin, initial ?? [0, 0]);
      const map = new Map(host.current, {
        center,
        zoom: spot ? 18 : 20,
        gestureHandling: 'greedy',
        mapId: 'DEMO_MAP_ID',
        mapTypeId: 'satellite',
        tilt: 0,
        heading: 0,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        rotateControl: false,
      });
      if (spot && viewport) {
        // Limit only the opening fit. The gardener can still zoom in to move the pin.
        const fit = map.addListener('idle', () => {
          fit.remove();
          if ((map.getZoom() ?? 0) > 19) map.setZoom(19);
        });
        cleanup.push(() => fit.remove());
        map.fitBounds(viewport, 24);
      }
      const marker = new AdvancedMarkerElement({
        map,
        position: center,
        title: 'House',
        gmpDraggable: true,
      });
      // Only overlay the gardener's own proposed geometry, in local metres.
      const overlays = beds.map(
        () =>
          new Polygon({
            map,
            clickable: false,
            strokeColor: '#fff',
            fillColor: '#ffad24',
            fillOpacity: 0.55,
          }),
      );
      const align = (pin: Position) =>
        overlays.forEach((shape, i) => shape.setPaths(beds[i]!.map((p) => position(pin, p))));
      align(center);
      cleanup.push(() => overlays.forEach((shape) => shape.setMap(null)));
      const update = (p: Position) => {
        if (house.current) {
          const [x, y] = delta(house.current, p);
          if (Math.abs(x) > 30 || Math.abs(y) > 30) {
            setFailed(true);
            return;
          }
          onPlant.current?.([30 + x, 30 + y]);
          return;
        }
        align(p);
        marker.position = p;
        setBy(delta(origin, p));
      };
      const drag = marker.addListener('dragend', () => {
        if (house.current) {
          marker.position = house.current;
          marker.gmpDraggable = false;
          return;
        }
        const p = marker.position;
        update('toJSON' in p ? p.toJSON() : p);
      });
      const click = map.addListener('click', (e) => {
        if (e.latLng) update(e.latLng.toJSON());
      });
      const loaded = map.addListener('tilesloaded', () => {
        clearTimeout(timer);
        setReady(true);
        setFailed(false);
      });
      cleanup.push(() => {
        drag.remove();
        click.remove();
        loaded.remove();
        marker.map = null;
      });
    }
    void start().catch(() => {
      if (!dead) setFailed(true);
    });
    return () => {
      dead = true;
      clearTimeout(timer);
      cleanup.forEach((f) => f());
    };
  }, [placeId]);
  return (
    <div>
      <p>
        {placing
          ? 'Tap within 30 metres of the house to start a flower bed.'
          : 'Drag the pin to your house or tap the roof.'}
      </p>
      <div
        ref={host}
        data-testid="satellite"
        style={{ marginBottom: '12px', height: 'min(50svh,440px)', width: '100%' }}
      />
      {failed ? (
        <p role="alert">
          {placing
            ? 'Pick a spot closer to the house.'
            : 'Couldn’t load Google Maps. Check your connection or use a drawing.'}
        </p>
      ) : (
        !ready && <p role="status">Loading Google Maps…</p>
      )}
      {!placing && (
        <button
          class="primary"
          disabled={!ready}
          onClick={() => {
            confirm(by);
            if (plant && spot) {
              house.current = position(spot.origin, by);
              setPlacing(true);
            }
          }}
        >
          Use this spot
        </button>
      )}{' '}
      <button onClick={cancel}>Cancel</button>
    </div>
  );
}
