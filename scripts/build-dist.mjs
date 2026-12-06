#!/usr/bin/env node
/**
 * Copies only public runtime assets into ./dist for Cloudflare Workers Static Assets.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');

const ENTRIES = ['index.html', 'src', 'data', 'vendor', 'schema'];

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const entry of ENTRIES) {
  const srcPath = path.join(root, entry);
  const destPath = path.join(distDir, entry);
  fs.cpSync(srcPath, destPath, { recursive: true });
}

console.log(`Built static assets into ${distDir} (${ENTRIES.join(', ')})`);
