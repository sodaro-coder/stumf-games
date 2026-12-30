// Weather and time-of-day variants for any map (host picks; everyone in the lobby gets the same), and the falling
// rain / snow drawn around the camera (one draw call; skipped on Potato).
import * as THREE from '../sdk/three.module.min.js';

export const WEATHER = {
  day: { name: 'Day' },
  dusk: { name: 'Dusk', photo: 'sunset', sky: 0x9a7aa8, fog: 0xd8a888, sunColor: 0xffb070, amb: [0xb8a0c8, 0x6a4a3a], sunDir: [0.85, 0.28, 0.35], sunI: 1.9, ambI: 1.0 },
  night: { name: 'Night', photo: 'night', photoTint: [0.5, 0.6, 1.0], sky: 0x0b1230, fog: 0x141c34, sunColor: 0x9fb4ff, amb: [0x3a4a78, 0x14121a], sunDir: [0.3, 0.75, -0.4], sunI: 1.15, ambI: 1.0, fogNear: 8, fogFar: 70 },
  fog: { name: 'Fog', photo: 'misty', sky: 0xb8c0c8, fog: 0xc4ccd2, sunColor: 0xe0e6ee, amb: [0xd0d8e0, 0x80868c], sunI: 1.1, ambI: 1.5, fogNear: 4, fogFar: 34 },
  rain: { name: 'Rain', photo: 'overcast', sky: 0x7c8692, fog: 0x8c96a0, sunColor: 0xc8d2dc, amb: [0xa8b4c2, 0x50565c], sunI: 1.0, ambI: 1.35, fogNear: 6, fogFar: 55, wet: 4.2, precip: 'rain' },
  snow: { name: 'Snow', photo: 'overcast', sky: 0xc8ccd4, fog: 0xdfe4ea, sunColor: 0xe8eef8, amb: [0xd8e0ec, 0x8a90a0], sunI: 1.25, ambI: 1.5, fogNear: 6, fogFar: 60, precip: 'snow' },
};

// a map builder's lighting, changed to the chosen weather (geometry untouched: occlusion data stays valid)
export function applyWeather(B, key) {
  const w = WEATHER[key];
  if (!w || key === 'day') return B;
  for (const k of ['sky', 'fog', 'sunColor', 'amb', 'sunDir', 'sunI', 'ambI', 'fogNear', 'fogFar', 'photo', 'photoTint', 'wet']) if (w[k] != null) B[k] = w[k];
  B.precip = w.precip || null; B.weather = key;
  return B;
}

