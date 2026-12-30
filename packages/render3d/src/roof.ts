import * as T from 'three';
import { houseLook, type House, type Vec2 } from '@fstg/schemas';
import { bbox, buffer, outerRings, shapeOf } from '@fstg/engine';

export function eaves(h: House) {
  const d = houseLook(h).overhang;
  const [l, t, r, b] = bbox(h.footprint);
  if (
    h.footprint.length === 4 &&
    h.footprint.every(([x, y]) => (x === l || x === r) && (y === t || y === b))
  )
    return [
      [l - d, t - d],
      [r + d, t - d],
      [r + d, b + d],
      [l - d, b + d],
    ] as Vec2[];
  return d ? (outerRings(buffer(shapeOf(h.footprint), d))[0] ?? h.footprint) : h.footprint;
}

// Clip each footprint triangle to the domain of each roof plane. Unlike a fan
// to the centroid, this also keeps re-entrant corners open on L-shaped plans.
export function roofShell(g: T.Group, h: House, base: number) {
  const { style, pitch, trim, wall, roof } = houseLook(h);
  const outline = eaves(h);
  const fp = h.footprint;
  const a = fp.reduce(
    (best, p, i) => {
      const q = fp[(i + 1) % fp.length]!;
      const x = q[0] - p[0],
        z = q[1] - p[1];
      return Math.hypot(x, z) > best.length
        ? { length: Math.hypot(x, z), angle: Math.atan2(z, x) }
        : best;
    },
    { length: 0, angle: 0 },
  ).angle;
  const c = Math.cos(a),
    s = Math.sin(a);
  const u = ([x, z]: Vec2) => x * c + z * s,
    v = ([x, z]: Vec2) => z * c - x * s;
  const [l, t, r, b] = bbox(outline.map((p) => [u(p), v(p)]));
  const sides = [
    (p: Vec2) => v(p) - t,
    (p: Vec2) => b - v(p),
    (p: Vec2) => u(p) - l,
    (p: Vec2) => r - u(p),
  ];
  const planes =
    style === 'flat' ? [() => 0] : sides.slice(0, style === 'shed' ? 1 : style === 'hip' ? 4 : 2);
  const slope = Math.tan((pitch * Math.PI) / 180);
  const rise = (p: Vec2) => base + slope * Math.min(...planes.map((f) => f(p)));
  const top: number[] = [],
    edge: number[] = [],
    ends: number[] = [],
    soffit: number[] = [];
  const point = (p: Vec2, dy = 0) => [p[0], rise(p) + dy, p[1]];
  function clip(poly: Vec2[], diff: (p: Vec2) => number) {
    const out: Vec2[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length]!;
      const x = diff(p),
        y = diff(q);
      if (x <= 0) out.push(p);
      if ((x < 0 && y > 0) || (x > 0 && y < 0)) {
        const k = x / (x - y);
        out.push([p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])]);
      }
    });
    return out;
  }
  const triangles = T.ShapeUtils.triangulateShape(
    outline.map((p) => new T.Vector2(...p)),
    [],
  );
  for (const f of planes) {
    const region = (p: Vec2[]) =>
      planes.reduce((poly, j) => (j === f ? poly : clip(poly, (x) => f(x) - j(x))), p);
    for (const tri of triangles) {
      const poly = region(tri.map((i) => outline[i]!));
      for (let i = 2; i < poly.length; i++) {
        const [p, q, r] = [poly[0]!, poly[i - 1]!, poly[i]!] as const;
        top.push(...point(p, 0.17), ...point(q, 0.17), ...point(r, 0.17));
        soffit.push(...point(p), ...point(r), ...point(q));
      }
    }
    for (const [index, ring] of [outline, fp].entries())
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        let lo = 0,
          hi = 1;
        for (const j of planes) {
          const a = f(p) - j(p),
            b = f(q) - j(q);
          if (a > 0 && b > 0) return;
          if (a > 0) lo = Math.max(lo, a / (a - b));
          if (b > 0) hi = Math.min(hi, a / (a - b));
        }
        if (lo >= hi) return;
        const lerp = (k: number): Vec2 => [p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])];
        const x = lerp(lo),
          y = lerp(hi);
        const fascia = index === 0;
        const low = (p: Vec2) => (fascia ? point(p) : [p[0], base, p[1]]);
        const high = (p: Vec2) => point(p, fascia ? 0.17 : 0);
        (fascia ? edge : ends).push(
          ...low(x),
          ...low(y),
          ...high(x),
          ...high(x),
          ...low(y),
          ...high(y),
        );
      });
  }
  for (const [name, pos, color] of [
    ['house-roof', top, roof],
    ['fascia', edge, trim],
    ['gable-ends', ends, wall],
    ['soffit', soffit, trim],
  ] as const) {
    if (!pos.length) continue;
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geom.computeVertexNormals();
    const m = new T.Mesh(geom, new T.MeshStandardMaterial({ color, side: T.DoubleSide }));
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return rise;
}
