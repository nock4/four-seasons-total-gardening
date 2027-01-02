import * as T from 'three';
import type { PickInfo } from './scene';

/** Project the actual vertex colours onto two elevations and a plan view. */
export function cutout(model: T.Mesh) {
  if (typeof document === 'undefined') return model.clone();
  const g = model.geometry,
    p = g.getAttribute('position'),
    rgb = g.getAttribute('color'),
    box = g.boundingBox!,
    size = box.getSize(new T.Vector3());
  const canvas = document.createElement('canvas');
  const fountain = model.name === 'dropseed';
  const scale = fountain ? 2 : 1;
  canvas.width = 768 * scale;
  canvas.height = 256 * scale;
  // This atlas is painted once, then read by WebGL. Keep its thousands of
  // tiny paths off the GPU queue: otherwise SwiftShader pays for the whole
  // deferred raster at texture upload, well after buildYard has returned.
  const foliage = canvas.getContext('2d', { willReadFrequently: true });
  if (!foliage) return model.clone();
  foliage.scale(scale, scale);
  const heads =
    fountain && model.userData.panicleTint !== undefined
      ? document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      : null;
  if (heads) {
    heads.canvas.width = 2 * canvas.height;
    heads.canvas.height = canvas.height;
    heads.scale(scale, scale);
  }
  const planes: number[] = [],
    uv: number[] = [];
  const color = new T.Color();
  for (const [i, x, y, z] of [
    [0, 0, 1, 2],
    [1, 2, 1, 0],
    [2, 0, 2, 1],
  ] as const) {
    const dx = size.getComponent(x),
      dy = size.getComponent(y),
      left = box.min.getComponent(x),
      bottom = box.min.getComponent(y);
    const order = Array.from({ length: p.count / 3 }, (_, k) => k * 3).sort(
      (a, b) => p.getComponent(a, z) - p.getComponent(b, z),
    );
    for (const ctx of [foliage, heads]) {
      if (!ctx) continue;
      ctx.save();
      ctx.translate(i * 256, 0);
      ctx.beginPath();
      ctx.rect(0, 0, 256, 256);
      ctx.clip();
      ctx.lineWidth =
        !Array.isArray(model.material) && model.material.name === 'grass' ? 0.48 : 1.05;
      if (fountain) ctx.lineWidth = 0.065;
    }
    for (const k of order) {
      let ctx = foliage;
      if (fountain) {
        const leaf = g.getAttribute('thin').getX(k);
        if (i === 2 && !leaf) continue;
        if (!leaf && heads) ctx = heads;
        ctx.globalAlpha = leaf ? 1 : 0.37;
        // Give the branching tips more coverage in small mip levels, not
        // the entire culm or the empty air between neighbouring panicles.
        if (!leaf && p.getY(k) > size.y * 0.6) ctx.globalAlpha = 0.66;
      }
      ctx.fillStyle = ctx.strokeStyle = color.fromBufferAttribute(rgb, k).getStyle();
      ctx.beginPath();
      for (let j = k; j < k + 3; j++)
        ctx.lineTo(
          ((p.getComponent(j, x) - left) * 256) / dx,
          256 - ((p.getComponent(j, y) - bottom) * 256) / dy,
        );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    foliage.restore();
    heads?.restore();
    // Drape the leaf-only overhead view down to the tips. Unlike a flat
    // shelf this also fills between the upright fans across a bed.
    if (fountain && i === 2) {
      for (const k of [0, 1, 4, 1, 3, 4, 3, 2, 4, 2, 0, 4]) {
        const u = k === 4 ? 0.5 : k % 2,
          v = k === 4 ? 0.5 : k >> 1;
        planes.push((u - 0.5) * dx * 1.36, dx * (k === 4 ? 0.36 : 0.085), (v - 0.5) * dy * 1.36);
        uv.push((i + u) / 3, v);
      }
      continue;
    }
    for (const k of [0, 1, 2, 2, 1, 3]) {
      const u = k % 2,
        v = k >> 1,
        q = new T.Vector3();
      q.setComponent(x, left + u * dx);
      q.setComponent(y, bottom + v * dy);
      if (i === 2) q.y = size.y * 0.66;
      // Splay the elevations around the crown instead of intersecting
      // every skirt on one vertical line. Keep the plan projection centred.
      if (fountain && i !== 2) q.setComponent(z, (i === 0 ? 1 : -1) * dx * (0.13 - 0.09 * v));
      planes.push(...q.toArray());
      uv.push((i + u) / 3, v);
    }
  }
  // Two more diagonal elevations keep the fine skirt round between views.
  if (fountain) {
    for (let k = 0; k < 12; k++) {
      const v = new T.Vector3()
        .fromArray(planes, 3 * k)
        .applyAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4);
      planes.push(v.x, v.y, v.z);
      uv.push(uv[2 * k]!, uv[2 * k + 1]!);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(planes, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.userData.meadow = true;
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      map,
      emissiveMap: map,
      emissive: fountain ? 0x888888 : 0x777777,
      side: T.DoubleSide,
      // Retain subpixel spikelets as the atlas mipmaps down in a drift.
      alphaTest: fountain ? 0.13 : 0.22,
    }),
  );
  // The horizontal projection is for Orbit only. Seen edge-on it detaches
  // flower heads from their stems and cuts solid shelves through the grass.
  // Use camera pitch, not a per-vertex ray: a nearby card can otherwise
  // pass the elevation test even in a level, eye-height shot.
  if (fountain) mesh.material.defines = { DROPSEED: 1 };
  mesh.material.onBeforeCompile = (shader) => {
    // Fade compressed, edge-on elevations through the existing alpha cutout.
    // The other projections still cover the crown, without a dark vertical rib.
    if (fountain)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `// Compensate for mip averaging as fine tips shrink below a pixel.
         diffuseColor.a *= 1.0 + 0.52 * smoothstep(5.0, 18.0, length(vViewPosition));
         diffuseColor.a *= smoothstep(0.06, 0.42, abs(dot(normalize(vNormal), normalize(vViewPosition))));
       #include <alphatest_fragment>`,
      );
    if (fountain) {
      // Light the blade mass, not each intersecting rectangle. Retain the
      // real face direction above for the edge-on coverage test.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
         normal = normalize(mix(normal, viewMatrix[1].xyz, 0.78));`,
      );
      return;
    }
    shader.vertexShader =
      'varying float planCard;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
    planCard=abs(normal.y)*float(cameraPosition.y < 2.1 || abs(viewMatrix[1].z) < .52);`,
      );
    shader.fragmentShader =
      'varying float planCard;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
    if(planCard>.5) discard;`,
      );
  };
  if (heads) {
    // Two crossed elevations share the foliage transforms. Filter coverage,
    // not RGB against transparent black, and never occlude the next plume.
    const coverage = new T.CanvasTexture(heads.canvas);
    coverage.userData.meadow = true;
    const veil = new T.MeshBasicMaterial({
      map: coverage,
      color: model.userData.panicleTint,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    veil.forceSinglePass = true;
    veil.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        float farSeed = smoothstep(5., 18., gl_FragCoord.z / gl_FragCoord.w);
        float cover = texture2D(map, vMapUv, 1.55 * farSeed).a;
        diffuseColor.a *= min(0.84, cover * mix(1.12, 1.65, farSeed));`,
      );
    };
    const tips = new T.BufferGeometry();
    tips.setAttribute('position', new T.Float32BufferAttribute(planes.slice(0, 36), 3));
    tips.setAttribute(
      'uv',
      new T.Float32BufferAttribute(
        uv.slice(0, 24).map((v, i) => (i % 2 ? v : v * 1.5)),
        2,
      ),
    );
    mesh.add(new T.Mesh(tips, veil));
  }
  return mesh;
}

