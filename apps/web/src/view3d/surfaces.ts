import * as T from 'three';
import wood from './wood_table_001.jpg?inline';
import gravel from './gravelly_sand.jpg?inline';
import paving from './concrete_floor_02.jpg?inline';

// Owned by one viewer. Inline, linear data only. Never request a map when saving.
export function surfaces() {
  const sample = (url: string, repeat: number) => {
    const texture = new T.TextureLoader().load(url);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.setScalar(repeat);
    return texture;
  };
  const maps = { wood: sample(wood, 1), gravel: sample(gravel, 0.4), paving: sample(paving, 0.5) };
  return {
    apply(m: T.Material) {
      if (m instanceof T.MeshStandardMaterial && Object.hasOwn(maps, m.name))
        m.roughnessMap = maps[m.name as keyof typeof maps];
    },
    dispose() {
      for (const m of Object.values(maps)) m.dispose();
    },
  };
}

/** Low contrast silhouettes in the hedge's local space. */
export function roofs() {
  const points: number[] = [];
  for (const a of [0.43, 1.22, 2.73, 3.7, 4.93, 5.33]) {
    const point = (x: number, y: number) => [
      Math.cos(a) * 1.04 - x * Math.sin(a),
      y,
      Math.sin(a) * 1.04 + x * Math.cos(a),
    ];
    const e = 0.116 + 0.02 * Math.cos(13 * a);
    const l = point(-0.14, e),
      r = point(0.14, e),
      peak = point(-0.06, e + 0.056),
      end = point(0.075, e + 0.056);
    points.push(
      ...l,
      ...r,
      ...peak,
      ...r,
      ...peak,
      ...end,
      ...l,
      ...r,
      ...point(-0.14, 0.039),
      ...r,
      ...point(-0.14, 0.039),
      ...point(0.14, 0.039),
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  return new T.Mesh(
    g,
    new T.MeshBasicMaterial({
      color: 0x655d55,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.21,
      depthWrite: false,
    }),
  );
}
