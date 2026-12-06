/**
 * Data Model, Extensibility & NASA JPL Horizons API Inspector Modal.
 * Lets the user (or an automated maintenance bot) inspect the unified TrackedObject schema,
 * test live JPL Horizons ephemeris queries via /api/horizons, and export catalog JSON.
 */

import { escapeHtml } from './fuzzySearch.js';

export class DataSyncModal {
  constructor(rootEl, { catalogData }) {
    this.rootEl = rootEl;
    this.catalogData = catalogData;
  }

  open() {
    const horizonsTargets = this.catalogData.objects.filter((o) => o.identifiers?.horizonsId);
    const byClass = {};
    for (const o of this.catalogData.objects) {
      byClass[o.objectClass] = (byClass[o.objectClass] || 0) + 1;
    }

    this.rootEl.classList.add('is-open');
    this.rootEl.innerHTML = `
      <div class="modal-backdrop" id="dm-backdrop"></div>
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Data Model & Horizons API">
        <div class="modal-head">
          <div>
            <div class="panel-eyebrow">UNIFIED DATA ARCHITECTURE</div>
            <h2>Catalog Schema &amp; Live Ephemeris Pipeline</h2>
          </div>
          <button type="button" class="icon-btn" id="dm-close">✕</button>
        </div>

        <div class="modal-body">
          <div class="stat-strip">
            <div class="stat-box"><span class="mono">${this.catalogData.objects.length}</span><label>Tracked Objects</label></div>
            <div class="stat-box"><span class="mono">${horizonsTargets.length}</span><label>JPL Horizons Linked</label></div>
            <div class="stat-box"><span class="mono">${byClass.comet || 0} / ${byClass.asteroid || 0}</span><label>Comets / Asteroids</label></div>
            <div class="stat-box"><span class="mono">v${escapeHtml(this.catalogData.schemaVersion)}</span><label>Schema Version</label></div>
          </div>

          <p class="modal-desc">
            Every mission, station, comet, asteroid, and dwarf planet shares one normalized JSON Schema
            (<code>schema/tracked-object.schema.json</code>) supporting five ephemeris models:
            <code>keplerian</code>, <code>planetocentric</code>, <code>lagrange</code>, <code>surface</code>, and <code>trajectory</code>.
          </p>

          <div class="modal-section">
            <div class="section-label">Live NASA JPL Horizons API Tester (via /api/horizons)</div>
            <div class="horizons-row">
              <select id="dm-target">
                ${horizonsTargets
                  .map(
                    (o) =>
                      `<option value="${escapeHtml(o.identifiers.horizonsId)}">${escapeHtml(o.name)} (${escapeHtml(o.identifiers.horizonsId)})</option>`
                  )
                  .join('')}
              </select>
              <button type="button" class="btn btn--primary" id="dm-query">Query Horizons</button>
            </div>
            <pre class="code-box mono" id="dm-output">// Select a Horizons-linked object and click "Query Horizons"
// CLI batch refresh: npm run sync:horizons
// Schema validator:  npm run validate</pre>
          </div>

          <div class="modal-section">
            <div class="section-label">Automated Bot &amp; Cloudflare Maintenance Workflow</div>
            <pre class="code-box mono">1. Update or append records in data/catalog.json (spacecraft, comets, asteroids)
2. Run: node scripts/sync-horizons.mjs   # refreshes osculating orbital elements from NASA JPL
3. Run: node scripts/validate-catalog.mjs # verifies schema + finite 3D orbital coordinates
4. Deploy static folder to Cloudflare Pages (slothworks.studio) + cloudflare/horizons-proxy-worker.js</pre>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn btn--ghost" id="dm-download">Download catalog.json</button>
            <button type="button" class="btn btn--primary" id="dm-done">Close</button>
          </div>
        </div>
      </div>
    `;

    const close = () => this.close();
    this.rootEl.querySelector('#dm-backdrop').addEventListener('click', close);
    this.rootEl.querySelector('#dm-close').addEventListener('click', close);
    this.rootEl.querySelector('#dm-done').addEventListener('click', close);

    this.rootEl.querySelector('#dm-download').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(this.catalogData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'space-tracker-catalog.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    this.rootEl.querySelector('#dm-query').addEventListener('click', async () => {
      const cmd = this.rootEl.querySelector('#dm-target').value;
      const out = this.rootEl.querySelector('#dm-output');
      const today = new Date().toISOString().slice(0, 10);
      out.textContent = `Fetching /api/horizons?command=${cmd}&date=${today} ...`;
      try {
        const res = await fetch(`/api/horizons?command=${encodeURIComponent(cmd)}&date=${today}`);
        const data = await res.json();
        if (!res.ok) {
          out.textContent = `Proxy response (${res.status}): ${data.error || 'Offline / unreachable'}\n\nDirect Horizons URL:\nhttps://ssd.jpl.nasa.gov/api/horizons.api?format=json&COMMAND='${cmd}'&EPHEM_TYPE='ELEMENTS'&CENTER='500@10'&START_TIME='${today}'`;
          return;
        }
        const snippet = (data.result || JSON.stringify(data, null, 2)).slice(0, 1100);
        out.textContent = snippet;
      } catch (err) {
        out.textContent = `Offline or static host without /api/horizons proxy (${err.message}).\nRun locally via "node scripts/dev-server.mjs" or attach cloudflare/horizons-proxy-worker.js.`;
      }
    });
  }

  close() {
    this.rootEl.classList.remove('is-open');
    this.rootEl.innerHTML = '';
  }
}
