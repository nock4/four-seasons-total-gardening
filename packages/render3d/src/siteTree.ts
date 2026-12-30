import * as T from 'three';
import { createRng, hashString } from '@fstg/engine';
import type { Project, Species } from '@fstg/schemas';
import { habitFor } from './habits';
import { monthLook } from './look';

/** A measured tree is a site landmark, not a thinning candidate. One mesh,
 * independent of camera, garden age and the availability of a species ID. */
export function siteTree(
  tree: Project['site']['existingTrees'][number],
  species: Species | undefined,
  month: number,
  budget: number,
) {
  const card = species && habitFor(species.id);
  const habit = card && 'tiers' in card ? card : undefined;
  const state = species && monthLook(species, month);
  const bare = state ? state.bare : month < 5 || month > 10;
  const w = tree.crownDiameter || 1;
  const h = tree.height || Math.min(species?.size.height || Infinity, w * 1.3);
  const wood = new T.Color(habit?.bark ?? '#665449');
  const green = new T.Color(state?.leaf ?? (species?.form.evergreen ? '#385a42' : '#527338'));
  const rng = createRng(hashString(tree.id));
  const leaves = createRng(hashString(tree.id + ':leaf'));
  const pos: number[] = [],
    rgb: number[] = [];
  const V = T.Vector3;
  const radial = (a: number, r: number, y: number) => new V(Math.cos(a) * r, y, Math.sin(a) * r);
  function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color, k: number) {
    for (const v of [a, b, c]) {
      pos.push(v.x, v.y, v.z);
      rgb.push(color.r * k, color.g * k, color.b * k);
    }
  }
  function limb(a: T.Vector3, b: T.Vector3, r: number, end: number, n = 3) {
    const axis = b.clone().sub(a).normalize();
    const x = axis
        .clone()
        .cross(new V(0, 0, 1))
        .normalize(),
      z = axis.clone().cross(x);
    const ring = (i: number) =>
      x
        .clone()
        .multiplyScalar(Math.cos((i * 2 * Math.PI) / n))
        .addScaledVector(z, Math.sin((i * 2 * Math.PI) / n));
    for (let i = 0; i < n; i++) {
      const u = ring(i),
        v = ring(i + 1),
        l = a.clone().addScaledVector(u, r),
        right = a.clone().addScaledVector(v, r),
        top = b.clone().addScaledVector(u, end);
      tri(l, right, top, wood, 1);
      tri(right, b.clone().addScaledVector(v, end), top, wood, 0.92);
    }
  }
  const shelf = habit?.habit === 'shelf',
    conifer = species?.form.evergreen;
  const first = Math.min(h * 0.25, habit?.firstLimb ?? 2.6);
  const base = Math.min(w * 0.024, h * 0.027);
  const fork = new V(0, first, 0);
  limb(new V(), fork, base * 1.35, base, 9);
  limb(fork, new V(0, h * 0.94, 0), base, 0.002, 7);
  // Two limb segments, then branching secondary twigs carrying folded leaf sprays.
  const tiers = Math.max(3, Math.min(shelf ? 20 : (habit?.tiers ?? 24), Math.floor(budget / 80)));
  const forks = Math.max(
    2,
    Math.min(habit?.forks ?? 11, Math.floor((budget - 32 - 16 * tiers) / (tiers * 18))),
  );
  const sprays = Math.max(
    1,
    Math.min(18, Math.floor(((budget - 32 - 16 * tiers) / (tiers * forks) - 6) / 2)),
  );
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1),
      a = i * 2.4 + rng.range(-0.24, 0.24);
    const root = new V(0, first + (h - first) * 0.82 * t, 0);
    const profile = conifer
      ? 1 - 0.86 * t
      : shelf
        ? 1 - 0.56 * t
        : Math.sqrt(1 - (t * 1.63 - 0.67) ** 2);
    const r = w * 0.41 * profile * rng.range(0.82, 1.08),
      rise = (h - root.y) * (habit?.arch ?? 0.36);
    const joint = root.clone().add(radial(a + rng.range(-0.3, 0.3), r * 0.44, rise * 0.54));
    const tip = root.clone().add(radial(a, r, rise));
    limb(root, joint, base * (0.48 - 0.26 * t), base * 0.22, 4);
    limb(joint, tip, base * 0.22, base * 0.038, 4);
    for (let j = 0; j < forks; j++) {
      const b = a + (j % 2 ? 1 : -1) * rng.range(0.52, 1.6),
        f = j / (forks - 1);
      const start =
        f < 0.4
          ? root.clone().lerp(joint, 0.44 + f * 1.4)
          : joint.clone().lerp(tip, (f - 0.4) / 0.6);
      const bud = start
        .clone()
        .add(radial(b, w * rng.range(0.04, 0.15), h * rng.range(-0.04, shelf ? 0.045 : 0.12)));
      limb(start, bud, base * 0.12, base * 0.013);
      if (bare) continue;
      const tone = leaves.range(0.58, 1.12) * (0.75 + 0.45 * t);
      for (let k = 0; k < sprays; k++) {
        const angle = b + k * 2.4,
          len = w * leaves.range(0.034, 0.081) * Math.sqrt(18 / sprays);
        const p = start.clone().lerp(bud, leaves.next());
        const q = p.clone().add(radial(angle, len, len * leaves.range(-0.9, 0.85)));
        const mid = p.clone().lerp(q, 0.56);
        mid.y += len * 0.18;
        const side = radial(angle + Math.PI / 2, len * leaves.range(0.24, 0.51), 0);
        tri(p, mid.clone().add(side), q, green, tone);
        tri(p, q, mid.sub(side), green, tone * 0.81);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new V());
  g.scale(w / size.x, h / g.boundingBox!.max.y, w / size.z);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  mesh.position.set(tree.at[0], 0, tree.at[1]);
  mesh.name = `existing:${tree.id}`;
  return mesh;
}