type Update = (eye: T.Vector3, focal: number) => void;
const updates = new WeakMap<T.Group, Update[]>();
export function updatePlants(yard: T.Group, camera: T.PerspectiveCamera) {
  const focal = camera.projectionMatrix.elements[5]! * 0.5;
  for (const update of updates.get(yard) ?? []) update(camera.position, focal);
}
/** Hysteresis in fractions of viewport height. Repack only at crossings. */
export function detailBatch(
  yard: T.Group,
  near: T.InstancedMesh,
  far: T.InstancedMesh,
  mats: T.Matrix4[],
  picks: PickInfo[],
  height: number,
  budget: number,
) {
  const positions = mats.map((m) => new T.Vector3().setFromMatrixPosition(m));
  const active = new Set<number>();
  const cap = Math.floor(budget / (near.geometry.getAttribute('position').count / 3));
  const list = updates.get(yard) ?? [];
  updates.set(yard, list);
  list.push((eye, focal) => {
    // A full batch must not lock detail to the first drift in document order.
    const candidates: { index: number; score: number }[] = [];
    for (let index = 0; index < positions.length; index++) {
      const projected = (height * focal) / positions[index]!.distanceTo(eye);
      const score = projected / (active.has(index) ? 0.115 : 0.145);
      if (score > 1) candidates.push({ index, score });
    }
    if (candidates.length > cap) candidates.sort((a, b) => b.score - a.score);
    const next = candidates.slice(0, cap);
    if (next.length === active.size && next.every((x) => active.has(x.index))) return;
    active.clear();
    for (const x of next) active.add(x.index);
    for (const mesh of [near, far]) {
      mesh.count = 0;
      mesh.userData.picks = [];
    }
    mats.forEach((m, i) => {
      const mesh = active.has(i) ? near : far;
      mesh.setMatrixAt(mesh.count++, m);
      mesh.userData.picks.push(picks[i]);
    });
    for (const mesh of [near, far]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  });
}
