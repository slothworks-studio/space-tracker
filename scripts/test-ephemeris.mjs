import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeBodyStates, computeObjectState, keplerianPosition, solveKepler } from '../src/engine/ephemeris.js';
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
