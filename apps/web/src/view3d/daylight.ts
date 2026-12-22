import * as T from 'three';

import {
  localToUtc,
  solarPosition,
  REGION_DEFAULT_PLACE,
  STUDY_YEAR,
  type SunPos,
} from '../core/sun';

/** Local civil noon or early golden light, while paths still get direct sun. */
export function previewSun(month: number, golden: boolean) {
  const { lat, lon } = REGION_DEFAULT_PLACE;
  const at = (minutes: number) =>
    solarPosition(localToUtc(STUDY_YEAR, month, 15, minutes, lon, lat), lat, lon);
  if (!golden) return at(720);
  let lo = 840,
    hi = 1320;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (at(mid).elevation > 9) lo = mid;
    else hi = mid;
  }
  return at(lo);
}
export function bearing(s: SunPos) {
  return new T.Vector3().setFromSphericalCoords(
    1,
    T.MathUtils.degToRad(90 - s.elevation),
    T.MathUtils.degToRad(180 - s.azimuth),
  );
}
/** A single sky for both cameras. Mix in linear light, with a longer
 * scattering path at the horizon and a forward lobe around the actual sun. */
export function daylightSky(direction: T.Vector3, horizon: T.Color, warmth: { value: number }) {
  return new T.Mesh(
    new T.SphereGeometry(400, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { direction: { value: direction }, horizon: { value: horizon }, warmth },
      vertexShader: `varying vec3 ray;
      void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 ray;
      uniform vec3 direction, horizon;
      uniform float warmth;
      void main(){
        vec3 viewRay=normalize(ray);
        float mu=max(0., dot(viewRay,direction));
        float air=exp(-max(0.,viewRay.y)*mix(3.4,4.6,warmth));
        vec3 blue=mix(vec3(.16,.40,.72),vec3(.24,.36,.55),warmth);
        vec3 light=mix(blue,horizon,air);
        light+=warmth*vec3(.16,.043,.012)*exp(-abs(viewRay.y)*8.)*(.4+.6*mu);
        light+=vec3(1.,.79,.52)*(.23*pow(mu,9.)+.44*pow(mu,180.)+smoothstep(.99997,.99999,mu));
        gl_FragColor=vec4(light,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
}

/** Illustrative scenery only. One closed ribbon beyond the beds, with
 * overlapping crowns and a feathered edge. Never part of the plan or picks. */
export function distantHedge() {
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [];
  const n = 1536;
  for (let i = 0; i <= n; i++) {
    const a = ((i % n) * 2 * Math.PI) / n;
    // Sample the upper envelope of overlapping rounded crowns at 260 m.
    // The ground stays level. Wrap tree indices, not just the sample angle.
    const trees = 155,
      x = ((i % n) * trees) / n;
    let top = 14,
      v = 0.17;
    for (let k = Math.floor(x) - 1; k <= Math.floor(x) + 1; k++) {
      const id = (k + trees) % trees;
      const d = Math.abs(x - k - 0.14 * Math.sin(id * 41));
      const evergreen = id % 23 === 9;
      const crown = evergreen
        ? Math.max(0, 1 - 2.4 * d)
        : Math.sqrt(Math.max(0, 1 - (d / 0.67) ** 2));
      const y = 12 + (evergreen ? 11 : 7 + 2 * Math.sin(id * 17) + 1.3 * Math.cos(id * 5)) * crown;
      if (y > top) {
        top = y;
        v = 0.15 + 0.019 * Math.cos(id * 34);
      }
    }
    top = (top + 0.25 * Math.cos(593 * a)) / 260;
    for (const [y, alpha] of [
      [0, 0],
      [top * 0.55, 0.28],
      [top - 0.004, 0.59],
      [top, 0],
    ] as const) {
      positions.push(Math.cos(a), y, Math.sin(a));
      colours.push(v * 0.61, v * 1.32, v * 0.77, alpha);
    }
    if (i < n)
      for (const j of [4 * i, 4 * i + 1, 4 * i + 2])
        indices.push(j, j + 1, j + 4, j + 1, j + 5, j + 4);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colours, 4));
  geometry.setIndex(indices);
  const hedge = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  hedge.material.forceSinglePass = true;
  hedge.renderOrder = -1;
  return hedge;
}
/** Fixed lot bounds, not the camera frustum. Snap in the two axes of the light plane. */
export function fitLight(
  light: T.DirectionalLight,
  dir: T.Vector3,
  cx: number,
  cz: number,
  r: number,
) {
  const shadow = light.shadow,
    half = Math.max(16, r * 0.8),
    texel = (2 * half) / shadow.mapSize.x;
  const right = new T.Vector3(dir.z, 0, -dir.x).normalize(),
    up = dir.clone().cross(right);
  const target = light.target.position.set(cx, 0, cz);
  for (const axis of [right, up]) {
    const v = target.dot(axis);
    target.addScaledVector(axis, Math.round(v / texel) * texel - v);
  }
  // A long shadow travels along the optical axis, not across the map.
  // Allow a 12 m crown's projection beyond the lot without losing texel density.
  const reach = Math.max(35, 12 / Math.max(0.1, dir.y));
  light.position.copy(target).addScaledVector(dir, 2 * half + 35);
  Object.assign(shadow.camera, {
    left: -half,
    right: half,
    top: half,
    bottom: -half,
    near: 0.1,
    far: 4 * half + 35 + reach,
  });
  shadow.camera.updateProjectionMatrix();
  // Widen the offset at grazing incidence; normal displacement has a
  // larger projected footprint on the surfaces nearly parallel to the rays.
  const grazing = 1 - Math.abs(dir.y);
  shadow.normalBias = texel * (0.65 + 0.55 * grazing);
  shadow.bias = (-texel * (0.28 + 0.12 * grazing)) / shadow.camera.far;
  shadow.radius = 1.3;
}
