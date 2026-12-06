/**
 * Procedural Holographic 3D Markers for Scientific Missions & Small Bodies.
 * Lightweight geometric emblems (no heavy per-spacecraft GLTF meshes) that remain crisp,
 * agency/category distinguishable, and easy to click at any zoom level.
 */

import * as THREE from 'three';

const SHARED_GEO = {
  octa: new THREE.OctahedronGeometry(0.16, 0),
  diamond: new THREE.OctahedronGeometry(0.13, 0),
  hexRing: new THREE.RingGeometry(0.19, 0.23, 6),
  thinRing: new THREE.RingGeometry(0.21, 0.24, 28),
  selectRing: new THREE.RingGeometry(0.31, 0.345, 48),
  cone: new THREE.ConeGeometry(0.11, 0.28, 4),
  boxCrossA: new THREE.BoxGeometry(0.34, 0.045, 0.065),
  boxCrossB: new THREE.BoxGeometry(0.065, 0.045, 0.34),
  rock: new THREE.IcosahedronGeometry(0.15, 0),
  cometCore: new THREE.SphereGeometry(0.13, 12, 12),
  cometTail: new THREE.ConeGeometry(0.16, 1.5, 12, 1, true),
  hitSphere: new THREE.SphereGeometry(0.62, 8, 8),
};

// Orient comet tail so its apex starts at origin and fans out along +Z
SHARED_GEO.cometTail.translate(0, 0.8, 0);
SHARED_GEO.cometTail.rotateX(Math.PI / 2);

const HIT_MAT = new THREE.MeshBasicMaterial({ visible: false });

export function createObjectMarker(obj, agencyColorHex, glowTexture) {
  const color = new THREE.Color(obj.accentColor || agencyColorHex || '#60a5fa');
  const group = new THREE.Group();
  group.userData = { type: 'object', id: obj.id, object: obj };

  const coreMat = new THREE.MeshBasicMaterial({ color });
  const brightMat = new THREE.MeshBasicMaterial({
    color: color.clone().lerp(new THREE.Color('#ffffff'), 0.42),
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
  });

  // Category-specific crisp emblem
  if (obj.category === 'telescope') {
    const core = new THREE.Mesh(SHARED_GEO.diamond, brightMat);
    const hex = new THREE.Mesh(SHARED_GEO.hexRing, ringMat);
    group.add(core, hex);
    group.userData.billboardPart = hex;
  } else if (obj.category === 'rover' || obj.category === 'lander') {
    const beacon = new THREE.Mesh(SHARED_GEO.cone, brightMat);
    beacon.rotation.x = Math.PI;
    const baseRing = new THREE.Mesh(SHARED_GEO.thinRing, ringMat);
    baseRing.rotation.x = Math.PI / 2;
    group.add(beacon, baseRing);
  } else if (obj.category === 'station') {
    const a = new THREE.Mesh(SHARED_GEO.boxCrossA, brightMat);
    const b = new THREE.Mesh(SHARED_GEO.boxCrossB, coreMat);
    const ring = new THREE.Mesh(SHARED_GEO.thinRing, ringMat);
    group.add(a, b, ring);
    group.userData.billboardPart = ring;
  } else if (obj.category === 'comet') {
    const core = new THREE.Mesh(SHARED_GEO.cometCore, brightMat);
    const tailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#7dd3fc'),
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tail = new THREE.Mesh(SHARED_GEO.cometTail, tailMat);
    group.add(core, tail);
    group.userData.cometTail = tail;
  } else if (obj.category === 'asteroid' || obj.category === 'dwarf_planet') {
    const rockMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.9,
      metalness: obj.id === 'asteroid-psyche' ? 0.55 : 0.1,
      emissive: color,
      emissiveIntensity: 0.25,
    });
    const rock = new THREE.Mesh(SHARED_GEO.rock, rockMat);
    group.add(rock);
    group.userData.spinPart = rock;
  } else if (obj.category === 'interstellar' || obj.category === 'flyby' || obj.category === 'solar_probe') {
    const needle = new THREE.Mesh(SHARED_GEO.cone, brightMat);
    needle.rotation.x = Math.PI / 2;
    const halo = new THREE.Mesh(SHARED_GEO.thinRing, ringMat);
    group.add(needle, halo);
    group.userData.billboardPart = halo;
  } else {
    // Orbiter & sample_return
    const body = new THREE.Mesh(SHARED_GEO.octa, brightMat);
    const ring = new THREE.Mesh(SHARED_GEO.thinRing, ringMat);
    group.add(body, ring);
    group.userData.billboardPart = ring;
  }

  // Soft radial beacon sprite so distant probes stay discoverable against deep space
  const spriteMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(1.05, 1.05, 1);
  group.add(sprite);
  group.userData.glowSprite = sprite;

  // Selection / hover pulsing reticle
  const selectMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffffff'),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
  });
  const selectRing = new THREE.Mesh(SHARED_GEO.selectRing, selectMat);
  group.add(selectRing);
  group.userData.selectRing = selectRing;

  // Generous invisible hit sphere for smooth pointer picking
  const hitMesh = new THREE.Mesh(SHARED_GEO.hitSphere, HIT_MAT);
  hitMesh.userData = { type: 'object', id: obj.id };
  group.add(hitMesh);
  group.userData.hitMesh = hitMesh;

  return group;
}
