import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sprays } from './sprays';
import * as T from 'three';
import type { Species } from '@fstg/schemas';
import { monthLook, type Age } from './look';

// Illustrative display windows, not harvest dates or a prediction of fruit set.
// Fruit colours come from the plant record. Winterberry represents a pollinated
// female. See the species accounts linked in render/foliage.json, in particular
// https://plants.ces.ncsu.edu/plants/ilex-verticillata/ and
// https://plants.ces.ncsu.edu/plants/amelanchier-laevis/.
const windows: Record<string, number[]> = {
  winterberry: [10, 11, 12, 1],
  'american-highbush-cranberry': [9, 10, 11, 12, 1],
  serviceberry: [6, 7],
  'black-raspberry': [7, 8],
  'wild-strawberry': [6, 7],
  'red-osier-dogwood': [7, 8, 9],
  'pagoda-dogwood': [7, 8],
  'gray-dogwood': [8, 9, 10],
  'american-elderberry': [8, 9],
  'american-plum': [8, 9],
  'fragrant-sumac': [7, 8, 9],
  'creeping-juniper': [9, 10, 11, 12, 1],
  'smooth-wild-rose': [9, 10, 11, 12],
};
export function fruitColour(s: Species, month: number) {
  return (windows[s.id] ?? [9, 10]).includes(month) ? s.appearance.fruit?.colour : undefined;
}

/** Sample the outermost actual twigs in each angular/height cell. Do this
 * once per prototype, after fitting, so bare and asymmetric crowns don't get
 * an unrelated floating ellipsoid of fruit. One draw for the entire display. */
export function dressCrown(
  group: T.Group,
  s: Species,
  month: number,
  height: number,
  age: Age,
  branchEnds?: T.Vector3[],
) {
  const cotinus = s.id === 'cotinus-coggygria';
  if (age === 'year1' && !cotinus) return;
  const { flower } = monthLook(s, month);
  const fruit = fruitColour(s, month);
  // https://plants.ces.ncsu.edu/plants/cephalanthus-occidentalis/
  const globe = s.id === 'buttonbush';
  const seed = globe && (month >= 9 || month <= 2);
  const pigment = cotinus
    ? '#667f55'
    : (flower ?? fruit ?? (seed ? s.appearance.winterColour : null));
  if (!pigment) return;
  group.updateMatrixWorld(true);
  const tips = new Map<number, T.Vector3>();
  const point = new T.Vector3();
  const compact = !!branchEnds;
  const pomes = s.id === 'serviceberry' && fruit && !flower;
  const dense = s.id === 'winterberry' || s.id === 'serviceberry';
  const featured = cotinus || globe || s.id === 'serviceberry' || (s.id === 'winterberry' && fruit);
  const sectors =
    age === 'year1'
      ? 9
      : age === 'year2'
        ? 12
        : age === 'year3'
          ? 24
          : featured
            ? globe
              ? 30
              : pomes
                ? 74
                : 122
            : dense
              ? 76
              : 44;
  const tiers = globe
    ? 13
    : featured && age === 'mature'
      ? pomes
        ? 24
        : 32
      : dense && age === 'mature'
        ? 18
        : 10;
  if (branchEnds)
    branchEnds.forEach((p, i) => tips.set(i, p.clone().applyMatrix4(group.matrixWorld)));
  else
    group.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.visible || o.name !== 'bark') return;
      const pos = o.geometry.getAttribute('position');
      if (!pos) return;
      for (
        let i = 0;
        i < pos.count;
        i += Math.max(1, Math.floor(pos.count / (featured ? 21000 : 6000)))
      ) {
        point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (point.y < height * (s.form.kind === 'tree' ? 0.18 : 0.14)) continue;
        const sector =
          Math.floor((Math.atan2(point.z, point.x) / (2 * Math.PI) + 0.5) * sectors) % sectors;
        const key = sector + sectors * Math.floor((point.y / height) * tiers);
        const old = tips.get(key);
        if (!old || point.x ** 2 + point.z ** 2 > old.x ** 2 + old.z ** 2)
          tips.set(key, point.clone());
      }
    });
  if (!tips.size) return;
  if (s.id === 'pawpaw' && flower) {
    // Penn State (foliage-evidence.json): hanging maroon bells, not the
    // upright clusters below. One open skirt per twig in both crown LODs.
    const bells = new T.InstancedMesh(
      new T.CylinderGeometry(0.004, 0.019, 0.029, 6, 1, true),
      new T.MeshLambertMaterial({
        color: flower,
        side: T.DoubleSide,
        emissive: flower,
        emissiveIntensity: 0.55,
      }),
      tips.size,
    );
    bells.name = `${s.id}:blossom`;
    const inverse = group.matrixWorld.clone().invert();
    let index = 0;
    for (const p of tips.values()) {
      bells.setMatrixAt(
        index++,
        new T.Matrix4().makeTranslation(p.x, p.y - 0.0145, p.z).premultiply(inverse),
      );
    }
    group.add(bells);
    return;
  }
  // The cultivated proxy supplies the scaffold, not its fruit or flower colour.
  // https://plants.ces.ncsu.edu/plants/cotinus-coggygria/ : smoke is the
  // persistent hairy pedicels, distinct from the earlier tiny flowers.
  if (cotinus) {
    if (month >= 5 && month <= 10 && !compact)
      group.add(sprays(group, tips, 'leaves', pigment, month, height));

    if (age !== 'year1' && month >= 6 && month <= 8)
      group.add(
        sprays(group, tips, 'smoke', pigment, month, height, s.bloom.months.includes(month)),
      );
    return;
  }
  if (globe) {
    const heads = buttonHeads(group, tips, seed, month);
    // At 8 m the head covers only a few pixels. Preserve its outline
    // without changing the stalk anchor or the close-up diameter.
    const distant = heads.clone();
    distant.name += ':distant';
    distant.geometry = heads.geometry.clone();
    const points = distant.geometry.getAttribute('position');
    const center = new T.Vector3(0, 0.125, 0);
    const v = new T.Vector3();
    for (let i = 0; i < points.count; i++) {
      v.fromBufferAttribute(points, i);
      if (v.y < 0.1) continue;
      v.sub(center).multiplyScalar(1.48).add(center);
      points.setXYZ(i, v.x, v.y, v.z);
    }
    const lod = new T.LOD();
    lod.addLevel(heads, 0);
    lod.addLevel(distant, 5.5, 0.1);
    group.add(lod);
    return;
  }
  if (s.id === 'serviceberry') {
    const kind = flower ? 'raceme' : 'pomes';
    const shoot = sprays(group, tips, kind, pigment, month, height);
    shoot.name = `${s.id}:${flower ? 'blossom' : 'fruit'}`;
    if (flower) group.add(shoot);
    else {
      const lod = new T.LOD();
      lod.addLevel(shoot, 0);
      lod.addLevel(sprays(group, tips, 'bunches', pigment, month, height), 3.2, 0.1);
      group.add(lod);
    }
    return;
  }
  const large = fruit && ['pawpaw', 'american-plum'].includes(s.id);
  // Metres in fitted space: even a large tree bears small fruit. Keep a
  // single sphere at distance rather than inflating it to stand for a bunch.
  const n = compact || large ? 1 : dense ? 8 : fruit ? 5 : 6;
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({
      color: pigment,
      emissive: pigment,
      emissiveIntensity: flower ? 0.94 : 0.66,
    }),
    tips.size * n,
  );
  mesh.name = `${s.id}:${flower ? 'blossom' : 'fruit'}`;
  const inverse = group.matrixWorld.clone().invert();
  const radius = large ? 0.022 : fruit ? (s.id === 'winterberry' ? 0.00462 : 0.006) : 0.011;
  let index = 0;

  for (const [key, p] of tips) {
    const r = radius * (0.9 + 0.18 * Math.sin(key * 7) ** 2);
    const outward = new T.Vector3(p.x, 0.3 * Math.sin(key), p.z).normalize();
    const centre = p.clone().addScaledVector(outward, r * 0.6);
    for (let j = 0; j < n; j++) {
      const a = key + j * 2.4;
      const axis = new T.Vector3(Math.cos(a), Math.sin(j * 1.7 + key), Math.sin(a)).normalize();
      const m = new T.Matrix4().makeScale(r, r, r);
      // Each satellite overlaps its centre; no disconnected offsets in air.
      m.setPosition(centre.clone().addScaledVector(axis, j ? r * 1.48 : 0));
      mesh.setMatrixAt(index++, m.premultiply(inverse));
    }
  }
  if (s.id === 'winterberry' && fruit) {
    const lod = new T.LOD();
    lod.addLevel(mesh, 0);
    // One round bunch per node at distance, never an elongated red shoot.
    const bunches = new T.InstancedMesh(mesh.geometry, mesh.material, tips.size);
    bunches.name = 'holly';
    let i = 0;
    for (const [key, p] of tips) {
      const r = 0.013 + 0.005 * Math.sin(key * 7) ** 2;
      bunches.setMatrixAt(
        i++,
        new T.Matrix4().makeScale(r, r, r).setPosition(p).premultiply(inverse),
      );
    }
    lod.addLevel(bunches, 2.6, 0.1);
    group.add(lod);
  } else group.add(mesh);
}

