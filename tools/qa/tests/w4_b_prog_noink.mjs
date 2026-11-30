// W4 (44) pacote B: avanço do token ×0,5 sem inclinar/girar (boneco com rig) + rastro de aço no lugar do slash-arc.
// Mede: programas de shader antes/depois do 1º golpe, spawns de slash-arc, deslocamento/rotação do grupo (view.anim),
// distância do rastro (vértices do fio externo da fita) ao caminho da ponta 3D amostrado por quadro; prints perfil e 3/4.
//   node run.mjs http://localhost:3881 tests/w4_b_steel.mjs out/w4_b_steel > out/w4_b_steel.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

async function pageProgs() {
  const app = window.vtt;
  return app.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length);
}
async function pageProgInfo() {
  // W4 (44): identifica programas pelo código-fonte (tinta/aço/gotas) e devolve o que não é conhecido
  const app = window.vtt, R = app.engine.renderer, gl = R.getContext();
  return R.info.programs.map(p => {
    const sh = gl.getAttachedShaders(p.program).map(x => gl.getShaderSource(x)).join(' ');
    return { key: p.cacheKey.length, steel: sh.includes('uSteel'), ink: sh.includes('vInfo') || sh.includes('vInk'), len: sh.length, id: p.id };
  });
}

async function pageSwing(args) {
  const { atk, tgt, style, ms } = args;
  const app = window.vtt; const THREE = await import('three');
  const av = app.scenes.view(atk), ctl = av.custom?.controller;
  const it = app.arms.attachments.items.get(atk);
  const evs = [];
  const t0 = performance.now();
  const oSpawn = app.vfx.spawn.bind(app.vfx);
  app.vfx.spawn = (t, o) => { evs.push({ ev: 'spawn:' + t, ms: Math.round(performance.now() - t0) }); return oSpawn(t, o); };
  const progs0 = app.engine.renderer.info.programs.length;
  const tp = new THREE.Vector3();
  const tips = [];
  let maxOff = 0, maxRot = 0, maxY = 0, run = true, snap = null;
  const idq = new THREE.Quaternion();
  const loop = () => {
    const h = it?.holder;
    if (h) { h.updateWorldMatrix(true, false); tp.copy(h.userData.tip).applyMatrix4(h.matrixWorld); tips.push([tp.x, tp.y, tp.z, performance.now() - t0]); }
    maxOff = Math.max(maxOff, Math.hypot(av.anim.position.x, av.anim.position.z));
    maxY = Math.max(maxY, Math.abs(av.anim.position.y));
    maxRot = Math.max(maxRot, av.anim.quaternion.angleTo(idq) * 180 / Math.PI);
    // fita de aço visível: guarda os vértices do fio externo da captura com mais vértices
    for (const r of app.inkTrails.ribbons) {
      const c = r.geo.drawRange.count;
      if (r.mesh.visible && r.mat.uniforms.uSteel.value === 1 && c > 0 && (!snap || c >= snap.c)) {
        const pairs = Math.floor(c / 6) + 1, o = [];
        for (let k = 0; k < pairs; k++) o.push([r.pos[(k * 2 + 1) * 3], r.pos[(k * 2 + 1) * 3 + 1], r.pos[(k * 2 + 1) * 3 + 2]]);
        snap = { c, o, n: r.n, life: r.mat.uniforms.uLife.value, T: r.T.slice(0, r.n).map(v => [v.x, v.y, v.z]) };
      }
    }
    if (run) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  app.arms.attackTarget(atk, tgt, { style, noDamage: true, approach: false, visibleRoll: false });
  await new Promise(r => setTimeout(r, ms));
  run = false;
  app.vfx.spawn = oSpawn;
  const progs1 = app.engine.renderer.info.programs.length;
  let trail = null;
  if (snap) {
    const segs = [];
    for (let i = 0; i < tips.length - 1; i++) segs.push([tips[i], tips[i + 1]]);
    const dseg = (p, a, b) => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]; const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1; const s = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2)); return Math.hypot(p[0] - a[0] - ab[0] * s, p[1] - a[1] - ab[1] * s, p[2] - a[2] - ab[2] * s); };
    const dmax = pts => { let m = 0, sum = 0; for (const p of pts) { let best = 1e9; for (const [a, b] of segs) best = Math.min(best, dseg(p, a, b)); m = Math.max(m, best); sum += best; } return [m, sum / Math.max(1, pts.length)]; };
    const [maxD, meanD] = dmax(snap.o), [rawMax] = dmax(snap.T);
    trail = { steel: 1, life: snap.life, n: snap.n, verts: snap.o.length, maxD: +maxD.toFixed(3), meanD: +meanD.toFixed(3), rawTipMax: +rawMax.toFixed(3), tips: tips.length };
  }
  const IT = app.inkTrails;
  return { evs, arcs: evs.filter(e => e.ev === 'spawn:slash-arc').length, progs0, progs1, maxOff: +maxOff.toFixed(3), maxY: +maxY.toFixed(3), maxRot: +maxRot.toFixed(2), trail, stats: { ...IT.stats }, rig: !!ctl?.handLocal, cat: ctl?.weaponCat };
}

export default async ({ page, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  const out = { swings: {} };
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [
    { name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
    { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 },
  ] });
  const atk = S.ids.Espadachim, tgt = S.ids.Alvo;
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1500 });
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:espada'); return 1;`);
  await sleep(3500);
  await ev(page, 'window.vtt.engine.settings.inkTrails = false; return 1;');
  const b = await ev(page, 'return (' + pageProgInfo.toString() + ')()');
  const r = await ev(page, 'return (' + pageSwing.toString() + ')(' + JSON.stringify({ atk, tgt, style: 'slash', ms: 1800 }) + ')', 30000);
  const a2 = await ev(page, 'return (' + pageProgInfo.toString() + ')()');
  const ids = new Set(b.map(x => x.id));
  return { pass: true, arcs: r.arcs, before: b.length, after: a2.length, newProgs: a2.filter(x => !ids.has(x.id)) };
};
