/**
 * Dedicated Mission Dossier Template Page (#/mission/<slug>)
 * A single unified template rendering rich mission details, interactive launch-to-disposition
 * lifecycle timeline, hardware/instruments, orbital parameters, external identifiers,
 * and raw schema inspection for any tracked object (spacecraft, station, comet, asteroid, dwarf planet).
 */

import { escapeHtml } from '../ui/fuzzySearch.js';
import { dateToJd, formatDistanceAU, formatLightTime } from '../engine/scale.js';

const PHASE_COLORS = {
  launch: '#38bdf8',
  deployment: '#818cf8',
  flyby: '#f59e0b',
  cruise: '#60a5fa',
  orbit: '#34d399',
  landing: '#fb923c',
  sample: '#f472b6',
  science: '#22d3ee',
  extended: '#a78bfa',
  disposition: '#94a3b8',
  discovery: '#a3e635',
  perihelion: '#fbbf24',
  approach: '#f87171',
};

export class MissionDossierPage {
  constructor(rootEl, { catalogData, agenciesData, onBackToMap, onInspectIn3D, onOpenMission }) {
    this.rootEl = rootEl;
    this.catalogData = catalogData;
    this.agenciesData = agenciesData;
    this.onBackToMap = onBackToMap;
    this.onInspectIn3D = onInspectIn3D;
    this.onOpenMission = onOpenMission;
  }

  hide() {
    this.rootEl.classList.remove('is-open');
    this.rootEl.innerHTML = '';
  }

