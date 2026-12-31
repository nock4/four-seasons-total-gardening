import * as THREE from 'three';
import { createRng } from '@fstg/engine';

// One seamless 1.6 m patch. Bake the overlapping splinters once, not a draw
// call per chip. Wrapping the writes preserves whole chips across tile seams.
const size = 512;
function bark() {
  const rng = createRng(831);
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([58, 36, 23, 255], i);
  for (let i = 0; i < 6800; i++) {
    const x = Math.floor(rng.range(0, size)),
      y = Math.floor(rng.range(0, size));
    const angle = rng.range(0, Math.PI * 2),
      c = Math.cos(angle),
      s = Math.sin(angle);
    const length = rng.range(4, 16),
      width = rng.range(1.2, 4.6);
    const radius = Math.ceil(length + width);
    const value = rng.range(69, 152),
      warmth = rng.range(0.62, 0.79);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const u = (dx * c + dy * s) / length,
          v = (dy * c - dx * s) / width;
        // Broken ends, taper and a dark underside along one torn edge.
        if (Math.abs(u + 0.16 * v) > 1 || Math.abs(v) > 1 - 0.36 * u + rng.range(-0.13, 0.13))
          continue;
        const grain = 9 * Math.sin(v * 13 + u);
        const red = (value + grain + rng.range(-10, 10)) * (v > 0.55 ? 0.56 : v < -0.66 ? 1.18 : 1);
        const j = 4 * (((y + dy + size) % size) * size + ((x + dx + size) % size));
        pixels[j] = red;
        pixels[j + 1] = red * warmth;
        pixels[j + 2] = red * (warmth - 0.26);
      }
    }
  }
  return pixels;
}
let tile: Uint8Array | undefined;
export function woodchips() {
  const map = new THREE.DataTexture((tile ??= bark()), size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / 1.6);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.userData.meadow = true;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    name: 'woodchips',
    map,
    bumpMap: map,
    bumpScale: 0.009,
    roughness: 1,
    side: THREE.DoubleSide,
  });
}
