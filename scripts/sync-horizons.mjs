#!/usr/bin/env node
/**
 * Live NASA JPL Horizons REST API Sync Script
 * Queries https://ssd.jpl.nasa.gov/api/horizons.api for osculating orbital elements
 * of tracked heliocentric spacecraft, asteroids, and comets that have a `horizonsId`,
 * and updates data/catalog.json in place.
 *
 * Usage:
 *   node scripts/sync-horizons.mjs                 # Sync all eligible heliocentric objects
 *   node scripts/sync-horizons.mjs --id=parker-solar-probe
 *   node scripts/sync-horizons.mjs --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const catalogPath = path.join(root, 'data/catalog.json');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const filterId = args.find((a) => a.startsWith('--id='))?.split('=')[1] || null;

export function parseHorizonsElements(resultText) {
  const soe = resultText.indexOf('$$SOE');
  const eoe = resultText.indexOf('$$EOE');
  if (soe === -1 || eoe === -1) return null;

  const block = resultText.slice(soe + 5, eoe).trim();
  const extract = (key) => {
    const regex = new RegExp(`\\b${key}\\s*=\\s*([+-]?[0-9.]+(?:E[+-]?[0-9]+)?)`, 'i');
    const m = block.match(regex);
    return m ? Number(m[1]) : null;
  };

  const jdMatch = block.match(/(\d{7}\.\d+)\s*=\s*A\.D\./);
  const epochJd = jdMatch ? Number(jdMatch[1]) : null;
  const a = extract('A');
  const e = extract('EC');
  const i = extract('IN');
  const om = extract('OM');
  const w = extract('W');
  const ma = extract('MA');
  const pr = extract('PR'); // period in days (if bound ellipse)

  if (a === null || e === null || i === null || om === null || w === null || ma === null) {
    return null;
  }

  return {
    epochJd,
    a: Number(a.toFixed(6)),
    e: Number(e.toFixed(6)),
    i: Number(i.toFixed(5)),
    om: Number(om.toFixed(5)),
    w: Number(w.toFixed(5)),
    ma: Number(ma.toFixed(5)),
    periodDays: pr ? Number(pr.toFixed(3)) : undefined,
  };
}

async function queryHorizons(horizonsId, dateStr) {
  const nextDate = new Date(Date.parse(dateStr) + 86400000).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    format: 'json',
    COMMAND: `'${horizonsId}'`,
    OBJ_DATA: 'NO',
    MAKE_EPHEM: 'YES',
    EPHEM_TYPE: 'ELEMENTS',
    CENTER: "'500@10'",
    START_TIME: `'${dateStr}'`,
    STOP_TIME: `'${nextDate}'`,
    STEP_SIZE: "'1d'",
    OUT_UNITS: "'AU-D'",
  });
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await res.json();
  if (!payload.result) throw new Error('Empty Horizons result');
  return parseHorizonsElements(payload.result);
}

async function main() {
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  let updated = 0;

  for (const obj of catalog.objects) {
    if (filterId && obj.id !== filterId) continue;
    if (!obj.identifiers?.horizonsId) continue;
    if (obj.ephemeris.model !== 'keplerian') continue;

    process.stdout.write(`Querying JPL Horizons for ${obj.name} (${obj.identifiers.horizonsId})... `);
    try {
      const parsed = await queryHorizons(obj.identifiers.horizonsId, today);
      if (parsed && parsed.e < 0.999) {
        obj.ephemeris = {
          ...obj.ephemeris,
          ...parsed,
          horizonsSyncedAt: new Date().toISOString(),
        };
        updated++;
        console.log(`OK (a=${parsed.a} AU, e=${parsed.e})`);
      } else {
        console.log('SKIPPED (hyperbolic or unparseable)');
      }
    } catch (err) {
      console.log(`FAILED (${err.message})`);
    }
  }

  if (!dryRun && updated > 0) {
    catalog.generatedAt = new Date().toISOString();
    fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
    console.log(`\nUpdated ${updated} object(s) in data/catalog.json.`);
  } else {
    console.log(`\nDry run / no changes written (${updated} parsed).`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
