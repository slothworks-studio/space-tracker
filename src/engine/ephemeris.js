/**
 * Unified Ephemeris & Orbital Mechanics Engine
 * Supports:
 *  - Keplerian heliocentric orbits (planets, asteroids, comets, deep-space probes)
 *  - Planetocentric orbits (LEO/Mars/Moon/Jupiter orbiters & space stations)
 *  - Sun-Earth L1 / L2 halo orbits (JWST, Euclid, Aditya-L1, Spektr-RG)
 *  - Planetary surface coordinates (Mars rovers, lunar landers)
 *  - Piecewise deep-space trajectories with gravity assists & hyperbolic escape (Voyagers, New Horizons, Europa Clipper, JUICE, BepiColombo, Psyche, Lucy)
 */

import { AU_IN_KM, J2000_JD, dateToJd, eclipticAuToScene } from './scale.js';

const DEG2RAD = Math.PI / 180;

/**
 * Solve Kepler's Equation M = E - e * sin(E) via Newton-Raphson iteration.
 */
export function solveKepler(M, e) {
  // Normalize M into [-PI, PI]
  let mNorm = ((M + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  let E = e < 0.8 ? mNorm : Math.sign(mNorm || 1) * Math.PI;
  for (let iter = 0; iter < 14; iter++) {
    const f = E - e * Math.sin(E) - mNorm;
    const fPrime = 1 - e * Math.cos(E);
    const delta = f / fPrime;
    E -= delta;
    if (Math.abs(delta) < 1e-10) break;
  }
  return E;
}

/**
 * Compute 3D orbital position in ecliptic frame from Keplerian elements at a given Julian Date.
 * Units match `elements.a` (AU for heliocentric, km for planetocentric).
 */
export function keplerianPosition(elements, jd, epochJd = J2000_JD) {
  const { a, e, i, om, w, ma, periodDays } = elements;
  const period = periodDays || 365.25636 * Math.pow(Math.abs(a), 1.5);
  const n = (2 * Math.PI) / period; // rad/day
  const M = ma * DEG2RAD + n * (jd - epochJd);
  const E = solveKepler(M, Math.min(e, 0.995));

  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const xOrb = a * (cosE - e);
  const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * sinE;

  const cosO = Math.cos(om * DEG2RAD);
  const sinO = Math.sin(om * DEG2RAD);
  const cosW = Math.cos(w * DEG2RAD);
  const sinW = Math.sin(w * DEG2RAD);
  const cosI = Math.cos(i * DEG2RAD);
  const sinI = Math.sin(i * DEG2RAD);

  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;

  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;

  return {
    x: px * xOrb + qx * yOrb,
    y: py * xOrb + qy * yOrb,
    z: pz * xOrb + qz * yOrb,
  };
}

/**
 * Sample a closed Keplerian ellipse in ecliptic coordinates.
 */
export function sampleKeplerianOrbit(elements, segments = 160) {
  const { a, e, i, om, w } = elements;
  const cosO = Math.cos(om * DEG2RAD);
  const sinO = Math.sin(om * DEG2RAD);
  const cosW = Math.cos(w * DEG2RAD);
  const sinW = Math.sin(w * DEG2RAD);
  const cosI = Math.cos(i * DEG2RAD);
  const sinI = Math.sin(i * DEG2RAD);

  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;
  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;

  const b = a * Math.sqrt(Math.max(0, 1 - Math.min(e, 0.995) ** 2));
  const pts = [];
  for (let s = 0; s <= segments; s++) {
    const E = (s / segments) * 2 * Math.PI;
    const xOrb = a * (Math.cos(E) - e);
    const yOrb = b * Math.sin(E);
    pts.push({
      x: px * xOrb + qx * yOrb,
      y: py * xOrb + qy * yOrb,
      z: pz * xOrb + qz * yOrb,
    });
  }
  return pts;
}

/**
 * Compute heliocentric AU position AND Three.js scene position for every body in data/planets.json.
 */
export function computeBodyStates(planetsData, jd, scaleMode = 'orrery') {
  const epochJd = planetsData.epochJd || J2000_JD;
  const states = new Map();

  // Pass 1: Sun & heliocentric planets
  for (const body of planetsData.bodies) {
    if (body.id === 'sun') {
      states.set('sun', {
        body,
        au: { x: 0, y: 0, z: 0 },
        scene: { x: 0, y: 0, z: 0 },
        visualRadius: body.visualRadius,
      });
    } else if (body.parentBody === 'sun' && body.elements) {
      const au = keplerianPosition(body.elements, jd, epochJd);
      const scene = eclipticAuToScene(au, scaleMode);
      states.set(body.id, {
        body,
        au,
        scene,
        visualRadius: body.visualRadius,
      });
    }
  }

  // Pass 2: Natural moons (e.g. Moon around Earth)
  for (const body of planetsData.bodies) {
    if (body.parentBody && body.parentBody !== 'sun' && body.elements) {
      const parent = states.get(body.parentBody);
      if (!parent) continue;
      const localKm = keplerianPosition(body.elements, jd, epochJd);
      const au = {
        x: parent.au.x + localKm.x / AU_IN_KM,
        y: parent.au.y + localKm.y / AU_IN_KM,
        z: parent.au.z + localKm.z / AU_IN_KM,
      };
      // Visual orbit radius keeps Moon clearly separated from Earth without colliding with Venus/Mars
      const localNorm = Math.hypot(localKm.x, localKm.y, localKm.z) || 1;
      const moonVisualOrbit = scaleMode === 'proportional' ? Math.max(1.2, (localNorm / AU_IN_KM) * 22.0) : 1.78;
      const scene = {
        x: parent.scene.x + (localKm.x / localNorm) * moonVisualOrbit,
        y: parent.scene.y + (localKm.z / localNorm) * moonVisualOrbit,
        z: parent.scene.z - (localKm.y / localNorm) * moonVisualOrbit,
      };
      states.set(body.id, {
        body,
        au,
        scene,
        visualRadius: body.visualRadius,
        localVisualOrbit: moonVisualOrbit,
      });
    }
  }

  return states;
}

/**
 * Helper to resolve a trajectory waypoint into heliocentric ecliptic AU coordinates.
 */
function resolveWaypointAU(wp, planetsData) {
  const wpJd = dateToJd(wp.date);
  if (wp.body) {
    const body = planetsData.bodies.find((b) => b.id === wp.body);
    if (body && body.elements) {
      return keplerianPosition(body.elements, wpJd, planetsData.epochJd || J2000_JD);
    }
  }
  const r = wp.rAU ?? 1.0;
  const lon = (wp.lonDeg ?? 0) * DEG2RAD;
  const lat = (wp.latDeg ?? 0) * DEG2RAD;
  const cosLat = Math.cos(lat);
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * cosLat * Math.sin(lon),
    z: r * Math.sin(lat),
  };
}

/**
 * Smooth spherical-polar interpolation between two heliocentric AU vectors
 * so deep-space cruise arcs curve gracefully around the Sun instead of cutting straight through it!
 */
function interpolateHeliocentricArc(p0, p1, t) {
  const r0 = Math.hypot(p0.x, p0.y, p0.z);
  const r1 = Math.hypot(p1.x, p1.y, p1.z);
  const lon0 = Math.atan2(p0.y, p0.x);
  let lon1 = Math.atan2(p1.y, p1.x);
  const lat0 = Math.asin(Math.max(-1, Math.min(1, p0.z / (r0 || 1))));
  const lat1 = Math.asin(Math.max(-1, Math.min(1, p1.z / (r1 || 1))));

  // Prograde preference for interplanetary arcs: choose shortest forward arc unless close
  let dLon = lon1 - lon0;
  while (dLon < -Math.PI) dLon += 2 * Math.PI;
  while (dLon > Math.PI) dLon -= 2 * Math.PI;
  if (dLon < -0.35 && Math.abs(r1 - r0) < 15) {
    dLon += 2 * Math.PI;
  }

  const r = r0 + (r1 - r0) * t;
  const lon = lon0 + dLon * t;
  const lat = lat0 + (lat1 - lat0) * t;
  const cosLat = Math.cos(lat);
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * cosLat * Math.sin(lon),
    z: r * Math.sin(lat),
  };
}

