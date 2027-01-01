// phone6: the ten copied maps keep live's roof tiles under their roofs (Nuke's alcove went flat plaster); the story maps keep the plaster
// ceiling; the club's is a suspended ceiling (flat plaster read as one pink lid at phone size).
import { check } from './env.mjs';
import { readFileSync } from 'node:fs';
const K = new URL('../../kysgo/', import.meta.url), THREE = await import(new URL('../sdk/three.module.min.js', K));
const { MAPS } = await import(new URL('maps.js', K)), Wm = await import(new URL('world.js', K)), G = await import(new URL('graphics.js', K));
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const build = (id, tier, ua = AND) => { const gfx = new G.GraphicsSettingsManager(G.codeOf(tier), { navigator: { userAgent: ua, hardwareConcurrency: 8, maxTouchPoints: 5 } });
  return Wm.buildWorld({ tex: { canvas: () => null } }, MAPS[id], new THREE.Scene(), gfx.q, { ...gfx.worldOpts(), bakeK: 2, probes: false, streamDelay: 1e9 }); };
const roofsOf = (W) => { const r = []; W.group.traverse((o) => { if (o.isMesh && o.name === 'roofs') r.push(o); }); return r; };
export default async function () {
  console.log('phone6: copied maps as live, ceilings, puddles in shade, wall trims, gun feel, far guns');
  check('the copied-map list is the ten maps copied from another game', Wm.COPIED.size === 10 && ['dust', 'spaghettown', 'bazaar', 'overpants', 'nuke', 'ship', 'crust', 'yacht', 'range', 'town'].every((m) => Wm.COPIED.has(m) && MAPS[m]));
  for (const tier of ['low', 'high']) {
    for (const id of ['nuke', 'town', 'range']) { const W = build(id, tier), R = roofsOf(W); check(`${tier}: ${id}: plain roofs show tiles from below too (no plaster ceiling, as live)`, R.length > 0 && !R.some((o) => o.userData.ceiling) && (R[0].userData.roofs || []).every((r) => !r.ceil)); W.dispose(); }
    for (const id of ['mansion', 'barracks']) { const W = build(id, tier), R = roofsOf(W); check(`${tier}: ${id}: story rooms keep their plaster ceiling`, R.some((o) => o.userData.ceiling)); W.dispose(); }
  }
  check('the club ceiling is the painted suspended-ceiling set (not flat plaster)', (MAPS.club.build().photos || {})['^plaster'] && MAPS.club.build().photos['^plaster'][0] === 'ceiling');
  { const src = readFileSync(new URL('world.js', K), 'utf8'), l = src.split('\n').find((x) => x.includes('vec3 env = mix(gndCol')), i = src.indexOf(l), nx = src.slice(i, src.indexOf('\n', src.indexOf('\n', i) + 1));
    check('the sky reflected in smooth ground is dimmed in shade and under cover (pale blotches on shaded asphalt)', /col \+= env \* Fv[^;]*mix\(0\.25, 1\.0, vis\)[^;]*min\(1\.0, gi\)/.test(nx)); }
  { const src = readFileSync(new URL('dress.js', K), 'utf8');
    check('dressing boxes scale each face by its own size (a long dado no longer squeezes its texture into sideways streaks)', /su = \[sz, sz, sx, sx, sx, sx\], sv = \[sy, sy, sz, sz, sy, sy\]/.test(src) && !/big = Math\.max\(sx, sy, sz\)/.test(src));
    const ph = MAPS.hospital.build().photos; check('the hospital dado is painted plaster (the scan set the walls already load, tinted green)', ph.green && ph.green[0] === 'sc_plaster' && ph.plaster[0] === 'sc_plaster'); }
  { const src = readFileSync(new URL('../../tools/guns/farpoly.mjs', import.meta.url), 'utf8'), man = JSON.parse(readFileSync(new URL('models/manifest.json', K), 'utf8'));
    check('far guns take each face\'s colour from its whole area and from the faces that fold away round each point (the P90 grip, Deagle slide and AUG stock baked off)', /for \(const t of around\[c\]\)/.test(src) && /TC\.push\(tr \* bc\[0\]/.test(src));
    check('the P90 far level keeps its top rail and thumbhole (about 1100 triangles: a quarter of its light file, the cap every far file keeps)', man.g_p90.tris.far > 1000 && man.g_p90.tris.far <= man.g_p90.tris.lo / 4 && man.deagle.tris.far <= 1500 && man.g_aug.tris.far <= 1500, `${man.g_p90.tris.far} / ${man.deagle.tris.far} / ${man.g_aug.tris.far}`); }
}
// first person: the gun's own feel (sway, bob, heft, how late a heavy gun arrives) lives in userData.feel; the real model's fitting writes the
// manifest's hand places to userData.hand, which used to wipe them the moment the model landed (desktop too)
export async function gunfeel() {
  console.log('phone6: the first-person gun keeps its own feel once the real model lands');
  const { existsSync } = await import('node:fs'), M = await import(new URL('models.js', K)), D = await import(new URL('data.js', K)), V = await import(new URL('vmanim.js', K)), GLB = await import(new URL('glb.js', K));
  const real = globalThis.fetch, cib = globalThis.createImageBitmap, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (u) => { try { if (!/^(chars\.(json|bin)|models\/)/.test(String(u))) return { ok: false }; const f = new URL(String(u), K); if (!existsSync(f)) return { ok: false }; const b = readFileSync(f); return { ok: true, json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; } catch (e) { return { ok: false }; } };
  globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
  try {
    GLB.forgetModels(); M.forgetRealGuns(); M.setModelQuality(1, 7);
    let wiped = 0; const bad = [], ids = ['m4a4', 'ak47', 'awp', 'deagle', 'p90', 'nova'];
    for (const id of ids) { const w = D.W_BY_ID[id], vm = M.makeGun(id, null, '#3c4e66', '#2a2a2a', true), H = V.handlingOf(w); vm.userData.feel = H;   // as game.js does right after makeGun
      for (let i = 0; i < 400 && !vm.userData.real; i++) await sleep(10);
      const f = vm.userData.feel; if (!vm.userData.real) { bad.push(id + ' no model'); continue; }
      if (f !== H || !(f.sway > 0.7 && f.bob >= 0.8 && f.heft >= 0 && Number.isFinite(f.late))) bad.push(`${id} feel ${JSON.stringify(f).slice(0, 60)}`);
      if (vm.userData.hand && vm.userData.hand.sway !== undefined) bad.push(id + ' hand data mixed with feel'); if (vm.userData.hand && vm.userData.hand.mid) wiped++; }
    check('the first-person gun keeps its own sway, bob, heft and lateness after the real model lands (M4A4, AK, AWP, Deagle, P90, Nova); the manifest hand places stay on userData.hand (where the feel used to be overwritten)', !bad.length && wiped >= 4, bad.join(', ') + ` ${wiped} of ${ids.length} write hand places`);
    const src = readFileSync(new URL('game.js', K), 'utf8');
    check('game.js reads the gun feel only from userData.feel (sway, bob, heft on draw and holster, aim-in lateness) and the idle swap carries it over', !/vm(Old)?\.userData\.hand\b|\(ud\.hand \|\|/.test(src) && (src.match(/userData\.feel/g) || []).length >= 6 && /\['base', 'ry', 'feel', 'cls', 'sc', 'remake'\]/.test(src));
    check('recoil still comes from the weapon table (vmRec.kick(handlingOf(w), ...)): nothing here changes recoil, speeds or damage', /vmRec\.kick\(handlingOf\(w\), me\.ads\)/.test(src) && V.handlingOf(D.W_BY_ID.ak47).rise > 0);
  } finally { globalThis.fetch = real; globalThis.createImageBitmap = cib; GLB.forgetModels(); M.forgetRealGuns(); }
}
