import * as T from 'three';
import { area, bbox, contains, createRng, hashString, shapeOf } from '@fstg/engine';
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
        const angle = Math.atan2(dz, dx) + rng.range(-1.55, 1.55);
        const rank = rng.next();
        const plume = flower && rng.next() < 0.085;
        const wave = Math.sin(p[0] * 3.4 + p[1]) * Math.cos(p[1] * 2.7 - p[0]);
        const bend = size.width * (plume ? 0.08 : (form?.arch ?? 0.5) * rng.range(0.12, 0.44));
        const h =
          height *
          (plume
            ? rng.range(0.8, 1)
            : (form?.foliageHeight ?? 0.76) * rng.range(0.72, 1) * (1 - 0.19 * edge + 0.16 * wave));
        samples.push([
          rank,
          ...p,
          h,
          plume ? 1 : 0,
          Math.cos(angle) * bend,
          Math.sin(angle) * bend,
          rng.range(0.65, 1.35) + 0.15 * wave,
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
      8,
    );
    geo.setAttribute('root', new T.InterleavedBufferAttribute(data, 4, 1));
    geo.setAttribute('curve', new T.InterleavedBufferAttribute(data, 3, 5));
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
        width: { value: width },
        leaf: { value: new T.Color(bladeColour(s, look)) },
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
attribute vec3 curve;
uniform float width, seconds, warmth, lod;
uniform vec3 bearing, leaf, bloom;
varying vec3 tint;
void main(){
 float t=position.y;
 vec3 base=vec3(root.x,.021,root.y);
 vec3 ray=normalize(base-cameraPosition);
 float gust=.55+.45*sin(dot(root.xy,vec2(-.82,-.34))+seconds*1.64);
 float wind=.065*root.z*gust*sin(seconds*2.53+dot(root.xy,vec2(13.27,45.81)));
 vec2 drift=(curve.xy+vec2(wind,0.))*t*t;
 vec3 p=base+vec3(drift.x,root.z*t,drift.y);
 // Distant blades stand in for several neighbours, facing the eye.
 float spray=root.w*smoothstep(.5,.62,t);
 p+=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x)*position.x*width*.5*pow(lod,.83)*mix(1.,.26+spray*1.5,root.w);
 float back=smoothstep(.12,.92,dot(ray,bearing))*warmth;
 vec3 light=mix(vec3(1.),vec3(1.68,1.35,.88),warmth)+vec3(1.,.78,.34)*back*t;
 tint=mix(leaf,bloom,spray)*light*curve.z*(.32+1.48*t);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragmentShader = `
varying vec3 tint;
void main(){
 gl_FragColor=vec4(tint,1.);
 #include <colorspace_fragment>
}`;
