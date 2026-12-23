// V9 F3A (3.1, A2): a caminhada dos NPCs no jogo de verdade (garçons, pedestres do cyberpunk e o "andando sem rumo").
// Mede a posição DESENHADA (view.root / instanceMatrix) contra os contornos de colisão da cena (physics.near).
//   GPU=1 node run.mjs http://localhost:<porta> tests/y9_f3a_walk.mjs out/y9_f3a_walk
//   OLD=1 … → os três módulos como no último commit (o teste tem que REPROVAR)
//   PARTS=fixed,box,redo,wander,restaurant,city,cyber,perf (padrão: todas)
import { joinAsGM, mainEval } from '../lib.mjs';
import { T_HELPERS, routeSwap } from './v6d_lib.mjs';

const OLD = process.env.OLD === '1';
const PARTS = new Set((process.env.PARTS || 'fixed,box,redo,wander,restaurant,city,cyber,perf').split(','));

// ajudantes dentro da página: contorno, gravador por quadro e esperas
const Q_HELPERS = `
  window.__q = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    frame: () => new Promise(r => requestAnimationFrame(r)),
    /** ids dos contornos que o ponto (raio r) invade; skip(s) tira segmentos (veículo). dist = folga até o id pedido. */
    inside(x, z, y, r = 0.2, id = null, skip = null) {
      const own = [], segs = window.vtt.physics.near(x, z, 5, own), hit = new Set(), poly = new Map();
      let dist = 99;
      for (const s of segs) {
        if (!s.move || (skip && skip(s))) continue;
        if (s.top !== undefined && (s.top <= y + 0.05 || (s.bottom ?? 0) >= y + 1.7)) continue;
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], k = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
        const d = Math.hypot(s.a[0] + dx * k - x, s.a[1] + dz * k - z) - (s.thickness || 0) / 2, key = s.id || 'sem-id';
        if (d < r) hit.add(key);
        if (id && key === id) dist = Math.min(dist, d);
        if (!s.thickness && s.id) (poly.get(s.id) || poly.set(s.id, []).get(s.id)).push(s);
      }
      for (const [k, l] of poly) {
        // só contorno completo: near() corta o que passa da janela, e a paridade de 3 lados em 4 diria "dentro" à toa
        const ends = new Map();
        for (const s of l) for (const p of [s.a, s.b]) { const e = p[0].toFixed(3) + ',' + p[1].toFixed(3); ends.set(e, (ends.get(e) || 0) + 1); }
        if (l.length < 3 || [...ends.values()].some(v => v % 2)) continue;
        let odd = false;
        for (const s of l) if ((s.a[1] > z) !== (s.b[1] > z) && x < s.a[0] + (z - s.a[1]) / (s.b[1] - s.a[1]) * (s.b[0] - s.a[0])) odd = !odd;
        if (odd) { hit.add(k); if (k === id) dist = -1; }
      }
      return { ids: [...hit], dist };
    },
    /** Grava a posição desenhada de cada token a cada quadro (box = id do objeto cuja folga se quer). */
    rec(ids, box = null) {
      const app = window.vtt, R = { on: true, box, data: {}, home: {}, frames: [], last: null };
      this.R = R;
      for (const id of ids) {
        const v = app.scenes.view(id);
        if (!v) continue;
        const p = v.displayPos;
        R.data[id] = [];
        R.home[id] = { x: p.x, z: p.z, hits: new Set(this.inside(p.x, p.z, p.y, 0.2).ids) };
      }
      const loop = ts => {
        if (!R.on) return;
        if (R.last != null) R.frames.push(ts - R.last);
        R.last = ts;
        for (const id in R.data) {
          const v = app.scenes.view(id);
          if (!v) continue;
          const p = v.root.position, H = R.home[id], y = v.displayPos.y, from = Math.hypot(p.x - H.x, p.z - H.z);
          const q = this.inside(p.x, p.z, y, 0.2, R.box);
          // o móvel que o NPC já encosta no balcão não conta enquanto ele ainda sai dele (1º trecho)
          const hits = q.ids.filter(k => !(from < 1.3 && H.hits.has(k)));
          R.data[id].push([ts / 1000, +p.x.toFixed(4), +p.z.toFixed(4), v._walk?.walking ? 1 : 0, v._walkOut && v._walkOut.t != null ? +v._walkOut.t.toFixed(4) : -1, v.custom?.controller?.curAnim || '', hits, +q.dist.toFixed(3), +from.toFixed(3), +(v.e.facing || 0).toFixed(3)]);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      return true;
    },
    /** Diagnóstico: estado do garçom e o que é cada objeto invadido. */
    state(id) {
      const w = window.vtt.scenes.view(id)?._walk, r = w?.r?.R ? w.r : null, // o arquivo antigo não tem R
         n = x => +(+x).toFixed(2);
      return w ? { s: n(w.s), lo: n(w.lo), hi: n(w.hi), len: r && n(r.R.len), skip: r && n(r.skip), pts: r && r.R.pts.map(p => p.map(n)), tentativas: w.cand?.length } : null;
    },
    what(ids) { return ids.map(id => { const e = window.vtt.store.scene.entities[id]; return e ? { id, kind: e.kind, primitive: e.primitive, name: e.name, pos: e.position, collider: e.collider } : { id }; }); },
    stop() { const R = this.R; R.on = false; return { data: R.data, frames: R.frames }; },
    off(id) { const v = window.vtt.scenes.view(id); return v ? Math.hypot(v.root.position.x - v.displayPos.x, v.root.position.z - v.displayPos.z) : 0; },
    /** Espera o NPC sair e voltar ao balcão (parado 1,5 s): começo do descanso. */
    async waitHome(id, max = 60000) {
      const t0 = performance.now(); let away = false, still = 0, last = performance.now();
      while (performance.now() - t0 < max) {
        await this.frame();
        const now = performance.now(), d = this.off(id);
        if (d > 0.5) away = true;
        still = d < 0.03 ? still + now - last : 0; last = now;
        if (away && still > 1500) return true;
      }
      return false;
    },
    async waitOff(id, d, max = 60000) {
      const t0 = performance.now();
      while (performance.now() - t0 < max) { await this.frame(); if (this.off(id) > d) return true; }
      return false;
    },
    async doll(id, name, pos, extra = {}) {
      const app = window.vtt, C = app.characters, { createEntity } = await import('/js/shared/entities.js');
      return createEntity('token', { id, name, position: pos, facing: 0, media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.7 }, ...extra });
    },
    async prop(id, primitive, position, extra = {}) {
      const { createEntity } = await import('/js/shared/entities.js');
      return createEntity('prop', { id, name: id, primitive, position, collider: 'box', ...extra });
    },
    async settle() {
      const R = window.vtt.engine.renderer; let n = R.info.programs.length, same = 0;
      for (let i = 0; i < 60 && same < 8; i++) { await this.sleep(500); const m = R.info.programs.length; same = m === n && !document.querySelector('.warm-overlay') ? same + 1 : 0; n = m; }
      return n;
    },
    /** Cronometra o complemento dos garçons (soma por quadro) e conta as rotas novas. */
    async perf(ids, ms) {
      const app = window.vtt, { TOKEN_ADDONS } = await import('/js/engine/entities/tokenView.js');
      const a = TOKEN_ADDONS.find(a => String(a.tick).includes('WALK_ROLES')), orig = a.tick, sum = new Map();
      a.tick = function (view, dt, t, cam) { const t0 = performance.now(); orig.call(this, view, dt, t, cam); sum.set(t, (sum.get(t) || 0) + performance.now() - t0); };
      const routes = new Set(), frames = [], moved = new Set(); let last = performance.now(); const t0 = last;
      while (performance.now() - t0 < ms) {
        await this.frame();
        const now = performance.now(); frames.push(now - last); last = now;
        for (const id of ids) { const r = app.scenes.view(id)?._walk?.r; if (r) routes.add(r); if (this.off(id) > 1) moved.add(id); }
      }
      a.tick = orig;
      const v = [...sum.values()], q = (l, p) => { const s = [...l].sort((x, y) => x - y); return +s[Math.floor((s.length - 1) * p)].toFixed(3); };
      return { quadros: v.length, addonMsMedio: +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(4), addonMsP95: q(v, 0.95), addonMsMax: q(v, 1), quadroMs: q(frames, 0.5), quadroMsP95: q(frames, 0.95), andaram: moved.size, rotasCalculadas: routes.size };
    },
  };
`;

