import { plantModels } from '../view3d/plantModels';
import * as THREE from 'three';
import { buildYard, QUALITY, updatePlants } from '@fstg/render3d';
import { treegenPlant } from '@fstg/render3d/treegen';
import { objects, species } from '@fstg/region-us-mi-se';
import { bbox } from '@fstg/engine';
import type { Project, Vec2 } from '@fstg/schemas';
import type { Perspective } from './images';

function centre(poly: Vec2[]): Vec2 {
  const [a, b, c, d] = bbox(poly);
  return [(a + c) / 2, (b + d) / 2];
}
function eye(p: Project, v: Perspective['vantage']) {
  if (typeof v === 'object') return v;
  const { lot, house, hardscape, roadEdge } = p.site;
  const [cx, cy] = centre(house?.footprint ?? lot);
  const [, north, , south] = bbox(house?.footprint ?? lot);
  const patio = hardscape.find((h) => h.kind === 'patio');
  const rear = v === 'house-rear' || v === 'back-patio';
  const door =
    house?.doors.find((d) => d.id.includes(rear ? 'back' : 'front')) ??
    (!rear ? house?.doors[0] : undefined);
  const [x, y] =
    v === 'street'
      ? roadEdge?.length
        ? centre(roadEdge)
        : [cx, bbox(lot)[3] + 1]
      : v === 'back-patio' && patio
        ? centre(patio.polygon)
        : (door?.at ?? [cx, rear ? north : south]);
  const angle = Math.atan2(x - cx, cy - y) + (v === 'street' ? Math.PI : 0);
  return {
    x: x + Math.sin(angle) * 0.32,
    y: y - Math.cos(angle) * 0.32,
    heading: (angle * 180) / Math.PI,
  };
}
export function still(p: Project, { vantage, plantAge = 'year3', month = 7 }: Perspective) {
  const season =
    month < 3 || month === 12 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'fall';
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const scene = new THREE.Scene();
  try {
    renderer.setSize(960, 600);
    scene.background = new THREE.Color(0xd4e5ed);
    const sun = new THREE.DirectionalLight(0xfff4dc, 2);
    sun.position.set(-12, 24, 8);
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xb6ae95, 1.75));
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(450, 450),
      new THREE.MeshStandardMaterial({ color: 0x92ac72 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    scene.add(ground);
    const { backdrop, ...site } = p.site;
    void backdrop;
    const { models, garden, specimenIds } = plantModels(p.planting, species, month, plantAge);
    const yard = buildYard({ ...p, site, name: '', notes: [] }, models, objects, {
      garden,
      specimenIds,
      createPlant: treegenPlant,
      age: plantAge,
      month,
      season,
      quality: QUALITY.medium,
    }).group;
    scene.add(yard);
    const camera = new THREE.PerspectiveCamera(64, 1.6, 0.05, 600);
    const pos = eye(p, vantage);
    if (vantage === 'overhead') {
      const [x, y] = centre(site.lot);
      const [a, b, c, d] = bbox(site.lot);
      camera.position.set(x, Math.max((c - a) / 1.6, d - b) + 12, y);
      camera.up.set(0, 0, -1);
      camera.lookAt(x, 0, y);
    } else {
      if (vantage === 'front-door') {
        // Cutaway from just inside the threshold. Trace the lot for scale.
        const heading = (pos.heading * Math.PI) / 180;
        pos.x -= Math.sin(heading) * 3;
        pos.y += Math.cos(heading) * 3;
        const house = scene.getObjectByName('house');
        if (house) {
          house.visible = false;
          // Retain the footprint at the threshold in the cutaway.
          const edge = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(
              site.house!.footprint.map(([x, y]) => new THREE.Vector3(x, 0.04, y)),
            ),
            new THREE.LineBasicMaterial({ color: 0x493e38 }),
          );
          scene.add(edge);
        }
        scene.add(
          new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(
              site.lot.map(([x, y]) => new THREE.Vector3(x, 0.08, y)),
            ),
            new THREE.LineBasicMaterial({ color: 0x392f23 }),
          ),
        );
      }
      camera.position.set(pos.x, vantage === 'front-door' ? 1.75 : 1.6, pos.y);
      const yaw = (-pos.heading * Math.PI) / 180;
      let pitch = -0.2;
      const roof = yard.getObjectByName('house-roof') as THREE.Mesh | undefined;
      if (roof && vantage !== 'front-door') {
        // Keep a little sky above visible ridge vertices. Don't translate the
        // requested eye point or tilt up when looking away from the house.
        const vertices = roof.geometry.getAttribute('position');
        for (let i = 0; i < vertices.count; i++) {
          const dx = vertices.getX(i) - pos.x,
            dz = vertices.getZ(i) - pos.y;
          const depth = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
          const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
          if (depth > 3 && Math.abs(side) < depth * 1.08)
            pitch = Math.max(
              pitch,
              Math.min(0.26, Math.atan2(vertices.getY(i) - camera.position.y, depth) - 0.48),
            );
        }
      }
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    updatePlants(yard, camera);
    renderer.render(scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 600;
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    return { canvas, season, position: vantage === 'overhead' ? camera.position.toArray() : pos };
  } finally {
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) m.dispose();
        if (o instanceof THREE.InstancedMesh) o.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
