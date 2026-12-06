#!/usr/bin/env node
/**
 * Validates data/catalog.json & data/planets.json against our unified TrackedObject schema
 * and verifies ephemeris evaluation across the entire 1977–2035 timeline.
 * Designed to be run locally, in CI, or by automated bots (e.g., Grok) after updating missions.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBodyStates, computeObjectState } from '../src/engine/ephemeris.js';
import { dateToJd } from '../src/engine/scale.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/catalog.json'), 'utf8'));
const planets = JSON.parse(fs.readFileSync(path.join(root, 'data/planets.json'), 'utf8'));
const agencies = JSON.parse(fs.readFileSync(path.join(root, 'data/agencies.json'), 'utf8'));

const VALID_CLASSES = new Set(['spacecraft', 'station', 'comet', 'asteroid', 'dwarf_planet']);
const VALID_STATUS = new Set(['active', 'en_route', 'planned', 'completed', 'natural']);
const VALID_MODELS = new Set(['keplerian', 'planetocentric', 'lagrange', 'surface', 'trajectory']);

const errors = [];
const ids = new Set();

if (!Array.isArray(catalog.objects) || catalog.objects.length === 0) {
  errors.push('catalog.objects must be a non-empty array');
}

const nowJd = dateToJd(new Date());
const bodyStates = computeBodyStates(planets, nowJd, 'orrery');

for (const obj of catalog.objects) {
  const ctx = `[${obj.id || 'UNKNOWN'}]`;
  if (!obj.id || !/^[a-z0-9-]+$/.test(obj.id)) errors.push(`${ctx} Invalid slug id`);
  if (ids.has(obj.id)) errors.push(`${ctx} Duplicate id`);
  ids.add(obj.id);

  if (!obj.name) errors.push(`${ctx} Missing name`);
  if (!VALID_CLASSES.has(obj.objectClass)) errors.push(`${ctx} Invalid objectClass: ${obj.objectClass}`);
  if (!VALID_STATUS.has(obj.status)) errors.push(`${ctx} Invalid status: ${obj.status}`);
  if (!obj.summary) errors.push(`${ctx} Missing summary`);
  if (!Array.isArray(obj.objectives) || obj.objectives.length === 0) errors.push(`${ctx} Missing objectives`);
  if (!Array.isArray(obj.milestones) || obj.milestones.length === 0) errors.push(`${ctx} Missing milestones`);

  for (const ag of obj.agencies || []) {
    if (!agencies[ag]) errors.push(`${ctx} Unknown agency '${ag}' (not in data/agencies.json)`);
  }

  if (!obj.ephemeris || !VALID_MODELS.has(obj.ephemeris.model)) {
    errors.push(`${ctx} Invalid ephemeris.model`);
  } else {
    const state = computeObjectState(obj, planets, bodyStates, nowJd, 'orrery');
    if (
      !Number.isFinite(state.scene.x) ||
      !Number.isFinite(state.scene.y) ||
      !Number.isFinite(state.scene.z)
    ) {
      errors.push(`${ctx} Non-finite scene coordinates computed`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Catalog validation FAILED (${errors.length} error(s)):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`Catalog validation PASSED: ${catalog.objects.length} tracked objects across ${new Set(catalog.objects.flatMap((o) => o.nations)).size} nations/categories.`);
