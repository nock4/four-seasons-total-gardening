import { bulbVisible, gardenAccent, gardenBloom, gardenForm } from '../core/gardenForm';
import type { GardenRecipe } from '@fstg/render3d';
import { cultivatedById } from '@fstg/region-us-mi-se';
import { cropStage } from '@fstg/schemas';
/**
 * The 3D view: renderer, orbit + walk cameras, picking, rebuilds. Loaded lazily so the
 * plan editor never downloads three.js / TreeGen until someone opens 3D.
 */
import * as THREE from 'three';
import { bearing, daylightSky, distantHedge, fitLight, previewSun } from './daylight';
import { picture } from './picture';
import { pathStart } from './pathStart';
import { blades } from './blades';
import { surfaces } from './surfaces';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ObjectType, Project, Species, Vec2 } from '@fstg/schemas';
import { area, bbox, contains, nearestEdge, shapeOf } from '@fstg/engine';
import {
  MONTH,
  GROUND_COLOURS,
  updatePlants,
  QUALITY,
  buildYard,
  pickInfoOf,
  type Age,
  type ExtraModels,
  type PickInfo,
  type PlantFactory,
  type QualityName,
  type Season,
} from '@fstg/render3d';
import { treegenPlant, TREEGEN_VERSION } from '@fstg/render3d/treegen';

export type CamMode = 'orbit' | 'walk' | 'showcase';
export interface Look {
  season: Season;
  age: Age;
  quality: QualityName;
  scenery?: boolean;
  snow?: boolean;
  weeds: boolean;
}

export const EYE = 1.6;
/** Cache TreeGen output as plain groups: cloning those is cheap and shares geometry. */
const plantCache = new Map<string, THREE.Group>();
const cachedPlant: PlantFactory = (preset, seed, opts) => {
  const key = `${preset}|${seed}|${opts?.woody ? opts.day : 0}|${opts?.woody ? 1 : 0}`;
  let g = plantCache.get(key);
  if (!g) {
    const made = treegenPlant(preset, seed, opts);
    g = new THREE.Group();
    made.updateMatrix();
    g.applyMatrix4(made.matrix);
    for (const c of [...made.children]) g.add(c);
    if ((made as THREE.Mesh).isMesh) g.add(made);
    g.userData.seasonal = made.userData.seasonal;
    plantCache.set(key, g);
  }
  const c = g.clone();
  c.userData = { ...g.userData };
  return c;
};

/** Is WebGL usable here? (2D fallback otherwise.) */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Grow a polygon outward by roughly `d` metres around its centroid (collision margin). */
function grow(poly: Vec2[], d: number): Vec2[] {
  const [x0, y0, x1, y1] = bbox(poly);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return poly.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / l) * d, y + ((y - cy) / l) * d];
  });
}

export interface ViewerOptions {
  offline?: boolean;
  fitRows?: boolean;
  species: Species[];
  objectTypes: ObjectType[];
  onPick: (p: PickInfo | null) => void;
  onBuilt?: () => void;
  extras?: () => Promise<ExtraModels | undefined>;
}

