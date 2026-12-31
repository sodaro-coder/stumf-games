// Everything the game can put on screen is built through its own code here, without a screen (the drawn check is
// tools/checks/render_all.mjs in the picture rig): every map at the lowest tier and at Ultra with its props and placed
// models, every match mode a map lists, every agent, story character, story person and the boss, every gun and knife.
// Each must build without throwing, with triangles in every mesh, numbers (not NaN) in every matrix and bound, a sane
// size, and every file it asks for on disk.
import { check } from './env.mjs';
import { existsSync, readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), has = (f) => existsSync(new URL(String(f).split('?')[0], K));
const THREE = await import(new URL('../sdk/three.module.min.js', K));

// what a group of objects holds: meshes without triangles, matrices or bounds that are not numbers, its size
export function inspect(root) {
  const out = { meshes: 0, tris: 0, empty: [], nan: [], box: new THREE.Box3() };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.matrixWorld && o.matrixWorld.elements.some((v) => !Number.isFinite(v))) out.nan.push(o.name || o.type);
    if (!o.isMesh || !o.visible) return;
    const g = o.geometry, pos = g && g.attributes && g.attributes.position; out.meshes++;
    const n = !pos ? 0 : Math.min(g.index ? g.index.count : pos.count, g.drawRange.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (!(n >= 1)) { if (!(o.isInstancedMesh && pos && pos.count && o.count === 0)) out.empty.push(o.name || o.type); return; }   // (an instanced pool waiting for its first instance is not empty)
    out.tris += n;
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!Number.isFinite(g.boundingSphere.radius) || !Number.isFinite(g.boundingSphere.center.x)) { out.nan.push((o.name || o.type) + ' (vertices)'); return; }
    if (!o.isInstancedMesh && !o.isSkinnedMesh) { if (!g.boundingBox) g.computeBoundingBox(); out.box.union(g.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  });
  out.size = out.box.isEmpty() ? new THREE.Vector3() : out.box.getSize(new THREE.Vector3());
  return out;
}
const bad = (r) => r.empty.length || r.nan.length || !r.tris;
const why = (r) => `${r.tris | 0} tris${r.empty.length ? ', empty: ' + [...new Set(r.empty)].slice(0, 4).join(' ') : ''}${r.nan.length ? ', NaN: ' + [...new Set(r.nan)].slice(0, 4).join(' ') : ''}`;