/**
 * Compute a tracked object's state (AU position, Three.js scene position, visibility, phase, distances)
 * at a given Julian Date.
 */
export function computeObjectState(obj, planetsData, bodyStates, jd, scaleMode = 'orrery') {
  const earthState = bodyStates.get('earth');
  const launchJd = obj.launch?.date ? dateToJd(obj.launch.date) : null;
  const preLaunch = launchJd !== null && jd < launchJd - 0.5;

  const ephem = obj.ephemeris;
  let au = { x: 0, y: 0, z: 0 };
  let scene = { x: 0, y: 0, z: 0 };
  let parentScene = null;

  if (preLaunch && earthState) {
    // Sit neatly at Earth launchpad before launch date
    au = { ...earthState.au };
    scene = {
      x: earthState.scene.x + 0.05,
      y: earthState.scene.y + earthState.visualRadius + 0.15,
      z: earthState.scene.z,
    };
  } else if (ephem.model === 'keplerian') {
    au = keplerianPosition(ephem, jd, ephem.epochJd || J2000_JD);
    scene = eclipticAuToScene(au, scaleMode);
  } else if (ephem.model === 'planetocentric') {
    const parent = bodyStates.get(ephem.parentBody || 'earth');
    if (parent) {
      parentScene = parent.scene;
      // Scale angular speed gently so rapid LEO orbits remain readable while scrubbing
      const localKm = keplerianPosition(ephem, jd, ephem.epochJd || J2000_JD);
      const rKm = Math.hypot(localKm.x, localKm.y, localKm.z) || 1;
      au = {
        x: parent.au.x + localKm.x / AU_IN_KM,
        y: parent.au.y + localKm.y / AU_IN_KM,
        z: parent.au.z + localKm.z / AU_IN_KM,
      };
      const baseVisualR = ephem.visualOrbitRadius || parent.visualRadius * 1.65;
      const eccScale = rKm / (ephem.a || rKm);
      const rVis = baseVisualR * Math.max(0.65, Math.min(1.55, eccScale));
      scene = {
        x: parent.scene.x + (localKm.x / rKm) * rVis,
        y: parent.scene.y + (localKm.z / rKm) * rVis,
        z: parent.scene.z - (localKm.y / rKm) * rVis,
      };
    }
  } else if (ephem.model === 'lagrange') {
    const parent = bodyStates.get(ephem.parentBody || 'earth');
    if (parent) {
      parentScene = parent.scene;
      const rParentAU = Math.hypot(parent.au.x, parent.au.y, parent.au.z) || 1;
      const ux = parent.au.x / rParentAU;
      const uy = parent.au.y / rParentAU;
      const dir = ephem.lagrangePoint === 'L1' ? -1 : 1;
      const lagrangeAU = 0.01003; // ~1.5 million km
      const haloPeriod = ephem.haloPeriodDays || 180;
      const phase = ((jd - J2000_JD) / haloPeriod) * 2 * Math.PI + (ephem.phaseOffsetDeg || 0) * DEG2RAD;
      const haloAU = (ephem.haloRadiusKm || 700000) / AU_IN_KM;
      const tx = -uy;
      const ty = ux;

      au = {
        x: parent.au.x + dir * ux * lagrangeAU + tx * Math.cos(phase) * haloAU,
        y: parent.au.y + dir * uy * lagrangeAU + ty * Math.cos(phase) * haloAU,
        z: parent.au.z + Math.sin(phase) * haloAU * 0.65,
      };

      // Visual offset: clearly separated outside Moon's orbit but inside Venus/Mars
      const rParentScene = Math.hypot(parent.scene.x, parent.scene.z) || 1;
      const sx = parent.scene.x / rParentScene;
      const sz = parent.scene.z / rParentScene;
      const stx = -sz;
      const stz = sx;
      const lagrangeVis = dir === -1 ? 1.85 : 2.18;
      const haloVis = 0.42;
      scene = {
        x: parent.scene.x + dir * sx * lagrangeVis + stx * Math.cos(phase) * haloVis,
        y: parent.scene.y + Math.sin(phase) * haloVis * 0.72,
        z: parent.scene.z + dir * sz * lagrangeVis + stz * Math.cos(phase) * haloVis,
      };
    }
  } else if (ephem.model === 'surface') {
    const parent = bodyStates.get(ephem.parentBody || 'mars');
    if (parent) {
      parentScene = parent.scene;
      const lat = (ephem.latDeg || 0) * DEG2RAD;
      const rotHours = parent.body.rotationPeriodHours || 24;
      const spinAngle = ((jd - J2000_JD) * 24 / rotHours) * 2 * Math.PI;
      const lon = (ephem.lonDeg || 0) * DEG2RAD + spinAngle;
      const rSurf = parent.visualRadius * 1.07;

      const lx = rSurf * Math.cos(lat) * Math.cos(lon);
      const ly = rSurf * Math.sin(lat);
      const lz = -rSurf * Math.cos(lat) * Math.sin(lon);

      au = { ...parent.au };
      scene = {
        x: parent.scene.x + lx,
        y: parent.scene.y + ly,
        z: parent.scene.z + lz,
      };
    }
  } else if (ephem.model === 'trajectory' && Array.isArray(ephem.waypoints) && ephem.waypoints.length >= 2) {
    const wps = ephem.waypoints;
    const firstJd = dateToJd(wps[0].date);
    const lastJd = dateToJd(wps[wps.length - 1].date);

    if (jd <= firstJd) {
      au = resolveWaypointAU(wps[0], planetsData);
    } else if (jd >= lastJd) {
      const lastPos = resolveWaypointAU(wps[wps.length - 1], planetsData);
      if (ephem.escapeRateAUPerYear) {
        const extraYears = (jd - lastJd) / 365.25;
        const rLast = Math.hypot(lastPos.x, lastPos.y, lastPos.z) || 1;
        const scale = (rLast + extraYears * ephem.escapeRateAUPerYear) / rLast;
        au = { x: lastPos.x * scale, y: lastPos.y * scale, z: lastPos.z * scale };
      } else if (wps[wps.length - 1].body) {
        // Stay orbiting target body after arrival
        const target = bodyStates.get(wps[wps.length - 1].body);
        au = target ? { ...target.au } : lastPos;
      } else {
        au = lastPos;
      }
    } else {
      // Find active segment
      let segIdx = 0;
      for (let k = 0; k < wps.length - 1; k++) {
        if (jd >= dateToJd(wps[k].date) && jd <= dateToJd(wps[k + 1].date)) {
          segIdx = k;
          break;
        }
      }
      const jd0 = dateToJd(wps[segIdx].date);
      const jd1 = dateToJd(wps[segIdx + 1].date);
      const t = Math.max(0, Math.min(1, (jd - jd0) / Math.max(1e-6, jd1 - jd0)));
      const p0 = resolveWaypointAU(wps[segIdx], planetsData);
      const p1 = resolveWaypointAU(wps[segIdx + 1], planetsData);
      au = interpolateHeliocentricArc(p0, p1, t);
    }
    scene = eclipticAuToScene(au, scaleMode);

    // If arrived at a target body (last waypoint has body and jd >= lastJd), offset neatly into visual orbit
    const lastWp = wps[wps.length - 1];
    if (!ephem.escapeRateAUPerYear && lastWp.body && jd >= lastJd) {
      const target = bodyStates.get(lastWp.body);
      if (target) {
        const angle = (jd - lastJd) * 0.4;
        const rOrb = target.visualRadius * 1.55;
        scene = {
          x: target.scene.x + Math.cos(angle) * rOrb,
          y: target.scene.y + Math.sin(angle * 0.7) * rOrb * 0.35,
          z: target.scene.z + Math.sin(angle) * rOrb,
        };
      }
    }
  }

  const distSunAU = Math.hypot(au.x, au.y, au.z);
  const distEarthAU = earthState
    ? Math.hypot(au.x - earthState.au.x, au.y - earthState.au.y, au.z - earthState.au.z)
    : distSunAU;

  // Determine active milestone phase at current jd
  let currentPhase = obj.status === 'natural' ? 'Natural Orbit' : preLaunch ? 'Pre-Launch' : 'Active Operations';
  if (!preLaunch && Array.isArray(obj.milestones) && obj.milestones.length > 0) {
    let latest = null;
    for (const m of obj.milestones) {
      if (dateToJd(m.date) <= jd) latest = m;
    }
    if (latest) {
      currentPhase = latest.title;
    }
  }

  return {
    id: obj.id,
    object: obj,
    au,
    scene,
    parentScene,
    preLaunch,
    distSunAU,
    distEarthAU,
    currentPhase,
  };
}