export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  private orbit: OrbitControls;
  private sun = new THREE.DirectionalLight('#fff3dc', 2.4);
  private hemi = new THREE.HemisphereLight('#eaf4ff', '#92988a', 1.5);
  private ground: THREE.Mesh;
  private haze = new THREE.FogExp2('#deebf5', 0.004);
  private hedge = distantHedge(this.haze.color);
  private direction = new THREE.Vector3();
  private finishes = surfaces();

  private breeze = { value: 0 };
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private motionChange = () => void this.rebuild();
  private lastInput = performance.now();
  private wake = () => {
    this.lastInput = performance.now();
  };
  private golden = false;
  private readonly field = !['off', 'fine'].includes(
    new URLSearchParams(location.search).get('meadow') ?? '',
  );
  private refreshes = 0;
  private shadowTris = 0;
  private gain = { value: 0 };
  private sky = daylightSky(this.direction, this.haze.color, this.gain);
  private yard: THREE.Group | null = null;
  private highlight = new THREE.Group();
  private project: Project | null = null;
  private look: Look;
  private mode: CamMode = 'orbit';
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private walkPos = new THREE.Vector2();
  private move = new THREE.Vector2(); // joystick: x right, y forward
  private clock = new THREE.Clock();
  private frameTimes: number[] = [];
  private buildSeq = 0;
  private disposed = false;
  private extras: ExtraModels | undefined;
  private extrasFor = false;
  private lastFit = '';
  private drag: { x: number; y: number; id: number; moved: number; look: boolean } | null = null;
  private resizeObs: ResizeObserver;
  stats: Record<string, unknown> = {};

  constructor(
    private canvas: HTMLCanvasElement,
    look: Look,
    private opts: ViewerOptions,
  ) {
    this.look = look;
    const q = QUALITY[look.quality];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: q.antialias,
      powerPreference: 'high-performance',
    });
    // Match the neutral specimen viewer: linear lighting, one sRGB encode.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.autoUpdate = false;
    this.sun.shadow.camera.layers.set(2);

    this.scene.add(this.sky, this.hedge);
    this.scene.fog = this.haze;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.highlight);
    // The lot receives shadows. Beyond it, fade the illustrative ground into
    // the sky instead of stretching shadows across an infinite receiver.
    const apron = new THREE.RingGeometry(0, 1, 64, 12).rotateX(-Math.PI / 2);
    const positions = apron.getAttribute('position');
    const fade = [];
    for (let i = 0; i < positions.count; i++) {
      const r = Math.hypot(positions.getX(i), positions.getZ(i));
      fade.push(1, 1, 1, 1 - THREE.MathUtils.smoothstep(r, 0.72, 1));
    }
    apron.setAttribute('color', new THREE.Float32BufferAttribute(fade, 4));
    this.ground = new THREE.Mesh(
      apron,
      new THREE.MeshStandardMaterial({
        color: GROUND_COLOURS[look.season].lot,
        roughness: 1,
        transparent: true,
        vertexColors: true,
        depthWrite: false,
      }),
    );
    this.ground.renderOrder = -2;
    this.ground.position.y = -0.03;
    this.scene.add(this.ground);
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.minDistance = 2;
    this.orbit.maxDistance = 140;
    this.camera.rotation.order = 'YXZ';
    this.applyQuality();
    this.placeSun();
    this.resizeObs = new ResizeObserver(() => this.resize());
    if (opts.offline) return;
    this.reduced.addEventListener('change', this.motionChange);
    canvas.addEventListener('wheel', this.wake);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMoveP);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.renderer.setAnimationLoop(this.frame);
    (window as unknown as { __fstg3d: unknown }).__fstg3d = this.hook();
  }

  // ---------- public API ----------
  setProject(p: Project): void {
    this.project = p;
    void this.rebuild();
  }
  private sunFrame = { cx: 0, cz: 0, r: 20 };
  private sunDir: { azimuth: number; elevation: number } | null = null;

  /**
   * Drive the light from the sun study (azimuth clockwise from north, elevation in degrees;
   * plan y = south = +z here). Null restores the regional preview.
   */
  setSun(dir: { azimuth: number; elevation: number } | null, golden = false) {
    if (
      this.sunDir?.azimuth === dir?.azimuth &&
      this.sunDir?.elevation === dir?.elevation &&
      golden === this.golden
    )
      return;
    this.golden = golden;
    this.sunDir = dir;
    this.placeSun();
  }
  private updateFill() {
    this.hemi.intensity =
      2.12 - this.gain.value * (this.field && this.mode === 'walk' ? 0.32 : 1.42);
  }
  private placeSun() {
    const { cx, cz, r } = this.sunFrame;
    const d = this.sunDir ?? previewSun(MONTH[this.look.season], this.golden);
    this.direction.copy(bearing(d));
    const warm = THREE.MathUtils.smoothstep(22 - d.elevation, 0, 17);
    this.gain.value = warm;
    this.sun.color.set('#fffdf8').lerp(new THREE.Color('#ffd2a1'), warm);
    // At nine degrees only 16% of the key reaches level ground. Trade
    // diffuse fill for direct light without lifting the whole path.
    this.sun.intensity = d.elevation <= 0 ? 0 : 2.05 + warm * 4.1;
    this.hemi.color.set('#f4f8ff').lerp(new THREE.Color('#e9edff'), warm);
    this.hemi.groundColor.set('#d7cebf').lerp(new THREE.Color('#d3c6b6'), warm);
    this.updateFill();
    this.haze.color.set('#deebf5').lerp(new THREE.Color('#ffce98'), warm);
    this.haze.density = 0.004 - warm * 0.0021;
    this.hedge.position.set(cx, 0, cz);
    const radius = Math.max(34, r * 1.1);
    const edge = Math.max(145, radius * 1.5);
    this.hedge.scale.setScalar(edge);
    this.hedge.tint(MONTH[this.look.season], warm);
    this.ground.scale.setScalar(edge * 1.6);
    (this.ground.material as THREE.MeshStandardMaterial).color.set(
      this.project?.site.defaults.noCare ||
        this.project?.planting.matrix.some((m) => m.id.startsWith('nocare.'))
        ? '#c5bba9'
        : GROUND_COLOURS[this.look.season].lawn,
    );
    fitLight(this.sun, this.direction, cx, cz, r);
    this.renderer.shadowMap.needsUpdate = true;
  }
  setLook(look: Look): void {
    const prev = this.look;
    this.look = look;
    if (prev.quality !== look.quality) this.applyQuality();
    if (prev.season !== look.season) {
      this.placeSun();
    }
    if (
      prev.season !== look.season ||
      prev.age !== look.age ||
      prev.quality !== look.quality ||
      prev.scenery !== look.scenery ||
      prev.snow !== look.snow ||
      prev.weeds !== look.weeds
    )
      void this.rebuild();
  }
  private pathTime = 0;
  private tour?: THREE.CatmullRomCurve3;
  private alongPath(dt: number) {
    if (!this.tour) return;
    // Motion starts only on an explicit Showcase tap and stops at the bend.
    this.pathTime += dt;
    const t = 0.09 + 0.52 * Math.min(1, this.pathTime / 23);
    const eye = this.tour.getPointAt(t);
    const aim = this.tour.getPointAt(t + 0.225);
    this.camera.position.copy(eye);
    const end = this.tour.getPointAt(1);
    this.camera.lookAt(aim.x + (end.x - aim.x) * 0.24, 0.68, aim.z);
  }
  setMode(m: CamMode): void {
    if (m === this.mode) return;
    this.wake();
    this.mode = m;
    // A camera change affects fill, not the cached sun shadow map.
    this.updateFill();
    this.orbit.enabled = m === 'orbit';
    if (m === 'showcase') {
      const edge = this.project?.site.hardscape.find((p) => p.id === 'meadow')?.polygon;
      if (edge?.length === 50) {
        // The walk polygon is two banks in opposite order; pair their samples.
        const mid = edge
          .slice(0, 25)
          .reverse()
          .map(([x, z], i) => new THREE.Vector3((x + edge[25 + i]![0]) / 2, 1.6, z));
        this.tour = new THREE.CatmullRomCurve3(mid);
        this.pathTime = 0;
        this.alongPath(0);
      }
    } else if (m === 'walk') this.enterWalk();
    else this.fitOrbit(true);
  }
  /** Joystick input: x = strafe right, y = forward; each -1..1. */
  /**
   * Which way the camera looks, as plan vectors: forward (away from the viewer) and right.
   * Used so the nudge pad moves things relative to the view in Walk.
   */
  heading(): { forward: Vec2; right: Vec2 } {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    const l = Math.hypot(d.x, d.z) || 1;
    const f: Vec2 = [d.x / l, d.z / l];
    return { forward: f, right: [-f[1], f[0]] };
  }

  setMove(x: number, y: number): void {
    this.move.set(x, y);
  }
  setSelection(points: Vec2[] | null): void {
    this.highlight.clear();
    if (!points || !points.length) return;
    const m = new THREE.LineBasicMaterial({
      color: '#ffcf3a',
      depthTest: false,
      transparent: true,
    });
    if (points.length === 1) {
      const [x, z] = points[0]!;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.5, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: '#ffcf3a',
          depthTest: false,
          transparent: true,
          opacity: 0.9,
        }),
      );
      ring.position.set(x, 0.06, z);
      ring.renderOrder = 10;
      this.highlight.add(ring);
      return;
    }
    const pts = [...points, points[0]!].map(([x, z]) => new THREE.Vector3(x, 0.06, z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
    line.renderOrder = 10;
    this.highlight.add(line);
  }
  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMoveP);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.resizeObs.disconnect();
    this.orbit.dispose();
    this.reduced.removeEventListener('change', this.motionChange);
    this.canvas.removeEventListener('wheel', this.wake);
    this.finishes.dispose();
    this.sun.shadow.dispose();
    disposeOwned(this.sky);
    disposeOwned(this.hedge);
    if (this.yard) disposeOwned(this.yard);
    this.renderer.dispose();
    if (!this.opts.offline) delete (window as unknown as { __fstg3d?: unknown }).__fstg3d;
  }

  // ---------- building ----------
  private async rebuild(): Promise<void> {
    const p = this.project;
    if (!p) return;
    const seq = ++this.buildSeq;
    if (this.look.weeds !== this.extrasFor) {
      this.extrasFor = this.look.weeds;
      this.extras = this.look.weeds && this.opts.extras ? await this.opts.extras() : undefined;
      if (seq !== this.buildSeq || this.disposed) return;
    }
    // let the browser paint the "growing plants" state first
    await new Promise((r) => setTimeout(r, 0));
    if (seq !== this.buildSeq || this.disposed) return;
    const t0 = performance.now();
    // Borrow native mesh recipes only inside the renderer. Keep pick IDs and physical size.
    const models = this.opts.species.filter((s) => !cultivatedById.has(s.id));
    const garden = new Map<string, GardenRecipe>();
    const specimenIds = new Map<string, string>();
    const g = p.planting;
    const year = this.look.age === 'year2' ? 2 : this.look.age === 'year3' ? 3 : 1;
    for (const id of new Set(
      [...g.plants, ...g.woody, ...g.scatter, ...g.drifts, ...g.matrix].map((x) => x.speciesId),
    )) {
      const crop = cultivatedById.get(id);
      if (!crop) continue;
      const month = MONTH[this.look.season];
      const stage = cropStage(crop, month, year);
      if (stage === 'cleared' || stage === 'absent' || !bulbVisible(crop, month)) continue;
      // A dormant rhubarb crown shouldn't borrow the summer lettuce rosette.
      if (id === 'rheum-rhabarbarum' && (month <= 3 || month >= 11)) continue;
      const shape = gardenForm(crop);
      if (shape)
        garden.set(id, {
          ...gardenAccent(crop, month),
          bean: id === 'phaseolus-coccineus',
          spike: crop.archetype === 'spire',
          form: shape,
          young: stage === 'young',
          harvest: stage === 'harvest',
          annual: !!crop.annual,
          evergreen: !!crop.form.evergreen,
          bloom: shape === 'bulb' ? gardenBloom(crop, month) : crop.bloom.months.includes(month),
        });
      const form =
        crop.archetype === 'spire'
          ? 'marsh-blazing-star'
          : crop.archetype === 'rosette-leafy'
            ? 'wild-ginger'
            : crop.category === 'herb'
              ? crop.size.height < 0.5
                ? 'pennsylvania-sedge'
                : crop.size.height > 0.85
                  ? 'golden-alexanders'
                  : 'christmas-fern'
              : crop.category === 'vegetable'
                ? 'golden-alexanders'
                : crop.archetype === 'flower-mound'
                  ? 'wild-bergamot'
                  : undefined;
      const proxy =
        this.opts.species.find((s) => s.id === form) ??
        this.opts.species.find((s) => s.form.kind === crop.form.kind) ??
        this.opts.species.find((s) => s.form.unit === crop.form.unit);
      if (proxy && form && !shape) specimenIds.set(id, proxy.id);
      if (proxy)
        models.push({
          ...proxy,
          id,
          form: shape ? { ...proxy.form, kind: crop.form.kind } : proxy.form,
          size: {
            ...crop.size,
            heightYr3: crop.size.heightYr3 * (!shape && stage === 'young' ? 0.35 : 1),
            height: crop.size.height * (!shape && stage === 'young' ? 0.35 : 1),
          },
        });
    }
    const built = buildYard(p, models, this.opts.objectTypes, {
      garden,
      specimenIds,
      createPlant: cachedPlant,
      field: this.field
        ? { seconds: this.breeze, warmth: this.gain, bearing: { value: this.direction } }
        : undefined,
      season: this.look.season,
      age: this.look.age,
      quality: QUALITY[this.look.quality],
      scenery: this.look.scenery,
      snow: this.look.snow,
      lightDirection: this.direction,
      extras: this.extras,
    });
    if (this.yard) {
      this.scene.remove(this.yard);
      disposeOwned(this.yard);
    }
    this.yard = built.group;
    this.hedge.visible = this.look.scenery !== false;

    this.renderer.shadowMap.needsUpdate = true;
    this.yard.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        this.finishes.apply(m.material);
        if (m.geometry.hasAttribute('thin') && m instanceof THREE.InstancedMesh)
          blades(
            m.material,
            this.gain,
            this.direction,
            this.breeze,
            m.geometry.boundingBox!.max.y,
            this.look.quality !== 'low' && !this.reduced.matches,
          );
      }
      if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) {
        m.receiveShadow = true;
      }
    });
    // Buildings and site furniture share their visible geometry. Plants use
    // static proxies on layer 2 instead of the moving near/far batches.
    this.yard.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
      if (
        !(o instanceof THREE.InstancedMesh) &&
        !(o.parent?.parent instanceof THREE.LOD) &&
        !(o.parent instanceof THREE.LOD)
      )
        o.layers.enable(2);
      o.onBeforeShadow = () => {
        this.shadowTris +=
          ((o.geometry.index?.count ?? o.geometry.attributes.position!.count) / 3) *
          (o instanceof THREE.InstancedMesh ? o.count : 1);
      };
    });
    this.scene.add(this.yard);
    const b = this.lotBox();
    this.sunFrame = { cx: b.cx, cz: b.cz, r: Math.max(b.x1 - b.x0, b.z1 - b.z0) };
    this.placeSun();
    this.stats = {
      ...built.stats,
      buildMs: Math.round(performance.now() - t0),
      treegen: TREEGEN_VERSION,
      season: this.look.season,
      age: this.look.age,
      quality: this.look.quality,
      weeds: this.look.weeds,
      seq,
    };
    this.opts.onBuilt?.();
    const fitKey = JSON.stringify(p.site.lot);
    if (fitKey !== this.lastFit) {
      this.lastFit = fitKey;
      if (this.mode === 'orbit') this.fitOrbit(false);
      else this.enterWalk();
    }
    this.frameTimes = [];
  }

  private lotBox(frame = false) {
    const lot = this.project?.site.lot ?? [
      [0, 0],
      [20, 0],
      [20, 30],
      [0, 30],
    ];
    const rows =
      frame && this.opts.fitRows
        ? this.project?.planting.scatter
            .filter((s) => cultivatedById.has(s.speciesId))
            .flatMap((s) => s.points)
        : null;
    const [x0, z0, x1, z1] = bbox(rows && rows.length > 8 ? rows : lot);
    return {
      x0,
      z0,
      x1,
      z1,
      cx: (x0 + x1) / 2,
      cz: (z0 + z1) / 2,
      size: Math.max(x1 - x0, z1 - z0),
    };
  }

  wholeGarden() {
    if (this.project?.id === 'demo-prairie') this.fitOrbit(true);
  }
  private fitOrbit(keepAngle: boolean) {
    const b = this.lotBox(true);
    const phone = this.canvas.clientWidth < 600;
    this.orbit.target.set(b.cx, 0.5, b.cz);
    if (!keepAngle || this.camera.position.y < 3) {
      // fit the lot's bounding circle inside the narrower field of view
      const radius = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2;
      const vfov = (this.camera.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
      const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * (phone ? 0.74 : 0.85);
      const dir = phone
        ? new THREE.Vector3(-0.2, 0.92, 0.55).normalize()
        : new THREE.Vector3(-0.42, 0.6, 0.85).normalize();
      if (
        this.opts.fitRows &&
        this.project?.planting.matrix.some((m) => m.id.startsWith('nocare.'))
      ) {
        // Fit all four corners, including the nearer edge in perspective.
        const halfX = (b.x1 - b.x0) / 2,
          halfZ = (b.z1 - b.z0) / 2;
        const pitch = phone ? 1.13 : 0.84;
        const near = Math.max(
          halfX / Math.tan(hfov / 2),
          (halfZ * Math.sin(pitch) + 0.5) / Math.tan(vfov / 2),
        );
        const distance = near * 1.05 + halfZ * Math.cos(pitch) + 0.5;
        this.camera.position.set(
          b.cx,
          0.5 + distance * Math.sin(pitch),
          b.cz + distance * Math.cos(pitch),
        );
      } else this.camera.position.set(b.cx + dir.x * dist, dir.y * dist, b.cz + dir.z * dist);
    }
    if (this.project?.id === 'demo-prairie' && keepAngle) {
      const distance = Math.max(39, 28 / this.camera.aspect);
      this.camera.position.set(b.cx + distance * 0.22, distance * 0.8, b.cz + distance * 0.6);
    } else if (this.project?.id === 'demo-prairie' && !keepAngle) {
      this.orbit.target.set(10, 0.6, 7);
      this.camera.position.set(11.5, 4.6, 14.6);
      this.orbit.update();
    }
    this.ground.position.x = b.cx;
    this.ground.position.z = b.cz;
    this.orbit.update();
  }

  private enterWalk() {
    const spread = new Map(this.opts.species.map((x) => [x.id, x.size.spread]));
    const s = spawnPoint(
      this.project,
      (p) => this.free(p),
      (id) => spread.get(id) ?? 0.6,
    );
    this.walkPos.set(s.at[0], s.at[1]);
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.applyWalkCamera();
  }

  /** Is this spot walkable: inside the lot and outside the house (with a margin)? */
  free(p: Vec2): boolean {
    const proj = this.project;
    if (!proj) return true;
    if (!contains(shapeOf(proj.site.lot), p)) return false;
    const h = proj.site.house?.footprint;
    if (h && contains(shapeOf(grow(h, 0.35)), p)) return false;
    return true;
  }

  private applyWalkCamera() {
    this.camera.position.set(this.walkPos.x, EYE, this.walkPos.y);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private stepWalk(dt: number) {
    let f = this.move.y;
    let s = this.move.x;
    if (this.keys.has('w') || this.keys.has('arrowup')) f += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) f -= 1;
    if (this.keys.has('d')) s += 1;
    if (this.keys.has('a')) s -= 1;
    if (this.keys.has('arrowleft')) this.yaw += dt * 1.6;
    if (this.keys.has('arrowright')) this.yaw -= dt * 1.6;
    const l = Math.hypot(f, s);
    if (l > 1) {
      f /= l;
      s /= l;
    }
    if (l > 0.01) {
      const speed = this.keys.has('shift') ? 3.2 : 1.4;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const dx = (fx * f + Math.cos(this.yaw) * s) * speed * dt;
      const dz = (fz * f - Math.sin(this.yaw) * s) * speed * dt;
      const p = this.walkPos;
      // slide along walls: try both axes, then each axis alone
      if (this.free([p.x + dx, p.y + dz])) p.set(p.x + dx, p.y + dz);
      else if (this.free([p.x + dx, p.y])) p.x += dx;
      else if (this.free([p.x, p.y + dz])) p.y += dz;
    }
    this.applyWalkCamera();
  }

  // ---------- input ----------
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (this.mode !== 'walk' || e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase();
    if (
      ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)
    ) {
      this.keys.add(k);
      if (k.startsWith('arrow')) e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onBlur = () => this.keys.clear();
  private onDown = (e: PointerEvent) => {
    this.wake();
    this.drag = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      moved: 0,
      look: this.mode === 'walk',
    };
    if (this.mode === 'walk') this.canvas.setPointerCapture?.(e.pointerId);
  };
  private onMoveP = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.wake();
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.moved += Math.abs(dx) + Math.abs(dy);
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.look) {
      const k = e.pointerType === 'touch' ? 0.006 : 0.004;
      this.yaw -= dx * k;
      this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - dy * k));
    }
  };
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!d || d.id !== e.pointerId || d.moved > 8) return;
    this.opts.onPick(this.pickAt(e.clientX, e.clientY));
  };
  private onCancel = () => (this.drag = null);

  pickAt(clientX: number, clientY: number): PickInfo | null {
    if (!this.yard) return null;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray
      .intersectObject(this.yard, true)
      .map((h) => ({ h, info: pickInfoOf(h) }))
      .filter((x) => x.info);
    const first = hits[0];
    if (!first) return null;
    // thin matrix grass shouldn't steal a tap meant for the plant just behind its blades
    if (first.h.object.name.startsWith('carpet:')) {
      const behind = hits.find(
        (x) =>
          !x.h.object.name.startsWith('carpet:') &&
          x.info!.kind === 'plant' &&
          x.h.distance - first.h.distance < 0.6,
      );
      if (behind) return behind.info;
    }
    return first.info;
  }

  /** Page coordinates of a plan point at height y (for tests and labels). */
  screenOf(p: Vec2, y = 0.3): Vec2 | null {
    const v = new THREE.Vector3(p[0], y, p[1]).project(this.camera);
    if (v.z > 1) return null;
    const r = this.canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  }

  // ---------- loop ----------
  private frame = () => {
    const dt = Math.min(0.1, this.clock.getDelta());
    if (this.keys.size || this.move.lengthSq() || this.mode === 'showcase') this.wake();
    if (
      !document.hidden &&
      !this.reduced.matches &&
      this.look.quality !== 'low' &&
      performance.now() - this.lastInput < 15000
    )
      this.breeze.value += dt;
    if (this.mode === 'showcase') this.alongPath(dt);
    else if (this.mode === 'walk') this.stepWalk(dt);
    else this.orbit.update();
    this.sky.position.copy(this.camera.position);
    if (this.renderer.shadowMap.enabled && this.renderer.shadowMap.needsUpdate) {
      this.refreshes++;
      this.shadowTris = 0;
    }
    if (this.yard) updatePlants(this.yard, this.camera);
    this.renderer.render(this.scene, this.camera);
    const now = performance.now();
    this.frameTimes.push(now);
    while (this.frameTimes.length && now - this.frameTimes[0]! > 2000) this.frameTimes.shift();
  };

  async record(
    height: number,
    signal: AbortSignal,
    progress: (percent: number) => void,
    seconds = 24,
  ) {
    const project = this.project;
    if (!project) throw new Error('No garden');
    const [{ film }, { seasonRoute }] = await Promise.all([import('./film'), import('./route')]);
    signal.throwIfAborted();
    const pose = seasonRoute(project, this.opts.objectTypes);
    const canvas = document.createElement('canvas');
    const shot = new Viewer(
      canvas,
      { ...this.look },
      { ...this.opts, offline: true, onBuilt: undefined },
    );
    try {
      this.renderer.setAnimationLoop(null);
      shot.project = project;
      shot.golden = this.golden;
      shot.renderer.setPixelRatio(1);
      shot.renderer.setSize(1080, height, false);
      shot.camera.aspect = 1080 / height;
      shot.camera.fov = height === 1080 ? 62 : 78;
      shot.camera.updateProjectionMatrix();
      return await film(
        canvas,
        async (season) => {
          shot.look.season = season;
          shot.look.snow = season === 'winter';
          await shot.rebuild();
        },
        (t) => {
          if (shot.renderer.getContext().isContextLost()) throw new Error('Lost WebGL context');
          const { eye, aim } = pose(t);
          shot.camera.position.copy(eye);
          shot.camera.lookAt(aim);
          shot.sky.position.copy(eye);
          shot.breeze.value = t * seconds;
          updatePlants(shot.yard!, shot.camera);
          shot.renderer.render(shot.scene, shot.camera);
        },
        signal,
        progress,
        seconds,
      );
    } finally {
      if (!this.disposed) this.renderer.setAnimationLoop(this.frame);
      shot.dispose();
      shot.renderer.forceContextLoss();
    }
  }
  walkPicture() {
    if (this.mode !== 'walk' || !this.yard || this.disposed) throw new Error('Walk unavailable');
    this.applyWalkCamera();
    this.sky.position.copy(this.camera.position);
    updatePlants(this.yard, this.camera);
    return picture(
      this.renderer,
      this.camera,
      [this.sky, this.hedge, this.hemi, this.sun, this.sun.target, this.ground, this.yard],
      this.haze,
    );
  }

  fps(): number {
    const t = this.frameTimes;
    if (t.length < 2) return 0;
    return ((t.length - 1) * 1000) / (t[t.length - 1]! - t[0]!);
  }

  private resize() {
    const el = this.canvas;
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < 600 ? 62 : 50;
    this.camera.updateProjectionMatrix();
  }

  private applyQuality() {
    const q = QUALITY[this.look.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.configureShadows();
    this.resize();
  }

  private configureShadows() {
    const q = QUALITY[this.look.quality];
    // Low retains site shadows at half resolution. buildYard omits the
    // plant proxies there, leaving just their cheap contact shade.
    this.renderer.shadowMap.enabled = this.sun.castShadow = true;
    if (this.sun.shadow.mapSize.x !== q.shadowMap) {
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.setScalar(q.shadowMap);
    }
  }
  private hook() {
    return {
      ready: () => !!this.yard,
      stats: () => this.stats,
      // Count actual visible row instances across both detail tiers, not shadow copies.
      rowCounts: () => {
        const counts: Record<string, number> = {};
        this.yard?.traverseVisible((o) => {
          const im = o as THREE.InstancedMesh;
          if (!im.isInstancedMesh || !im.name.startsWith('plant:')) return;
          for (const pick of im.userData.picks ?? []) {
            const id = pick.itemId as string;
            if (id.includes('-row-')) counts[id] = (counts[id] ?? 0) + 1;
          }
        });
        return counts;
      },
      /** Colours of the instanced plant materials (tests check the seasonal tint). */
      plantColours: () => {
        const out: string[] = [];
        this.yard?.traverse((o) => {
          const im = o as THREE.InstancedMesh;
          if (!im.isInstancedMesh) return;
          const m = im.material as THREE.MeshStandardMaterial;
          if (m.color) out.push(`${im.name}:${m.color.getHexString()}`);
        });
        return out;
      },
      clip: () => this.record(1080, new AbortController().signal, () => {}, 1),
      fps: () => this.fps(),
      mode: () => this.mode,
      camera: () => ({
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
        yaw: this.yaw,
      }),
      info: () => ({
        wind: this.breeze.value,
        sun: this.direction.toArray(),
        refreshes: this.refreshes,
        shadowTris: this.shadowTris,
        mapSize: this.sun.castShadow ? this.sun.shadow.mapSize.x : 0,
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        heapMB:
          Math.round(
            (((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
              ?.usedJSHeapSize ?? 0) /
              1048576) *
              10,
          ) / 10,
      }),
      /**
       * Render `n` frames back to back, waiting for the GPU after each (1-pixel read), and
       * return the achievable frames per second. Headless browsers throttle
       * requestAnimationFrame, so this is the honest speed measure for tests.
       */
      bench: (n = 30) => {
        const gl = this.renderer.getContext();
        const px = new Uint8Array(4);
        const t0 = performance.now();
        for (let i = 0; i < n; i++) {
          if (this.mode === 'walk') this.stepWalk(1 / 60);
          else this.orbit.update();
          this.renderer.render(this.scene, this.camera);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        }
        const ms = (performance.now() - t0) / n;
        return { msPerFrame: Math.round(ms * 100) / 100, fps: Math.round(10000 / ms) / 10 };
      },
      screenOf: (p: Vec2, y?: number) => this.screenOf(p, y),
      /** The current frame as a PNG data URL (rendered and read in the same task). */
      snapshot: () => {
        this.renderer.render(this.scene, this.camera);
        return this.canvas.toDataURL('image/png');
      },
      pickAt: (x: number, y: number) => this.pickAt(x, y),
      free: (p: Vec2) => this.free(p),
      /** Stand at a plan point facing `yaw` (walk mode). */
      walkTo: (x: number, z: number, yaw = 0, pitch = 0) => {
        this.setMode('walk');
        if (this.free([x, z])) this.walkPos.set(x, z);
        this.yaw = yaw;
        this.pitch = pitch;
        this.applyWalkCamera();
      },
      setOrbit: (azimuth: number, polar: number) => {
        const t = this.orbit.target;
        const r = this.camera.position.distanceTo(t);
        this.camera.position.set(
          t.x + r * Math.sin(polar) * Math.sin(azimuth),
          t.y + r * Math.cos(polar),
          t.z + r * Math.sin(polar) * Math.cos(azimuth),
        );
        this.orbit.update();
      },
    };
  }
}

/** Distance from a point to a polygon's outline. */
export function distToOutline(q: Vec2, poly: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / l2));
    best = Math.min(best, Math.hypot(q[0] - a[0] - vx * t, q[1] - a[1] - vy * t));
  }
  return best;
}

