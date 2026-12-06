/**
 * Right Translucent Mission / Planet Detail Overlay Panel
 * Displays launch provider, date, high-level purpose/goals, expected lifetime,
 * live position telemetry, mini mission lifecycle timeline, and one-click links to
 * Top-Down View or the Full Mission Dossier page.
 */

import { escapeHtml } from './fuzzySearch.js';
import { dateToJd, formatDistanceAU, formatLightTime } from '../engine/scale.js';

export class MissionOverlayPanel {
  constructor(rootEl, { agenciesData, onClose, onOpenDossier, onJumpDate, onTopDown, onToggleFollow }) {
    this.rootEl = rootEl;
    this.agenciesData = agenciesData;
    this.onClose = onClose;
    this.onOpenDossier = onOpenDossier;
    this.onJumpDate = onJumpDate;
    this.onTopDown = onTopDown;
    this.onToggleFollow = onToggleFollow;

    this.currentType = null;
    this.currentEntity = null;
    this.followEnabled = true;
    this.hide();
  }

  hide() {
    this.currentType = null;
    this.currentEntity = null;
    this.rootEl.classList.remove('is-open');
    this.rootEl.innerHTML = '';
  }

  showPlanet(body, bodyState, relatedObjects, onSelectObject) {
    this.currentType = 'planet';
    this.currentEntity = body;
    this.rootEl.classList.add('is-open');

    const distSun = bodyState ? Math.hypot(bodyState.au.x, bodyState.au.y, bodyState.au.z) : 0;

    this.rootEl.innerHTML = `
      <div class="overlay-head" style="--card-accent:${body.color}">
        <div class="overlay-badges">
          <span class="badge badge--accent">${escapeHtml(body.type.replace('_', ' '))}</span>
          ${body.horizonsId ? `<span class="badge mono">JPL #${escapeHtml(body.horizonsId)}</span>` : ''}
        </div>
        <button type="button" class="icon-btn" id="ov-close" aria-label="Close panel">✕</button>
      </div>

      <h2 class="overlay-title">${escapeHtml(body.name)}</h2>
      <p class="overlay-summary">${escapeHtml(body.description)}</p>

      <div class="telemetry-grid">
        <div class="tele-cell">
          <span class="tele-label">Mean Radius</span>
          <span class="tele-val mono">${body.radiusKm.toLocaleString()} km</span>
        </div>
        <div class="tele-cell">
          <span class="tele-label">Sun Distance</span>
          <span class="tele-val mono">${body.id === 'sun' ? '0.000 AU' : formatDistanceAU(distSun)}</span>
        </div>
        ${
          body.elements
            ? `
          <div class="tele-cell">
            <span class="tele-label">Orbital Period</span>
            <span class="tele-val mono">${body.elements.periodDays.toLocaleString()} d</span>
          </div>
          <div class="tele-cell">
            <span class="tele-label">Axial Tilt</span>
            <span class="tele-val mono">${body.axialTiltDeg}°</span>
          </div>`
            : ''
        }
      </div>

      ${
        relatedObjects.length > 0
          ? `
        <div class="overlay-section">
          <div class="section-label">Tracked Missions Here (${relatedObjects.length})</div>
          <div class="related-list">
            ${relatedObjects
              .map(
                (o) => `
              <button type="button" class="related-chip" data-obj-id="${o.id}">
                <span class="related-dot" style="background:${o.accentColor || '#60a5fa'}"></span>
                <span>${escapeHtml(o.shortName || o.name)}</span>
                <span class="related-ag">${escapeHtml(o.agencies[0] || '')}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      <div class="overlay-actions">
        <button type="button" class="btn btn--ghost" id="ov-topdown">Top-Down View</button>
      </div>
    `;

    this.rootEl.querySelector('#ov-close').addEventListener('click', () => this.onClose());
    this.rootEl.querySelector('#ov-topdown').addEventListener('click', () => this.onTopDown());
    this.rootEl.querySelectorAll('[data-obj-id]').forEach((btn) => {
      btn.addEventListener('click', () => onSelectObject(btn.dataset.objId));
    });
  }

  showObject(obj, objState, currentJd) {
    this.currentType = 'object';
    this.currentEntity = obj;
    this.rootEl.classList.add('is-open');

    const accent = obj.accentColor || this.agenciesData[obj.agencies?.[0]]?.color || '#60a5fa';
    const launchDateStr = obj.launch?.date
      ? new Date(obj.launch.date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
      : 'Natural Body';

    // Lifetime progress bar calculation
    let lifetimeHtml = '';
    if (obj.launch?.date && obj.lifetime?.expectedYears) {
      const elapsedYears = Math.max(0, (currentJd - dateToJd(obj.launch.date)) / 365.25);
      const pct = Math.min(100, (elapsedYears / obj.lifetime.expectedYears) * 100);
      const exceeded = elapsedYears > obj.lifetime.expectedYears;
      lifetimeHtml = `
        <div class="overlay-section">
          <div class="section-label-row">
            <span class="section-label">Mission Lifetime</span>
            <span class="mono small-note">${elapsedYears.toFixed(1)} yr elapsed / ${obj.lifetime.expectedYears} yr nominal</span>
          </div>
          <div class="life-bar">
            <div class="life-bar__fill ${exceeded ? 'is-extended' : ''}" style="width:${pct}%"></div>
          </div>
          <p class="muted-note">${escapeHtml(obj.lifetime.extendedNote || obj.lifetime.disposition || '')}</p>
        </div>
      `;
    } else if (obj.lifetime?.disposition) {
      lifetimeHtml = `
        <div class="overlay-section">
          <div class="section-label">Status &amp; Disposition</div>
          <p class="muted-note">${escapeHtml(obj.lifetime.disposition)}</p>
        </div>
      `;
    }

    this.rootEl.innerHTML = `
      <div class="overlay-head" style="--card-accent:${accent}">
        <div class="overlay-badges">
          <span class="badge badge--status badge--${obj.status}">${escapeHtml(obj.status.replace('_', ' '))}</span>
          ${obj.agencies.map((a) => `<span class="badge">${escapeHtml(a)}</span>`).join('')}
        </div>
        <button type="button" class="icon-btn" id="ov-close" aria-label="Close panel">✕</button>
      </div>

      <h2 class="overlay-title">${escapeHtml(obj.name)}</h2>
      <div class="overlay-sub">${escapeHtml(obj.targetBody)} · ${escapeHtml(obj.nations.join(', '))}</div>
      <p class="overlay-summary">${escapeHtml(obj.summary)}</p>

      <div class="telemetry-grid">
        <div class="tele-cell">
          <span class="tele-label">Sun Distance</span>
          <span class="tele-val mono" id="ov-dist-sun">${objState ? formatDistanceAU(objState.distSunAU) : '—'}</span>
        </div>
        <div class="tele-cell">
          <span class="tele-label">Earth Distance</span>
          <span class="tele-val mono" id="ov-dist-earth">${objState ? formatDistanceAU(objState.distEarthAU) : '—'}</span>
        </div>
        <div class="tele-cell">
          <span class="tele-label">Signal Delay</span>
          <span class="tele-val mono" id="ov-light-time">${objState ? formatLightTime(objState.distEarthAU) : '—'}</span>
        </div>
        <div class="tele-cell">
          <span class="tele-label">Current Phase</span>
          <span class="tele-val" id="ov-phase">${escapeHtml(objState?.currentPhase || obj.status)}</span>
        </div>
      </div>

      ${
        obj.launch
          ? `
        <div class="overlay-section">
          <div class="section-label">Launch Profile</div>
          <div class="kv-list">
            <div class="kv-row"><span>Launch Date</span><span class="mono">${escapeHtml(launchDateStr)}</span></div>
            <div class="kv-row"><span>Provider</span><span>${escapeHtml(obj.launch.provider || '—')}</span></div>
            <div class="kv-row"><span>Vehicle</span><span>${escapeHtml(obj.launch.vehicle || '—')}</span></div>
            <div class="kv-row"><span>Site</span><span>${escapeHtml(obj.launch.site || '—')}</span></div>
          </div>
        </div>`
          : ''
      }

      <div class="overlay-section">
        <div class="section-label">Primary Scientific Goals</div>
        <ul class="goals-list">
          ${obj.objectives.map((g) => `<li>${escapeHtml(g)}</li>`).join('')}
        </ul>
      </div>

      ${lifetimeHtml}

      <div class="overlay-section">
        <div class="section-label-row">
          <span class="section-label">Mission Timeline</span>
          <span class="small-note">Click milestone to scrub time</span>
        </div>
        <div class="mini-timeline">
          ${obj.milestones
            .map((m) => {
              const reached = dateToJd(m.date) <= currentJd;
              return `
                <button type="button" class="mini-ms ${reached ? 'is-reached' : ''}" data-ms-date="${m.date}">
                  <span class="mini-ms__dot"></span>
                  <span class="mini-ms__body">
                    <span class="mini-ms__top">
                      <strong>${escapeHtml(m.title)}</strong>
                      <span class="mono">${escapeHtml(m.date.slice(0, 7))}</span>
                    </span>
                    <span class="mini-ms__desc">${escapeHtml(m.description || '')}</span>
                  </span>
                </button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="overlay-actions">
        <button type="button" class="btn btn--primary" id="ov-dossier">Mission Dossier →</button>
        <button type="button" class="btn btn--ghost" id="ov-topdown" title="Top-down ecliptic view">Top-Down</button>
        <button type="button" class="btn btn--ghost ${this.followEnabled ? 'is-active' : ''}" id="ov-follow" title="Lock camera to target">
          ${this.followEnabled ? 'Locked' : 'Follow'}
        </button>
      </div>
    `;

    this.rootEl.querySelector('#ov-close').addEventListener('click', () => this.onClose());
    this.rootEl.querySelector('#ov-dossier').addEventListener('click', () => this.onOpenDossier(obj.id));
    this.rootEl.querySelector('#ov-topdown').addEventListener('click', () => this.onTopDown());
    this.rootEl.querySelector('#ov-follow').addEventListener('click', (e) => {
      this.followEnabled = !this.followEnabled;
      e.currentTarget.classList.toggle('is-active', this.followEnabled);
      e.currentTarget.textContent = this.followEnabled ? 'Locked' : 'Follow';
      this.onToggleFollow(this.followEnabled);
    });
    this.rootEl.querySelectorAll('[data-ms-date]').forEach((btn) => {
      btn.addEventListener('click', () => this.onJumpDate(btn.dataset.msDate));
    });
  }

  updateLiveTelemetry(objState) {
    if (this.currentType !== 'object' || !objState || objState.id !== this.currentEntity?.id) return;
    const sunEl = this.rootEl.querySelector('#ov-dist-sun');
    const earthEl = this.rootEl.querySelector('#ov-dist-earth');
    const ltEl = this.rootEl.querySelector('#ov-light-time');
    const phEl = this.rootEl.querySelector('#ov-phase');
    if (sunEl) sunEl.textContent = formatDistanceAU(objState.distSunAU);
    if (earthEl) earthEl.textContent = formatDistanceAU(objState.distEarthAU);
    if (ltEl) ltEl.textContent = formatLightTime(objState.distEarthAU);
    if (phEl) phEl.textContent = objState.currentPhase;
  }
}
