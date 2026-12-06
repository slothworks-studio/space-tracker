/**
 * Left Translucent Mission Catalog Panel
 * Features fuzzy search with live match highlighting, nation/agency filters,
 * object class/category/status filters, and multi-criteria sorting.
 */

import { escapeHtml, fuzzyScoreObject, highlightMatches } from './fuzzySearch.js';
import { formatDistanceAU } from '../engine/scale.js';

const CATEGORY_LABELS = {
  telescope: 'Telescope',
  orbiter: 'Orbiter',
  rover: 'Rover',
  lander: 'Lander',
  sample_return: 'Sample Return',
  flyby: 'Flyby Probe',
  solar_probe: 'Solar Probe',
  interstellar: 'Interstellar',
  station: 'Station',
  comet: 'Comet',
  asteroid: 'Asteroid',
  dwarf_planet: 'Dwarf Planet',
};

const NATIONS_FILTER = [
  'All',
  'USA',
  'China',
  'Japan',
  'Europe',
  'India',
  'UAE',
  'South Korea',
  'Russia',
  'Natural',
];

export class MissionListPanel {
  constructor(rootEl, { catalogData, agenciesData, onSelectObject, onFilterChange }) {
    this.rootEl = rootEl;
    this.catalogData = catalogData;
    this.agenciesData = agenciesData;
    this.onSelectObject = onSelectObject;
    this.onFilterChange = onFilterChange;

    this.query = '';
    this.nation = 'All';
    this.objectClass = 'all';
    this.status = 'all';
    this.sortBy = 'distance_asc';
    this.selectedId = null;
    this.objectStates = new Map();

    this._renderShell();
    this.refresh();
  }

