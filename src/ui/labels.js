/**
 * Smart Decluttered 2D Screen-Space Label Overlay for 3D Solar System Entities.
 * Projects planets and spacecraft to screen space with greedy collision suppression so labels
 * stay razor-sharp, clickable, and never pile on top of one another.
 */

import * as THREE from 'three';
import { auToSceneRadius } from '../engine/scale.js';

const GRID_AU_TAGS = [1, 5, 10, 30, 50, 100, 170];

export class LabelManager {
  constructor(layerEl, { onSelect }) {
    this.layerEl = layerEl;
    this.onSelect = onSelect;
    this.enabled = true;
    this.nodes = new Map();
    this.auNodes = [];
    this.visibleRects = [];
    this._vec = new THREE.Vector3();
  }

  /**
   * Hit-test visible screen-space label pills so single taps/clicks select them cleanly
   * while keeping pointer-events: none so 2-finger pinch & drag ALWAYS reach the 3D canvas.
   */
  hitTest(clientX, clientY) {
    if (!this.enabled) return null;
    for (const item of this.visibleRects) {
      if (
        clientX >= item.x1 - 6 &&
        clientX <= item.x2 + 6 &&
        clientY >= item.y1 - 6 &&
        clientY <= item.y2 + 6
      ) {
        return { type: item.type, id: item.id };
      }
    }
    return null;
  }

  init(planetsData, catalogData, agenciesData) {
    this.layerEl.innerHTML = '';
    this.nodes.clear();
    this.auNodes = [];

    for (const au of GRID_AU_TAGS) {
      const el = document.createElement('div');
      el.className = 'au-ring-label mono';
      el.textContent = `${au} AU`;
      this.layerEl.appendChild(el);
      this.auNodes.push({ au, el });
    }

    for (const body of planetsData.bodies) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `map-label map-label--planet ${body.id === 'sun' ? 'map-label--sun' : ''}`;
      el.innerHTML = `<span class="map-label__dot" style="background:${body.color}"></span><span class="map-label__text">${body.name}</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelect('planet', body.id);
      });
      this.layerEl.appendChild(el);
      this.nodes.set(`planet:${body.id}`, { el, type: 'planet', id: body.id, priority: body.id === 'sun' ? 90 : body.id === 'moon' ? 40 : 75 });
    }

    for (const obj of catalogData.objects) {
      const agColor = obj.accentColor || agenciesData[obj.agencies?.[0]]?.color || '#60a5fa';
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `map-label map-label--object map-label--${obj.objectClass}`;
      el.innerHTML = `<span class="map-label__dot" style="background:${agColor}"></span><span class="map-label__text">${obj.shortName || obj.name}</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelect('object', obj.id);
      });
      this.layerEl.appendChild(el);
      const basePrio = obj.objectClass === 'spacecraft' || obj.objectClass === 'station' ? 58 : 44;
      this.nodes.set(`object:${obj.id}`, { el, type: 'object', id: obj.id, priority: basePrio });
    }
  }

  setEnabled(val) {
    this.enabled = val;
    this.layerEl.style.display = val ? 'block' : 'none';
  }

  update(engine) {
    if (!this.enabled) return;

    const w = this.layerEl.clientWidth || window.innerWidth;
    const h = this.layerEl.clientHeight || window.innerHeight;
    // Respect open side drawers so 3D labels never clip behind translucent overlays
    const sidebarOpen = !document.getElementById('sidebar')?.classList.contains('is-collapsed');
    const detailOpen = document.getElementById('detail-overlay')?.classList.contains('is-open');
    const minX = w > 900 && sidebarOpen ? 356 : 16;
    const maxX = w > 900 && detailOpen ? w - 396 : w - 16;

    // Update AU ring labels when Ecliptic Grid is visible (with horizontal spacing & panel-margin guard)
    let lastAuX = -999;
    for (const item of this.auNodes) {
      if (!engine.showGrid) {
        item.el.style.display = 'none';
        continue;
      }
      const r = auToSceneRadius(item.au, engine.scaleMode);
      this._vec.set(r, -0.05, 0);
      const proj = engine.projectToScreen(this._vec);
      if (
        !proj ||
        proj.x < minX ||
        proj.x > maxX - 54 ||
        proj.y < 68 ||
        proj.y > h - 84 ||
        Math.abs(proj.x - lastAuX) < 42
      ) {
        item.el.style.display = 'none';
      } else {
        lastAuX = proj.x;
        item.el.style.display = 'block';
        item.el.style.transform = `translate3d(${Math.round(proj.x + 6)}px, ${Math.round(proj.y)}px, 0) translate(0, -50%)`;
      }
    }

    const candidates = [];

    for (const [key, node] of this.nodes) {
      let worldPos = null;
      let visible = true;

      if (node.type === 'planet') {
        const st = engine.bodyStates.get(node.id);
        if (st) {
          this._vec.set(st.scene.x, st.scene.y + st.visualRadius * 1.2 + 0.15, st.scene.z);
          worldPos = this._vec;
        }
      } else {
        if (!engine.visibleObjectIds.has(node.id)) {
          visible = false;
        } else {
          const st = engine.objectStates.get(node.id);
          if (st) {
            this._vec.set(st.scene.x, st.scene.y, st.scene.z);
            worldPos = this._vec;
          }
        }
      }

      if (!visible || !worldPos) {
        node.el.style.display = 'none';
        continue;
      }

      const proj = engine.projectToScreen(worldPos);
      if (!proj || proj.x < minX || proj.x > maxX || proj.y < 68 || proj.y > h - 84) {
        node.el.style.display = 'none';
        continue;
      }

      const isSelected = engine.selectedType === node.type && engine.selectedId === node.id;
      const isHovered = engine.hoveredId === key;
      const prio = isSelected ? 1000 : isHovered ? 900 : node.priority;

      candidates.push({
        node,
        x: proj.x,
        y: proj.y,
        prio,
        isSelected,
        isHovered,
      });
    }

    // Highest-priority labels claim screen rectangles first
    candidates.sort((a, b) => b.prio - a.prio);
    const placed = [];
    this.visibleRects = [];

    for (const c of candidates) {
      const boxW = c.node.type === 'planet' ? 76 : 104;
      const boxH = 22;
      const x1 = c.x - boxW / 2;
      const y1 = c.y - boxH - 8;
      const x2 = x1 + boxW;
      const y2 = y1 + boxH;

      let overlaps = false;
      if (!c.isSelected && !c.isHovered) {
        for (const p of placed) {
          if (x1 < p.x2 && x2 > p.x1 && y1 < p.y2 && y2 > p.y1) {
            overlaps = true;
            break;
          }
        }
      }

      if (overlaps) {
        c.node.el.style.display = 'none';
      } else {
        placed.push({ x1, y1, x2, y2 });
        this.visibleRects.push({ x1, y1, x2, y2, type: c.node.type, id: c.node.id });
        c.node.el.style.display = 'inline-flex';
        c.node.el.style.transform = `translate3d(${Math.round(c.x)}px, ${Math.round(c.y - 12)}px, 0) translate(-50%, -100%)`;
        c.node.el.classList.toggle('is-selected', c.isSelected);
        c.node.el.classList.toggle('is-hovered', c.isHovered);
      }
    }
  }
}