  show(obj, objState, currentJd) {
    const idx = this.catalogData.objects.findIndex((o) => o.id === obj.id);
    const prevObj = this.catalogData.objects[(idx - 1 + this.catalogData.objects.length) % this.catalogData.objects.length];
    const nextObj = this.catalogData.objects[(idx + 1) % this.catalogData.objects.length];

    const accent = obj.accentColor || this.agenciesData[obj.agencies?.[0]]?.color || '#38bdf8';
    const launchStr = obj.launch?.date
      ? new Date(obj.launch.date).toLocaleString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'UTC',
        }) + ' UTC'
      : 'Natural Solar System Object';

    let elapsedStr = '—';
    let lifePct = 0;
    let isExtended = false;
    if (obj.launch?.date) {
      const years = (currentJd - dateToJd(obj.launch.date)) / 365.25;
      elapsedStr = years >= 0 ? `${years.toFixed(1)} years` : `T-${Math.abs(years).toFixed(1)} yr`;
      if (obj.lifetime?.expectedYears) {
        lifePct = Math.max(0, Math.min(100, (years / obj.lifetime.expectedYears) * 100));
        isExtended = years > obj.lifetime.expectedYears;
      }
    }

    const ephemRows = this._formatEphemerisRows(obj.ephemeris);
    const idEntries = Object.entries(obj.identifiers || {}).filter(([, v]) => v);

    this.rootEl.classList.add('is-open');
    this.rootEl.innerHTML = `
      <div class="dossier-shell" style="--dossier-accent:${accent}">
        <nav class="dossier-nav">
          <button type="button" class="btn btn--ghost" id="dos-back">← Back to 3D Solar System</button>
          <div class="dossier-nav__actions">
            <button type="button" class="btn btn--primary" id="dos-locate">Locate in 3D Map</button>
            <button type="button" class="btn btn--ghost" id="dos-topdown">Top-Down View</button>
            <div class="dossier-pager">
              <button type="button" class="icon-btn" id="dos-prev" title="Previous: ${escapeHtml(prevObj.name)}">‹</button>
              <button type="button" class="icon-btn" id="dos-next" title="Next: ${escapeHtml(nextObj.name)}">›</button>
            </div>
          </div>
        </nav>

        <header class="dossier-hero">
          <div class="dossier-hero__meta">
            <span class="badge badge--status badge--${obj.status}">${escapeHtml(obj.status.replace('_', ' '))}</span>
            <span class="badge">${escapeHtml(obj.objectClass.replace('_', ' '))} · ${escapeHtml(obj.category.replace('_', ' '))}</span>
            ${obj.agencies
              .map((ag) => {
                const info = this.agenciesData[ag];
                return `<span class="badge badge--agency" title="${escapeHtml(info?.fullName || ag)}">${escapeHtml(ag)}</span>`;
              })
              .join('')}
          </div>
          <h1 class="dossier-title">${escapeHtml(obj.name)}</h1>
          <p class="dossier-destination">
            Destination: <strong>${escapeHtml(obj.targetBody)}</strong>
            <span class="meta-sep">•</span>
            Nation(s): <strong>${escapeHtml(obj.nations.join(', '))}</strong>
          </p>
          <p class="dossier-summary">${escapeHtml(obj.summary)}</p>

          <div class="dossier-telemetry-strip">
            <div class="d-stat">
              <span class="d-stat__label">Heliocentric Distance</span>
              <span class="d-stat__value mono">${objState ? formatDistanceAU(objState.distSunAU) : '—'}</span>
            </div>
            <div class="d-stat">
              <span class="d-stat__label">Earth Distance</span>
              <span class="d-stat__value mono">${objState ? formatDistanceAU(objState.distEarthAU) : '—'}</span>
            </div>
            <div class="d-stat">
              <span class="d-stat__label">One-Way Light Time</span>
              <span class="d-stat__value mono">${objState ? formatLightTime(objState.distEarthAU) : '—'}</span>
            </div>
            <div class="d-stat">
              <span class="d-stat__label">Mission Elapsed / Nominal</span>
              <span class="d-stat__value mono">${escapeHtml(elapsedStr)}${obj.lifetime?.expectedYears ? ` / ${obj.lifetime.expectedYears} yr` : ''}</span>
            </div>
          </div>
        </header>

        <section class="dossier-card dossier-timeline-card">
          <div class="card-head-row">
            <div>
              <div class="panel-eyebrow">LAUNCH TO DISPOSITION</div>
              <h2>Mission Lifecycle Timeline</h2>
            </div>
            <span class="small-note">Select any milestone to jump the 3D solar system map to that date</span>
          </div>

          <div class="lifecycle-track">
            ${obj.milestones
              .map((m, i) => {
                const reached = dateToJd(m.date) <= currentJd;
                const pColor = PHASE_COLORS[m.phase] || accent;
                return `
                  <article class="lifecycle-node ${reached ? 'is-reached' : ''}" style="--phase-color:${pColor}">
                    <div class="lifecycle-node__rail">
                      <span class="lifecycle-node__dot"></span>
                      ${i < obj.milestones.length - 1 ? '<span class="lifecycle-node__line"></span>' : ''}
                    </div>
                    <div class="lifecycle-node__content">
                      <div class="lifecycle-node__head">
                        <span class="phase-pill">${escapeHtml(m.phase)}</span>
                        <span class="mono lifecycle-node__date">${escapeHtml(m.date)}</span>
                      </div>
                      <h3>${escapeHtml(m.title)}</h3>
                      <p>${escapeHtml(m.description || '')}</p>
                      <button type="button" class="link-btn" data-jump-date="${m.date}">View in 3D at ${escapeHtml(m.date)} →</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </section>

        <div class="dossier-grid">
          <div class="dossier-col">
            <section class="dossier-card">
              <div class="panel-eyebrow">MISSION SCIENCE</div>
              <h2>Purpose &amp; Primary Objectives</h2>
              <ul class="dossier-goals">
                ${obj.objectives.map((g) => `<li>${escapeHtml(g)}</li>`).join('')}
              </ul>
            </section>

            <section class="dossier-card">
              <div class="panel-eyebrow">SPACECRAFT &amp; PAYLOAD</div>
              <h2>Hardware &amp; Instruments</h2>
              <div class="kv-list">
                ${
                  obj.hardware?.massKg
                    ? `<div class="kv-row"><span>Launch Mass</span><span class="mono">${obj.hardware.massKg.toLocaleString()} kg</span></div>`
                    : ''
                }
                ${
                  obj.hardware?.diameterKm
                    ? `<div class="kv-row"><span>Mean Diameter</span><span class="mono">${obj.hardware.diameterKm} km</span></div>`
                    : ''
                }
                <div class="kv-row"><span>Power System</span><span>${escapeHtml(obj.hardware?.powerSource || '—')}</span></div>
              </div>
              ${
                obj.hardware?.instruments?.length
                  ? `
                <div class="chip-wrap">
                  ${obj.hardware.instruments.map((ins) => `<span class="inst-chip">${escapeHtml(ins)}</span>`).join('')}
                </div>`
                  : ''
              }
            </section>

            <section class="dossier-card">
              <div class="panel-eyebrow">ENDURANCE &amp; END-OF-LIFE</div>
              <h2>Expected Lifetime &amp; Disposition</h2>
              ${
                obj.lifetime?.expectedYears
                  ? `
                <div class="life-bar life-bar--lg">
                  <div class="life-bar__fill ${isExtended ? 'is-extended' : ''}" style="width:${lifePct}%"></div>
                </div>
                <div class="life-caption mono">
                  <span>Nominal: ${obj.lifetime.expectedYears} yrs</span>
                  <span>Nominal End: ${escapeHtml(obj.lifetime.nominalEndDate || '—')}</span>
                </div>`
                  : ''
              }
              <p class="dossier-note">${escapeHtml(obj.lifetime?.extendedNote || '')}</p>
              <div class="disposition-box">
                <span class="section-label">Disposition</span>
                <p>${escapeHtml(obj.lifetime?.disposition || '—')}</p>
              </div>
            </section>
          </div>

          <div class="dossier-col">
            ${
              obj.launch
                ? `
              <section class="dossier-card">
                <div class="panel-eyebrow">LAUNCH TELEMETRY</div>
                <h2>Launch Details</h2>
                <div class="kv-list">
                  <div class="kv-row"><span>Launch Date</span><span class="mono">${escapeHtml(launchStr)}</span></div>
                  <div class="kv-row"><span>Launch Provider</span><span>${escapeHtml(obj.launch.provider || '—')}</span></div>
                  <div class="kv-row"><span>Launch Vehicle</span><span>${escapeHtml(obj.launch.vehicle || '—')}</span></div>
                  <div class="kv-row"><span>Launch Site</span><span>${escapeHtml(obj.launch.site || '—')}</span></div>
                </div>
              </section>`
                : ''
            }

            <section class="dossier-card">
              <div class="panel-eyebrow">ORBITAL DYNAMICS</div>
              <h2>Ephemeris Model (${escapeHtml(obj.ephemeris.model)})</h2>
              <div class="kv-list">
                ${ephemRows.map(([k, v]) => `<div class="kv-row"><span>${escapeHtml(k)}</span><span class="mono">${escapeHtml(v)}</span></div>`).join('')}
              </div>
            </section>

            <section class="dossier-card">
              <div class="panel-eyebrow">CATALOG IDENTIFIERS &amp; SOURCES</div>
              <h2>External Data References</h2>
              ${
                idEntries.length > 0
                  ? `<div class="kv-list">
                      ${idEntries.map(([k, v]) => `<div class="kv-row"><span>${escapeHtml(k)}</span><span class="mono">${escapeHtml(v)}</span></div>`).join('')}
                    </div>`
                  : '<p class="muted-note">No external tracking codes assigned yet.</p>'
              }
              <div class="source-links">
                ${(obj.sources || [])
                  .map(
                    (s) =>
                      `<a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label)} ↗</a>`
                  )
                  .join('')}
              </div>

              <details class="schema-details">
                <summary>Inspect Normalized JSON Schema Record</summary>
                <pre class="code-box mono">${escapeHtml(JSON.stringify(obj, null, 2))}</pre>
              </details>
            </section>
          </div>
        </div>
      </div>
    `;

    this.rootEl.scrollTop = 0;

    this.rootEl.querySelector('#dos-back').addEventListener('click', () => this.onBackToMap());
    this.rootEl.querySelector('#dos-locate').addEventListener('click', () => this.onInspectIn3D(obj.id, null, false));
    this.rootEl.querySelector('#dos-topdown').addEventListener('click', () => this.onInspectIn3D(obj.id, null, true));
    this.rootEl.querySelector('#dos-prev').addEventListener('click', () => this.onOpenMission(prevObj.id));
    this.rootEl.querySelector('#dos-next').addEventListener('click', () => this.onOpenMission(nextObj.id));
    this.rootEl.querySelectorAll('[data-jump-date]').forEach((btn) => {
      btn.addEventListener('click', () => this.onInspectIn3D(obj.id, btn.dataset.jumpDate, false));
    });
  }

  _formatEphemerisRows(ep) {
    const rows = [['Model', ep.model], ['Reference Body', ep.parentBody || 'sun']];
    if (ep.model === 'keplerian' || ep.model === 'planetocentric') {
      const unit = ep.model === 'keplerian' ? 'AU' : 'km';
      rows.push(['Semi-Major Axis (a)', `${ep.a} ${unit}`]);
      rows.push(['Eccentricity (e)', String(ep.e)]);
      rows.push(['Inclination (i)', `${ep.i}°`]);
      rows.push(['Asc. Node (Ω)', `${ep.om}°`]);
      rows.push(['Arg. Periapsis (ω)', `${ep.w}°`]);
      if (ep.periodDays) rows.push(['Orbital Period', `${ep.periodDays} days`]);
      if (ep.epochJd) rows.push(['Epoch JD', String(ep.epochJd)]);
    } else if (ep.model === 'lagrange') {
      rows.push(['Lagrange Point', `Sun–Earth ${ep.lagrangePoint}`]);
      rows.push(['Halo Amplitude', `${(ep.haloRadiusKm || 0).toLocaleString()} km`]);
      rows.push(['Halo Period', `${ep.haloPeriodDays || 180} days`]);
    } else if (ep.model === 'surface') {
      rows.push(['Landing Site', ep.siteName || '—']);
      rows.push(['Coordinates', `${ep.latDeg}°, ${ep.lonDeg}°`]);
    } else if (ep.model === 'trajectory') {
      rows.push(['Trajectory Legs', `${(ep.waypoints?.length || 1) - 1} segments`]);
      if (ep.escapeRateAUPerYear) rows.push(['Interstellar Speed', `${ep.escapeRateAUPerYear} AU / year`]);
    }
    if (ep.horizonsSyncedAt) rows.push(['Horizons Synced', ep.horizonsSyncedAt.slice(0, 10)]);
    return rows;
  }
}
