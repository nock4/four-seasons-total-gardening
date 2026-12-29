import { objectSize } from '@fstg/render3d';
import { CatmullRomCurve3, Vector3 } from 'three';
import type { ObjectType, Project, Vec2 } from '@fstg/schemas';

// Walk polygons are two banks running in opposite directions. Start on a short end.
function banks(p: Vec2[]) {
  const n = p.length;
  if (n < 4 || n % 2) return [];
  const span = (i: number) =>
    Math.hypot(p[i]![0] - p[(i + 1) % n]![0], p[i]![1] - p[(i + 1) % n]![1]);
  const start = n === 4 && span(0) < span(1) ? 1 : 0;
  return Array.from({ length: n / 2 }, (_, i): Vec2 => {
    const a = p[(start + i) % n]!,
      b = p[(start + n - i - 1) % n]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  }).reverse();
}

export function seasonRoute(project: Project, types: ObjectType[] = []) {
  const lines = [
    ...project.planting.paths.filter((p) => p.kind !== 'swale').map((p) => p.line),
    ...project.site.hardscape.filter((p) => p.kind === 'walk').map((p) => banks(p.polygon)),
  ];
  for (const o of project.objects) {
    if (!o.typeId.endsWith('-path') && o.typeId !== 'stepping-stones') continue;
    const type = types.find((t) => t.id === o.typeId);
    if (!type) continue;
    const length = objectSize(o, type).width;
    lines.push(
      [-0.5, 0.5].map((t): Vec2 => [
        o.at[0] + t * length * Math.cos(o.rotation),
        o.at[1] - t * length * Math.sin(o.rotation),
      ]),
    );
  }
  const showcase =
    project.id === 'demo-prairie' &&
    project.site.hardscape.find((p) => p.id === 'meadow' && p.polygon.length === 50);
  if (showcase) lines.splice(0, lines.length, banks(showcase.polygon));
  let main: CatmullRomCurve3 | undefined;
  let length = 0.5;
  for (const line of lines) {
    const points = line
      .map(([x, z]) => new Vector3(x, 1.6, z))
      .filter((p, i, a) => !i || !p.equals(a[i - 1]!));
    if (points.length < 2) continue;
    const curve = new CatmullRomCurve3(points);
    if (curve.getLength() > length) {
      length = curve.getLength();
      main = curve;
    }
  }
  const beds = project.planting.beds.flatMap((b) => b.polygon);
  const points = beds.length ? beds : project.site.lot;
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2,
    z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const r = Math.max(
    4,
    Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 0.58,
  );
  return (fraction: number) => {
    const t = fraction - Math.sin(2 * Math.PI * fraction) * 0.055;
    if (main) {
      // The Showcase walk ends at a bare bench landing. Stay on the planted
      // stretch and turn toward the border as the path bends away from it.
      const u = 0.09 + t * Math.min(showcase ? 0.26 : 0.54, 24 / length);
      const eye = main.getPointAt(u);
      const aim = main.getPointAt(u + Math.min(0.225, 5 / length));
      aim.y -= Math.min(0.95, eye.distanceTo(aim) * 0.23);
      if (showcase) aim.x += 2.5 * t * t;
      return { eye, aim };
    }
    const angle = (t - 0.5) * 1.24;
    return {
      eye: new Vector3(x + Math.sin(angle) * r, r * 0.65, z + Math.cos(angle) * r),
      aim: new Vector3(x, 0.5, z),
    };
  };
}
