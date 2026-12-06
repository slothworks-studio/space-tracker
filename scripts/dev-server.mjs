#!/usr/bin/env node
/**
 * Zero-dependency local development server for Space Tracker.
 * Serves static files with proper ES module MIME types and includes a local
 * /api/horizons CORS proxy so the browser can query NASA JPL Horizons directly when online.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // Local proxy endpoint for NASA JPL Horizons API (matches cloudflare/horizons-proxy-worker.js)
  if (url.pathname === '/api/horizons') {
    const command = url.searchParams.get('command');
    const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    if (!command) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing ?command= parameter (e.g. -170 for JWST)' }));
      return;
    }
    try {
      const nextDate = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
      const params = new URLSearchParams({
        format: 'json',
        COMMAND: `'${command}'`,
        OBJ_DATA: 'NO',
        MAKE_EPHEM: 'YES',
        EPHEM_TYPE: 'ELEMENTS',
        CENTER: "'500@10'",
        START_TIME: `'${date}'`,
        STOP_TIME: `'${nextDate}'`,
        STEP_SIZE: "'1d'",
        OUT_UNITS: "'AU-D'",
      });
      const upstream = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`);
      const body = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(body);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Upstream Horizons request failed: ${err.message}` }));
    }
    return;
  }

  let filePath = path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback to index.html
    filePath = path.join(root, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Space Tracker dev server running at http://${HOST}:${PORT}`);
});
