/**
 * Coordinate & scale transformations between real heliocentric ecliptic AU
 * and Three.js scene space (+Y = Ecliptic North, right-handed counterclockwise prograde).
 */

export const AU_IN_KM = 149597870.7;
export const LIGHT_SPEED_KM_S = 299792.458;
export const J2000_JD = 2451545.0;

/**
 * Convert JS Date or ISO string to Julian Date.
 */
export function dateToJd(dateInput) {
  const ms = dateInput instanceof Date ? dateInput.getTime() : Date.parse(dateInput);
  return ms / 86400000 + 2440587.5;
}

/**
 * Convert Julian Date to JS Date.
 */
export function jdToDate(jd) {
  return new Date((jd - 2440587.5) * 86400000);
}

/**
 * Map heliocentric distance in AU to visual Three.js scene radius.
 * - 'orrery' mode uses a smooth monotonic power curve so inner planets, outer giants,
 *   and interstellar probes (170+ AU) are all comfortably navigable without collisions.
 * - 'proportional' mode uses linear AU scaling (1 AU = 22 units) to show true solar system scale.
 */
export function auToSceneRadius(rAU, scaleMode = 'orrery') {
  if (rAU <= 0) return 0;
  if (scaleMode === 'proportional') {
    return rAU * 22.0;
  }
  return 3.4 + 19.5 * Math.pow(rAU, 0.46);
}

/**
 * Convert heliocentric ecliptic AU vector {x, y, z} (+Z ecliptic north)
 * into Three.js scene coordinates {x, y, z} (+Y ecliptic north, prograde CCW from +Y).
 */
export function eclipticAuToScene(vecAU, scaleMode = 'orrery') {
  const r = Math.hypot(vecAU.x, vecAU.y, vecAU.z);
  if (r < 1e-9) return { x: 0, y: 0, z: 0 };
  const rScene = auToSceneRadius(r, scaleMode);
  const factor = rScene / r;
  return {
    x: vecAU.x * factor,
    y: vecAU.z * factor,
    z: -vecAU.y * factor,
  };
}

/**
 * Format astronomical distance cleanly for telemetry overlays.
 */
export function formatDistanceAU(au) {
  if (!Number.isFinite(au)) return '—';
  if (au < 0.02) {
    const km = au * AU_IN_KM;
    if (km < 10000) return `${Math.round(km).toLocaleString()} km`;
    return `${(km / 1e6).toFixed(2)}M km`;
  }
  if (au < 10) return `${au.toFixed(3)} AU`;
  return `${au.toFixed(2)} AU`;
}

/**
 * Format one-way light time from Earth in human-readable form.
 */
export function formatLightTime(au) {
  if (!Number.isFinite(au)) return '—';
  const sec = (au * AU_IN_KM) / LIGHT_SPEED_KM_S;
  if (sec < 60) return `${sec.toFixed(1)}s light-time`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}m ${s}s light-time`;
  }
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h}h ${m}m light-time`;
}
