import * as T from 'three';
import { area, bbox, contains, createRng, distanceToLine, hashString, shapeOf } from '@fstg/engine';
import type { Species, Vec2 } from '@fstg/schemas';
import { bladeColour, habitFor } from './habits';
import { growth, seasonLook, type Age, type QualityName, type Season } from './look';

export const bladeCap = { low: 12400, medium: 42000, high: 110000 };
export interface FieldLight {
  seconds: { value: number };
  warmth: { value: number };
  bearing: { value: T.Vector3 };
}
export interface Patch {
  id: string;
  species: Species;
  polygon: Vec2[];
  points: Vec2[];
  exclude: ReturnType<typeof shapeOf>[];
}

// Each polygon in the plan has one species. Its nearest centre governs the
// extent and direction of growth, not a separate mesh or a fixed tuft stamp.
function nearestWithin(points: Vec2[], radius: number) {
  const cells = new Map<string, Vec2[]>();
  for (const p of points) {
    const key = `${Math.floor(p[0] / radius)},${Math.floor(p[1] / radius)}`;
    const bucket = cells.get(key) ?? [];
    bucket.push(p);
    cells.set(key, bucket);
  }
  return (x: number, z: number) => {
    const i = Math.floor(x / radius),
      j = Math.floor(z / radius);
    let best = radius * radius,
      centre: Vec2 | undefined;
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) {
        const bucket = cells.get(`${a},${b}`);
        if (!bucket) continue;
        for (const p of bucket) {
          const d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
          if (d < best) {
            best = d;
            centre = p;
          }
        }
      }
    return centre;
  };
}

/** Allocate once across the yard. Random rank makes every LOD prefix a
 * spatially distributed subset, with no per-frame buffer uploads. */
export function fields(
  patches: Patch[],
  age: Age,
  season: Season,
  quality: QualityName,
  light: FieldLight,
) {
  const total = patches.reduce((n, p) => n + area(shapeOf(p.polygon)), 0);
  const density = Math.min(
    { low: 240, medium: 760, high: 1800 }[quality],
    bladeCap[quality] / Math.max(0.01, total),
  );
  return patches.map(({ id, species: s, polygon, points, exclude }) => {
    const shape = shapeOf(polygon),
      [x, z, X, Z] = bbox(polygon);
    const size = growth(s, age),
      look = seasonLook(s, season),
      card = habitFor(s.id);
    const form = card && 'bladeWidth' in card ? card : undefined;
    const flower = s.id === 'prairie-dropseed' && look.inBloom && look.flower;
    const height = size.height * look.height;
    const radius = Math.max(0.01, size.width * 0.72);
    const nearest = nearestWithin(points, radius);
    const limit = Math.floor(area(shape) * density * size.shoots);
    const step = Math.max(
      1 / Math.sqrt(density),
      Math.sqrt(((X - x) * (Z - z)) / Math.max(1, limit * 5)),
    );
    const seed = hashString(id);
    const rim = [...polygon, polygon[0]!];
    // Neighbours share a lean and colour cast, with smaller eddies inside a crown.
    const phase = createRng(seed).range(0, 2 * Math.PI);
    const samples: number[][] = [];
    for (let i = 0; i * step < X - x; i++)
      for (let j = 0; j * step < Z - z; j++) {
        const rng = createRng(seed ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663));
        const p: Vec2 = [x + (i + rng.next()) * step, z + (j + rng.next()) * step];
        if (!contains(shape, p) || exclude.some((e) => contains(e, p))) continue;
        const centre = nearest(...p);
        if (!centre) continue;
        const dx = p[0] - centre[0],
          dz = p[1] - centre[1];
        const edge = Math.hypot(dx, dz) / radius;
        const rank = rng.next();
        const sweep = Math.sin(3.4 * p[0] + p[1] + phase) * Math.cos(2.7 * p[1] - p[0]);
        const tuft =
          0.5 * sweep + 0.5 * Math.sin(12 * p[0] - 5 * p[1]) * Math.cos(9 * p[1] + phase);
        const fringe = 1 - T.MathUtils.smoothstep(distanceToLine(p, rim), 0, radius * 0.6);
        if (rng.next() < fringe * (0.22 - 0.16 * tuft)) continue;
        const angle = Math.atan2(dz, dx) + rng.range(-1.9, 1.9) + sweep;
        const plume = rng.next() < 0.064 + tuft * 0.06 && flower;
        const bend =
          size.width *
          (plume ? rng.range(0.04, 0.32) : (form?.arch ?? 0.5) * rng.range(0.08, 0.56)) *
          (1 + 0.24 * fringe);
        const vigour = 1 - 0.18 * edge + 0.33 * tuft - fringe * rng.range(0, 0.32);
        const h =
          height *
          Math.min(
            1,
            plume
              ? rng.range(0.63, 1) * (1 + 0.12 * tuft)
              : (form?.foliageHeight ?? 0.76) * rng.range(0.62, 1.14) * vigour,
          );
        samples.push([
          rank,
          ...p,
          h,
          plume ? 1 : 0,
          Math.cos(angle) * bend,
          Math.sin(angle) * bend,
          rng.range(0.68, 1.24) + 0.18 * sweep,
          rng.range(-0.52, 0.52) + 0.48 * tuft,
        ]);
      }
    samples.sort((a, b) => a[0]! - b[0]!);
    const count = Math.min(limit, samples.length);
    const geo = new T.InstancedBufferGeometry();
    // Three triangles: a root, a shoulder and a tapering, wind-driven tip.
    geo.setAttribute(
      'position',
      new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.55, 0.62, 0, 0.55, 0.62, 0, 0, 1, 0], 3),
    );
    geo.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    const data = new T.InstancedInterleavedBuffer(
      new Float32Array(samples.slice(0, count).flat()),
      9,
    );
    geo.setAttribute('root', new T.InterleavedBufferAttribute(data, 4, 1));
    geo.setAttribute('curve', new T.InterleavedBufferAttribute(data, 4, 5));
    geo.instanceCount = count;
    geo.boundingBox = new T.Box3(
      new T.Vector3(x, 0, z),
      new T.Vector3(X, height, Z),
    ).expandByScalar(radius);
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new T.Sphere());
    const width = Math.max(form?.bladeWidth ?? 0.005, 0.29 / Math.sqrt(density));
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        ...light,
        // Dry blades fan out over the soil. Increase coverage without extra roots or triangles.
        width: { value: season === 'winter' && look.standing ? width * 1.38 : width },
        leaf: {
          value: new T.Color(bladeColour(s, look)).multiplyScalar(
            look.standing ? (season === 'winter' ? 0.68 : 0.62) : 1,
          ),
        },
        bloom: { value: new T.Color(flower || look.tint) },
        lod: { value: 1 },
      },
      vertexShader,
      fragmentShader,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = `carpet:${id}`;
    // Pick the planted surface, never the undeformed template at world zero.
    mesh.raycast = () => {};
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      const distance = geo.boundingBox!.distanceToPoint(camera.position);
      const fraction = 1 - 0.84 * T.MathUtils.smoothstep(distance, 3, 15);
      geo.instanceCount = Math.ceil(count * fraction);
      mat.uniforms.lod!.value = 1 / fraction;
    };
    return mesh;
  });
}

