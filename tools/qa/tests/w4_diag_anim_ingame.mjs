// W4 diag (itens 14/44): o que o JOGADOR vê no golpe com arma EQUIPADA (arma 3D na mão; o sprite não pinta a arma).
// Parte A (matemática): eixo da lâmina 3D (coluna z de Rw, weapons.js:685) e da pintada (Rw·[0,-0.35,1], gear.js:1051)
//   por quadro, no referencial do corpo (x+ = esquerda, z+ = frente); distância da lâmina ao peito do alvo; tabela de
//   tempo do impacto (trilha DURATION×CONTACT) × contato da animação do boneco.
// Parte B (jogo): golpes reais (attackTarget noDamage, estilo explícito) com telemetria por rAF: anim/quadro, quadro de
//   reserva (drawnKey vazio), empunhadura/ponta 3D no referencial do atacante, hora de playFx/slash-arc/sangue.
// Parte C (jogo): quadros congelados (perfil e 3/4) com prints recortados + medida da lâmina 3D em cada quadro.
//   node run.mjs http://localhost:3881 tests/w4_diag_anim_ingame.mjs out/w4_diag_anim > out/w4_diag_anim.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

async function pageMath() {
  const A = await import('/js/characters/anims.js');
  const R = await import('/js/characters/rig.js');
  const C = await import('/js/characters/catalog.js');
  const T = await import('/js/engine/tokenAnimator.js');
  const D = R.measure(C.normalize(C.DEFAULT_RECIPE));
  const list = { attack_slash: 'blade', attack_thrust: 'blade', attack_overhead: 'blade', atk_sword: 'blade', atk_dagger: 'blade', atk_heavy: 'blade', atk_heavy_sweep: 'blade', atk_blunt: 'blade', atk_blunt_smash: 'blade', atk_spear: 'pole', gk_grab_stab: 'blade', gk_throat: 'blade', gk_impale: 'blade', gk_spin_slash: 'blade', gk_overhead_big: 'blade', gk_stab_down: 'blade', gk_uppercut: 'blade' };
  const deg = r => Math.round(r * 180 / Math.PI);
  const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const LB = 0.52, TZ = 0.68; // lâmina ~0,92 m e alvo a 1,2 m (1 u = altura do corpo, 1,76 m)
  const out = { anims: {} };
  for (const [name, armed] of Object.entries(list)) {
    const def = A.ANIMS[name]; if (!def) continue;
    const n = def.frames, cf = def.contact != null ? Math.round(def.contact * (n - 1)) : null;
    const rows = [];
    for (let f = 0; f < n; f++) {
      const fd = A.frameData(name, f, { armed, D });
      const J = R.solve(D, fd.pose), a = J.armR, Rw = a.Rw;
      const z3 = [Rw[2], Rw[5], Rw[8]];
      const pd = nrm([-0.35 * Rw[1] + Rw[2], -0.35 * Rw[4] + Rw[5], -0.35 * Rw[7] + Rw[8]]);
      const palm = [0, 1, 2].map(i => a.W[i] + (a.T[i] - a.W[i]) * 0.42);
      const tip = [0, 1, 2].map(i => palm[i] + z3[i] * LB);
      const P = [0, J.chest[1], TZ];
      const d = [0, 1, 2].map(i => tip[i] - palm[i]), w = [0, 1, 2].map(i => P[i] - palm[i]);
      const s = Math.max(0, Math.min(1, (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])));
      const dist = Math.hypot(...[0, 1, 2].map(i => palm[i] + d[i] * s - P[i]));
      const sh = a.S;
      rows.push({ f, el3: deg(Math.asin(z3[1])), yaw3: deg(Math.atan2(z3[0], z3[2])), elP: deg(Math.asin(pd[1])), yawP: deg(Math.atan2(pd[0], pd[2])),
        palm: palm.map(v => +v.toFixed(2)), tip: tip.map(v => +v.toFixed(2)), dT: +dist.toFixed(2), armYaw: deg(Math.atan2(a.T[0] - sh[0], a.T[2] - sh[2])),
        chestYaw: deg(Math.atan2(J.armL.S[2] - J.armR.S[2], J.armL.S[0] - J.armR.S[0])), wrist: +(fd.pose.armR.wrist || 0).toFixed(2), twist: +(fd.pose.armR.twist || 0).toFixed(2) });
    }
    let best = 0; rows.forEach((r, i) => { if (r.dT < rows[best].dT) best = i; });
    out.anims[name] = { n, fps: def.fps, contact: def.contact ?? null, cf, closest: best, rows };
  }
  out.timing = {};
  const pairs = [['attack-slash', 'atk_sword'], ['attack-slash', 'attack_slash'], ['attack-thrust', 'attack_thrust'], ['attack-overhead', 'attack_overhead'], ['attack-slash', 'atk_heavy_sweep'], ['attack-overhead', 'atk_heavy'], ['attack-slash', 'atk_blunt'], ['attack-overhead', 'atk_blunt_smash'], ['attack-thrust', 'atk_dagger'], ['attack-slash', 'atk_dagger'], ['attack-thrust', 'atk_spear'], ['attack-slash', 'atk_spear'], ['attack-overhead', 'atk_spear'], ['attack-slash', 'atk_jab_cross'], ['attack-overhead', 'atk_kick']];
  for (const [tr, an] of pairs) {
    const def = A.ANIMS[an]; const e = T.CONTACT[tr] * T.animDuration(tr);
    const animC = def.contact * (def.frames - 1) / def.fps;
    out.timing[tr + '>' + an] = { eventS: +e.toFixed(3), animContactS: +animC.toFixed(3), animDurS: +(def.frames / def.fps).toFixed(3), trackDurS: T.animDuration(tr), shownFrameAtEvent: Math.min(def.frames - 1, Math.floor(e * def.fps)), contactFrame: Math.round(def.contact * (def.frames - 1)), deltaMs: Math.round((e - animC) * 1000) };
  }
  return out;
}

