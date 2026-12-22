import * as T from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  localToUtc,
  solarPosition,
  REGION_DEFAULT_PLACE,
  STUDY_YEAR,
  type SunPos,
} from '../core/sun';

/** Local civil noon or the last six degrees of evening sunlight. */
export function previewSun(month: number, golden: boolean) {
  const { lat, lon } = REGION_DEFAULT_PLACE;
  const at = (minutes: number) =>
    solarPosition(localToUtc(STUDY_YEAR, month, 15, minutes, lon, lat), lat, lon);
  if (!golden) return at(720);
  let lo = 840,
    hi = 1320;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (at(mid).elevation > 6) lo = mid;
    else hi = mid;
  }
  return at(lo);
}
export function bearing(s: SunPos) {
  return new T.Vector3().setFromSphericalCoords(
    1,
    T.MathUtils.degToRad(90 - s.elevation),
    T.MathUtils.degToRad(180 - s.azimuth),
  );
}
export function daylightSky() {
  const sky = new Sky();
  sky.scale.setScalar(400);
  const u = sky.material.uniforms;
  u.cloudCoverage!.value = 0;
  u.turbidity!.value = 4;
  u.rayleigh!.value = 1.6;
  return sky;
}
/** Fixed lot bounds, not the camera frustum. Snap in the two axes of the light plane. */
export function fitLight(
  light: T.DirectionalLight,
  dir: T.Vector3,
  cx: number,
  cz: number,
  r: number,
) {
  const shadow = light.shadow,
    half = Math.max(12, r * 0.8),
    texel = (2 * half) / shadow.mapSize.x;
  const right = new T.Vector3(dir.z, 0, -dir.x).normalize(),
    up = dir.clone().cross(right);
  const target = light.target.position.set(cx, 0, cz);
  for (const axis of [right, up]) {
    const v = target.dot(axis);
    target.addScaledVector(axis, Math.round(v / texel) * texel - v);
  }
  light.position.copy(target).addScaledVector(dir, 2 * half + 35);
  Object.assign(shadow.camera, {
    left: -half,
    right: half,
    top: half,
    bottom: -half,
    near: 0.1,
    far: 4 * half + 70,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias = texel * 0.65;
  shadow.bias = (-texel * 0.22) / shadow.camera.far;
  shadow.radius = 1.65;
}