// rain streaks / snowflakes in a box that follows the camera
export class Precip {
  constructor(scene, kind, n = 2600) {
    this.kind = kind; this.n = kind === 'snow' ? Math.round(n * 0.7) : n; this.box = 22; this.h = 16;
    const seg = kind === 'rain' ? 2 : 1, pos = new Float32Array(this.n * seg * 3);
    this.p = new Float32Array(this.n * 3); this.v = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.p[i * 3] = (Math.random() - 0.5) * this.box * 2; this.p[i * 3 + 1] = Math.random() * this.h; this.p[i * 3 + 2] = (Math.random() - 0.5) * this.box * 2; this.v[i] = kind === 'rain' ? 13 + Math.random() * 5 : 0.8 + Math.random() * 0.8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mesh = kind === 'rain'
      ? new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0.38, depthWrite: false }))
      : new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh); this.t = 0;
  }
  update(cam, dt) {
    const a = this.mesh.geometry.attributes.position.array, c = cam.position, B = this.box, rain = this.kind === 'rain';
    this.t += dt;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      this.p[j + 1] -= this.v[i] * dt;
      if (!rain) { this.p[j] += Math.sin(this.t * 0.9 + i) * 0.3 * dt; this.p[j + 2] += Math.cos(this.t * 0.7 + i * 1.3) * 0.3 * dt; }
      if (this.p[j + 1] < -2) { this.p[j + 1] += this.h; this.p[j] = (Math.random() - 0.5) * B * 2; this.p[j + 2] = (Math.random() - 0.5) * B * 2; }
      const x = c.x + this.p[j], y = c.y - 4 + this.p[j + 1], z = c.z + this.p[j + 2];
      if (rain) { const k = i * 6; a[k] = x; a[k + 1] = y; a[k + 2] = z; a[k + 3] = x + 0.03; a[k + 4] = y + 0.45; a[k + 5] = z; }
      else { a[j] = x; a[j + 1] = y; a[j + 2] = z; }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
  dispose() { this.mesh.parent && this.mesh.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---- wind and air: plants lean and flutter in the vertex shader, and dust (or blown snow) hangs in the light --------
// One clock and one wind for everything that moves with it; EnvFx.update advances it once a frame.
export const WIND = { t: { value: 0 }, v: { value: new THREE.Vector3(0.8, 1, 0.5) } };   // v: x, z = direction * strength; y = leaf flutter
const SWAY_GLSL = `
	{	// wind: the whole plant leans with slow gusts (more the higher up), leaf tips flutter fast
		float hh = max(transformed.y, 0.0), rr = length(transformed.xz);
		vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
		float ph = windT * 1.1 + wp0.x * 0.21 + wp0.z * 0.17;
		float bend = (sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.25 + 0.5) * hh * hh * 0.006;
		float fl = sin(windT * 4.3 + wp0.x * 2.1 + wp0.y * 1.7 + wp0.z * 1.3) * rr * 0.03 * smoothstep(1.0, 3.0, hh) * windV.y;
		transformed.x += windV.x * bend + fl * 0.4; transformed.z += windV.z * bend - fl * 0.3; transformed.y += fl - bend * 0.15;
	}`;
const swayOf = new Map();
// a copy of a prop material whose vertices move with the wind (the original keeps still: barrels share it)
export function swayMat(src) {
  if (swayOf.has(src)) return swayOf.get(src);
  const m = src.clone(), base = src.onBeforeCompile, key = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => {
    if (base) base(sh, r);
    sh.uniforms.windT = WIND.t; sh.uniforms.windV = WIND.v;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float windT;\nuniform vec3 windV;').replace('#include <begin_vertex>', '#include <begin_vertex>' + SWAY_GLSL);
  };
  m.customProgramCacheKey = () => key + '-sway';
  swayOf.set(src, m); return m;
}

// Dust motes or blown snow in a box that follows the camera. The buffer never changes: the vertex shader wraps every
// point round the camera, drifts it with the wind and looks up the baked sun shadow where it floats, so dust glows in
// a shaft of light through a doorway and fades in the shade. One draw call, nothing computed per frame on the CPU.
export const MOTES = {   // per kind: size (m), box (m), own drift (m), wind factor, brightness in shade, additive?
  dust: { size: 0.012, box: 13, drift: 0.35, windK: 0.18, shade: 0.12, add: true, alpha: 0.5 },
  pollen: { size: 0.018, box: 14, drift: 0.5, windK: 0.3, shade: 0.25, add: true, alpha: 0.45 },
  snow: { size: 0.028, box: 16, drift: 0.6, windK: 3.2, shade: 0.75, add: false, alpha: 0.85, fall: 1.1 },
  ash: { size: 0.02, box: 14, drift: 0.5, windK: 0.5, shade: 0.5, add: false, alpha: 0.6, fall: 0.25 },
};
export const moteCount = (tier, density = 1) => Math.round(({ medium: 260, high: 520, ultra: 900 }[tier] || 0) * density);   // none on the Performance tiers
export class Motes {
  constructor(scene, n, { kind = 'dust', color = 0xfff0d8 } = {}, light = null) {
    const K = MOTES[kind] || MOTES.dust, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    let s = 12345; const rnd = () => ((s = Math.imul(s, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    for (let i = 0; i < n; i++) { pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd(); seed[i] = rnd(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.n = n; this.kind = kind;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: K.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { camP: { value: new THREE.Vector3() }, windT: WIND.t, windV: WIND.v, K: { value: new THREE.Vector4(K.box, K.drift, K.windK, K.fall || 0) }, px: { value: K.size * 400 }, shade: { value: K.shade }, col: { value: new THREE.Color(color) }, alpha: { value: K.alpha },
        shTex: light ? light.shTex : { value: null }, shInfo: light ? light.shInfo : { value: new THREE.Vector4() }, bakeOn: light ? light.bake : { value: 0 } },
      vertexShader: `attribute float seed; uniform vec3 camP; uniform float windT; uniform vec3 windV; uniform vec4 K; uniform float px; uniform float shade; uniform sampler2D shTex; uniform vec4 shInfo; uniform float bakeOn; varying float vA;
        void main() {
          vec3 p = position * K.x + vec3(windV.x, 0.0, windV.z) * (windT * K.z) + vec3(sin(windT * 0.7 + seed * 40.0), sin(windT * 0.5 + seed * 17.0) * 0.6, cos(windT * 0.6 + seed * 29.0)) * K.y;
          p.y -= windT * K.w * (0.7 + seed * 0.6);
          p = mod(p - camP + K.x * 0.5, K.x) - K.x * 0.5 + camP;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
          float lit = 1.0;
          #ifdef VTEX
          vec4 bk = texture2D(shTex, p.xz * shInfo.xy); float shH = bk.r * 16.0 - 2.0;
          lit = mix(1.0, mix(shade, 1.0, smoothstep(shH - 0.1, shH + 0.35, p.y)) * step(bk.b * 16.0 - 2.0, p.y), bakeOn);   // dim in shadow, gone inside the ground or a wall
          #endif
          vA = lit * smoothstep(0.5, 2.4, d) * (1.0 - smoothstep(K.x * 0.32, K.x * 0.5, d)) * (0.55 + 0.45 * sin(windT * (0.8 + seed) + seed * 50.0));
          gl_PointSize = clamp(px * (1.0 + seed) / max(d, 0.3), 1.0, 12.0);
        }`,
      fragmentShader: `uniform vec3 col; uniform float alpha; varying float vA;
        void main() { float r = length(gl_PointCoord - 0.5), a = smoothstep(0.5, 0.12, r) * vA * alpha; if (a < 0.004) discard; gl_FragColor = vec4(col * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`, premultipliedAlpha: true });
    this.mat.defines = { VTEX: '' };
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  update(cam, viewH = 720) { this.mat.uniforms.camP.value.copy(cam.position); this.mat.uniforms.px.value = (MOTES[this.kind] || MOTES.dust).size * viewH / (2 * Math.tan((cam.fov || 74) * Math.PI / 360)); }
  dispose() { this.mesh.parent && this.mesh.parent.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// what a map's air holds when it does not say (B.motes = { kind, density, color }): thin dust, cooler and thinner at night
export function motesFor(B) {
  if (B.motes === null || B.precip) return null;   // rain and snow weather draw their own
  const night = B.weather === 'night' || (B.sunI || 2.4) < 1.3 && !B.motes;
  return { kind: 'dust', density: night ? 0.35 : 0.6, color: night ? 0xaab8d8 : 0xfff0d8, ...(B.motes || {}) };
}
// The frame hook: follows the map on screen. A new map gets its motes and its outdoor trees and palms start to sway
// (potted ones indoors stay still); the wind clock advances; the old map's motes are freed.
export class EnvFx {
  constructor() { this.W = null; this.motes = null; }
  attach(W, tier, scene, light) {
    if (this.motes) { this.motes.dispose(); this.motes = null; }
    this.W = W; if (!W) return;
    const B = W.B, w = B.wind || [0.8, 0.5, 1]; WIND.v.value.set(w[0], w[2] ?? 1, w[1]);
    const m = motesFor(B), n = m ? moteCount(tier, m.density) : 0;
    if (n > 0 && scene) this.motes = new Motes(scene, n, m, light);
    if (tier === 'potato' || !W.group) return;
    const plants = (B.props || []).filter((p) => p.type === 'tree' || p.type === 'palm');
    for (const g of W.group.children) {
      if (!g.isGroup || g.userData.potted || !plants.some((p) => Math.abs(p.x - g.position.x) < 1e-4 && Math.abs(p.z - g.position.z) < 1e-4)) continue;
      for (const c of g.children) if (c.isMesh && c.material && !Array.isArray(c.material) && c.material.isMeshLambertMaterial) c.material = swayMat(c.material);
    }
  }
  update(W, cam, dt, tier, scene, light) {
    if (W !== this.W) this.attach(W, tier, scene, light);
    WIND.t.value += dt;
    if (this.motes) this.motes.update(cam, typeof innerHeight !== 'undefined' ? innerHeight : 720);
  }
}
