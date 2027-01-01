import * as T from 'three';
import { createRng } from '@fstg/engine';

type Spray = 'raceme' | 'pomes' | 'bunches' | 'smoke' | 'leaves';
// Width of a complete shoot, not the diameter of an individual flower or fruit.
const metres = {
  raceme: 0.19,
  pomes: 0.14,
  bunches: 0.14,
  smoke: 0.42,
  leaves: 0.34,
};

/** Draw a branching shoot from its base (bottom centre). Mipmaps integrate
 * small organs into one patch of colour rather than dropping individual
 * subpixel triangles. Use an alpha cutout so branches still occlude each other. */
function paint(kind: Spray, pigment: string, month: number, blooming: boolean) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  if (!c) return null;
  // Bleed petal colour into transparent texels so distant mip levels don't
  // mix subpixel whites with black. The base alpha stays below the cutout.
  if (kind === 'raceme') {
    c.fillStyle = '#fffff508';
    c.fillRect(0, 0, 256, 256);
  }
  const rng = createRng(119);
  const rand = (a: number, b: number) => rng.range(a, b);
  const line = (x: number, y: number, u: number, v: number, width: number, colour = '#795039') => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const dot = (x: number, y: number, r: number, colour: string, aspect = 1, angle = 0) => {
    c.fillStyle = colour;
    c.beginPath();
    c.ellipse(x, y, r, r * aspect, angle, 0, Math.PI * 2);
    c.fill();
  };
  const ball = (x: number, y: number, r: number, colour: string) => {
    dot(x, y, r, colour);
    dot(x + r * 0.12, y + r * 0.18, r * 0.78, '#300e263d');
    dot(x - r * 0.3, y - r * 0.35, r * 0.27, '#fff4dd87');
  };
  if (kind === 'pomes' || kind === 'bunches') {
    // One loose cluster. At distance use three round marks for the bunch;
    // no coloured backing between them, even in the smaller mip levels.
    const distant = kind === 'bunches';
    line(128, 256, 126, 119, 3);
    const fruit: [number, number][] = [
      [49, 141],
      [207, 145],
      [126, 48],
      [90, 159],
      [158, 86],
      [81, 66],
    ];
    for (const [i, [x, y]] of fruit.slice(0, distant ? 3 : 6).entries()) {
      line(126, Math.min(203, y + 75), x, y, 2);
      const red = i === 0 || (month === 6 && i % 2 === 1);
      ball(x, y, distant ? 44 : rand(7, 9), red ? '#ed4941' : pigment);
    }
  } else if (kind === 'raceme') {
    // Separate, arching racemes with pendent individual pedicels.
    for (let k = 0; k < 3; k++) {
      let x = 128,
        y = 256;
      for (let i = 0; i < 9; i++) {
        const u = 128 + (k - 1) * (29 + i * 8) + rand(-5, 5),
          v = 93 - 46 * (k % 2) + 1.45 * (i - 2) ** 2;
        line(x, y, u, v, 3.5, '#baa87d');
        x = u;
        y = v;
        const a = x + (i % 2 ? 1 : -1) * rand(11, 21),
          b = y + rand(13, 32);
        line(x, y, a, b, 1.7);
        for (let j = 0; j < 5; j++) {
          const t = j * Math.PI * 0.4 + i;
          dot(a + Math.cos(t) * 7, b + Math.sin(t) * 7, 8.4, j % 2 ? '#ffffff' : pigment, 0.46, t);
        }
        dot(a, b, 3, '#e6b453');
      }
    }
  } else {
    const smoke = kind === 'smoke';
    line(128, 256, 122, 53, 3);
    for (let i = 0; i < (smoke ? 38 : 16); i++) {
      const y = rand(48, 201),
        x = 124 + (i % 2 ? 1 : -1) * rand(18, Math.min(74, y * 0.87));
      line(126, y + 50, x, y, smoke ? 1 : 3, smoke ? '#a06479' : '#716443');
      if (smoke) {
        const haze = c.createRadialGradient(x, y, 0, x, y, 43);
        haze.addColorStop(0, i % 3 ? '#d9a9ba38' : '#b393b151');
        haze.addColorStop(1, '#c08ea900');
        c.fillStyle = haze;
        c.fillRect(x - 43, y - 43, 86, 86);
        for (let j = 0; j < 47; j++) {
          const a = rand(0, 6.28),
            r = rand(3, 42);
          line(
            x,
            y,
            x + r * Math.cos(a),
            y + r * Math.sin(a),
            0.78,
            j % 3 ? '#d5a3b399' : '#886487ae',
          );
        }
        if (blooming) dot(x, y, 1.7, '#e7cc77');
      } else {
        const colour =
          month === 10 ? (i % 3 ? '#fff7ef' : '#eadbd6') : i % 3 ? '#607e61' : '#829870';
        dot(x, y, rand(20, 30), colour, rand(0.69, 1), i);
        line(x, y + 15, x - 4, y - 16, 1.5, '#fff2b066');
      }
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.userData.meadow = true;
  return map;
}

export function sprays(
  group: T.Group,
  tips: Map<number, T.Vector3>,
  kind: Spray,
  pigment: string,
  month: number,
  height: number,
  blooming = false,
) {
  const map = paint(kind, pigment, month, blooming);
  const smoke = kind === 'smoke',
    leaves = kind === 'leaves';
  const material = new T.MeshBasicMaterial({
    map,
    side: T.DoubleSide,
    transparent: smoke,
    opacity: smoke ? 0.48 : 1,
    depthWrite: !smoke,
    alphaTest: smoke ? 0.005 : 0.18,
    toneMapped: false,
  });
  const geometry = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const fruit = kind === 'pomes' || kind === 'bunches';
  const copies = fruit ? 1 : leaves ? 3 : 2;
  const mesh = new T.InstancedMesh(geometry, material, tips.size * copies);
  const inverse = group.matrixWorld.clone().invert();
  const rng = createRng(427);
  let n = 0;
  for (const p of tips.values()) {
    if (leaves && p.y < height * rng.range(0.14, 0.34)) continue;
    if (smoke && (p.y < height * 0.31 || rng.next() < 0.28)) continue;
    for (let j = 0; j < copies; j++) {
      const a = Math.atan2(p.x, p.z) + j * 2.4 + rng.range(-0.55, 0.55);
      const size = Math.min(metres[kind], height * 0.29) * rng.range(0.82, 1);
      const rot = new T.Euler(
        fruit
          ? rng.range(2.35, 2.88)
          : smoke
            ? rng.range(0.74, 1.54)
            : rng.range(0.23, leaves ? 1 : 1.56),
        a,
        rng.range(-0.5, 0.5),
        'YXZ',
      );
      const m = new T.Matrix4()
        .makeRotationFromEuler(rot)
        .scale(new T.Vector3(size, size, size))
        .setPosition(p);
      mesh.setMatrixAt(n, m.premultiply(inverse));
      const light = leaves ? rng.range(0.39, 0.78) + (p.y / height) * 0.23 : rng.range(0.87, 1.12);
      const tint =
        leaves && month === 10
          ? new T.Color(['#e2b852', '#d58d50', '#bd604a', '#93536b'][Math.floor(rng.next() * 4)]!)
          : new T.Color();
      mesh.setColorAt(n++, tint.multiplyScalar(light));
    }
  }
  mesh.count = n;
  mesh.name = kind;
  return mesh;
}
