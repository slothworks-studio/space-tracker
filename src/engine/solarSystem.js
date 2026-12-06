/**
 * Space Tracker 3D Solar System Engine (Three.js)
 * Features:
 *  - Procedural textured planets, Earth clouds + atmospheric Fresnel shaders, Saturn/Uranus rings, animated Sun corona
 *  - Multi-temperature starfield, subtle Milky Way band, Main Asteroid Belt & Kuiper Belt particle fields
 *  - Smooth cubic ease-in-out camera flights between any two points in space + Top-Down Ecliptic Quick View
 *  - Live target locking/following while scrubbing or playing the timeline
 *  - Illuminated 3D orbital paths & gravity-assist waypoint pips on selection + optional all-orbits overlay
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  computeBodyStates,
  computeObjectState,
  getHeliocentricVisualElements,
  sampleObjectPathScene,
  sampleVisualKeplerOrbitScene,
} from './ephemeris.js';
import { auToSceneRadius } from './scale.js';
import {
  createAtmosphereMaterial,
  createEarthCloudsTexture,
  createPlanetTexture,
  createPlanetaryRingTexture,
  createRadialGlowTexture,
  createSoftParticleTexture,
} from './textures.js';
import { createObjectMarker } from './markers.js';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class SolarSystemEngine {
  constructor(container, { planetsData, catalogData, agenciesData, onSelect, onHover, onFrame, hitTestLabel }) {
    this.container = container;
    this.planetsData = planetsData;
    this.catalogData = catalogData;
    this.agenciesData = agenciesData;
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onFrame = onFrame;
    this.hitTestLabel = hitTestLabel;

    this.scaleMode = 'orrery';
    this.showPlanetOrbits = true;
    this.showAllMissionOrbits = false;
    this.showBelts = true;
    this.showGrid = false;
    this.selectedId = null;
    this.selectedType = null; // 'object' | 'planet'
    this.hoveredId = null;
    this.followTarget = true;
    this.visibleObjectIds = new Set(catalogData.objects.map((o) => o.id));

    this.bodyStates = new Map();
    this.objectStates = new Map();
    this.planetMeshes = new Map();
    this.planetOrbitLines = new Map();
    this.objectMarkers = new Map();
    this.pickableMeshes = [];

    this.flight = null; // Active smooth camera transition
    this.lastFollowPos = null;
    this.clock = new THREE.Clock();

    this._initRendererAndScene();
    this._buildStarfield();
    this._buildBelts();
    this._buildEclipticGrid();
    this._buildPlanets();
    this._buildObjectMarkers();
    this._buildSelectionPathGroup();
    this._bindEvents();
  }

  _initRendererAndScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#030610');

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.05, 4000);
    this.camera.position.set(28, 32, 54);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 1.3;
    this.controls.maxDistance = 680;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 1.25;
    this.controls.panSpeed = 1.25;
    // Explicit human-friendly mobile touch mapping: 1 finger orbits, 2 fingers pinch-zoom + drag-pan
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.renderer.domElement.style.touchAction = 'none';
    this.activePointers = new Set();
    this.hadMultiTouch = false;

    // Cancel active flight if user grabs the camera manually
    this.controls.addEventListener('start', () => {
      this.flight = null;
    });

    // Lighting: warm solar point light + subtle cool galactic fill so night sides stay readable
    this.sunLight = new THREE.PointLight('#fff4e0', 3.4, 0, 0.02);
    this.sunLight.position.set(0, 0, 0);
    this.scene.add(this.sunLight);

    const ambient = new THREE.AmbientLight('#465a7e', 0.85);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#7aa2f7', '#1a1f36', 0.45);
    this.scene.add(hemi);

    this.beaconGlowTex = createRadialGlowTexture('#ffffff', '#9bd4ff', '#1e40af');
    this.particleTex = createSoftParticleTexture();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-99, -99);
    this.pointerDownPos = null;
  }

  _buildStarfield() {
    const count = 4200;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#c8ddff'),
      new THREE.Color('#e8f0ff'),
      new THREE.Color('#ffffff'),
      new THREE.Color('#fff1d6'),
      new THREE.Color('#ffd3a6'),
    ];

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const r = 750 + rand() * 550;
      const u = rand();
      const v = rand();
      const theta = u * 2 * Math.PI;
      // Concentrate ~35% of stars gently along a tilted Milky Way plane
      let phi;
      if (i < count * 0.35) {
        const band = (rand() - 0.5) * 0.34;
        phi = Math.PI / 2 + band;
      } else {
        phi = Math.acos(2 * v - 1);
      }

      let x = r * Math.sin(phi) * Math.cos(theta);
      let y = r * Math.cos(phi);
      let z = r * Math.sin(phi) * Math.sin(theta);

      // Tilt galactic plane by 58 deg
      if (i < count * 0.35) {
        const tilt = 1.02;
        const ny = y * Math.cos(tilt) - z * Math.sin(tilt);
        const nz = y * Math.sin(tilt) + z * Math.cos(tilt);
        y = ny;
        z = nz;
      }

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const c = palette[Math.floor(rand() * palette.length)];
      const dim = 0.45 + rand() * 0.55;
      colors[i * 3] = c.r * dim;
      colors[i * 3 + 1] = c.g * dim;
      colors[i * 3 + 2] = c.b * dim;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.2,
      map: this.particleTex,
      alphaTest: 0.02,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.starfield = new THREE.Points(geo, mat);
    this.scene.add(this.starfield);
  }

  _buildBelts() {
    this.beltGroup = new THREE.Group();
    const makeBelt = (count, minAU, maxAU, ySpread, colorHex, opacity, size) => {
      const pos = new Float32Array(count * 3);
      let seed = Math.round(minAU * 1000) + 97;
      const rand = () => {
        seed = (seed * 48271) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < count; i++) {
        const rAU = minAU + Math.pow(rand(), 0.9) * (maxAU - minAU);
        const rScene = auToSceneRadius(rAU, this.scaleMode);
        const angle = rand() * Math.PI * 2;
        const y = (rand() - 0.5) * ySpread;
        pos[i * 3] = Math.cos(angle) * rScene;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(angle) * rScene;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: colorHex,
        size,
        map: this.particleTex,
        alphaTest: 0.02,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      return new THREE.Points(geo, mat);
    };

    // Main Asteroid Belt (2.2 – 3.3 AU) & Kuiper Belt (30 – 50 AU)
    this.mainBelt = makeBelt(1600, 2.2, 3.35, 1.35, '#94a3b8', 0.44, 0.24);
    this.kuiperBelt = makeBelt(1800, 31.0, 50.0, 4.5, '#64748b', 0.36, 0.42);
    this.beltGroup.add(this.mainBelt, this.kuiperBelt);
    this.scene.add(this.beltGroup);
  }

  _rebuildBeltsForScale() {
    this.scene.remove(this.beltGroup);
    this.mainBelt.geometry.dispose();
    this.kuiperBelt.geometry.dispose();
    this._buildBelts();
    this.beltGroup.visible = this.showBelts;
  }

  _buildEclipticGrid() {
    this.gridGroup = new THREE.Group();
    const auRings = [1, 2, 5, 10, 20, 30, 50, 100, 170];
    for (const au of auRings) {
      const r = auToSceneRadius(au, this.scaleMode);
      const pts = [];
      for (let s = 0; s <= 128; s++) {
        const a = (s / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, -0.05, Math.sin(a) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: au === 1 ? '#38bdf8' : '#334155',
        transparent: true,
        opacity: au === 1 ? 0.35 : 0.22,
      });
      this.gridGroup.add(new THREE.Line(geo, mat));
    }

    // Vernal Equinox & Ecliptic crosshairs
    const maxR = auToSceneRadius(175, this.scaleMode);
    for (let deg = 0; deg < 360; deg += 45) {
      const rad = (deg * Math.PI) / 180;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.05, 0),
        new THREE.Vector3(Math.cos(rad) * maxR, -0.05, Math.sin(rad) * maxR),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: deg === 0 ? '#38bdf8' : '#1e293b',
        transparent: true,
        opacity: deg === 0 ? 0.32 : 0.25,
      });
      this.gridGroup.add(new THREE.Line(geo, mat));
    }

    this.gridGroup.visible = this.showGrid;
    this.scene.add(this.gridGroup);
  }

  _rebuildGridForScale() {
    this.scene.remove(this.gridGroup);
    this._buildEclipticGrid();
  }

  _buildPlanets() {
    const sunCoronaTex = createRadialGlowTexture('#fffbeb', '#ffaa33', '#ff4500');

    for (const body of this.planetsData.bodies) {
      const group = new THREE.Group();
      group.userData = { type: 'planet', id: body.id, body };

      const tex = createPlanetTexture(body.id);
      const geo = new THREE.SphereGeometry(body.visualRadius, 48, 32);

      let mesh;
      if (body.id === 'sun') {
        const mat = new THREE.MeshBasicMaterial({ map: tex });
        mesh = new THREE.Mesh(geo, mat);
        // Inner hot corona + outer soft halo
        const innerHalo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: sunCoronaTex,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        innerHalo.scale.set(body.visualRadius * 4.4, body.visualRadius * 4.4, 1);
        group.add(innerHalo);

        const outerHalo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: sunCoronaTex,
            color: '#ff9642',
            transparent: true,
            opacity: 0.38,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        outerHalo.scale.set(body.visualRadius * 8.2, body.visualRadius * 8.2, 1);
        group.add(outerHalo);
      } else {
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: body.id === 'earth' ? 0.62 : 0.85,
          metalness: body.id === 'earth' ? 0.08 : 0.02,
          emissive: new THREE.Color(body.color),
          emissiveIntensity: 0.04,
        });
        mesh = new THREE.Mesh(geo, mat);
      }

      // Axial tilt container
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.z = ((body.axialTiltDeg || 0) * Math.PI) / 180;
      tiltGroup.add(mesh);

      // Earth cloud sphere + atmospheric rim glow
      if (body.id === 'earth') {
        const cloudGeo = new THREE.SphereGeometry(body.visualRadius * 1.018, 40, 28);
        const cloudMat = new THREE.MeshStandardMaterial({
          map: createEarthCloudsTexture(),
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        });
        const clouds = new THREE.Mesh(cloudGeo, cloudMat);
        tiltGroup.add(clouds);
        group.userData.clouds = clouds;

        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(body.visualRadius * 1.08, 36, 24),
          createAtmosphereMaterial('#4da6ff', 0.85, 3.0)
        );
        group.add(atmo);
      } else if (body.id === 'mars') {
        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(body.visualRadius * 1.06, 32, 20),
          createAtmosphereMaterial('#e87c4b', 0.48, 3.5)
        );
        group.add(atmo);
      } else if (body.id === 'venus') {
        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(body.visualRadius * 1.07, 32, 20),
          createAtmosphereMaterial('#f5d08a', 0.55, 3.2)
        );
        group.add(atmo);
      }

      // Planetary rings (Saturn & Uranus)
      if (body.hasRings) {
        const innerR = body.visualRadius * (body.ringInnerRatio || 1.35);
        const outerR = body.visualRadius * (body.ringOuterRatio || 2.35);
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96);
        // Remap UVs radially from inner edge (u=0) to outer edge (u=1)
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const rx = posAttr.getX(i);
          const ry = posAttr.getY(i);
          const dist = Math.hypot(rx, ry);
          const u = (dist - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        const ringMat = new THREE.MeshBasicMaterial({
          map: createPlanetaryRingTexture(body.id),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: body.id === 'saturn' ? 0.92 : 0.45,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        tiltGroup.add(ringMesh);
      }

      group.add(tiltGroup);
      group.userData.spinMesh = mesh;
      mesh.userData = { type: 'planet', id: body.id };
      this.pickableMeshes.push(mesh);
      this.planetMeshes.set(body.id, group);
      this.scene.add(group);

      // Heliocentric planet orbit line
      if (body.parentBody === 'sun' && body.elements) {
        this._createPlanetOrbitLine(body);
      }
    }

    // Lunar orbit circle around Earth (updated dynamically each frame)
    const moonCirclePts = [];
    for (let s = 0; s <= 72; s++) {
      const a = (s / 72) * Math.PI * 2;
      moonCirclePts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const moonOrbitGeo = new THREE.BufferGeometry().setFromPoints(moonCirclePts);
    const moonOrbitMat = new THREE.LineBasicMaterial({
      color: '#94a3b8',
      transparent: true,
      opacity: 0.32,
    });
    this.moonOrbitLine = new THREE.Line(moonOrbitGeo, moonOrbitMat);
    this.scene.add(this.moonOrbitLine);
  }

  _createPlanetOrbitLine(body) {
    const visEl = getHeliocentricVisualElements(body.elements, this.scaleMode);
    const scenePts = sampleVisualKeplerOrbitScene(visEl, 192).map(
      (s) => new THREE.Vector3(s.x, s.y, s.z)
    );
    const geo = new THREE.BufferGeometry().setFromPoints(scenePts);
    const mat = new THREE.LineBasicMaterial({
      color: body.orbitColor || '#475569',
      transparent: true,
      opacity: body.id === 'pluto' ? 0.16 : 0.26,
    });
    const line = new THREE.Line(geo, mat);
    line.visible = this.showPlanetOrbits;
    this.planetOrbitLines.set(body.id, line);
    this.scene.add(line);
  }

  _rebuildPlanetOrbits() {
    for (const [id, line] of this.planetOrbitLines) {
      this.scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
    this.planetOrbitLines.clear();
    for (const body of this.planetsData.bodies) {
      if (body.parentBody === 'sun' && body.elements) {
        this._createPlanetOrbitLine(body);
      }
    }
  }

  _buildObjectMarkers() {
    for (const obj of this.catalogData.objects) {
      const agColor = this.agenciesData[obj.agencies?.[0]]?.color || '#60a5fa';
      const marker = createObjectMarker(obj, agColor, this.beaconGlowTex);
      this.objectMarkers.set(obj.id, marker);
      this.pickableMeshes.push(marker.userData.hitMesh);
      this.scene.add(marker);
    }
  }

  _buildSelectionPathGroup() {
    this.selectedPathGroup = new THREE.Group();
    this.scene.add(this.selectedPathGroup);

    this.allMissionOrbitsGroup = new THREE.Group();
    this.allMissionOrbitsGroup.visible = this.showAllMissionOrbits;
    this.scene.add(this.allMissionOrbitsGroup);
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
  }

  /**
   * Draw the illuminated 3D orbital path or deep-space flyby trajectory for the currently selected object.
   */
  updateSelectedOrbitPath(jd) {
    this._clearGroup(this.selectedPathGroup);
    if (!this.selectedId || this.selectedType !== 'object') return;

    const obj = this.catalogData.objects.find((o) => o.id === this.selectedId);
    if (!obj) return;

    const { points, waypointMarkers } = sampleObjectPathScene(
      obj,
      this.planetsData,
      this.bodyStates,
      jd,
      this.scaleMode
    );
    if (!points || points.length < 2) return;

    const color = new THREE.Color(obj.accentColor || '#38bdf8');
    const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const geo = new THREE.BufferGeometry().setFromPoints(vecs);

    // Primary luminous orbit curve
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geo, mat);
    this.selectedPathGroup.add(line);

    // Subtle waypoint pips along deep-space trajectories (flybys, gravity assists)
    if (waypointMarkers && waypointMarkers.length > 0) {
      const pipGeo = new THREE.SphereGeometry(0.14, 10, 10);
      const pipMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      for (const wp of waypointMarkers) {
        const pip = new THREE.Mesh(pipGeo, pipMat);
        pip.position.set(wp.scene.x, wp.scene.y, wp.scene.z);
        this.selectedPathGroup.add(pip);
      }
    }

    // For Lagrange L1/L2 missions, draw subtle tether line from Earth to the Lagrange halo
    if (obj.ephemeris.model === 'lagrange') {
      const earth = this.bodyStates.get('earth');
      const st = this.objectStates.get(obj.id);
      if (earth && st) {
        const tetherGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(earth.scene.x, earth.scene.y, earth.scene.z),
          new THREE.Vector3(st.scene.x, st.scene.y, st.scene.z),
        ]);
        const tetherMat = new THREE.LineDashedMaterial({
          color,
          dashSize: 0.18,
          gapSize: 0.14,
          transparent: true,
          opacity: 0.55,
        });
        const tether = new THREE.Line(tetherGeo, tetherMat);
        tether.computeLineDistances();
        this.selectedPathGroup.add(tether);
      }
    }
  }

  /**
   * Optionally render all heliocentric mission & small-body orbits dimly in background.
   */
  rebuildAllMissionOrbits(jd) {
    this._clearGroup(this.allMissionOrbitsGroup);
    if (!this.showAllMissionOrbits) return;

    for (const obj of this.catalogData.objects) {
      if (!this.visibleObjectIds.has(obj.id)) continue;
      if (obj.ephemeris.model !== 'keplerian' && obj.ephemeris.model !== 'trajectory') continue;
      const { points } = sampleObjectPathScene(obj, this.planetsData, this.bodyStates, jd, this.scaleMode);
      if (points.length < 2) continue;
      const geo = new THREE.BufferGeometry().setFromPoints(
        points.map((p) => new THREE.Vector3(p.x, p.y, p.z))
      );
      const mat = new THREE.LineBasicMaterial({
        color: obj.accentColor || '#60a5fa',
        transparent: true,
        opacity: 0.24,
      });
      this.allMissionOrbitsGroup.add(new THREE.Line(geo, mat));
    }
  }

  /**
   * Recompute all planet and mission 3D positions for the given Julian Date.
   */
  updateSimulation(jd) {
    this.currentJd = jd;
    this.bodyStates = computeBodyStates(this.planetsData, jd, this.scaleMode);

    // Update planets
    for (const [id, state] of this.bodyStates) {
      const group = this.planetMeshes.get(id);
      if (!group) continue;
      group.position.set(state.scene.x, state.scene.y, state.scene.z);

      // Gentle axial rotation
      const spinMesh = group.userData.spinMesh;
      if (spinMesh) {
        const rotHours = state.body.rotationPeriodHours || 24;
        spinMesh.rotation.y = (jd * 24 / rotHours) * 0.25;
      }
      if (group.userData.clouds) {
        group.userData.clouds.rotation.y = jd * 0.32;
      }
    }

    // Update Moon's orbit ring centered on Earth
    const earth = this.bodyStates.get('earth');
    const moon = this.bodyStates.get('moon');
    if (earth && moon && this.moonOrbitLine) {
      this.moonOrbitLine.position.set(earth.scene.x, earth.scene.y, earth.scene.z);
      const rMoon = moon.localVisualOrbit || 1.78;
      this.moonOrbitLine.scale.set(rMoon, 1, rMoon);
      this.moonOrbitLine.visible = this.showPlanetOrbits;
    }

    // Update spacecraft & small bodies
    this.objectStates.clear();
    for (const obj of this.catalogData.objects) {
      const st = computeObjectState(obj, this.planetsData, this.bodyStates, jd, this.scaleMode);
      this.objectStates.set(obj.id, st);

      const marker = this.objectMarkers.get(obj.id);
      if (!marker) continue;

      const isVisible = this.visibleObjectIds.has(obj.id);
      marker.visible = isVisible;
      marker.position.set(st.scene.x, st.scene.y, st.scene.z);

      // Dim slightly if pre-launch
      const sprite = marker.userData.glowSprite;
      if (sprite) {
        sprite.material.opacity = st.preLaunch ? 0.18 : obj.id === this.selectedId ? 0.95 : 0.62;
      }

      // Orient comet tail away from Sun
      if (marker.userData.cometTail) {
        const away = new THREE.Vector3(st.scene.x, st.scene.y, st.scene.z).normalize();
        const target = new THREE.Vector3(st.scene.x, st.scene.y, st.scene.z).add(away);
        marker.userData.cometTail.lookAt(target);
        // Scale tail brighter when closer to the Sun
        const activity = Math.max(0.35, Math.min(2.2, 4.5 / Math.max(0.6, st.distSunAU)));
        marker.userData.cometTail.scale.set(1, 1, activity);
      }
    }

    // If selected object is planetocentric/lagrange, refresh its moving local orbit curve
    if (this.selectedId && this.selectedType === 'object') {
      const selObj = this.catalogData.objects.find((o) => o.id === this.selectedId);
      if (selObj && (selObj.ephemeris.model === 'planetocentric' || selObj.ephemeris.model === 'lagrange')) {
        this.updateSelectedOrbitPath(jd);
      }
    }

    // Dynamic target tracking when locked onto a moving target
    if (this.followTarget && this.selectedId && !this.flight) {
      const curPos = this.getTargetScenePosition(this.selectedType, this.selectedId);
      if (curPos) {
        if (this.lastFollowPos) {
          const dx = curPos.x - this.lastFollowPos.x;
          const dy = curPos.y - this.lastFollowPos.y;
          const dz = curPos.z - this.lastFollowPos.z;
          this.controls.target.x += dx;
          this.controls.target.y += dy;
          this.controls.target.z += dz;
          this.camera.position.x += dx;
          this.camera.position.y += dy;
          this.camera.position.z += dz;
        }
        this.lastFollowPos = curPos.clone();
      }
    }
  }

  getTargetScenePosition(type, id) {
    if (type === 'planet') {
      const st = this.bodyStates.get(id);
      return st ? new THREE.Vector3(st.scene.x, st.scene.y, st.scene.z) : null;
    }
    const st = this.objectStates.get(id);
    return st ? new THREE.Vector3(st.scene.x, st.scene.y, st.scene.z) : null;
  }

  /**
   * Smoothly animate the camera from its current point in space to a target position & look-at.
   */
  flyTo(targetPos, cameraOffset, durationSec = 1.15) {
    const endTarget = targetPos.clone();
    const endCam = endTarget.clone().add(cameraOffset);
    this.flight = {
      startTime: performance.now(),
      durationMs: durationSec * 1000,
      startCam: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endCam,
      endTarget,
    };
    this.lastFollowPos = endTarget.clone();
  }

  /**
   * Select an object or planet, illuminate its orbital path, and fly the camera to frame it gracefully.
   */
  selectTarget(type, id, { animate = true } = {}) {
    this.selectedType = type;
    this.selectedId = id;
    this.lastFollowPos = null;

    // Reset planet orbit highlight opacities
    for (const [pid, line] of this.planetOrbitLines) {
      const isSel = type === 'planet' && pid === id;
      line.material.opacity = isSel ? 0.85 : pid === 'pluto' ? 0.16 : 0.26;
    }

    this.updateSelectedOrbitPath(this.currentJd);

    if (!id) return;

    const pos = this.getTargetScenePosition(type, id);
    if (!pos) return;

    if (animate) {
      let dist = 9.0;
      let elev = 4.2;

      if (type === 'planet') {
        const body = this.bodyStates.get(id)?.body;
        const vr = body?.visualRadius || 1;
        dist = id === 'sun' ? 42 : Math.max(4.2, vr * 5.8);
        elev = dist * 0.45;
      } else {
        const obj = this.catalogData.objects.find((o) => o.id === id);
        if (obj?.ephemeris.model === 'surface') {
          const parent = this.bodyStates.get(obj.ephemeris.parentBody);
          const pvr = parent?.visualRadius || 0.8;
          dist = Math.max(2.6, pvr * 4.4);
          elev = dist * 0.42;
        } else if (obj?.ephemeris.model === 'planetocentric') {
          const parent = this.bodyStates.get(obj.ephemeris.parentBody);
          const pvr = parent?.visualRadius || 0.8;
          const parentDist = parent
            ? pos.distanceTo(new THREE.Vector3(parent.scene.x, parent.scene.y, parent.scene.z))
            : pvr * 2;
          dist = Math.max(2.8, pvr * 4.6, parentDist * 2.15);
          elev = dist * 0.44;
        } else if (obj?.ephemeris.model === 'lagrange') {
          dist = 5.4;
          elev = 2.6;
        } else {
          // Heliocentric or deep-space probe: frame nicely showing orbital context
          const r = pos.length();
          dist = Math.max(8.5, Math.min(28, r * 0.22));
          elev = dist * 0.48;
        }
      }

      // Compute graceful approach vector angled from current camera direction
      const dir = new THREE.Vector3().subVectors(this.camera.position, pos);
      dir.y = 0;
      if (dir.lengthSq() < 0.01) dir.set(1, 0, 1);
      dir.normalize();
      const offset = new THREE.Vector3(dir.x * dist, elev, dir.z * dist);
      this.flyTo(pos, offset, 1.15);
    }
  }

  /**
   * Quick View presets — including "Top-Down" Ecliptic North view framing any selected tracked object!
   */
  applyQuickView(presetName) {
    if (presetName === 'top-down') {
      // Top-down ecliptic north view framing the Sun + currently selected object (or entire solar system)
      this.setShowGrid(true);
      if (this.selectedId) {
        const pos = this.getTargetScenePosition(this.selectedType, this.selectedId);
        if (pos) {
          const r = pos.length();
          // If object is close to Earth/Mars/Moon, either frame Sun+Object or overhead system view
          const span = Math.max(28, r * 1.65);
          const mid = pos.clone().multiplyScalar(0.35);
          this.flyTo(mid, new THREE.Vector3(0, span * 1.62, 0.01), 1.1);
          return;
        }
      }
      this.flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 165, 0.01), 1.1);
    } else if (presetName === 'top-down-selected') {
      // Tight top-down centered directly over the selected object/system
      const pos = this.selectedId
        ? this.getTargetScenePosition(this.selectedType, this.selectedId)
        : new THREE.Vector3(0, 0, 0);
      const target = pos || new THREE.Vector3(0, 0, 0);
      const height = this.selectedId ? 14 : 165;
      this.flyTo(target, new THREE.Vector3(0, height, 0.01), 1.0);
    } else if (presetName === 'overview') {
      this.selectedId = null;
      this.selectedType = null;
      this.updateSelectedOrbitPath(this.currentJd);
      this.flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(34, 42, 66), 1.2);
    } else if (presetName === 'inner') {
      this.flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(12, 22, 34), 1.1);
    } else if (presetName === 'outer') {
      this.flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(48, 72, 118), 1.25);
    } else if (presetName === 'interstellar') {
      this.flyTo(new THREE.Vector3(-40, 20, 20), new THREE.Vector3(120, 160, 230), 1.35);
    } else if (presetName === 'earth-system') {
      this.selectTarget('planet', 'earth', { animate: false });
      const e = this.bodyStates.get('earth');
      if (e) this.flyTo(new THREE.Vector3(e.scene.x, e.scene.y, e.scene.z), new THREE.Vector3(3.2, 3.0, 4.8), 1.1);
    } else if (presetName === 'mars-fleet') {
      this.selectTarget('planet', 'mars', { animate: false });
      const m = this.bodyStates.get('mars');
      if (m) this.flyTo(new THREE.Vector3(m.scene.x, m.scene.y, m.scene.z), new THREE.Vector3(2.2, 1.9, 3.2), 1.1);
    }
  }

  setScaleMode(mode) {
    if (this.scaleMode === mode) return;
    this.scaleMode = mode;
    this._rebuildPlanetOrbits();
    this._rebuildBeltsForScale();
    this._rebuildGridForScale();
    this.updateSimulation(this.currentJd);
    this.updateSelectedOrbitPath(this.currentJd);
    this.rebuildAllMissionOrbits(this.currentJd);
  }

  setShowPlanetOrbits(val) {
    this.showPlanetOrbits = val;
    for (const line of this.planetOrbitLines.values()) line.visible = val;
    if (this.moonOrbitLine) this.moonOrbitLine.visible = val;
  }

  setShowAllMissionOrbits(val) {
    this.showAllMissionOrbits = val;
    this.allMissionOrbitsGroup.visible = val;
    if (val) this.rebuildAllMissionOrbits(this.currentJd);
  }

  setShowBelts(val) {
    this.showBelts = val;
    this.beltGroup.visible = val;
  }

  setShowGrid(val) {
    this.showGrid = val;
    this.gridGroup.visible = val;
  }

  setVisibleObjects(idSet) {
    this.visibleObjectIds = idSet;
    for (const [id, marker] of this.objectMarkers) {
      marker.visible = idSet.has(id);
    }
    if (this.showAllMissionOrbits) this.rebuildAllMissionOrbits(this.currentJd);
  }

  _bindEvents() {
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);

    const dom = this.renderer.domElement;

    // Prevent iOS Safari native pinch-zoom gesture from hijacking 2-finger pinch on the 3D map
    const blockGesture = (e) => e.preventDefault();
    dom.addEventListener('gesturestart', blockGesture, { passive: false });
    dom.addEventListener('gesturechange', blockGesture, { passive: false });
    dom.addEventListener('gestureend', blockGesture, { passive: false });
    dom.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length >= 2) e.preventDefault();
      },
      { passive: false }
    );

    dom.addEventListener('pointerdown', (e) => {
      this.activePointers.add(e.pointerId);
      if (this.activePointers.size > 1) {
        // Multi-touch pinch/pan in progress — never treat finger lift as an accidental tap
        this.hadMultiTouch = true;
        this.pointerDownPos = null;
        return;
      }
      this.hadMultiTouch = false;
      this.pointerDownPos = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const labelHit = this.hitTestLabel ? this.hitTestLabel(e.clientX, e.clientY) : null;
      let hit = labelHit;
      if (!hit) {
        const rect = dom.getBoundingClientRect();
        this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        hit = this._pick();
      }
      const newHover = hit ? `${hit.type}:${hit.id}` : null;
      if (newHover !== this.hoveredId) {
        this.hoveredId = newHover;
        dom.style.cursor = hit ? 'pointer' : 'grab';
        if (this.onHover) this.onHover(hit);
      }
    });

    const handlePointerEnd = (e, isCancel) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size > 0) return;
      if (isCancel || this.hadMultiTouch || !this.pointerDownPos) {
        this.pointerDownPos = null;
        this.hadMultiTouch = false;
        return;
      }
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      this.pointerDownPos = null;
      const tapSlop = e.pointerType === 'touch' ? 12 : 6;
      if (Math.hypot(dx, dy) > tapSlop) return; // Camera orbit/pan drag, not a tap

      const labelHit = this.hitTestLabel ? this.hitTestLabel(e.clientX, e.clientY) : null;
      if (labelHit && this.onSelect) {
        this.onSelect(labelHit.type, labelHit.id);
        return;
      }

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = this._pick();
      if (hit && this.onSelect) {
        this.onSelect(hit.type, hit.id);
      }
    };

    dom.addEventListener('pointerup', (e) => handlePointerEnd(e, false));
    dom.addEventListener('pointercancel', (e) => handlePointerEnd(e, true));
  }

  /**
   * Smooth incremental zoom helper for mobile + / - buttons.
   */
  zoomBy(factor) {
    this.flight = null;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const nextLen = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, offset.length() * factor));
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  _pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const activePickables = this.pickableMeshes.filter((m) => {
      let cur = m;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });
    const hits = this.raycaster.intersectObjects(activePickables, false);
    if (hits.length === 0) return null;
    // Prefer spacecraft markers over background planets if close
    const objHit = hits.find((h) => h.object.userData.type === 'object');
    const chosen = objHit || hits[0];
    return { type: chosen.object.userData.type, id: chosen.object.userData.id };
  }

  /**
   * Project world 3D position into 2D viewport pixel coords for the HUD label manager.
   */
  projectToScreen(vec3) {
    const v = vec3.clone().project(this.camera);
    if (v.z > 1) return null; // Behind camera
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      depth: v.z,
    };
  }

  start() {
    const animate = () => {
      this._rafId = requestAnimationFrame(animate);
      const elapsed = this.clock.getElapsedTime();

      // Advance camera flight animation if active
      if (this.flight) {
        const rawT = (performance.now() - this.flight.startTime) / this.flight.durationMs;
        if (rawT >= 1) {
          this.camera.position.copy(this.flight.endCam);
          this.controls.target.copy(this.flight.endTarget);
          this.flight = null;
        } else {
          const t = easeInOutCubic(rawT);
          this.camera.position.lerpVectors(this.flight.startCam, this.flight.endCam, t);
          this.controls.target.lerpVectors(this.flight.startTarget, this.flight.endTarget, t);
        }
      }

      this.controls.update();

      // Adaptive marker scale & subtle pulse so beacons stay crisp from closeup Mars rovers to 400-unit interstellar views
      const camPos = this.camera.position;
      for (const [id, marker] of this.objectMarkers) {
        if (!marker.visible) continue;
        const dist = camPos.distanceTo(marker.position);
        const isSel = this.selectedType === 'object' && this.selectedId === id;
        const isHov = this.hoveredId === `object:${id}`;
        const adaptive = Math.max(0.085, Math.min(3.4, dist * 0.0155));
        const boost = isSel ? 1.28 : isHov ? 1.15 : 1.0;
        marker.scale.setScalar(adaptive * boost);

        // Reduce sprite halo intensity when zoomed in close so planet surface detail stays sharp
        const sprite = marker.userData.glowSprite;
        if (sprite) {
          const st = this.objectStates.get(id);
          const closeFade = Math.max(0.32, Math.min(1.0, (dist - 1.5) / 6.0));
          const baseOp = st?.preLaunch ? 0.16 : isSel ? 0.85 : 0.56;
          sprite.material.opacity = baseOp * closeFade;
        }

        if (marker.userData.billboardPart) {
          marker.userData.billboardPart.quaternion.copy(this.camera.quaternion);
        }
        if (marker.userData.spinPart) {
          marker.userData.spinPart.rotation.y = elapsed * 0.6;
          marker.userData.spinPart.rotation.x = elapsed * 0.35;
        }
        const selRing = marker.userData.selectRing;
        if (selRing) {
          selRing.quaternion.copy(this.camera.quaternion);
          if (isSel) {
            const pulse = 1.0 + 0.18 * Math.sin(elapsed * 4.2);
            selRing.scale.setScalar(pulse);
            selRing.material.opacity = 0.88;
          } else if (isHov) {
            selRing.scale.setScalar(1.05);
            selRing.material.opacity = 0.55;
          } else {
            selRing.material.opacity = 0.0;
          }
        }
      }

      this.renderer.render(this.scene, this.camera);
      if (this.onFrame) this.onFrame(elapsed);
    };
    animate();
  }

  stop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }
}