async function pageSwing(args) {
  const { atk, tgt, style, ms } = args;
  const app = window.vtt; const THREE = await import('three');
  const av = app.scenes.view(atk), ctl = av.custom?.controller;
  const it = app.arms.attachments.items.get(atk);
  const log = [], evs = [];
  const t0 = performance.now();
  const oSpawn = app.vfx.spawn.bind(app.vfx), oDmg = app.vfx.spawnDamage ? app.vfx.spawnDamage.bind(app.vfx) : null, oFx = app.playFx;
  app.vfx.spawn = (t, o) => { evs.push({ ev: 'spawn:' + t, ms: Math.round(performance.now() - t0), pos: o?.position?.map?.(v => +v.toFixed(2)), target: o?.target?.map?.(v => +v.toFixed(2)) }); return oSpawn(t, o); };
  if (oDmg) app.vfx.spawnDamage = (t, o) => { evs.push({ ev: 'damage:' + t, ms: Math.round(performance.now() - t0) }); return oDmg(t, o); };
  app.playFx = fx => { evs.push({ ev: 'playFx:' + fx.act, ms: Math.round(performance.now() - t0), contact: fx.contact, dur: fx.dur }); return oFx.call(app, fx); };
  const g = new THREE.Vector3(), tp = new THREE.Vector3();
  let run = true;
  const loop = () => {
    const A = av.displayPos, f = av.e.facing || 0, fw = [Math.cos(f), Math.sin(f)], lf = [Math.sin(f), -Math.cos(f)];
    const rel = v => { const dx = v.x - A.x, dz = v.z - A.z; return [+(dx * lf[0] + dz * lf[1]).toFixed(2), +(v.y - A.y).toFixed(2), +(dx * fw[0] + dz * fw[1]).toFixed(2)]; };
    let grip = null, tip = null;
    const h = it?.holder;
    if (h) { h.updateWorldMatrix(true, false); grip = rel(g.copy(h.userData.grip || new THREE.Vector3()).applyMatrix4(h.matrixWorld)); tip = rel(tp.copy(h.userData.tip).applyMatrix4(h.matrixWorld)); }
    log.push({ ms: Math.round(performance.now() - t0), anim: ctl?.curAnim, fr: ctl?._hf?.frame, fb: ctl?.drawnKey === '' ? 1 : 0, grip, tip });
    if (run) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  app.arms.attackTarget(atk, tgt, { style, noDamage: true, approach: false, visibleRoll: false });
  await new Promise(r => setTimeout(r, ms));
  run = false;
  app.vfx.spawn = oSpawn; if (oDmg) app.vfx.spawnDamage = oDmg; app.playFx = oFx;
  return { log, evs, cat: ctl?.weaponCat, armed: ctl?.armed, noWeapons: ctl?.noWeapons, len: +(it?.holder?.userData?.length || 0).toFixed(2) };
}

async function pageFreeze(args) {
  const { atk, anim, f, center } = args;
  const app = window.vtt; const THREE = await import('three');
  const { ANIMS } = await import('/js/characters/anims.js');
  const av = app.scenes.view(atk), ctl = av.custom.controller, def = ANIMS[anim];
  av._hitStop = performance.now() + 1e8;
  ctl.local = { anim, t: (f + 0.5) / def.fps, dur: def.frames / def.fps, hold: true, rate: 0, src: 'local', name: anim };
  const tEnd = performance.now() + 5000;
  let ok = false;
  while (performance.now() < tEnd) { await new Promise(r => requestAnimationFrame(r)); if (ctl.curAnim === anim && ctl._hf?.frame === f && ctl.drawnKey) { ok = true; break; } }
  for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
  const it = app.arms.attachments.items.get(atk), h = it?.holder;
  const A = av.displayPos, fa = av.e.facing || 0, fw = [Math.cos(fa), Math.sin(fa)], lf = [Math.sin(fa), -Math.cos(fa)];
  const rel = v => { const dx = v.x - A.x, dz = v.z - A.z; return [+(dx * lf[0] + dz * lf[1]).toFixed(2), +(v.y - A.y).toFixed(2), +(dx * fw[0] + dz * fw[1]).toFixed(2)]; };
  let grip = null, tip = null, el = null, yaw = null;
  if (h) {
    h.updateWorldMatrix(true, false);
    const gw = new THREE.Vector3().copy(h.userData.grip || new THREE.Vector3()).applyMatrix4(h.matrixWorld), tw = new THREE.Vector3().copy(h.userData.tip).applyMatrix4(h.matrixWorld);
    grip = rel(gw); tip = rel(tw);
    const d = [tip[0] - grip[0], tip[1] - grip[1], tip[2] - grip[2]], l = Math.hypot(...d) || 1;
    el = Math.round(Math.asin(d[1] / l) * 180 / Math.PI); yaw = Math.round(Math.atan2(d[0], d[2]) * 180 / Math.PI);
  }
  const c = new THREE.Vector3(...center).project(app.engine.camera);
  const r = app.engine.renderer.domElement.getBoundingClientRect();
  return { ok, dir: ctl._hf?.dir, flip: ctl._hf?.flip, grip, tip, el, yaw, sx: Math.round(r.left + (c.x + 1) / 2 * r.width), sy: Math.round(r.top + (1 - c.y) / 2 * r.height) };
}

async function release(page, atk) {
  await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(atk)}); v._hitStop = 0; v.custom.controller.local = null; return 1;`);
}

export default async ({ page, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  const out = {};
  await joinAsGM(page, base);
  out.math = await ev(page, 'return (' + pageMath.toString() + ')()', 120000);
  const S = await arena(page, { tokens: [
    { name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
    { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 },
  ] });
  const atk = S.ids.Espadachim, tgt = S.ids.Alvo;
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1500 });
  out.swings = {};
  const combos = [['tpl:espada', ['slash', 'thrust', 'overhead']], ['tpl:machado', ['overhead', 'slash']], ['tpl:lanca', ['thrust']], ['tpl:adaga', ['thrust', 'slash']]];
  for (const [w, styles] of combos) {
    await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, ${JSON.stringify(w)}); return 1;`);
    await sleep(3500);
    for (const st of styles) {
      for (const pass of ['cold', 'warm']) {
        const r = await ev(page, 'return (' + pageSwing.toString() + ')(' + JSON.stringify({ atk, tgt, style: st, ms: 1500 }) + ')', 30000);
        out.swings[w + '|' + st + '|' + pass] = r;
        await sleep(700);
      }
    }
  }
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:espada'); return 1;`);
  await sleep(3500);
  await ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(atk)}, ${JSON.stringify(tgt)}, { style: 'slash', noDamage: true, approach: false, visibleRoll: false }); return 1;`);
  await sleep(190); await page.screenshot({ path: `${outDir}/rt-slash-a.png`, clip: { x: 480, y: 150, width: 640, height: 600 } });
  await sleep(50); await page.screenshot({ path: `${outDir}/rt-slash-b.png`, clip: { x: 480, y: 150, width: 640, height: 600 } });
  await sleep(1500);
  out.frozen = {};
  const shots = async (anim, frames, view, tag) => {
    for (const f of frames) {
      const r = await ev(page, 'return (' + pageFreeze.toString() + ')(' + JSON.stringify({ atk, anim, f, center: view.center }) + ')', 30000);
      out.frozen[`${tag}|${anim}|${f}`] = r;
      const cx = Math.max(0, Math.min(1600 - 520, r.sx - 260)), cy = Math.max(0, Math.min(900 - 560, r.sy - 300));
      await page.screenshot({ path: `${outDir}/fz-${tag}-${anim}-q${String(f).padStart(2, '0')}.png`, clip: { x: cx, y: cy, width: 520, height: 560 } });
    }
    await release(page, atk);
    await sleep(400);
  };
  const PROF = { center: [-1.4, 0.9, 0] }, TQ = { center: [-1.9, 0.9, 0] };
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1200 });
  await shots('atk_sword', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], PROF, 'perfil');
  await shots('attack_overhead', [0, 3, 5, 6, 7, 8, 9, 10, 13], PROF, 'perfil');
  await shots('attack_thrust', [0, 3, 4, 5, 6, 7, 9, 11], PROF, 'perfil');
  await look(page, [-1.9, 0, 0], { yaw: 45, dist: 3.0, height: 1.0, ty: 0.9, wait: 1200 });
  await shots('atk_sword', [0, 2, 3, 4, 5, 6, 8, 11], TQ, 'tq');
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:machado'); return 1;`);
  await sleep(3500);
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1200 });
  await shots('atk_heavy', [0, 4, 6, 7, 8, 9, 11, 14], PROF, 'perfil');
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  writeFileSync(`${outDir}/diag.json`, JSON.stringify(out, null, 1));
  return { pass: true, errors: out.errors, timing: out.math.timing, cats: Object.fromEntries(Object.entries(out.swings).map(([k, v]) => [k, [v.cat, v.armed, v.noWeapons, v.len]])) };
};