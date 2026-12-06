/**
 * Procedural High-Resolution Planet, Ring, Cloud, and Corona Texture Generator
 * Uses deterministic value/fBM noise on HTML5 Canvas so every body renders with
 * rich surface geology, cloud bands, polar ice, and ring structure — zero external image dependencies.
 */

import * as THREE from 'three';

function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed, octaves = 5) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    val += amp * smoothNoise(x * freq, y * freq, seed + o * 31);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

function lerpColor(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

function makeCanvasTexture(width, height, drawFn, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  return tex;
}

/**
 * Generate planet albedo texture based on body ID.
 */
export function createPlanetTexture(bodyId) {
  const W = 512;
  const H = 256;

  return makeCanvasTexture(W, H, (ctx) => {
    const img = ctx.createImageData(W, H);
    const data = img.data;

    for (let y = 0; y < H; y++) {
      const v = y / H; // 0 = north pole, 1 = south pole
      const lat = (0.5 - v) * Math.PI; // [-pi/2, pi/2]
      const absLat = Math.abs(lat) / (Math.PI / 2);

      for (let x = 0; x < W; x++) {
        const u = x / W;
        const lon = u * Math.PI * 2;
        // Seamless spherical coordinates for noise
        const nx = Math.cos(lat) * Math.cos(lon) * 2.5 + 4.0;
        const ny = Math.cos(lat) * Math.sin(lon) * 2.5 + 4.0;
        const nz = Math.sin(lat) * 2.5 + 4.0;

        let rgb = [180, 180, 180];

        if (bodyId === 'sun') {
          const gran = fbm(nx * 3.2 + nz, ny * 3.2 - nz, 11, 5);
          const hot = fbm(nx * 7.5, ny * 7.5 + nz * 2.0, 29, 3);
          rgb = lerpColor([235, 95, 18], [255, 224, 120], gran * 0.72 + hot * 0.35);
          if (hot > 0.72) rgb = lerpColor(rgb, [255, 250, 220], (hot - 0.72) * 2.5);
        } else if (bodyId === 'mercury') {
          const base = fbm(nx * 2.6, ny * 2.6 + nz, 41, 5);
          const craters = fbm(nx * 9.0, ny * 9.0 + nz * 3.0, 53, 3);
          const tone = base * 0.75 + (craters > 0.68 ? -0.18 : craters * 0.25);
          rgb = lerpColor([92, 86, 82], [186, 178, 168], tone);
        } else if (bodyId === 'venus') {
          const swirl = fbm(nx * 1.4 + Math.sin(lat * 4) * 0.4, ny * 1.4 + nz * 2.2, 67, 5);
          const band = 0.5 + 0.5 * Math.sin(lat * 9.0 + swirl * 3.5);
          rgb = lerpColor([194, 151, 88], [244, 221, 168], swirl * 0.6 + band * 0.4);
        } else if (bodyId === 'earth') {
          const cont = fbm(nx * 1.35 + nz * 0.5, ny * 1.35 - nz * 0.5, 101, 5);
          const detail = fbm(nx * 4.5, ny * 4.5 + nz * 2.0, 113, 4);
          if (absLat > 0.84 + (detail - 0.5) * 0.14) {
            rgb = [235, 243, 252]; // Polar ice
          } else if (cont > 0.515) {
            // Landmass: lush green to arid desert to mountain rock
            const arid = Math.max(0, 1 - Math.abs(absLat - 0.32) * 3.2) * detail;
            const forest = lerpColor([38, 98, 52], [82, 134, 62], detail);
            const desert = lerpColor([178, 152, 98], [204, 174, 118], detail);
            rgb = lerpColor(forest, desert, Math.min(1, arid * 1.55));
            if (cont > 0.73) rgb = lerpColor(rgb, [145, 138, 132], (cont - 0.73) * 3.5);
          } else {
            // Deep ocean to shallow coastal shelf
            const shallow = Math.max(0, (cont - 0.42) / 0.095);
            rgb = lerpColor([12, 42, 96], [28, 112, 178], shallow);
          }
        } else if (bodyId === 'moon') {
          const mare = fbm(nx * 1.8, ny * 1.8 + nz, 131, 5);
          const reg = fbm(nx * 7.0, ny * 7.0 + nz * 2.5, 149, 4);
          const isMare = mare < 0.44 ? 0.35 : 0.82;
          rgb = lerpColor([90, 93, 99], [204, 208, 214], isMare * 0.7 + reg * 0.32);
        } else if (bodyId === 'mars') {
          const terrain = fbm(nx * 1.8 + nz * 0.4, ny * 1.8 - nz * 0.3, 173, 5);
          const basalt = fbm(nx * 3.5, ny * 3.5 + nz * 1.5, 191, 4);
          if (absLat > 0.89 + (basalt - 0.5) * 0.08) {
            rgb = [242, 232, 224]; // Polar ice caps
          } else {
            const rust = lerpColor([154, 62, 34], [224, 126, 74], terrain);
            rgb = lerpColor(rust, [94, 48, 36], basalt < 0.42 ? (0.42 - basalt) * 1.8 : 0);
          }
        } else if (bodyId === 'jupiter') {
          const turb = fbm(nx * 2.6, ny * 2.6 + nz * 5.0, 211, 5);
          const bands = Math.sin(lat * 18.0 + turb * 2.8) * 0.5 + 0.5;
          const fine = Math.sin(lat * 42.0 - turb * 4.0) * 0.5 + 0.5;
          let col = lerpColor([164, 114, 78], [238, 222, 196], bands * 0.72 + fine * 0.28);
          if (absLat > 0.68) col = lerpColor(col, [128, 124, 130], (absLat - 0.68) * 2.2);
          // Great Red Spot near 22 deg South
          const dLat = (lat + 0.38) / 0.14;
          const dLon = ((lon - 2.2 + Math.PI * 3) % (Math.PI * 2) - Math.PI) / 0.28;
          const grs = dLat * dLat + dLon * dLon;
          if (grs < 1.0) {
            const swirlRing = 1 - Math.sqrt(grs);
            col = lerpColor(col, [198, 78, 48], Math.pow(swirlRing, 0.7) * 0.88);
          }
          rgb = col;
        } else if (bodyId === 'saturn') {
          const turb = fbm(nx * 1.8, ny * 1.8 + nz * 4.0, 239, 4);
          const bands = Math.sin(lat * 20.0 + turb * 1.5) * 0.5 + 0.5;
          rgb = lerpColor([188, 162, 112], [242, 226, 178], bands * 0.75 + turb * 0.25);
          if (absLat > 0.72) rgb = lerpColor(rgb, [142, 152, 148], (absLat - 0.72) * 2.4);
        } else if (bodyId === 'uranus') {
          const haze = fbm(nx * 1.5, ny * 1.5 + nz * 2.0, 271, 3);
          const band = Math.sin(lat * 8.0) * 0.5 + 0.5;
          rgb = lerpColor([104, 206, 218], [176, 240, 246], band * 0.55 + haze * 0.45);
        } else if (bodyId === 'neptune') {
          const storm = fbm(nx * 2.4, ny * 2.4 + nz * 3.5, 307, 4);
          const band = Math.sin(lat * 14.0 + storm * 2.4) * 0.5 + 0.5;
          rgb = lerpColor([36, 72, 198], [88, 138, 250], band * 0.65 + storm * 0.35);
          // High-altitude white methane cirrus streaks
          if (storm > 0.74 && absLat < 0.6) {
            rgb = lerpColor(rgb, [205, 228, 255], (storm - 0.74) * 2.8);
          }
        } else if (bodyId === 'pluto') {
          const base = fbm(nx * 2.0, ny * 2.0 + nz, 337, 4);
          let col = lerpColor([136, 98, 78], [218, 196, 172], base);
          // Bright Sputnik Planitia nitrogen-ice heart
          const dLat = (lat - 0.15) / 0.42;
          const dLon = ((lon - 3.1 + Math.PI * 3) % (Math.PI * 2) - Math.PI) / 0.52;
          const heart = dLat * dLat + dLon * dLon;
          if (heart < 1.0) {
            col = lerpColor(col, [242, 234, 220], (1 - heart) * 0.85);
          }
          rgb = col;
        }

        const idx = (y * W + x) * 4;
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

/**
 * Translucent swirling cloud sphere texture for Earth.
 */
export function createEarthCloudsTexture() {
  const W = 512;
  const H = 256;
  return makeCanvasTexture(W, H, (ctx) => {
    const img = ctx.createImageData(W, H);
    const data = img.data;
    for (let y = 0; y < H; y++) {
      const lat = (0.5 - y / H) * Math.PI;
      for (let x = 0; x < W; x++) {
        const lon = (x / W) * Math.PI * 2;
        const nx = Math.cos(lat) * Math.cos(lon) * 3.0 + 9.0;
        const ny = Math.cos(lat) * Math.sin(lon) * 3.0 + 9.0;
        const nz = Math.sin(lat) * 3.0 + 9.0;
        const c = fbm(nx + Math.sin(lat * 5) * 0.3, ny + nz, 401, 5);
        const alpha = Math.max(0, Math.min(255, Math.round((c - 0.47) * 580)));
        const idx = (y * W + x) * 4;
        data[idx] = 248;
        data[idx + 1] = 252;
        data[idx + 2] = 255;
        data[idx + 3] = alpha;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

/**
 * Radial translucent planetary ring texture (Saturn Cassini Division or Uranus faint ice rings).
 */
export function createPlanetaryRingTexture(bodyId = 'saturn') {
  const W = 512;
  const H = 32;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  for (let x = 0; x < W; x++) {
    const t = x / (W - 1); // 0 = inner edge, 1 = outer edge
    let r = 225, g = 205, b = 165, a = 0;

    if (bodyId === 'saturn') {
      const ripple = 0.85 + 0.15 * Math.sin(t * 140) * Math.cos(t * 47);
      if (t < 0.16) {
        // Faint dusky C ring
        a = (t / 0.16) * 0.25 * ripple;
        r = 165; g = 152; b = 132;
      } else if (t < 0.56) {
        // Dense luminous B ring
        a = (0.72 + 0.22 * Math.sin((t - 0.16) * 28)) * ripple;
        r = 236; g = 218; b = 178;
      } else if (t < 0.635) {
        // Cassini Division gap
        a = 0.04;
      } else if (t < 0.91) {
        // A ring with Encke Gap at ~0.83
        const encke = Math.abs(t - 0.83) < 0.012 ? 0.08 : 1.0;
        a = 0.56 * ripple * encke;
        r = 212; g = 198; b = 172;
      } else if (t > 0.95 && t < 0.975) {
        // Narrow F ring
        a = 0.35;
        r = 235; g = 225; b = 205;
      }
    } else {
      // Uranus subtle pale cyan ice rings
      const bands = Math.sin(t * 75) > 0.55 ? 0.32 : 0.05;
      r = 165; g = 230; b = 240;
      a = bands * (1 - Math.abs(t - 0.5) * 1.4);
    }

    ctx.fillStyle = `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
    ctx.fillRect(x, 0, 1, H);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Radial volumetric glow sprite texture for the Sun corona & glowing beacons.
 */
export function createRadialGlowTexture(innerHex = '#fff8dc', midHex = '#ffb347', outerHex = '#ff5e1a') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerHex);
  g.addColorStop(0.18, innerHex);
  g.addColorStop(0.42, midHex);
  g.addColorStop(0.72, outerHex + '55');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp circular soft-dot sprite texture for starfield and Asteroid/Kuiper belt points
 * (prevents WebGL PointsMaterial from rendering blocky squares when zoomed in).
 */
export function createSoftParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Fresnel atmospheric rim-glow ShaderMaterial (Earth blue haze, Mars dusty orange, Venus golden).
 */
export function createAtmosphereMaterial(hexColor, intensity = 0.72, power = 3.2) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(dot(vNormal, vViewDir), 0.0);
        float glow = pow(rim, uPower) * uIntensity;
        gl_FragColor = vec4(uColor, glow);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}