/**
 * Sample an object's 3D orbital path or deep-space trajectory in Three.js scene coordinates
 * for rendering when clicked or when orbits are toggled on.
 */
export function sampleObjectPathScene(obj, planetsData, bodyStates, jd, scaleMode = 'orrery') {
  const ephem = obj.ephemeris;

  if (ephem.model === 'keplerian') {
    const auPts = sampleKeplerianOrbit(ephem, 180);
    return {
      closed: true,
      points: auPts.map((p) => eclipticAuToScene(p, scaleMode)),
      waypointMarkers: [],
    };
  }

  if (ephem.model === 'planetocentric') {
    const parent = bodyStates.get(ephem.parentBody || 'earth');
    if (!parent) return { closed: true, points: [], waypointMarkers: [] };
    const kmPts = sampleKeplerianOrbit(ephem, 128);
    const baseVisualR = ephem.visualOrbitRadius || parent.visualRadius * 1.65;
    const points = kmPts.map((localKm) => {
      const rKm = Math.hypot(localKm.x, localKm.y, localKm.z) || 1;
      const eccScale = rKm / (ephem.a || rKm);
      const rVis = baseVisualR * Math.max(0.65, Math.min(1.55, eccScale));
      return {
        x: parent.scene.x + (localKm.x / rKm) * rVis,
        y: parent.scene.y + (localKm.z / rKm) * rVis,
        z: parent.scene.z - (localKm.y / rKm) * rVis,
      };
    });
    return { closed: true, points, waypointMarkers: [] };
  }

  if (ephem.model === 'lagrange') {
    const parent = bodyStates.get(ephem.parentBody || 'earth');
    if (!parent) return { closed: true, points: [], waypointMarkers: [] };
    const rParentScene = Math.hypot(parent.scene.x, parent.scene.z) || 1;
    const sx = parent.scene.x / rParentScene;
    const sz = parent.scene.z / rParentScene;
    const stx = -sz;
    const stz = sx;
    const dir = ephem.lagrangePoint === 'L1' ? -1 : 1;
    const lagrangeVis = dir === -1 ? 1.85 : 2.18;
    const haloVis = 0.42;
    const points = [];
    for (let s = 0; s <= 96; s++) {
      const phase = (s / 96) * 2 * Math.PI;
      points.push({
        x: parent.scene.x + dir * sx * lagrangeVis + stx * Math.cos(phase) * haloVis,
        y: parent.scene.y + Math.sin(phase) * haloVis * 0.72,
        z: parent.scene.z + dir * sz * lagrangeVis + stz * Math.cos(phase) * haloVis,
      });
    }
    return { closed: true, points, waypointMarkers: [] };
  }

  if (ephem.model === 'surface') {
    const parent = bodyStates.get(ephem.parentBody || 'mars');
    if (!parent || !parent.body.elements) return { closed: true, points: [], waypointMarkers: [] };
    // Show parent body's heliocentric orbit + highlight local latitude ring
    const auPts = sampleKeplerianOrbit(parent.body.elements, 160);
    return {
      closed: true,
      points: auPts.map((p) => eclipticAuToScene(p, scaleMode)),
      waypointMarkers: [],
    };
  }

  if (ephem.model === 'trajectory' && Array.isArray(ephem.waypoints)) {
    const wps = ephem.waypoints;
    const points = [];
    const waypointMarkers = [];

    for (let k = 0; k < wps.length - 1; k++) {
      const p0 = resolveWaypointAU(wps[k], planetsData);
      const p1 = resolveWaypointAU(wps[k + 1], planetsData);
      if (k === 0) {
        waypointMarkers.push({
          label: wps[0].label || wps[0].date,
          date: wps[0].date,
          scene: eclipticAuToScene(p0, scaleMode),
        });
      }
      waypointMarkers.push({
        label: wps[k + 1].label || wps[k + 1].date,
        date: wps[k + 1].date,
        scene: eclipticAuToScene(p1, scaleMode),
      });

      const subSteps = 32;
      for (let s = 0; s < subSteps; s++) {
        const t = s / subSteps;
        const arcAU = interpolateHeliocentricArc(p0, p1, t);
        points.push(eclipticAuToScene(arcAU, scaleMode));
      }
    }
    const lastAU = resolveWaypointAU(wps[wps.length - 1], planetsData);
    points.push(eclipticAuToScene(lastAU, scaleMode));

    // Extend escape vector visually for interstellar probes
    if (ephem.escapeRateAUPerYear) {
      const rLast = Math.hypot(lastAU.x, lastAU.y, lastAU.z) || 1;
      for (let yr = 1; yr <= 8; yr++) {
        const scale = (rLast + yr * ephem.escapeRateAUPerYear) / rLast;
        points.push(
          eclipticAuToScene(
            { x: lastAU.x * scale, y: lastAU.y * scale, z: lastAU.z * scale },
            scaleMode
          )
        );
      }
    }

    return { closed: false, points, waypointMarkers };
  }

  return { closed: false, points: [], waypointMarkers: [] };
}