  _renderShell() {
    this.rootEl.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-eyebrow">DEEP SPACE CATALOG</div>
          <h2 class="panel-title">Tracked Missions &amp; Bodies</h2>
        </div>
        <span class="count-pill" id="ml-count">0</span>
      </div>

      <div class="search-wrap">
        <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
        </svg>
        <input
          id="ml-search"
          type="search"
          placeholder="Fuzzy search mission, agency, target..."
          autocomplete="off"
          spellcheck="false"
        />
        <kbd class="search-kbd">/</kbd>
      </div>

      <div class="filter-pills" id="ml-nations">
        ${NATIONS_FILTER.map(
          (n) =>
            `<button type="button" class="pill ${n === 'All' ? 'is-active' : ''}" data-nation="${n}">${n}</button>`
        ).join('')}
      </div>

      <div class="filter-row">
        <select id="ml-class" aria-label="Object class">
          <option value="all">All Classes</option>
          <option value="spacecraft">Spacecraft</option>
          <option value="station">Space Stations</option>
          <option value="comet">Comets</option>
          <option value="asteroid">Asteroids</option>
          <option value="dwarf_planet">Dwarf Planets</option>
        </select>
        <select id="ml-status" aria-label="Mission status">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="en_route">En Route</option>
          <option value="planned">Planned</option>
          <option value="completed">Completed</option>
          <option value="natural">Natural</option>
        </select>
      </div>

      <div class="sort-row">
        <label for="ml-sort">Sort</label>
        <select id="ml-sort">
          <option value="distance_asc">Sun Distance (Near → Far)</option>
          <option value="distance_desc">Sun Distance (Far → Near)</option>
          <option value="launch_desc">Launch Date (Newest)</option>
          <option value="launch_asc">Launch Date (Oldest)</option>
          <option value="name_asc">Name (A → Z)</option>
          <option value="nation_asc">Nation / Agency</option>
        </select>
      </div>

      <div class="mission-list" id="ml-items" role="list"></div>
    `;

    this.searchInput = this.rootEl.querySelector('#ml-search');
    this.countEl = this.rootEl.querySelector('#ml-count');
    this.itemsEl = this.rootEl.querySelector('#ml-items');

    this.searchInput.addEventListener('input', (e) => {
      this.query = e.target.value;
      this.refresh();
    });

    this.rootEl.querySelector('#ml-nations').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-nation]');
      if (!btn) return;
      this.nation = btn.dataset.nation;
      this.rootEl.querySelectorAll('#ml-nations .pill').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      this.refresh();
    });

    this.rootEl.querySelector('#ml-class').addEventListener('change', (e) => {
      this.objectClass = e.target.value;
      this.refresh();
    });

    this.rootEl.querySelector('#ml-status').addEventListener('change', (e) => {
      this.status = e.target.value;
      this.refresh();
    });

    this.rootEl.querySelector('#ml-sort').addEventListener('change', (e) => {
      this.sortBy = e.target.value;
      this.refresh();
    });

    this.itemsEl.addEventListener('click', (e) => {
      const row = e.target.closest('[data-id]');
      if (!row) return;
      this.onSelectObject(row.dataset.id);
    });
  }

  focusSearch() {
    this.searchInput.focus();
    this.searchInput.select();
  }

  setSelected(id) {
    this.selectedId = id;
    this.itemsEl.querySelectorAll('.mission-item').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === id);
    });
    const activeEl = this.itemsEl.querySelector(`.mission-item[data-id="${id}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  updateLiveDistances(objectStates) {
    this.objectStates = objectStates;
    this.itemsEl.querySelectorAll('.mission-item').forEach((el) => {
      const st = objectStates.get(el.dataset.id);
      const distEl = el.querySelector('.mission-item__dist');
      if (st && distEl) {
        distEl.textContent = formatDistanceAU(st.distSunAU);
      }
    });
  }

  refresh() {
    const scored = [];
    for (const obj of this.catalogData.objects) {
      if (this.nation !== 'All' && !(obj.nations || []).includes(this.nation)) continue;
      if (this.objectClass !== 'all' && obj.objectClass !== this.objectClass) continue;
      if (this.status !== 'all' && obj.status !== this.status) continue;

      const match = fuzzyScoreObject(this.query, obj);
      if (!match) continue;
      scored.push({ obj, score: match.score, nameIndices: match.nameIndices });
    }

    if (this.query.trim()) {
      scored.sort((a, b) => b.score - a.score);
    } else {
      scored.sort((a, b) => {
        const oa = a.obj;
        const ob = b.obj;
        if (this.sortBy === 'name_asc') return oa.name.localeCompare(ob.name);
        if (this.sortBy === 'nation_asc') {
          return (oa.primaryNation || '').localeCompare(ob.primaryNation || '') || oa.name.localeCompare(ob.name);
        }
        if (this.sortBy === 'launch_desc') {
          return (ob.launch?.date || '0000').localeCompare(oa.launch?.date || '0000');
        }
        if (this.sortBy === 'launch_asc') {
          return (oa.launch?.date || '9999').localeCompare(ob.launch?.date || '9999');
        }
        const da = this.objectStates.get(oa.id)?.distSunAU ?? (oa.ephemeris.a || 1);
        const db = this.objectStates.get(ob.id)?.distSunAU ?? (ob.ephemeris.a || 1);
        return this.sortBy === 'distance_desc' ? db - da : da - db;
      });
    }

    this.countEl.textContent = `${scored.length}/${this.catalogData.objects.length}`;
    if (this.onFilterChange) {
      this.onFilterChange(new Set(scored.map((s) => s.obj.id)));
    }

    if (scored.length === 0) {
      this.itemsEl.innerHTML = `<div class="empty-state">No tracked missions match those filters.</div>`;
      return;
    }

    this.itemsEl.innerHTML = scored
      .map(({ obj, nameIndices }) => {
        const primaryAg = obj.agencies?.[0] || 'Natural';
        const ag = this.agenciesData[primaryAg] || { color: '#60a5fa', flag: 'SS' };
        const accent = obj.accentColor || ag.color;
        const st = this.objectStates.get(obj.id);
        const distLabel = st ? formatDistanceAU(st.distSunAU) : '—';
        const isSel = obj.id === this.selectedId;
        const catLabel = CATEGORY_LABELS[obj.category] || obj.category;
        const launchYear = obj.launch?.date ? obj.launch.date.slice(0, 4) : 'Natural';

        return `
          <button
            type="button"
            class="mission-item ${isSel ? 'is-selected' : ''}"
            data-id="${obj.id}"
            role="listitem"
            style="--item-accent:${accent}"
          >
            <div class="mission-item__top">
              <span class="mission-item__name">${highlightMatches(obj.name, nameIndices)}</span>
              <span class="status-dot status-dot--${obj.status}" title="${obj.status.replace('_', ' ')}"></span>
            </div>
            <div class="mission-item__meta">
              <span class="agency-tag">${escapeHtml(obj.agencies.slice(0, 2).join(' · '))}</span>
              <span class="meta-sep">•</span>
              <span>${escapeHtml(catLabel)}</span>
              <span class="meta-sep">•</span>
              <span>${escapeHtml(obj.targetBody)}</span>
            </div>
            <div class="mission-item__bottom">
              <span class="mission-item__year">${escapeHtml(launchYear)}</span>
              <span class="mission-item__dist mono">${escapeHtml(distLabel)}</span>
            </div>
          </button>
        `;
      })
      .join('');
  }
}