const vertexShader = `
attribute vec4 root;
attribute vec4 curve;
uniform float width, seconds, warmth, lod;
uniform vec3 bearing, leaf, bloom;
varying vec3 tint;
varying vec3 sprayCoord;
void main(){
 float shoulder=root.w*step(.5,position.y)*(1.-step(.9,position.y));
 float t=position.y+shoulder*.15;
 vec3 base=vec3(root.x,.021,root.y);
 vec3 ray=normalize(base-cameraPosition);
 float gust=.55+.45*sin(dot(root.xy,vec2(-.82,-.34))+seconds*1.64);
 float wind=.065*root.z*gust*sin(seconds*2.53+dot(root.xy,vec2(13.27,45.81)));
 vec2 drift=(curve.xy+vec2(wind,0.))*mix(t*t,t,root.w);
 vec3 p=base+vec3(drift.x,root.z*t,drift.y);
 // Distant blades stand in for several neighbours, facing the eye.
 float spray=root.w*step(.7,t);
 float span=mix(1.+.26*curve.w,.16+spray*(3.2+curve.w),root.w);
 sprayCoord=vec3(position.x*span,t,root.w);
 p+=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x)*position.x*width*.5*pow(lod,.83)*span;
 float back=smoothstep(.12,.92,dot(ray,bearing))*warmth;
 vec3 light=mix(vec3(1.),vec3(1.38,1.1,.94),warmth)+vec3(.7,.52,.3)*back*t;
 vec3 pigment=mix(leaf,bloom,spray)*(1.+curve.w*vec3(.32,-.08,-.24));
 pigment=mix(pigment,vec3(dot(pigment,vec3(.21,.72,.07))),warmth*.24);
 tint=pigment*light*curve.z*(.36+1.32*t);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragmentShader = `
varying vec3 tint;
varying vec3 sprayCoord;
void main(){
 // Keep a fine central stalk. Open gaps between oblique spikelets in the
 // same three triangles, without alpha sorting or another draw per patch.
 if(sprayCoord.z>.5){
   float x=abs(sprayCoord.x), y=sprayCoord.y;
   if(x>.13 && (y<.72 || fract(y*27.-x*.9)<.51)) discard;
 }
 gl_FragColor=vec4(tint,1.);
 #include <colorspace_fragment>
}`;
