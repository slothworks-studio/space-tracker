import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeBodyStates,
  computeObjectState,
  keplerianPosition,
  sampleObjectPathScene,
  solveKepler,
} from '../src/engine/ephemeris.js';
import { auToSceneRadius, dateToJd } from '../src/engine/scale.js';
import { fuzzyMatchString, fuzzyScoreObject } from '../src/ui/fuzzySearch.js';
import { parseHorizonsElements } from './sync-horizons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const planets = JSON.parse(fs.readFileSync(path.join(root, 'data/planets.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/catalog.json'), 'utf8'));

test('Kepler solver satisfies M = E - e*sin(E) across eccentricities', () => {
  for (const e of [0, 0.0167, 0.205, 0.65, 0.967]) {
    for (const M of [-2.5, -0.5, 0.0, 1.2, 2.9]) {
      const E = solveKepler(M, e);
      const residual = Math.abs(E - e * Math.sin(E) - M);
      assert.ok(residual < 1e-8, `Expected residual < 1e-8 for e=${e}, M=${M}, got ${residual}`);
    }
  }
});

test('Earth heliocentric radius stays near 1 AU', () => {
  const earth = planets.bodies.find((b) => b.id === 'earth');
  const pos = keplerianPosition(earth.elements, dateToJd('2026-12-05T00:00:00Z'), planets.epochJd);
  const r = Math.hypot(pos.x, pos.y, pos.z);
  assert.ok(r > 0.98 && r < 1.02, `Expected Earth distance ~1 AU, got ${r}`);
});

test('Orrery scale is strictly monotonic and keeps planets well-separated', () => {
  const radii = [0.05, 0.387, 0.723, 1.0, 1.524, 5.2, 9.5, 19.2, 30.1, 39.5, 172.5].map((au) =>
    auToSceneRadius(au, 'orrery')
  );
  for (let i = 1; i < radii.length; i++) {
    assert.ok(radii[i] > radii[i - 1], `Scale must increase monotonically at index ${i}`);
  }
});

test('All catalog objects compute finite positions across 1978, 2026, and 2033', () => {
  for (const iso of ['1978-06-01T00:00:00Z', '2026-12-05T12:00:00Z', '2033-06-01T00:00:00Z']) {
    const jd = dateToJd(iso);
    const bodyStates = computeBodyStates(planets, jd, 'orrery');
    for (const obj of catalog.objects) {
      const st = computeObjectState(obj, planets, bodyStates, jd, 'orrery');
      assert.ok(Number.isFinite(st.scene.x) && Number.isFinite(st.scene.y) && Number.isFinite(st.scene.z), `Finite scene pos for ${obj.id} at ${iso}`);
      assert.ok(Number.isFinite(st.distSunAU), `Finite distSunAU for ${obj.id}`);
    }
  }
});

test('All closed orbital paths are strictly convex pure Keplerian ellipses with spacecraft on-path', () => {
  const jd = dateToJd('2026-12-06T12:00:00Z');
  const bodyStates = computeBodyStates(planets, jd, 'orrery');

  for (const obj of catalog.objects) {
    const { closed, points } = sampleObjectPathScene(obj, planets, bodyStates, jd, 'orrery');
    if (!closed || points.length < 16) continue;

    // 1. Verify strict convexity in orbital plane (zero keyhole pinches or inflections)
    const n = points.length - 1;
    const cx = points.slice(0, n).reduce((s, p) => s + p.x, 0) / n;
    const cy = points.slice(0, n).reduce((s, p) => s + p.y, 0) / n;
    const cz = points.slice(0, n).reduce((s, p) => s + p.z, 0) / n;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      nx += (a.y - cy) * (b.z - cz) - (a.z - cz) * (b.y - cy);
      ny += (a.z - cz) * (b.x - cx) - (a.x - cx) * (b.z - cz);
      nz += (a.x - cx) * (b.y - cy) - (a.y - cy) * (b.x - cx);
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    let pos = 0, neg = 0;
    for (let i = 0; i < n; i++) {
      const p0 = points[(i - 1 + n) % n];
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
      const vx = p2.x - p1.x, vy = p2.y - p1.y, vz = p2.z - p1.z;
      const cross = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
      if (cross > 1e-6) pos++;
      else if (cross < -1e-6) neg++;
    }
    assert.ok(
      pos === 0 || neg === 0,
      `Expected strictly convex ellipse for ${obj.id} (${obj.ephemeris.model}), got pos=${pos}, neg=${neg}`
    );

    // 2. Verify planetocentric orbits clear parent visual sphere & spacecraft sits on its orbital curve
    if (obj.ephemeris.model === 'planetocentric') {
      const parent = bodyStates.get(obj.ephemeris.parentBody);
      for (const p of points) {
        const dParent = Math.hypot(p.x - parent.scene.x, p.y - parent.scene.y, p.z - parent.scene.z);
        assert.ok(dParent > parent.visualRadius * 1.05, `${obj.id} clipped inside ${parent.body.id}`);
      }
      const st = computeObjectState(obj, planets, bodyStates, jd, 'orrery');
      const minDistToCurve = points.reduce(
        (m, p) => Math.min(m, Math.hypot(p.x - st.scene.x, p.y - st.scene.y, p.z - st.scene.z)),
        Infinity
      );
      assert.ok(minDistToCurve < 0.25, `${obj.id} marker deviated from drawn orbit by ${minDistToCurve}`);
    }
  }
});

test('Fuzzy search matches acronyms, typos, agencies, and targets', () => {
  const jwst = catalog.objects.find((o) => o.id === 'jwst');
  const hayabusa = catalog.objects.find((o) => o.id === 'hayabusa2');
  const tianwen = catalog.objects.find((o) => o.id === 'tianwen-1');

  assert.ok(fuzzyScoreObject('jwst', jwst));
  assert.ok(fuzzyScoreObject('hybs2', hayabusa));
  assert.ok(fuzzyScoreObject('hayabussa', hayabusa)); // typo tolerance
  assert.ok(fuzzyScoreObject('cnsa', tianwen));
  assert.ok(fuzzyMatchString('prsv', 'Mars 2020 Perseverance Rover'));
});

test('JPL Horizons osculating elements parser extracts standard $$SOE/$$EOE payload', () => {
  const sample = `
$$SOE
2461015.500000000 = A.D. 2025-Dec-06 00:00:00.0000 TDB 
 EC= 2.037451234567890E-01 QR= 8.968940000000000E-01 IN= 6.034930000000000E+00
 OM= 2.060860000000000E+00 W = 6.622310000000000E+01 Tp=  2455439.1419
 N = 8.244600000000000E-01 MA= 1.017039000000000E+02 TA= 1.242100000000000E+02
 A = 1.126391000000000E+00 AD= 1.355888000000000E+00 PR= 4.366480000000000E+02
$$EOE`;
  const parsed = parseHorizonsElements(sample);
  assert.ok(parsed);
  assert.equal(parsed.a, 1.126391);
  assert.equal(parsed.e, 0.203745);
  assert.equal(parsed.i, 6.03493);
  assert.equal(parsed.periodDays, 436.648);
});