/**
 * Where Walk starts: on open ground (lawn, path or paving; never inside a bed, drift,
 * matrix or a plant's crown) about 3 m off the edge of the biggest bed, at least
 * 1 m from the house and the lot edge, with the house out of the way, facing the bed's
 * middle and looking slightly down. Falls back to the old rules when nothing qualifies.
 */
export function spawnPoint(
  p: Project | null,
  free: (q: Vec2) => boolean,
  spreadOf: (speciesId: string) => number = () => 0.6,
): { at: Vec2; yaw: number; pitch: number } {
  const lot = p?.site.lot ?? [
    [0, 0],
    [20, 0],
    [20, 30],
    [0, 30],
  ];
  const [x0, z0, x1, z1] = bbox(lot);
  const house = p?.site.house?.footprint;
  const houseShape = house ? shapeOf(grow(house, 1)) : null;
  const clear = (q: Vec2) => {
    if (!free(q) || (houseShape && contains(houseShape, q))) return false;
    // 1 m clearance all round: inside the lot and off the house
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r: Vec2 = [q[0] + Math.cos(a), q[1] + Math.sin(a)];
      if (!free(r)) return false;
    }
    return true;
  };
  const pl = p?.planting;
  const beds = (pl?.beds ?? []).map((b) => b.polygon);
  const areas = beds.map((b) => area(shapeOf(b)));
  // everything planted: beds, drifts, matrix fills and rain gardens (grass clumps live here)
  const plantedShapes = [
    ...beds,
    ...(pl?.drifts ?? []).map((d) => d.polygon),
    ...(pl?.matrix ?? []).map((m) => m.polygon),
    ...(pl?.rainGardens ?? []).map((r) => r.polygon),
  ].map((poly) => shapeOf(poly));
  // single plants, shrubs, trees, scatter points and objects: centre + clear radius
  const crowns: [Vec2, number][] = [
    ...(pl?.plants ?? []).map((x) => [x.at, spreadOf(x.speciesId) / 2] as [Vec2, number]),
    ...(pl?.woody ?? []).map(
      (x) => [x.at, (x.crownDiameter ?? spreadOf(x.speciesId)) / 2] as [Vec2, number],
    ),
    ...(pl?.scatter ?? []).flatMap((x) =>
      x.points.map((q) => [q, spreadOf(x.speciesId) / 2] as [Vec2, number]),
    ),
    ...(p?.site.existingTrees ?? [])
      .filter((t) => !t.remove)
      // stand clear of the trunk, not the whole canopy
      .map((t) => [t.at, Math.min(1.2, t.crownDiameter / 4)] as [Vec2, number]),
    ...(p?.objects ?? []).filter((o) => o.at).map((o) => [o.at!, 0.9] as [Vec2, number]),
  ];
  const openGround = (q: Vec2) =>
    !plantedShapes.some((s) => contains(s, q)) &&
    crowns.every(([c, r]) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= r + 0.6);

  // Overhang is fine on a narrow path. Avoid stems rather than excluding
  // the whole canopy, as we do when looking for a spacious lawn start.
  const path =
    p &&
    pathStart(
      p,
      (q) =>
        free(q) &&
        !plantedShapes.some((s) => contains(s, q)) &&
        crowns.every(([c, r]) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= Math.min(0.65, r + 0.15)),
    );
  if (path) return path;

  // The demo's approach between the two borders. Recheck after edits.
  const approach: Vec2 = [8.6, 34];
  if (
    p?.id === 'demo-yard' &&
    p.site.hardscape.some((h) => h.id === 'front-walk' && contains(shapeOf(h.polygon), approach)) &&
    clear(approach) &&
    openGround(approach)
  )
    return { at: approach, yaw: 0.28, pitch: -0.18 };
  if (p && house && p.site.house) {
    const { doors } = p.site.house;
    const street = p.site.roadEdge ?? p.site.hardscape.find((h) => h.kind === 'street')?.polygon;
    const [l, t, r, b] = bbox(street?.length ? street : lot);
    const focus: Vec2 = [(l + r) / 2, street?.length ? (t + b) / 2 : b];
    const front =
      doors.find((d) => /front|entry/i.test(d.id)) ?? (street?.length ? undefined : doors[0]);
    const edge = nearestEdge(house, front?.at ?? focus);
    const { a, dir, normal } = edge;
    const aim = front?.at ?? [a[0] + (dir[0] * edge.len) / 2, a[1] + (dir[1] * edge.len) / 2];
    const walks = p.site.hardscape.filter((h) => h.kind === 'walk').map((h) => shapeOf(h.polygon));
    const lawns = pl!.lawn.map((l) => shapeOf(l.polygon));
    const roads = p.site.hardscape
      .filter((h) => h.kind === 'street')
      .map((h) => shapeOf(h.polygon));
    const project = (q: Vec2) => (q[0] - aim[0]) * normal[0] + (q[1] - aim[1]) * normal[1];
    const reach = Math.min(22, Math.max(...(street?.length ? street : lot).map(project)) - 1.5);
    let best = -Infinity,
      at: Vec2 | undefined;
    for (let d = reach; d >= 2; d -= 0.8) {
      for (let i = -10; i <= 10; i++) {
        const offset = i * 0.65;
        const q: Vec2 = [
          aim[0] + normal[0] * d + dir[0] * offset,
          aim[1] + normal[1] * d + dir[1] * offset,
        ];
        if (!clear(q) || roads.some((s) => contains(s, q)) || !openGround(q)) continue;
        const path = walks.some((s) => contains(s, q));
        const lawn = lawns.some((s) => contains(s, q));
        const forward: Vec2 = [q[0] - normal[0] * 1.6, q[1] - normal[1] * 1.6];
        const score =
          d - Math.abs(offset) * 0.65 + (path ? 5 : lawn ? 3 : 0) + (openGround(forward) ? 4 : 0);
        if (score > best) {
          best = score;
          at = q;
        }
      }
    }
    if (at) return { at, yaw: Math.atan2(at[0] - aim[0], at[1] - aim[1]), pitch: -0.065 };
  }
  let target: Vec2 = [(x0 + x1) / 2, (z0 + z1) / 2];
  let radius = 3;
  let main: Vec2[] | null = null;
  if (beds.length) {
    const i = areas.indexOf(Math.max(...areas));
    main = beds[i]!;
    const [bx0, bz0, bx1, bz1] = bbox(main);
    target = [(bx0 + bx1) / 2, (bz0 + bz1) / 2];
    radius = Math.max(1.5, Math.min(bx1 - bx0, bz1 - bz0) / 2);
  }
  const nearHouse = house ? shapeOf(grow(house, 3)) : null;
  const viewBlocked = (q: Vec2) => {
    if (!house) return false;
    const hs = shapeOf(house);
    for (let t = 0.05; t < 1; t += 0.05)
      if (contains(hs, [q[0] + (target[0] - q[0]) * t, q[1] + (target[1] - q[1]) * t])) return true;
    return false;
  };
  const score = (q: Vec2, a: number, strict: boolean): number | null => {
    if (!clear(q) || viewBlocked(q)) return null;
    if (strict && !openGround(q)) return null;
    let sc = 0;
    if (main) {
      const edge = distToOutline(q, main);
      // about 3 m off the bed edge: close enough to read the planting, far enough that
      // tall grasses at the edge don't fill the lower half of the view
      sc += 10 - Math.abs(edge - 3) * 2;
    } else sc += 10 - Math.abs(Math.hypot(q[0] - target[0], q[1] - target[1]) - 6);
    if (!strict && !plantedShapes.some((s) => contains(s, q))) sc += 3;
    if (nearHouse && contains(nearHouse, q)) sc -= 4; // keep the wall out of the view
    if (house) {
      // and out of the edges of the view: look along +-25 degrees for the house
      const hs = shapeOf(house);
      const yaw0 = Math.atan2(target[0] - q[0], target[1] - q[1]);
      for (const off of [-0.45, 0.45])
        for (let r = 1; r <= 8; r += 1) {
          const a2 = yaw0 + off;
          if (contains(hs, [q[0] + Math.sin(a2) * r, q[1] + Math.cos(a2) * r])) {
            sc -= 3;
            break;
          }
        }
    }
    return sc + Math.cos(a) * 0.5; // slight preference for the street (south) side
  };
  let best = null as { at: Vec2; score: number } | null;
  for (const strict of [true, false]) {
    for (let d = 0.5; d <= 10; d += 0.5)
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const q: Vec2 = [
          target[0] + Math.sin(a) * (radius + d),
          target[1] + Math.cos(a) * (radius + d),
        ];
        const sc = score(q, a, strict);
        if (sc !== null && (!best || sc > best.score)) best = { at: q, score: sc };
      }
    if (best) break;
  }
  const at: Vec2 = best?.at ?? [(x0 + x1) / 2, z1 - 1.5];
  const dx = target[0] - at[0];
  const dz = target[1] - at[1];
  const yaw = best ? Math.atan2(-dx, -dz) : 0;
  return { at, yaw, pitch: -0.1 };
}

/** Dispose geometries/materials created for one build (TreeGen cache entries are shared). */
function disposeOwned(g: THREE.Object3D) {
  const shared = new Set<unknown>();
  for (const c of plantCache.values())
    c.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh) {
        shared.add(mesh.geometry);
        for (const mm of [mesh.material].flat()) shared.add(mm);
      }
    });
  g.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh && !(m as THREE.Line).isLine) return;
    for (const material of [mesh.material].flat()) {
      const map = (material as THREE.MeshLambertMaterial).map;
      if (map?.userData.meadow) map.dispose();
    }
    if (!shared.has(mesh.geometry) && !mesh.geometry.userData?.shared) mesh.geometry.dispose();
    for (const mm of [mesh.material].flat())
      if (!shared.has(mm) && !(mm as THREE.Material).userData?.shared)
        (mm as THREE.Material).dispose();
    if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
  });
}