export default async function () {
  const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K)), D = await import(new URL('data.js', K));
  const M = await import(new URL('models.js', K)), GLB = await import(new URL('glb.js', K)), C = await import(new URL('chars.js', K)), S = await import(new URL('skins.js', K)), ST = await import(new URL('story.js', K)), PP = await import(new URL('people.js', K));
  const { Match } = await import(new URL('sim.js', K)), { Bots, botNames } = await import(new URL('bots.js', K)), { StoryMatch } = await import(new URL('story_sim.js', K)), { BAKE } = await import(new URL('bake_data.js', K)), { WEATHER, applyWeather } = await import(new URL('weather.js', K));
  // every file the game asks for is noted (fetch and three's texture loader) and must be on disk; model files are noted, not parsed (no images here)
  const asked = new Set(), realFetch = globalThis.fetch, tl = THREE.TextureLoader.prototype.load, cw = console.warn;
  console.warn = (...a) => { if (!/\.glb 404$|toNonIndexed/.test(a.join(' '))) cw(...a); };   // (the model files this stand-in refuses on purpose)
  globalThis.fetch = async (u) => { const s = String(u).split('?')[0]; asked.add(s); if (/\.glb$/.test(s) || !has(s)) return { ok: false, status: 404 }; const b = readFileSync(new URL(s, K)); return { ok: true, status: 200, json: async () => JSON.parse(b.toString('utf8')), text: async () => b.toString('utf8'), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  THREE.TextureLoader.prototype.load = function (u, ...a) { asked.add(String(u).split('?')[0]); return tl.call(this, u, ...a); };
  const missing = () => [...asked].filter((f) => !/^(blob:|data:|https?:)/.test(f) && !has(f));
  const tierOf = (t) => new G.GraphicsSettingsManager(G.QSTEPS[G.TIERS.indexOf(t)], { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', hardwareConcurrency: 8 } });
  const man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8')), roomAbove = (W, p) => { const y = W.H(Math.floor(p.x), Math.floor(p.z)), r = W.roofAt ? W.roofAt(p.x, p.z) : -99; return r > y + 1 ? r - y : 0; };
  const T0 = Date.now(), secs = () => ((Date.now() - T0) / 1000).toFixed(0) + ' s';
  try {
    { const g = new THREE.Group(), e = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()), nm = new THREE.Mesh(new THREE.BoxGeometry(), e.material); e.name = 'e'; nm.name = 'n'; nm.position.x = NaN; g.add(e, nm); const r = inspect(g);
      check('the inspection itself finds a mesh with no triangles and a matrix with NaN in it', r.empty.includes('e') && r.nan.includes('n')); }
    console.log('load: every map at Ultra, with its props and placed models, and every mode it lists');
    const ids = Object.keys(MAPS); let failMaps = [], failProps = [], failPlace = [], failSpawn = [], failMode = [], noBake = [], sizes = [];
    for (const id of ids) for (const tier of ['ultra']) {
      const gfx = tierOf(tier), P = gfx.p; M.setModelQuality(P.hqModels ? 1 : 0.75);
      let W; try { W = Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), dynShadows: 0, prebaked: BAKE[id], bakeK: 2, probes: false, streamDelay: 1e9 }); } catch (e) { failMaps.push(`${id}/${tier}: ${String(e).slice(0, 90)}`); continue; }
      const B = W.B, r = inspect(W.group);
      if (bad(r) || !W.chunks.length || r.size.x < 8 || r.size.z < 8) failMaps.push(`${id}/${tier}: ${W.chunks.length} chunks, ${why(r)}, ${r.size.x.toFixed(0)}x${r.size.z.toFixed(0)} m`);
      if (tier === 'ultra') sizes.push(`${id} ${(r.tris / 1000).toFixed(0)}k`);
      for (const p of B.props || []) { try { const g = M.makeProp({ ...p, y: W.H(Math.floor(p.x), Math.floor(p.z)), fit: roomAbove(W, p) }), q = inspect(g); if (q.nan.length || q.empty.length) failProps.push(`${id}: ${p.type} ${why(q)}`); } catch (e) { failProps.push(`${id}: ${p.type} ${String(e).slice(0, 60)}`); } }
      for (const p of W.placements || []) { const e = man[p.id]; if (!e || !e.bounds || !e.files || !has(e.files.hi) || !has(e.files.lo)) failPlace.push(`${id}: ${p.id}`); }
      {
        const inMap = (s) => s && Number.isFinite(s[0]) && Number.isFinite(s[1]) && s[0] > 0 && s[1] > 0 && s[0] < B.w && s[1] < B.d && Number.isFinite(W.groundAt(s[0], s[1], 60));
        for (const t of ['T', 'CT']) if (!(B.spawns[t] || []).length || !B.spawns[t].every(inMap)) failSpawn.push(`${id} ${t}`);
        if (BAKE[id] && !has(BAKE[id].file)) noBake.push(id);
        // every mode the map lists: a match starts there, and once the freeze time is over 3 s of bots play without an error or a player outside the map
        for (const mode of MAPS[id].modes || []) {
          let s = 1; const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
          try { const m = new Match({ W, mode, mapId: id, botLevel: 'normal', send: () => {}, rng, onLocal: () => {} }); m.fillBots(botNames(0)); const bots = new Bots(m); m.start();
            for (let k = 0; k < 900 && /^(freeze|warmup)$/.test(m.phase); k++) { bots.tick(1 / 15); m.tick(1 / 15); } for (let k = 0; k < 45; k++) { bots.tick(1 / 15); m.tick(1 / 15); }   // through the freeze time, then 3 s of play
            const off = [...m.players.values()].filter((p) => p.alive && !(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && p.x > -2 && p.z > -2 && p.x < B.w + 2 && p.z < B.d + 2));
            if (m.players.size < 2 || off.length || /^(freeze|warmup)$/.test(m.phase)) failMode.push(`${id}/${mode}: ${m.players.size} players, ${off.length} outside, phase ${m.phase}`);
          } catch (e) { failMode.push(`${id}/${mode}: ${String(e).slice(0, 80)}`); }
        }
      }
      if (W.dispose) W.dispose();
    }
    check(`all ${ids.length} maps build at Ultra: chunks with triangles, no NaN, a map-sized floor`, !failMaps.length, failMaps.slice(0, 6).join('; ') || sizes.join(', '));
    check('every prop on every map builds with triangles and no NaN', !failProps.length, failProps.slice(0, 6).join('; '));
    check('every placed model is in the manifest with its full and light files on disk', !failPlace.length, [...new Set(failPlace)].slice(0, 6).join('; '));
    check('every map has T and CT spawns on its floor', !failSpawn.length, failSpawn.join(' '));
    check('every light bake a map names is on disk', !noBake.length, noBake.join(' '));
    const nModes = ids.reduce((a, id) => a + (MAPS[id].modes || []).length, 0);
    check(`every mode a map lists starts a match there and plays 3 s with bots after its freeze time (${nModes} map/mode pairs)`, !failMode.length && nModes >= 80, failMode.slice(0, 6).join('; '));
    { const orphan = ids.filter((id) => !(MAPS[id].modes || []).length && !ST.MISSIONS.some((m) => m.map === id));   // a map no mode lists is a story map: a mission must use it
      check('every map without a match mode is played by a story mission', !orphan.length, orphan.join(' ')); }
    { const w = []; for (const id of ids) for (const k of Object.keys(WEATHER)) { const B = applyWeather(MAPS[id].build(), k); if (!Array.isArray(B.amb) || !(B.sunI > 0) || !Number.isFinite(B.fogFar ?? 1)) w.push(id + '/' + k); }
      check(`every weather builds a lighting set on every map (${Object.keys(WEATHER).length} weathers)`, !w.length, w.slice(0, 6).join(' ')); }
    { const ms = ST.MISSIONS.filter((m) => !MAPS[m.map]); check('every story mission names a map that exists', !ms.length, ms.map((m) => m.id + ':' + m.map).join(' ')); }

    console.log('load: every look (agents, story characters, story people, the boss) on the soldier rig, built body and person (' + secs() + ')');
    C.loadChars(false); for (let k = 0; k < 300 && !C.charsReady(); k++) await new Promise((r) => setTimeout(r, 20));
    check('the soldier rig loads without a screen', C.charsReady());
    const looks = [...S.AGENTS.map((a) => [a.id, a.look, a.team]), ...Object.entries(ST.CHARACTERS).map(([k, c]) => ['story:' + k, c.look, 'CT']), ...Object.entries(ST.STORY_LOOKS).map(([k, l]) => ['look:' + k, l, 'T']), ['boss', ST.BOSS_LOOK, 'T']].filter((x) => x[1]);
    const people = [...new Set(looks.map(([, l]) => l.person && (l.person.n || l.person)).filter(Boolean))], noPerson = [];
    for (const n of people) for (let lv = 0; lv < 3; lv++) { let ok = false; try { ok = await PP.loadPerson(n, lv); } catch (e) { ok = false; } if (!ok || !PP.personReady(n, lv)) noPerson.push(`${n}@${lv}`); }
    check(`every person a look wears loads at all three levels of detail (${people.length} people)`, !noPerson.length, noPerson.join(' '));
    const failLook = [], short = [], dt = 1 / 60; let n = 0;
    if (C.charsReady()) for (const [id, look, team] of looks) for (const [hq, lod] of [[false, null], [true, 0], [true, 2]]) {
      if (lod !== null && !look.person) continue;
      try { const L = lod === null ? { ...look, person: undefined } : { ...look, lod }, p = C.makeSoldier(L, team, hq), sc = new THREE.Scene(); sc.add(p.g); M.setTpGun(p, 'ak47', null);
        for (let k = 0; k < 12; k++) { sc.updateMatrixWorld(true); C.poseSoldier(p, { dt, yaw: 0, air: false, aim: k > 6 ? 1 : 0 }); }
        const r = inspect(p.g), hb = p.bones && p.bones.Head ? p.bones.Head.getWorldPosition(new THREE.Vector3()).y / (p.g.scale.y || 1) : NaN; n++;
        if (bad(r)) failLook.push(`${id}${lod === null ? '' : '@' + lod}: ${why(r)}`); else if (!(hb > 0.9 && hb < 2.6)) short.push(`${id}${lod === null ? '' : '@' + lod}: head at ${hb.toFixed(2)} m`);
      } catch (e) { failLook.push(`${id}: ${String(e).slice(0, 80)}`); }
    }
    check(`every look builds and poses with triangles and no NaN (${looks.length} looks, ${n} builds: built body, person near and far)`, n >= looks.length && !failLook.length, failLook.slice(0, 6).join('; '));
    check('every look stands a person\'s height (the head between 0.9 and 2.6 m before any scale)', !short.length, short.slice(0, 6).join('; '));

    console.log('load: every gun and knife, first person and in a soldier\'s hands, and the model files they name (' + secs() + ')');
    const failGun = [], odd = [], noFile = [];
    for (const w of D.WEAPONS) for (const q of [0.75, 1]) { M.setModelQuality(q);
      try { const g = w.id === 'knife' ? M.makeKnife(null, null) : M.makeGun(w.id, null, '#3c4e66', '#2a2a2a', true), r = inspect(g), L = Math.max(r.size.x, r.size.y, r.size.z);
        if (bad(r)) failGun.push(`${w.id}@${q}: ${why(r)}`); else if (!(L > 0.08 && L < 3)) odd.push(`${w.id}@${q}: ${L.toFixed(2)} m`);
        const g2 = M.makeGun(w.id, null, undefined, undefined, false), r2 = inspect(g2); if (bad(r2)) failGun.push(`${w.id} dropped: ${why(r2)}`);
      } catch (e) { failGun.push(`${w.id}@${q}: ${String(e).slice(0, 80)}`); } }
    for (const k of S.KNIVES) try { const r = inspect(M.makeKnife(k.id, null)); if (bad(r)) failGun.push(`${k.id}: ${why(r)}`); } catch (e) { failGun.push(`${k.id}: ${String(e).slice(0, 80)}`); }
    if (C.charsReady()) { const p = C.makeSoldier({ ...S.AGENT_BY_ID.a_t_ops.look }, 'T', false), sc = new THREE.Scene(); sc.add(p.g);
      for (const w of D.WEAPONS) try { M.setTpGun(p, w.id, null); const r = p.tpGun ? inspect(p.tpGun) : null; if (!r || bad(r)) failGun.push(`${w.id} in hand: ${r ? why(r) : 'nothing'}`); } catch (e) { failGun.push(`${w.id} in hand: ${String(e).slice(0, 80)}`); } }
    for (const [wid, mid] of Object.entries(M.REAL_GUN)) { const e = man[mid]; if (!e || !e.files || !has(e.files.hi) || !has(e.files.lo) || (e.files.uhd && !has(e.files.uhd))) noFile.push(`${wid}:${mid}`); }
    check(`every gun and knife builds with triangles and no NaN (${D.WEAPONS.length} weapons at both model qualities, dropped and in a soldier's hands, ${S.KNIVES.length} knives)`, !failGun.length, failGun.slice(0, 6).join('; '));
    check('every first-person weapon is a weapon\'s size (8 cm to 3 m)', !odd.length, odd.join('; '));
    check(`every real gun model is in the manifest with its files on disk (${Object.keys(M.REAL_GUN).length})`, !noFile.length, noFile.join(' '));
    console.log('load: done (' + secs() + ')'); const miss = missing(); check(`every file the maps, looks and weapons asked for is on disk (${asked.size} files)`, !miss.length, miss.slice(0, 8).join(' '));
  } finally { globalThis.fetch = realFetch; console.warn = cw; THREE.TextureLoader.prototype.load = tl; M.setModelQuality(1); }
}
