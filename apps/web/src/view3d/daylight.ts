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

// A continuous wood edge in angular units. Smooth shoulders even on the
// occasional evergreen; no isolated cones above the canopy.
export function woodlotProfile(n = 3072) {
  const count = 112;
  return Array.from({ length: n }, (_, i) => {
    const x = (i * count) / n;
    let top = 0,
      tree = 0;
    for (let k = Math.floor(x) - 2; k <= Math.floor(x) + 2; k++) {
      const id = (k + count) % count;
      const d =
        (x - k - 0.23 * Math.sin(41 * id)) /
        (id % 17 === 5 ? 0.68 : 1.04 + 0.29 * Math.cos(11 * id));
      const y =
        0.065 +
        0.012 * Math.sin(id * 17) +
        0.009 * Math.cos(id * 3) +
        0.036 * Math.exp(-d * d * 1.45);
      if (y > top) {
        top = y;
        tree = id;
      }
    }
    const a = (i * 2 * Math.PI) / n;
    return {
      top: top + 0.002 * Math.sin(239 * a) + 0.0015 * Math.cos(403 * a) + 0.001 * Math.sin(889 * a),
      tree,
    };
  });
}

export function distantHedge() {
  const positions: number[] = [],
    indices: number[] = [];
  const profile = woodlotProfile(),
    n = profile.length;
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n,
      { top } = profile[i]!;
    // Foot below grade, mown verge, understorey, crown and fine outer twigs.
    for (const y of [-0.025, 0.006, 0.009, top * 0.52, top - 0.009, top]) {
      const j = positions.length / 3;
      positions.push(Math.cos(a), y, Math.sin(a));
      if (j % 6 !== 5) {
        const next = (j + 6) % (n * 6);
        indices.push(j, j + 1, next, j + 1, next + 1, next);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const colors = new T.BufferAttribute(new Float32Array(n * 6 * 4), 4);
  geometry.setAttribute('color', colors);
  geometry.setIndex(indices);
  const hedge = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    }),
  );
  hedge.material.forceSinglePass = true;
  hedge.renderOrder = -1;
  let painted = 0;
  function tint(month: number) {
    if (painted === month) return;
    painted = month;
    const bare = month <= 3 || month === 12;
    const color = new T.Color();
    profile.forEach(({ tree }, i) => {
      const pine = tree % 17 === 5;
      // Illustrative mix: retain green into September, then red, gold and
      // late oak browns, following the regional foliage calendar.
      const autumn = month === 10 || month === 11 || (month === 9 && tree % 4 === 0);
      const crown = pine
        ? '#405d50'
        : bare
          ? '#82766d'
          : autumn
            ? tree % 2
              ? '#a65d39'
              : '#ba873f'
            : '#61794b';
      const twig = bare && !pine;
      const v =
        0.96 + 0.16 * Math.cos(tree * 34) + 0.09 * Math.sin(i * 37) + 0.07 * Math.sin(i * 0.67);
      function set(row: number, hex: string, value: number, alpha = 1) {
        color.set(hex).multiplyScalar(value);
        colors.setXYZW(i * 6 + row, color.r, color.g, color.b, alpha);
      }
      set(0, bare ? '#ad9877' : '#939655', 1);
      set(1, bare ? '#ad9877' : '#939655', 1.12);
      set(2, bare ? '#65594b' : '#414e32', v);
      set(3, crown, v * 0.65, twig ? 0.68 + 0.27 * Math.sin(i * 19) : 1);
      set(4, crown, v * 1.18, twig ? 0.32 + 0.27 * Math.cos(i * 29) : 0.96);
      set(5, crown, v, 0);
    });
    colors.needsUpdate = true;
  }
  return Object.assign(hedge, { tint });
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