const pct = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? +s[Math.floor((s.length - 1) * p)].toFixed(3) : null; };

/** Amostras de um token → metros andados, maior salto, velocidade fora das rampas, metros por ciclo e invasões. */
function analyse(S) {
  const D = [0];
  let jump = 0;
  for (let i = 1; i < S.length; i++) {
    const d = Math.hypot(S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2]);
    jump = Math.max(jump, d);
    D.push(D[i - 1] + d);
  }
  const at = t => { let i = 1; while (i < S.length - 1 && S[i][0] < t) i++; const a = S[i - 1][0], b = S[i][0], k = b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 1; return D[i - 1] + (D[i] - D[i - 1]) * k; };
  const runs = [];
  let a = -1;
  for (let i = 0; i < S.length; i++) {
    const j = Math.max(0, i - 6), dt = S[i][0] - S[j][0], moving = dt > 0 && (D[i] - D[j]) / dt > 0.08;
    if (moving && a < 0) a = j;
    if (!moving && a >= 0) { runs.push([a, i - 3]); a = -1; }
  }
  if (a >= 0) runs.push([a, S.length - 1]);
  const speeds = [], cycles = [];
  for (const [i0, i1] of runs) {
    const t0 = S[i0][0], t1 = S[i1][0];
    for (let t = t0 + 0.6; t + 0.5 <= t1 - 0.6; t += 0.25) speeds.push((at(t + 0.5) - at(t)) / 0.5);
    const meters = D[i1] - D[i0];
    if (meters < 1.5) continue;
    // relógio do clipe: o do addon (passada pelos metros) ou, sem ele (arquivo antigo), o tempo de parede
    const clip = S[i0][4] >= 0 && S[i1][4] >= 0 ? Math.abs(S[i1][4] - S[i0][4]) : t1 - t0;
    if (clip > 0) cycles.push(meters / (clip / (16 / 13)));
  }
  const ids = new Set();
  let inside = 0;
  for (const s of S) if (s[6].length) { inside++; for (const k of s[6]) ids.add(k); }
  const walking = S.filter(s => s[3]);
  // boneco olhando para onde anda: rumo dos últimos 0,3 m (o balanço lateral do corpo não conta) × facing; tolerância de 45°
  let look = 0, bad = 0; const badAt = [];
  for (let i = 1, j = 0; i < S.length; i++) {
    while (D[i] - D[j + 1] >= 0.3) j++;
    if (!S[i][3] || D[i] - D[j] < 0.3) continue;
    const a = S[i][9] - Math.atan2(S[i][2] - S[j][2], S[i][1] - S[j][1]), g = Math.atan2(Math.sin(a), Math.cos(a)); look++;
    if (Math.abs(g) > Math.PI / 4) { bad++; if (!badAt.length || S[i][0] - badAt.at(-1).t > 0.5) badAt.push({ t: +S[i][0].toFixed(2), x: S[i][1], z: S[i][2], graus: Math.round(g * 57.3) }); }
  }
  return {
    olhaErradoEm: badAt.slice(0, 8), olhaErrado: look ? +(bad / look).toFixed(3) : null,
    amostras: S.length, andou: +D[D.length - 1].toFixed(2), maiorSalto: +jump.toFixed(3), dentro: inside, invadidos: [...ids].slice(0, 6),
    vel: { n: speeds.length, min: pct(speeds, 0), p5: pct(speeds, 0.05), med: pct(speeds, 0.5), p95: pct(speeds, 0.95), max: pct(speeds, 1) },
    mPorCiclo: cycles.map(x => +x.toFixed(3)),
    clipeAndando: walking.length ? +(walking.filter(s => s[5] === 'svc_walk_tray').length / walking.length).toFixed(3) : null,
  };
}

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  if (OLD) await routeSwap(page, {}, ['mods/npcWalkers.js', 'mods/cyberPedestrians.js', 'mods/horrorScenes.js']);
  const ev = async (code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await joinAsGM(page, base);
  await ev(T_HELPERS + Q_HELPERS + ' return 1;');
  await ev(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 }); await window.vtt.socket.request('room.settings', { changes: { 'autoSheets.tokens': false } }); return 1;`);
  const out = { old: OLD }, pass = {};
  const cam = (p, t) => ev(`window.__t.cam(${p.join(',')}, ${t.join(',')}); await window.__q.sleep(800); return 1;`);
  const shot = name => page.screenshot({ path: `${outDir}/${name}.png` });

  // ---------------- cena fixa: balcão, mesa no meio do caminho (não é de servir), mesa de restaurante atrás
  if (PARTS.has('fixed') || PARTS.has('box')) {
    await ev(`await window.__t.clear(); const q = window.__q, st = window.vtt.store;
      await st.createEntities([await q.prop('qa_meio', 'pack:inn-table', [3, 0, 0]), await q.prop('qa_mesa', 'pack:restaurant-table', [6, 0, 0]),
        await q.doll('qa_w', 'Garçom QA', [0, 0, 0], { npc: { role: 'waiter' } })]);
      await q.sleep(3000); return 1;`);
    await cam([2.8, 6.5, 3.2], [2.8, 0.2, 0.2]);
    out.programasAntes = await ev(`return await window.__q.settle();`);
  }
  if (PARTS.has('fixed')) {
    out.prints = [];
    await ev(`await window.__q.waitHome('qa_w'); return 1;`);
    for (const [i, d] of [1.5, 3.0, 4.3].entries()) {
      await ev(`return await window.__q.waitOff('qa_w', ${d});`);
      await shot(`contorna_${i + 1}${OLD ? '_old' : ''}`);
      out.prints.push(`${outDir}/contorna_${i + 1}${OLD ? '_old' : ''}.png`);
    }
    await ev(`await window.__q.waitHome('qa_w'); window.__q.rec(['qa_w']); await window.__q.waitHome('qa_w'); return 1;`);
    const R = await ev(`return window.__q.stop();`);
    const F = out.fixed = analyse(R.data.qa_w);
    F.quadroMs = pct(R.frames, 0.5);
    F.estado = await ev(`return window.__q.state('qa_w');`);
    out.programasDepois = await ev(`return window.vtt.engine.renderer.info.programs.length;`);
    pass.fixedAndou = F.andou > 6;
    pass.fixedSemAtravessar = F.dentro === 0;
    pass.fixedVelocidade = F.vel.n >= 5 && F.vel.p5 >= 0.95 && F.vel.p95 <= 1.25;
    pass.fixedPassada = F.mPorCiclo.length > 0 && F.mPorCiclo.every(x => x > 1.35 * 0.95 && x < 1.35 * 1.05);
    pass.fixedOlhaParaOnde = F.olhaErrado !== null && F.olhaErrado < 0.15;
    out.facingVolta = await ev(`await window.__q.waitHome('qa_w'); return window.vtt.store.entity('qa_w').facing;`); // no balcão: o rumo gravado de volta
    pass.fixedFacingVolta = out.facingVolta === 0;
    pass.fixedClipe = F.clipeAndando > 0.9;
    pass.semShaderNovo = out.programasDepois === out.programasAntes;
  }
  if (PARTS.has('box')) {
    // caixa posta no caminho logo depois que ele sai do balcão
    await ev(`await window.__q.waitHome('qa_w'); await window.__q.waitOff('qa_w', 0.3); return 1;`);
    const spot = await ev(`const app = window.vtt, q = window.__q, w = app.scenes.view('qa_w')._walk;
      let p = [3.25, 0];
      if (w?.r?.R) { const { along } = await import('/js/shared/npcRoute.js'); const a = along(w.r.R, w.r.R.len * 0.65); p = [a.x, a.z]; }
      await app.store.createEntities([await q.prop('qa_caixa', 'pack:crate-wood', [p[0], 0, p[1]], { scale: [0.6, 0.6, 0.6] })]);
      for (let i = 0; i < 100 && !app.physics.near(p[0], p[1], 2, []).some(s => s.id === 'qa_caixa'); i++) await q.sleep(20);
      q.rec(['qa_w'], 'qa_caixa'); return p;`);
    await ev(`await window.__q.sleep(2600); return 1;`);
    await shot(`caixa${OLD ? '_old' : ''}`);
    await ev(`await window.__q.sleep(20000); return 1;`);
    const R = await ev(`return window.__q.stop();`), S = R.data.qa_w;
    // parado diante da caixa: longe do balcão, sem andar, perto dela
    let waited = 0;
    for (let i = 1; i < S.length; i++) if (S[i][8] > 0.5 && S[i][7] < 1.0 && Math.hypot(S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2]) < 0.002) waited += S[i][0] - S[i - 1][0];
    const B = out.box = { onde: spot, folgaMin: Math.min(...S.map(s => s[7])), paradoDiante: +waited.toFixed(2), ...analyse(S) };
    await ev(`await window.vtt.store.deleteEntities(['qa_caixa']); window.__q.rec(['qa_w']); await window.__q.waitHome('qa_w'); return 1;`);
    B.depois = analyse((await ev(`return window.__q.stop();`)).data.qa_w);
    pass.caixaNaoAtravessa = B.folgaMin >= 0.2 && B.dentro === 0;
    pass.caixaEspera = B.paradoDiante > 1;
    pass.caixaSemSalto = B.maiorSalto < 0.2 && B.depois.maiorSalto < 0.2;
  }

  // ---------------- mesa preferida bloqueada: serve a reserva; liberada, volta para a preferida (senão cada tela fica com uma mesa)
  if (PARTS.has('redo')) {
    const D = out.redo = await ev(`await window.__t.clear(); const q = window.__q, app = window.vtt, st = app.store;
      await st.createEntities([await q.prop('qa_m1', 'pack:restaurant-table', [6, 0, 0]), await q.prop('qa_m2', 'pack:restaurant-table', [-6, 0, 0]), await q.doll('qa_w', 'Garçom QA', [0, 0, 0], { npc: { role: 'waiter' } })]);
      await q.sleep(2000); window.__t.cam(0, 9, 8, 0, 0, 0);
      const side = async (ok, ms) => { const t0 = performance.now(); let r = null; while (performance.now() - t0 < ms) { r = app.scenes.view('qa_w')?._walk?.r; if (r && ok(Math.sign(r.sx))) return { s: Math.sign(r.sx), ms: Math.round(performance.now() - t0) }; await q.sleep(100); } return { s: r ? Math.sign(r.sx) : null, ms: null }; };
      const first = await side(() => true, 20000);
      await st.createEntities([await q.prop('qa_caixona', 'pack:crate-wood', [6 * first.s, 0, 0], { scale: [8, 1.5, 8] })]);
      const spare = await side(s => s === -first.s, 90000);
      await st.deleteEntities(['qa_caixona']);
      const back = await side(s => s === first.s, 120000);
      return { first, spare, back };`);
    pass.mesaReserva = D.first.s !== null && D.spare.ms !== null;
    pass.mesaPreferidaVolta = D.back.ms !== null;
  }

  // ---------------- "andando sem rumo" (terror): caixa na reta
  if (PARTS.has('wander')) {
    await ev(`await window.__t.clear(); const q = window.__q, st = window.vtt.store;
      const t = await q.doll('qa_h', 'Perdido QA', [0, 0, 0], {}); t.hact = { k: 'wander', w: [1, 0, 4] };
      await st.createEntities([t]); await q.sleep(3000); return 1;`);
    await cam([2, 4.5, 4], [2, 0.4, 0]);
    await ev(`window.__q.rec(['qa_h']); await window.__q.sleep(16000); return 1;`);
    const free = analyse((await ev(`return window.__q.stop();`)).data.qa_h);
    await ev(`await window.__q.waitHome('qa_h'); const q = window.__q, app = window.vtt;
      await app.store.createEntities([await q.prop('qa_cx', 'pack:crate-wood', [2.6, 0, 0], { scale: [0.6, 0.6, 0.6] })]);
      for (let i = 0; i < 100 && !app.physics.near(2.6, 0, 2, []).some(s => s.id === 'qa_cx'); i++) await q.sleep(20);
      q.rec(['qa_h'], 'qa_cx'); await q.sleep(18000); return 1;`);
    const S = (await ev(`return window.__q.stop();`)).data.qa_h;
    const W = out.wander = { livre: free, comCaixa: { folgaMin: Math.min(...S.map(s => s[7])), maisLonge: Math.max(...S.map(s => s[8])), ...analyse(S) } };
    pass.wanderAnda = W.livre.andou > 4;
    pass.wanderNaoAtravessa = W.comCaixa.folgaMin >= 0.2 && W.comCaixa.dentro === 0;
    pass.wanderSemSalto = W.livre.maiorSalto < 0.2 && W.comCaixa.maiorSalto < 0.2;
  }

  // ---------------- mapas gerados: todos os garçons/baristas, um ciclo por grupo de câmera
  for (const [part, type, size, seed] of [['restaurant', 'restaurant', 'medium', 2], ['city', 'city', 'small', 1]]) {
    if (!PARTS.has(part)) continue;
    const list = await ev(`await window.__t.clear(); await window.__t.gen('${type}', { size: '${size}', seed: ${seed} }); await window.__q.sleep(5000);
      return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && /^(waiter|barista)$/.test(e.npc?.role || '')).map(e => ({ id: e.id, name: e.name, p: e.position }));`, 600000);
    const M = out[part] = { garcons: list.length, medidos: 0, andaram: 0, dentro: 0, maiorSalto: 0, porGarcom: [] };
    const done = new Set();
    for (let g = 0; g < 4; g++) {
      const c = list.find(e => !done.has(e.id));
      if (!c) break;
      const group = list.filter(e => !done.has(e.id) && Math.hypot(e.p[0] - c.p[0], e.p[2] - c.p[2]) < 18 && Math.abs(e.p[1] - c.p[1]) < 1);
      group.forEach(e => done.add(e.id));
      await cam([c.p[0] + 3, c.p[1] + 6, c.p[2] + 3], [c.p[0], c.p[1] + 0.5, c.p[2]]);
      await ev(`await window.__q.settle(); window.__q.rec(${JSON.stringify(group.map(e => e.id))}); await window.__q.sleep(36000); return 1;`);
      const R = await ev(`return window.__q.stop();`);
      for (const e of group) {
        const S = R.data[e.id];
        if (!S?.length) continue;
        const a = analyse(S);
        M.medidos++; if (a.andou > 3) M.andaram++; M.dentro += a.dentro; M.maiorSalto = Math.max(M.maiorSalto, a.maiorSalto);
        M.porGarcom.push({ nome: e.name, andou: a.andou, dentro: a.dentro, invadidos: a.invadidos, velMed: a.vel.med });
        if (a.dentro) {
          const first = S.find(s => s[6].length);
          (M.diag ||= []).push({ nome: e.name, casa: e.p, ponto: [first[1], first[2]], doBalcao: first[8], objetos: await ev(`return window.__q.what(${JSON.stringify(a.invadidos)});`), estado: await ev(`return window.__q.state('${e.id}');`) });
        }
      }
      if (g === 0) await shot(`${part}${OLD ? '_old' : ''}`);
    }
    M.porGarcom = M.porGarcom.slice(0, 12);
    pass[part + 'Andou'] = M.andaram >= 1;
    pass[part + 'SemAtravessar'] = M.dentro === 0;
    pass[part + 'SemSalto'] = M.maiorSalto < 0.2;
  }

  // ---------------- pedestres do cyberpunk (posição pela instanceMatrix); carro (vehicle/dyn) é contado à parte
  if (PARTS.has('cyber')) {
    await ev(`await window.__t.clear(); const st = window.vtt.store;
      const g = await window.__t.gen('cyberpunk', { size: 'small', seed: 1 });
      await st.updateScene(st.viewSceneId, { traffic: g.map.scene.traffic, 'environment.cyberAtmos': true });
      await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.walk_int': 1 } });
      window.__walks = g.map.scene.traffic.walks;
      await window.__q.sleep(8000); return 1;`, 600000);
    await cam([0, 45, 30], [0, 0, 0]);
    const sample = ms => ev(`const app = window.vtt, q = window.__q; const t0 = performance.now(); let n = 0, parado = 0, carro = 0, caixa = 0, fr = 0; const quem = {};
      const box = window.__box || null;
      while (performance.now() - t0 < ${ms}) {
        await q.frame();
        const mesh = app.engine.scene.getObjectByName('pedestres-cyber'); if (!mesh) continue; fr++;
        const M = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) {
          const o = i * 16; if (!M[o]) continue;
          const x = M[o + 12], z = M[o + 14]; n++;
          const hit = q.inside(x, z, 0.06, 0.2, null, s => s.vehicle || s.dyn).ids;
          if (hit.length) { parado++; for (const k of hit) { const Q = quem[k] ||= { n: 0, p: [+x.toFixed(2), +z.toFixed(2)], ped: i }; Q.n++; } }
          else if (q.inside(x, z, 0.06, 0.2).ids.length) carro++;
          if (box && Math.abs(x - box[0]) < box[2] && Math.abs(z - box[1]) < box[2]) caixa++;
        }
      }
      const objetos = q.what(Object.keys(quem).slice(0, 5)).map(o => ({ ...o, ...quem[o.id] }));
      return { objetos, aneis: window.__walks, amostras: n, porQuadro: +(n / Math.max(1, fr)).toFixed(1), emObjetoParado: parado, emCarro: carro, naCaixa: caixa, ativos: app.cyberPedestrians?.stats };`);
    const before = await sample(25000);
    await shot(`cyber${OLD ? '_old' : ''}`);
    // caixa no meio da calçada: o anel tem que desviar (ou sumir) em até ~5 s
    // maior passo de um pedestre visível entre quadros, incluindo o instante em que as calçadas são refeitas
    await ev(`const app = window.vtt; const J = window.__jump = { max: 0, on: true, last: [] };
      const f = () => { if (!J.on) return; const mesh = app.engine.scene.getObjectByName('pedestres-cyber'); if (mesh) { const M = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) { const o = i * 16, L = J.last[i]; if (M[o] && L) J.max = Math.max(J.max, Math.hypot(M[o + 12] - L[0], M[o + 14] - L[1])); J.last[i] = M[o] ? [M[o + 12], M[o + 14]] : null; } } requestAnimationFrame(f); };
      requestAnimationFrame(f); return 1;`);
    await ev(`const app = window.vtt, q = window.__q; const boxes = [], L = [];
      for (const [x0, z0, x1] of window.__walks.slice(0, 6)) boxes.push([(x0 + x1) / 2, z0]);
      for (let i = 0; i < boxes.length; i++) L.push(await q.prop('qa_cy' + i, 'pack:crate-wood', [boxes[i][0], 0.06, boxes[i][1]], { scale: [0.6, 0.6, 0.6] }));
      await app.store.createEntities(L); window.__boxes = boxes; await q.sleep(7000); return 1;`);
    const boxHits = await ev(`const app = window.vtt, q = window.__q; const t0 = performance.now(); let n = 0, hit = 0, fr = 0;
      while (performance.now() - t0 < 30000) {
        await q.frame();
        const mesh = app.engine.scene.getObjectByName('pedestres-cyber'); if (!mesh) continue; fr++;
        const M = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) { const o = i * 16; if (!M[o]) continue; const x = M[o + 12], z = M[o + 14]; n++; if (window.__boxes.some(b => Math.abs(x - b[0]) < 0.3 && Math.abs(z - b[1]) < 0.3)) hit++; }
      }
      window.__jump.on = false;
      return { amostras: n, porQuadro: +(n / Math.max(1, fr)).toFixed(1), dentroDasCaixas: hit, maiorSalto: +window.__jump.max.toFixed(2), ms: app.cyberPedestrians?.stats?.msPerFrame };`);
    await shot(`cyber_caixas${OLD ? '_old' : ''}`);
    out.cyber = { antes: before, comCaixas: boxHits };
    pass.cyberAnda = before.amostras > 100;
    pass.cyberSemAtravessar = before.emObjetoParado === 0;
    pass.cyberNaoEsvazia = boxHits.porQuadro >= before.porQuadro * 0.8; // antes: um caixote por quarteirão esvaziava a calçada
    pass.cyberSemSalto = boxHits.maiorSalto <= 1.3; // 0,8 m do desvio + um passo
    pass.cyberDesviaDaCaixa = boxHits.amostras > 100 && boxHits.dentroDasCaixas === 0;
    await ev(`await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.walk_int': 0.2 } }); await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { traffic: null, 'environment.cyberAtmos': false }); return 1;`);
  }

  // ---------------- 10 garçons: tempo do complemento por quadro
  if (PARTS.has('perf')) {
    const ids = await ev(`await window.__t.clear(); const q = window.__q, st = window.vtt.store, L = [], ids = [];
      for (let i = 0; i < 10; i++) {
        const x = (i % 5) * 4 - 8, z = i < 5 ? -4 : 4;
        L.push(await q.prop('qa_t' + i, 'pack:restaurant-table', [x, 0, z + 4]), await q.doll('qa_g' + i, 'G' + i, [x, 0, z], { npc: { role: 'waiter' } }));
        ids.push('qa_g' + i);
      }
      await st.createEntities(L); await q.sleep(3000); return ids;`);
    await cam([0, 14, 14], [0, 0, 0]);
    await ev(`return await window.__q.settle();`);
    out.perf = await ev(`return await window.__q.perf(${JSON.stringify(ids)}, 45000);`);
    pass.perfAndam = out.perf.andaram >= 8;
    pass.perfAddon = out.perf.addonMsMedio < 0.15;
  }

  const errors = msgs.filter(m => /pageerror|\[token addon\]|cyberPedestrians|terror anim/.test(m)).slice(0, 8);
  pass.semErro = errors.length === 0;
  return { PASS: Object.values(pass).every(Boolean), pass, out, errors };
};
