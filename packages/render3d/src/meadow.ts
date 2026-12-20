import * as THREE from 'three';
import { createRng } from '@fstg/engine';
import type { Species } from '@fstg/schemas';
import { seasonLook, type Season } from './look';

// Two crossed botanical cutouts per plug, painted once per species, not per instance.
// Keeping the alpha test (rather than blending) lets stems interleave in depth.
export function meadowPlant(s: Species, season: Season, height: number, seed: number) {
  const form = s.form.shape?.tags.find((t) =>
    ['daisy', 'spire', 'button', 'plume', 'umbel', 'groundcover'].includes(t),
  );
  if (!form || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c) return null;
  const look = seasonLook(s, season);
  const winter = season === 'winter';
  const fall = season === 'fall';
  const rng = createRng(seed);
  const rand = (a: number, b: number) => rng.range(a, b);
  const width = Math.max(s.size.spacing * 1.35, Math.min(1.1, s.size.spread * 1.3));
  const h = Math.max(0.08, height * look.height);
  c.scale(384 / width, 512 / h);
  c.translate(width / 2, h);
  c.scale(1, -1);
  const oval = (x: number, y: number, w: number, r: number, a: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, w, r, a, 0, Math.PI * 2);
    c.fill();
  };
  const airy = s.id === 'culvers-root';
  const green =
    airy && !fall
      ? ['#829465', '#a9b880', '#708660']
      : fall
        ? ['#756436', '#a37b39', '#b1974d']
        : ['#29472c', '#547039', '#85a044', '#466339', '#a0ae55'];
  const petal = s.bloom.colour ?? '#eee5c8';
  const colour = (base: string) =>
    '#' + new THREE.Color(base).multiplyScalar(rand(0.72, 1.4)).getHexString();
  const bloom =
    look.inBloom && s.bloom.months.includes({ spring: 5, summer: 7, fall: 10, winter: 1 }[season]);
  for (let j = 0; j < (form === 'groundcover' ? 48 : 12); j++) {
    const x = rand(-0.41, 0.41) * width;
    const y = h * rand(0.58, 0.94) * (bloom || winter ? 1 : 0.76);
    const base = x * 0.46;
    const stem = winter ? '#92693d' : '#55622f';
    c.strokeStyle = stem;
    c.lineWidth = 0.006;
    c.beginPath();
    c.moveTo(base, 0);
    c.lineTo(x, y);
    c.stroke();
    if (!winter)
      for (let k = 0; k < 10; k++) {
        const f = rand(0.04, bloom ? 0.7 : 1);
        const sign = k % 2 ? 1 : -1;
        const length = Math.min(airy ? 0.058 : 0.095, h * 0.22, width * 0.12) * rand(0.55, 1.2);
        oval(
          base + (x - base) * f + sign * length * 0.8,
          y * f,
          length,
          length * (form === 'groundcover' ? 0.7 : 0.24),
          sign * rand(-0.35, 0.86),
          green[Math.floor(rand(0, green.length))]!,
        );
      }
    if (!bloom && !winter) continue;
    const flower = winter ? '#654120' : colour(petal);
    if (form === 'spire' || form === 'plume') {
      for (let k = 0; k < 25; k++) {
        const t = k / 25;
        const spread = (form === 'spire' ? 0.022 : 0.072) * (1 - t);
        oval(
          x + rand(-spread, spread),
          y + (t - 0.68) * h * 0.19,
          0.01,
          0.019,
          rand(-0.6, 0.6),
          colour(flower),
        );
      }
    } else if (form === 'umbel') {
      for (let k = -4; k <= 4; k++)
        oval(x + k * 0.012, y - 0.001 * k * k, 0.013, 0.012, 0, colour(flower));
    } else if (form === 'daisy' && !winter) {
      for (let k = 0; k < 13; k++) {
        const a = (k * Math.PI * 2) / 13;
        oval(x + 0.032 * Math.cos(a), y + 0.022 * Math.sin(a), 0.024, 0.008, a, flower);
      }
      oval(x, y, 0.018, 0.015, 0, '#723918');
    } else {
      oval(x, y, 0.031, 0.03, 0, flower);
      for (let k = 0; k < 22; k++) {
        const a = k * 2.4;
        oval(x + 0.031 * Math.cos(a), y + 0.03 * Math.sin(a), 0.012, 0.006, a, colour(flower));
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.meadow = true;
  const mat = new THREE.MeshLambertMaterial({
    name: 'flower-top',
    map: texture,
    side: THREE.DoubleSide,
    alphaTest: 0.32,
    emissiveMap: texture,
    emissive: 0x999999,
  });
  const group = new THREE.Group();
  group.userData.seasonal = true;
  for (const angle of [0, Math.PI / 2]) {
    const plane = new THREE.PlaneGeometry(width, h).translate(0, h / 2, 0).rotateY(angle);
    group.add(new THREE.Mesh(plane, mat));
  }
  return group;
}