// The local origin is the cut end of the stalk. Keep the globe round even
// edge-on, and batch stem and head in one instanced draw per crown.
function buttonHeads(group: T.Group, tips: Map<number, T.Vector3>, seed: boolean, month: number) {
  const stem = new T.CylinderGeometry(0.0014, 0.002, 0.125, 4, 1, true)
    .translate(0, 0.0625, 0)
    .toNonIndexed();
  const head = new T.IcosahedronGeometry(0.0175, 1).translate(0, 0.125, 0);
  for (const part of [stem, head]) {
    const color = new T.Color(part === stem ? '#737243' : seed ? '#98523f' : '#fffef0');
    const count = part.getAttribute('position').count;
    if (part === head && !seed) color.multiplyScalar(1.55);
    const colours = new T.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) colours.setXYZ(i, color.r, color.g, color.b);
    part.setAttribute('color', colours);
  }
  const geometry = mergeGeometries([stem, head]);
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  const mesh = new T.InstancedMesh(geometry, material, tips.size);
  mesh.name = seed ? 'buttonbush:seed' : 'buttonbush:blossom';
  const inverse = group.matrixWorld.clone().invert();
  let n = 0;
  for (const [key, p] of tips) {
    if (seed && (month <= 2 || month >= 11) && n > 0 && Math.sin(key * 11) < 0.5) continue;
    const a = Math.atan2(p.x, p.z) + 0.34 * Math.sin(key);
    const size = 0.92 + 0.08 * Math.cos(key);
    const m = new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(1.04 + 0.47 * Math.sin(key * 7), a, 0, 'YXZ'))
      .scale(new T.Vector3(size, size, size))
      .setPosition(p);
    mesh.setMatrixAt(n++, m.premultiply(inverse));
  }
  mesh.count = n;
  return mesh;
}
