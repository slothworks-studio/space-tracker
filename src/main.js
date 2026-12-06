/**
 * Space Tracker Main Application Entry & Hash SPA Router
 * Coordinates the 3D Solar System Engine, translucent HUD panels, timeline playback,
 * keyboard shortcuts, and the dedicated Mission Dossier template route (#/mission/:id).
 */

import { SolarSystemEngine } from './engine/solarSystem.js';
import { dateToJd } from './engine/scale.js';
import { LabelManager } from './ui/labels.js';
import { MissionListPanel } from './ui/missionList.js';
import { MissionOverlayPanel } from './ui/missionOverlay.js';
import { TimelineBar } from './ui/timelineBar.js';
import { QuickViewsBar } from './ui/quickViews.js';
import { DataSyncModal } from './ui/dataSyncModal.js';
import { MissionDossierPage } from './pages/missionDossier.js';

async function bootstrap() {
  const [planetsData, catalogData, agenciesData] = await Promise.all([
    fetch('./data/planets.json').then((r) => r.json()),
    fetch('./data/catalog.json').then((r) => r.json()),
    fetch('./data/agencies.json').then((r) => r.json()),
  ]);

  let currentJd = dateToJd(new Date());
  let lastFrameMs = performance.now();
  let lastUiSyncMs = 0;

  const viewportEl = document.getElementById('viewport');
  const labelsEl = document.getElementById('labels-layer');
  const topbarEl = document.getElementById('topbar');
  const sidebarEl = document.getElementById('sidebar');
  const detailEl = document.getElementById('detail-overlay');
  const timelineEl = document.getElementById('timeline-bar');
  const dossierEl = document.getElementById('dossier-overlay');
  const modalEl = document.getElementById('modal-root');

  // Start with sidebar collapsed on narrow phone screens so the 3D solar system is immediately visible
  if (window.innerWidth <= 760) {
    sidebarEl.classList.add('is-collapsed');
  }

  const labelManager = new LabelManager(labelsEl, {
    onSelect: (type, id) => handleSelect(type, id),
  });
  labelManager.init(planetsData, catalogData, agenciesData);

  const dataModal = new DataSyncModal(modalEl, { catalogData });

  const engine = new SolarSystemEngine(viewportEl, {
    planetsData,
    catalogData,
    agenciesData,
    hitTestLabel: (x, y) => labelManager.hitTest(x, y),
    onSelect: (type, id) => handleSelect(type, id),
    onHover: () => {},
    onFrame: () => {
      const nowMs = performance.now();
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      if (timelineBar.step(dtSec)) {
        currentJd = timelineBar.jd;
        engine.updateSimulation(currentJd);
        if (nowMs - lastUiSyncMs > 180) {
          lastUiSyncMs = nowMs;
          missionList.updateLiveDistances(engine.objectStates);
          if (engine.selectedType === 'object' && engine.selectedId) {
            detailOverlay.updateLiveTelemetry(engine.objectStates.get(engine.selectedId));
          }
        }
      }
      labelManager.update(engine);
    },
  });

  const missionList = new MissionListPanel(sidebarEl, {
    catalogData,
    agenciesData,
    onSelectObject: (id) => handleSelect('object', id),
    onFilterChange: (visibleSet) => engine.setVisibleObjects(visibleSet),
  });

  const detailOverlay = new MissionOverlayPanel(detailEl, {
    agenciesData,
    onClose: () => {
      engine.selectTarget(null, null, { animate: false });
      missionList.setSelected(null);
      timelineBar.setMilestones([]);
      detailOverlay.hide();
    },
    onOpenDossier: (id) => {
      window.location.hash = `#/mission/${id}`;
    },
    onJumpDate: (isoDate) => {
      const targetJd = dateToJd(isoDate);
      timelineBar.setJd(targetJd, true);
      if (engine.selectedId) {
        engine.selectTarget(engine.selectedType, engine.selectedId, { animate: true });
      }
    },
    onTopDown: () => {
      quickViews.setActiveView('top-down');
      quickViews.syncToggle('grid', true);
      engine.applyQuickView('top-down');
    },
    onToggleFollow: (enabled) => {
      engine.followTarget = enabled;
    },
  });

  const timelineBar = new TimelineBar(timelineEl, {
    initialJd: currentJd,
    onChangeJd: (newJd) => {
      currentJd = newJd;
      engine.updateSimulation(currentJd);
      missionList.updateLiveDistances(engine.objectStates);
      if (engine.selectedType === 'object' && engine.selectedId) {
        const obj = catalogData.objects.find((o) => o.id === engine.selectedId);
        if (obj) detailOverlay.showObject(obj, engine.objectStates.get(obj.id), currentJd);
      }
    },
  });

  const quickViews = new QuickViewsBar(topbarEl, {
    onQuickView: (preset) => {
      if (preset === 'top-down') {
        quickViews.syncToggle('grid', true);
      }
      engine.applyQuickView(preset);
    },
    onToggle: (key, value) => {
      if (key === 'orbits') engine.setShowPlanetOrbits(value);
      if (key === 'allTrajectories') engine.setShowAllMissionOrbits(value);
      if (key === 'grid') engine.setShowGrid(value);
      if (key === 'labels') labelManager.setEnabled(value);
      if (key === 'scaleMode') engine.setScaleMode(value);
    },
    onOpenDataModal: () => dataModal.open(),
    onToggleSidebar: () => sidebarEl.classList.toggle('is-collapsed'),
  });

  const dossierPage = new MissionDossierPage(dossierEl, {
    catalogData,
    agenciesData,
    onBackToMap: () => {
      window.location.hash = '#/map';
    },
    onInspectIn3D: (id, jumpDate, topDown) => {
      window.location.hash = '#/map';
      if (jumpDate) {
        currentJd = dateToJd(jumpDate);
        timelineBar.setJd(currentJd, false);
        engine.updateSimulation(currentJd);
      }
      handleSelect('object', id);
      if (topDown) {
        quickViews.setActiveView('top-down');
        quickViews.syncToggle('grid', true);
        engine.applyQuickView('top-down');
      }
    },
    onOpenMission: (id) => {
      window.location.hash = `#/mission/${id}`;
    },
  });

  function handleSelect(type, id) {
    engine.selectTarget(type, id, { animate: true });

    if (type === 'object') {
      const obj = catalogData.objects.find((o) => o.id === id);
      if (!obj) return;
      if (window.innerWidth <= 760) sidebarEl.classList.add('is-collapsed');
      missionList.setSelected(id);
      timelineBar.setMilestones(obj.milestones, obj.accentColor || '#38bdf8');
      detailOverlay.showObject(obj, engine.objectStates.get(id), currentJd);
    } else if (type === 'planet') {
      const body = planetsData.bodies.find((b) => b.id === id);
      if (!body) return;
      if (window.innerWidth <= 760) sidebarEl.classList.add('is-collapsed');
      missionList.setSelected(null);
      timelineBar.setMilestones([]);
      const related = catalogData.objects.filter(
        (o) => o.targetBodyId === id || o.ephemeris?.parentBody === id
      );
      detailOverlay.showPlanet(body, engine.bodyStates.get(id), related, (objId) =>
        handleSelect('object', objId)
      );
    }
  }

  function handleRoute() {
    const hash = window.location.hash || '#/map';
    const match = hash.match(/^#\/mission\/([a-z0-9-]+)$/i);
    if (match) {
      const id = match[1].toLowerCase();
      const obj = catalogData.objects.find((o) => o.id === id);
      if (obj) {
        engine.selectTarget('object', obj.id, { animate: false });
        dossierPage.show(obj, engine.objectStates.get(obj.id), currentJd);
        return;
      }
    }
    dossierPage.hide();
  }

  window.addEventListener('hashchange', handleRoute);

  // Keyboard shortcuts: '/' focuses fuzzy search, Space toggles playback, 'T' switches Top-Down, Escape closes
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      sidebarEl.classList.remove('is-collapsed');
      missionList.focusSearch();
    } else if (e.key === ' ') {
      e.preventDefault();
      timelineBar.togglePlay();
    } else if (e.key.toLowerCase() === 't') {
      quickViews.setActiveView('top-down');
      quickViews.syncToggle('grid', true);
      engine.applyQuickView('top-down');
    } else if (e.key === 'Escape') {
      if (modalEl.classList.contains('is-open')) {
        dataModal.close();
      } else if (dossierEl.classList.contains('is-open')) {
        window.location.hash = '#/map';
      } else {
        detailOverlay.hide();
        engine.selectTarget(null, null, { animate: false });
        missionList.setSelected(null);
        timelineBar.setMilestones([]);
      }
    }
  });

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => engine.zoomBy(0.72));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => engine.zoomBy(1.38));

  // Initial simulation pass & re-sort catalog using exact live AU distances
  engine.updateSimulation(currentJd);
  missionList.updateLiveDistances(engine.objectStates);
  missionList.refresh();
  engine.start();
  handleRoute();

  // Expose debug hook for testing & verification
  window.__SPACE_TRACKER__ = {
    engine,
    catalogData,
    planetsData,
    select: handleSelect,
    setDate: (iso) => timelineBar.setJd(dateToJd(iso), true),
    quickView: (name) => {
      quickViews.setActiveView(name);
      if (name === 'top-down') quickViews.syncToggle('grid', true);
      engine.applyQuickView(name);
    },
  };
}

bootstrap().catch((err) => {
  console.error('Space Tracker failed to initialize:', err);
  document.body.innerHTML = `<div style="padding:32px;color:#fca5a5;font-family:monospace">Space Tracker initialization error: ${err.message}</div>`;
});
