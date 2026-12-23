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
        light+=warmth*vec3(.38,.104,.016)*exp(-abs(viewRay.y)*5.)*(.65+.35*mu);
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
      top: top + 0.0016 * Math.sin(239 * a) + 0.001 * Math.cos(403 * a),
      tree,
    };
  });
}

// Two concentric ribbons, drawn back to front in one call. Use angular
// coordinates independent of crown height so detail never stretches down a tree.
export function distantHedge(horizon: T.Color) {
  const positions: number[] = [],
    coords: number[] = [],
    indices: number[] = [];
  const profile = woodlotProfile(),
    n = profile.length;
  for (const far of [1, 0]) {
    const radius = 1 + far * 0.25;
    for (let i = 0; i <= n; i++) {
      const a = (i * 2 * Math.PI) / n;
      const top = profile[(i + far * 977) % n]!.top * (far ? 1 : 0.79);
      const j = positions.length / 3;
      // Overlap the apron below grade so the fade never reveals sky.
      for (const y of [-0.024, top]) {
        positions.push(radius * Math.cos(a), radius * y, radius * Math.sin(a));
        coords.push(i / n, y, top, far);
      }
      if (i < n) indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('wood', new T.Float32BufferAttribute(coords, 4));
  geometry.setIndex(indices);
  const season = { value: 0 },
    warmth = { value: 0 };
  const hedge = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { season, warmth, horizon: { value: horizon } },
      vertexShader: `attribute vec4 wood;
      varying vec4 canopy;
      varying float rangeM;
      void main(){
        canopy=wood;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        rangeM=length(eye.xyz);
        gl_Position=projectionMatrix*eye;
      }`,
      fragmentShader: `varying vec4 canopy;
      varying float rangeM;
      uniform float season,warmth;
      uniform vec3 horizon;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      // Periodic value noise. Each octave wraps at the same azimuth.
      float patches(vec2 uv,float cells){
        vec2 p=uv*cells;
        vec2 f=smoothstep(vec2(0.),vec2(1.),fract(p));
        vec2 a=floor(p), b=a+1.;
        a.x=mod(a.x,cells); b.x=mod(b.x,cells);
        return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),
                   mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y);
      }
      void main(){
        float y=canopy.y, layer=canopy.w;
        vec2 uv=vec2(canopy.x,y*.16+layer*.37);
        float leaf=patches(uv,860.);
        float clump=patches(uv,310.);
        float crown=patches(uv+.002*(clump-.5),118.);
        float mixKey=smoothstep(.19,.83,crown+.22*(clump-.5));
        vec3 green=mix(vec3(.052,.094,.065),vec3(.16,.215,.077),mixKey);
        vec3 fall=mix(vec3(.24,.084,.042),vec3(.42,.24,.076),mixKey);
        vec3 trees=mix(green,fall,step(9.,season)*smoothstep(.08,season == 9. ? .93 : .32,crown));
        bool bare=season<=3.||season==12.;
        if(bare)trees=mix(green,vec3(.21,.175,.15),smoothstep(.04,.24,crown));
        trees*= (.52+.41*clump+.24*leaf)*(.62+.55*smoothstep(.01,.095,y));
        vec3 verge=bare?vec3(.37,.29,.18):vec3(.18,.21,.095);
        vec3 colour=mix(verge*(.85+.25*clump),trees,smoothstep(.004,.018,y+.005*(clump-.5)));
        colour*=mix(vec3(1.),vec3(1.17,.89,.68),warmth);
        float haze=1.-exp(-rangeM*(.0012+.00045*warmth+.001*layer));
        colour=mix(colour,horizon,haze*smoothstep(0.,.023,y));
        float rim=canopy.z-y;
        float opacity=smoothstep(0.,bare ? .021 : .011,rim)*(.66+.34*leaf);
        opacity=mix(opacity,1.,smoothstep(.006,.028,rim));
        gl_FragColor=vec4(colour,opacity*smoothstep(-.024,.001,y+.004*(clump-.5)));
        #include <colorspace_fragment>
      }`,
    }),
  );
  hedge.material.forceSinglePass = true;
  hedge.renderOrder = -1;
  function tint(month: number, warm: number) {
    season.value = month;
    warmth.value = warm;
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
  // At low sun a square map wastes most rows on empty sky. Bound the
  // projected lot and leave room above it for the same 12 m crown.
  const rise = Math.min(half, half * Math.abs(dir.y) + 12);
  Object.assign(shadow.camera, {
    left: -half,
    right: half,
    top: rise,
    bottom: -rise,
    near: 0.1,
    far: 4 * half + 35 + reach,
  });
  shadow.camera.updateProjectionMatrix();
  // Widen the offset at grazing incidence; normal displacement has a
  // larger projected footprint on the surfaces nearly parallel to the rays.
  const grazing = 1 - Math.abs(dir.y);
  shadow.normalBias = texel * (0.65 + 0.55 * grazing);
  shadow.bias = (-texel * (0.28 + 0.12 * grazing)) / shadow.camera.far;
  shadow.radius = 1.3 - 0.7 * grazing;
}
