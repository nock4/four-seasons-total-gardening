import * as THREE from 'three';
import { createRng } from '@fstg/engine';

/** Seat height is the plan's nominal bench height. The back rises above it. */
export function slattedBench(width: number, depth: number, seat: number) {
  const group = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({ color: '#c58249', roughness: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: '#403936', roughness: 0.72 });
  const rng = createRng(63);
  const pixels = new Uint8Array(256 * 64 * 4);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 256; x++) {
      const grain = y + Math.sin(x * 0.025 + y * 0.12) * 1.4;
      const v = 175 + 32 * Math.sin(grain * 2) + rng.range(-25, 25);
      pixels.set([v, v, v, 255], (y * 256 + x) * 4);
    }
  const map = new THREE.DataTexture(pixels, 256, 64);
  map.userData.meadow = true;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.needsUpdate = true;
  timber.name = 'wood';
  timber.map = map;
  function part(
    m: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    tilt = 0,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = tilt;
    group.add(mesh);
  }
  for (let i = 0; i < 5; i++)
    part(timber, width, 0.04, depth * 0.151, 0, seat - 0.02, depth * (0.41 - i * 0.18));
  for (let i = 0; i < 3; i++)
    part(timber, width, 0.102, 0.036, 0, seat + 0.145 + i * 0.13, -depth * 0.32 - i * 0.022, -0.16);
  for (const x of [-width * 0.398, width * 0.398]) {
    for (const z of [-depth * 0.36, depth * 0.36]) part(iron, 0.056, seat, 0.055, x, seat / 2, z);
    part(iron, 0.062, 0.06, depth * 0.94, x, seat - 0.069, 0);
    part(iron, 0.058, 0.52, 0.045, x, seat + 0.185, -depth * 0.406, -0.16);
    part(iron, 0.034, 0.24, 0.04, x, seat + 0.09, depth * 0.36);
    part(timber, 0.076, 0.042, depth * 0.88, x, seat + 0.21, 0.012);
  }
  return group;
}
