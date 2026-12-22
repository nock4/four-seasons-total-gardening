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
    const ridge = 9 + 2.6 * Math.sin(5 * a) + 1.8 * Math.cos(13 * a);
    const crown =
      1.6 * Math.abs(Math.sin(93 * a + 2 * Math.sin(17 * a))) + 0.46 * Math.cos(391 * a);
    const top = ridge + crown;
    for (const [y, alpha] of [
      [-2, 1],
      [top - 1, 1],
      [top + 0.35, 0],
    ] as const) {
      positions.push(145 * Math.cos(a), y, 145 * Math.sin(a));
      const v = 0.09 + 0.016 * crown + 0.012 * Math.cos(71 * a);
      colours.push(v * 0.83, v * 1.23, v, alpha);
    }
    if (i < n)
      for (const j of [3 * i, 3 * i + 1]) indices.push(j, j + 1, j + 3, j + 1, j + 4, j + 3);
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
  shadow.normalBias = texel * 0.38;
  shadow.bias = (-texel * 0.22) / shadow.camera.far;
  shadow.radius = 1.3;
}
