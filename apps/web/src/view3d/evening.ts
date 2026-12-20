import * as THREE from 'three';
import { createRng } from '@fstg/engine';

// A fixed compass bearing, not a headlight. The walk bends towards and away from it.
export const eveningSun = new THREE.Vector3(
  -0.37,
  Math.tan(Math.PI / 12),
  -Math.sqrt(1 - 0.37 ** 2),
);

/** A distant painted tree belt. No geometry in the garden, no pick targets. */
export function skyline() {
  const canvas = document.createElement('canvas');
  canvas.width = 4096;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const rng = createRng(714);
  const sky = c.createLinearGradient(0, 0, 0, 440);
  sky.addColorStop(0, '#a4bfcd');
  sky.addColorStop(0.69, '#f8dac0');
  sky.addColorStop(1, '#ffe9ba');
  c.fillStyle = sky;
  c.fillRect(0, 0, 4096, 512);
  // Cylinder u=0 faces south, u=.5 north. Radius 100, from -10 to 68 m.
  const sx = 2048 + (Math.asin(0.37) * 4096) / (2 * Math.PI);
  const sy = ((68 - 100 * eveningSun.y) * 512) / 78;
  const halo = c.createRadialGradient(sx, sy, 0, sx, sy, 310);
  halo.addColorStop(0, '#fffef0');
  halo.addColorStop(0.12, '#fffbc8');
  halo.addColorStop(0.43, '#ffdb8eba');
  halo.addColorStop(1, '#ffc68100');
  c.fillStyle = halo;
  c.fillRect(0, 0, 4096, 512);
  for (const [layer, colour] of ['#c6b59a', '#9e9d79', '#747f58'].entries()) {
    for (let x = 0; x < 4096; x += rng.range(6, 20)) {
      const y = 374 + layer * 30 + Math.sin(x * 0.017 + layer) * 13 + rng.range(-12, 13);
      c.fillStyle = colour;
      for (let i = 0; i < 65; i++) {
        const a = rng.next() * Math.PI * 2;
        const r = rng.range(11, 23);
        for (const dx of x < 40 ? [0, 4096] : x > 4056 ? [0, -4096] : [0]) {
          c.beginPath();
          c.arc(x + dx + Math.sin(a) * r, y + Math.cos(a) * r, rng.range(2, 7), 0, Math.PI * 2);
          c.fill();
        }
      }
      c.fillRect(x - 15, y, 32, 512 - y);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(100, 100, 78, 96, 1, true),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false }),
  );
  mesh.raycast = () => undefined;
  // A lower hedge beyond the north property line.
  // Its nearer feet break up the empty field behind the seat from above.
  const belt = document.createElement('canvas');
  belt.width = 2048;
  belt.height = 128;
  const b = belt.getContext('2d')!;
  for (let x = 0; x < 2048; x += 2) {
    const y = 40 + 13 * Math.sin(0.041 * x) + 9 * Math.cos(0.09 * x) + rng.range(-6, 6);
    b.fillStyle = '#566445';
    b.fillRect(x, y, 4, 128 - y);
    for (let i = 0; i < 45; i++) {
      b.fillStyle = ['#879459', '#677344', '#a4a05a', '#57623e'][i % 4]!;
      b.beginPath();
      b.arc(
        x + rng.range(-7, 7),
        y + Math.pow(rng.next(), 2) * 74,
        rng.range(1, 4),
        0,
        Math.PI * 2,
      );
      b.fill();
    }
  }
  const leaves = new THREE.CanvasTexture(belt);
  leaves.colorSpace = THREE.SRGBColorSpace;
  leaves.userData.meadow = true;
  const hedge = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 3.4),
    new THREE.MeshBasicMaterial({ map: leaves, alphaTest: 0.45 }),
  );
  hedge.position.set(0, -27.5, -26);
  hedge.raycast = () => undefined;
  mesh.add(hedge);
  return mesh;
}

// A thin floret transmits most light when viewed towards the sun. Apply to the
// upper part of the botanical cutout only; the lower leaves stay in shade.
export function backlight(material: THREE.Material, strength: { value: number }) {
  const spray = material.name === 'seed-spray';
  material.customProgramCacheKey = () => `evening:${spray}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.transmissionGain = strength;
    shader.uniforms.sunBearing = { value: eveningSun };
    shader.vertexShader =
      'varying float throughLight; uniform vec3 sunBearing;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vec3 sunView = mat3(viewMatrix) * normalize(sunBearing);
      throughLight = smoothstep(.35, 1., dot(normalize(mvPosition.xyz),sunView));`,
      );
    shader.fragmentShader =
      'varying float throughLight; uniform float transmissionGain;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float topLight = smoothstep(.52,.73,vMapUv.y) * throughLight * transmissionGain;
      outgoingLight += diffuseColor.rgb * vec3(1.,.71,.32) * topLight * ${spray ? '1.85' : '.44'};
      #include <opaque_fragment>`,
      );
  };
}
