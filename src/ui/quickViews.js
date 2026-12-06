/**
 * Top Translucent Navigation, Quick Views (including Top-Down Ecliptic View),
 * and Visual Layer Toggles.
 */

export class QuickViewsBar {
  constructor(rootEl, { onQuickView, onToggle, onOpenDataModal, onToggleSidebar }) {
    this.rootEl = rootEl;
    this.onQuickView = onQuickView;
    this.onToggle = onToggle;
    this.onOpenDataModal = onOpenDataModal;
    this.onToggleSidebar = onToggleSidebar;

    this.state = {
      orbits: true,
      allTrajectories: false,
      grid: false,
      labels: true,
      scaleMode: 'orrery',
    };

    this._render();
  }

  _render() {
    this.rootEl.innerHTML = `
      <div class="topbar__left">
        <button type="button" class="icon-btn" id="tb-sidebar" title="Toggle Mission Drawer">☰</button>
        <a href="#/map" class="brand">
          <span class="brand__dot"></span>
          <span class="brand__name">SPACE TRACKER</span>
          <span class="brand__sub">SLOTHWORKS.STUDIO</span>
        </a>
      </div>

      <div class="topbar__center" role="toolbar" aria-label="Quick Camera Views">
        <button type="button" class="qv-btn is-active" data-view="overview">Overview</button>
        <button type="button" class="qv-btn qv-btn--accent" data-view="top-down" title="Top-down Ecliptic North view framing Sun & selected object">Top-Down</button>
        <button type="button" class="qv-btn" data-view="inner">Inner System</button>
        <button type="button" class="qv-btn" data-view="outer">Outer Giants</button>
        <button type="button" class="qv-btn" data-view="interstellar">Interstellar</button>
        <span class="tb-divider"></span>
        <button type="button" class="qv-btn" data-view="earth-system">Earth–Moon &amp; L2</button>
        <button type="button" class="qv-btn" data-view="mars-fleet">Mars Fleet</button>
      </div>

      <div class="topbar__right">
        <button type="button" class="toggle-chip is-active" data-toggle="orbits" title="Toggle Planet Orbits">Orbits</button>
        <button type="button" class="toggle-chip" data-toggle="allTrajectories" title="Show All Heliocentric Mission Trajectories">Paths</button>
        <button type="button" class="toggle-chip" data-toggle="grid" title="Toggle Ecliptic AU Range Rings">AU Grid</button>
        <button type="button" class="toggle-chip is-active" data-toggle="labels" title="Toggle 3D Labels">Labels</button>
        <button type="button" class="toggle-chip" data-toggle="scaleMode" title="Toggle Compressed Orrery vs Proportional AU Scale">Orrery</button>
        <button type="button" class="qv-btn" id="tb-data" title="Unified Data Schema & NASA JPL Horizons API">Data / API</button>
      </div>
    `;

    this.rootEl.querySelector('#tb-sidebar').addEventListener('click', () => this.onToggleSidebar());
    this.rootEl.querySelector('#tb-data').addEventListener('click', () => this.onOpenDataModal());

    this.rootEl.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rootEl.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        this.onQuickView(btn.dataset.view);
      });
    });

    this.rootEl.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggle;
        if (key === 'scaleMode') {
          this.state.scaleMode = this.state.scaleMode === 'orrery' ? 'proportional' : 'orrery';
          btn.textContent = this.state.scaleMode === 'orrery' ? 'Orrery' : 'True AU';
          btn.classList.toggle('is-active', this.state.scaleMode === 'proportional');
          this.onToggle('scaleMode', this.state.scaleMode);
        } else {
          this.state[key] = !this.state[key];
          btn.classList.toggle('is-active', this.state[key]);
          this.onToggle(key, this.state[key]);
        }
      });
    });
  }

  syncToggle(key, value) {
    this.state[key] = value;
    const btn = this.rootEl.querySelector(`[data-toggle="${key}"]`);
    if (btn) btn.classList.toggle('is-active', Boolean(value));
  }

  setActiveView(viewName) {
    this.rootEl.querySelectorAll('[data-view]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.view === viewName);
    });
  }
}
