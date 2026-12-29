import * as THREE from 'three';
import { createRng } from '@fstg/engine';
import type { Species, Vec2 } from '@fstg/schemas';
import { carpetColour } from './procedural';

// At lot scale a blade is subpixel. Model fans of leaves sharing one root,
// shading the folded base and arching out to separate sunlit tips.
export function summerBunches(s: Species, points: Vec2[], height: number, seed: number) {
  const rng = createRng(seed),
    pos: number[] = [],
    rgb: number[] = [];
  // Warm, arching prairie fountains; low spreading woodland ribbons;
  // upright blue-green fans with fruit above the wet canopy.
  const fountain = s.id === 'prairie-dropseed';
  const wet = s.id === 'grays-sedge';
  const low = s.id === 'pennsylvania-sedge';
  const leaf = new THREE.Color(
    fountain ? '#a3ac50' : wet ? '#438775' : low ? '#64964d' : carpetColour(s, 'summer'),
  );
  const blade = wet ? 0.17 : low ? 0.14 : 0.1;
  for (let i = 0; i < 21; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const head = wet && i % 7 === 0;
    const reach = head ? 0.29 : rng.range(0.35, 1) * (wet ? 0.76 : 1),
      peak = head ? 1 : rng.range(0.76, 1) * (fountain ? 0.63 : low ? 0.7 : 1) * (1 - 0.29 * reach);
    const vertex = (r: number, h: number, w: number, shade: number, fruit = false) => {
      pos.push(x * r - z * w, h, z * r + x * w);
      const c = fruit ? new THREE.Color('#c2b76a') : leaf;
      rgb.push(c.r * shade, c.g * shade, c.b * shade);
    };
    const base = (d: number) => vertex(0.09, 0, d * (head ? 0.014 : 0.095), 0.24);
    const bend = (d: number) => vertex(reach * 0.46, peak * 0.91, d * (head ? 0.014 : blade), 1.35);
    base(-1);
    base(1);
    bend(1);
    base(-1);
    bend(1);
    bend(-1);
    bend(-1);
    bend(1);
    vertex(reach, peak * (head ? 1 : 1 - (wet ? 0.22 : low ? 0.82 : 0.56) * reach), 0, 1.95);
    if (head) {
      for (const d of [-1, 1]) {
        vertex(reach, peak - 0.1, 0, 1, true);
        vertex(reach, peak - 0.045, d * 0.12, 1.3, true);
        vertex(reach, peak, 0, 1, true);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(
    g,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }),
    points.length,
  );
  mesh.name = `bunch:${s.id}`;
  points.forEach(([x, z], i) => {
    const r = s.size.spread * rng.range(0.4, 0.52);
    mesh.setMatrixAt(
      i,
      new THREE.Matrix4()
        .makeRotationY(rng.range(0, 6.28))
        .scale(new THREE.Vector3(r, height * rng.range(0.82, 1), r))
        .setPosition(x, 0.019, z),
    );
    mesh.setColorAt(i, new THREE.Color().setScalar(rng.range(0.82, 1.12)));
  });
  return mesh;
}
