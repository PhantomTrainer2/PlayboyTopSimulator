// V9 (3.1): reações dos NPCs no jogo de verdade, restaurante gerado, mestre + 2 jogadores.
//   GPU=1 node run.mjs http://localhost:<porta> tests/y9_f3a_react.mjs out/y9_f3a_react
//   OLD=1 … → sem mods/npcReact.js no cliente (tem que REPROVAR: o NPC não sai do lugar)
import { joinAsGM, mainEval } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';
import { joinPlayer } from './y9_lib.mjs';

const OLD = process.env.OLD === '1';
const PARTS = new Set((process.env.PARTS || 'fuga,empurrao,persegue,contra,parede,garcom,arrasta,combate,custo').split(',')); // o sorteio dos clientes não muda com PARTS

const PAGE = `
  window.__r = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    frame: () => new Promise(r => requestAnimationFrame(r)),
    inside(x, z, y, r = 0.18) {
      const own = [], segs = window.vtt.physics.near(x, z, 4, own), hit = new Set();
      for (const s of segs) {
        if (!s.move) continue;
        if (s.top !== undefined && (s.top <= y + 0.05 || (s.bottom ?? 0) >= y + 1.7)) continue;
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], k = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
        if (Math.hypot(s.a[0] + dx * k - x, s.a[1] + dz * k - z) - (s.thickness || 0) / 2 < r) hit.add(s.id || 'sem-id');
      }
      return [...hit];
    },
    pos(id) { const v = window.vtt.scenes.view(id); return v ? [+v.root.position.x.toFixed(3), +v.root.position.z.toFixed(3)] : null; },
    rec(id) {
      const app = window.vtt, R = this.R = { on: true, s: [] }, v0 = app.scenes.view(id), h = [v0.root.position.x, v0.root.position.z], own = new Set(this.inside(h[0], h[1], v0.displayPos.y));
      const loop = () => {
        if (!R.on) return;
        const v = app.scenes.view(id);
        if (v) {
          const p = v.root.position, from = Math.hypot(p.x - h[0], p.z - h[1]), e = app.store.entity(id);
          // a cadeira em que estava não conta enquanto ele ainda sai dela (ou volta a ela)
          const hits = e.react?.pts ? this.inside(p.x, p.z, v.displayPos.y).filter(k => !(from < 1.3 && own.has(k)) && !(e.react.k === 'back' && Math.hypot(p.x - e.react.pts.at(-1)[0], p.z - e.react.pts.at(-1)[2]) < 1.3)) : [];
          R.s.push([app.socket.serverNow(), +p.x.toFixed(3), +p.z.toFixed(3), v.custom?.controller?.curAnim || '', hits, e.react?.k || '', +(e.facing || 0).toFixed(3)]);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      return true;
    },
    stop() { this.R.on = false; return this.R.s; },
    async until(fn, ms = 30000) { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await this.sleep(100); } return false; },
    async settle() {
      const R = window.vtt.engine.renderer; let n = R.info.programs.length, same = 0;
      for (let i = 0; i < 60 && same < 8; i++) { await this.sleep(500); const m = R.info.programs.length; same = m === n && !document.querySelector('.warm-overlay') ? same + 1 : 0; n = m; }
      return n;
    },
  };
  window.__upd = {}; window.__sent = [];
  window.vtt.socket.on('entity.updated', m => (window.__upd[m.id] ||= []).push(Object.keys(m.changes).join('+')));
  const req = window.vtt.socket.request.bind(window.vtt.socket);
  window.vtt.socket.request = (t, p) => { const q = req(t, p); if (/^npc\\./.test(t)) { const o = { t, p }; window.__sent.push(o); q.then(r => { o.r = r; }, e => { o.e = String(e?.message || e); }); } return q; };
`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const ev = async (pg, code, t = 240000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const stub = async target => { if (OLD) await target.route('**/js/mods/npcReact.js', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: 'export function install() {}' })); };
  await stub(page);
  const roomId = await joinAsGM(page, base);
  const gm = c => ev(page, c);
  await gm(T_HELPERS + ' return 1;');
  await gm(`const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    await window.vtt.socket.request('room.settings', { changes: { 'autoSheets.tokens': false } });
    await window.__t.clear(); const g = await window.__t.gen('restaurant', { size: 'medium', seed: 2 }); await window.__t.sleep(4000); return 1;`);
  const OLDARGS = OLD ? { old: true } : {};
  const joinP = async name => {
    const P = await joinPlayer(browser, base, roomId, name, msgs);
    if (OLD) { await stub(P.ctx); await P.page.reload({ waitUntil: 'domcontentloaded' }); await P.page.waitForSelector('.scene-canvas, .join-form', { timeout: 60000 }); if (await P.page.$('.join-form')) { await P.page.fill('.join-form input[type=text]', name); await P.page.click('.join-form button[type=submit]'); } await P.page.waitForSelector('.scene-canvas', { timeout: 60000 }); await P.page.waitForTimeout(2000); }
    return P;
  };
  const A = await joinP('Ana'), B = await joinP('Beto');
  const pa = c => ev(A.page, c), pb = c => ev(B.page, c), all = [page, A.page, B.page];
  const uidA = await pa('return window.vtt.store.user.id;'), uidB = await pb('return window.vtt.store.user.id;');
  for (const p of all) await ev(p, PAGE + ' await window.__r.sleep(1500); return 1;');

  const npcs = await gm(`return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && e.npc).map(e => ({ id: e.id, role: e.npc.role, pose: e.pose || null, fur: e.furniture?.id || null, p: e.position, facing: e.facing || 0, actor: !!e.actorId }));`);
  const seated = npcs.filter(n => n.fur && /sit/.test(n.pose || ''));
  const waiters = npcs.filter(n => /^(waiter|barista)$/.test(n.role));
  const out = { old: OLD, npcs: npcs.length, sentados: seated.length, garcons: waiters.length, comFicha: npcs.filter(n => n.actor).length, ...OLDARGS }, pass = {}, prints = out.prints = [];
  const used = new Set();
  // o sentado mais longe dos já usados: um caso não atrapalha o outro
  const take = list => { const far = n => Math.min(99, ...[...used].map(u => Math.hypot(u.p[0] - n.p[0], u.p[2] - n.p[2]))); const n = list.filter(x => !used.has(x)).sort((a, b) => far(b) - far(a))[0]; used.add(n); return n; };
  const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }); prints.push(`${outDir}/${name}.png`); };
  const cam = (x, y, z, h = 6, d = 1.3) => gm(`window.__t.cam(${x + d}, ${y + h}, ${z + d}, ${x}, ${y + 0.6}, ${z}); await window.__r.sleep(700); return 1;`);
  const ent = id => gm(`const e = window.vtt.store.entity('${id}'); return { p: e.position, pose: e.pose || null, fur: e.furniture?.id || null, react: e.react || null, facing: e.facing || 0 };`);
  const idle = (id, ms = 90000) => gm(`return await window.__r.until(() => !window.vtt.store.entity('${id}').react, ${ms});`);

  /** Herói do jogador a 0,9 m do NPC, do lado que deixa o empurrão (para o outro lado) livre. */
  async function hero(id, uid, npc) {
    return gm(`const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js'), C = app.characters;
      const n = app.scenes.view('${npc.id}').root.position, y = app.scenes.view('${npc.id}').displayPos.y; let best = null, bs = -1e9;
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = n.x + Math.cos(a) * 0.95, z = n.z + Math.sin(a) * 0.95, far = window.__r.inside(n.x - Math.cos(a) * 1.0, n.z - Math.sin(a) * 1.0, y).length, near = window.__r.inside(x, z, y).length;
        const s = -far * 10 - near; if (s > bs) { bs = s; best = [x, y, z]; } }
      const t = createEntity('token', { id: '${id}', name: '${id === 'y9r_herA' ? 'Ana' : 'Beto'}', position: best, facing: 0, ownerIds: ['${uid}'], media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.7 }, stats: { hp: { value: 10, max: 10 } } });
      if (st.entity('${id}')) await st.deleteEntities(['${id}']);
      await st.createEntities([t]); await window.__r.sleep(900); return best;`);
  }
  const away = id => gm(`await window.vtt.store.updateEntity('${id}', { position: [60, 0, 60] }); return 1;`);
  const setR = (id, k) => gm(`await window.vtt.store.updateEntity('${id}', { npcReact: '${k}' }); await window.__r.sleep(300); return 1;`);
  const waitView = id => Promise.all([A.page, B.page].map(p => ev(p, `await window.__r.until(() => window.vtt.scenes.view('${id}'), 20000); return 1;`)));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const at = (S, t) => { let i = 1; while (i < S.length - 1 && S[i][0] < t) i++; const a = S[i - 1], b = S[i], k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 1; return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };

  // prints: telhado cortado na tela do mestre (seletor de andar, engine/levels.js)
  await gm(`const L = window.vtt.levels; L.manual = 0; L._t = 1; L._renderWidget(); await window.__r.sleep(800); return 1;`);
  await cam(seated[0].p[0], seated[0].p[1], seated[0].p[2], 10, 7);
  out.programasAntes = await gm('return await window.__r.settle();');

  // ---------------- 1) TAPA em cliente sentado → fuga; 3 clientes; volta e senta
  {
    const n = take(seated), C = { npc: n.id, papel: n.role };
    if (PARTS.has('fuga')) {
    out.fuga = C;
    await setR(n.id, 'flee'); await hero('y9r_herA', uidA, n); await waitView('y9r_herA');
    await cam(n.p[0], n.p[1], n.p[2]);
    for (const p of all) await ev(p, `window.__r.rec('${n.id}'); window.__upd['${n.id}'] = []; return 1;`);
    await pa(`window.vtt.actions.slap('y9r_herA', '${n.id}'); return 1;`);
    C.comecou = await gm(`return await window.__r.until(() => window.vtt.store.entity('${n.id}').react?.pts, 12000);`);
    if (C.comecou) {
      const r = (await ent(n.id)).react, end = r.pts.at(-1);
      await cam((n.p[0] + end[0]) / 2, n.p[1], (n.p[2] + end[2]) / 2, 8, 1.5);
      await gm('await window.__r.sleep(450); return 1;'); await shot('fuga');
      await gm(`await window.__r.until(() => !window.vtt.store.entity('${n.id}').react?.pts, 12000); return 1;`);
      await gm('await window.__r.sleep(800); return 1;'); await shot('fuga_fim');
    } else { await gm('await window.__r.sleep(3000); return 1;'); await shot('fuga'); }
    const [S0, S1, S2] = await Promise.all(all.map(p => ev(p, 'return window.__r.stop();')));
    const run = S0.filter(s => s[5] === 'flee'), moving = run.filter((s, i) => i && Math.hypot(s[1] - run[i - 1][1], s[2] - run[i - 1][2]) > 0.02);
    C.longe = +Math.max(0, ...S0.map(s => Math.hypot(s[1] - S0[0][1], s[2] - S0[0][2]))).toFixed(2);
    const t0 = moving[0]?.[0], t1 = moving.at(-1)?.[0];
    let gap = 0; if (t0 && t1 - t0 > 600) for (let t = t0 + 300; t < t1 - 100; t += 100) { const a = at(S0, t), b = at(S1, t), c = at(S2, t); gap = Math.max(gap, Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])); }
    C.difClientes = +gap.toFixed(3); C.duracaoMs = t0 ? Math.round(t1 - t0) : 0;
    C.animCorrendo = moving.length ? +(moving.filter(s => s[3] === 'run').length / moving.length).toFixed(2) : 0;
    C.dentro = S0.filter(s => s[4].length).length; C.invadidos = [...new Set(S0.flatMap(s => s[4]))].slice(0, 5);
    pass.tapaFuga = C.comecou && C.longe > 3;
    pass.fuga3clientes = C.duracaoMs > 600 && C.difClientes <= 0.3;
    pass.fugaAnimRun = C.animCorrendo > 0.7;
    pass.fugaSemAtravessar = C.comecou && C.dentro === 0;
    if (OLD) return { ...out, pass, PASS: Object.values(pass).every(Boolean) };
    // volta: agressor longe
    await away('y9r_herA');
    await gm(`window.__r.rec('${n.id}'); return 1;`);
    await gm(`await window.__r.until(() => window.vtt.store.entity('${n.id}').react?.k === 'back', 40000); return 1;`);
    const rb = (await ent(n.id)).react;
    if (rb?.pts) { await cam(n.p[0], n.p[1], n.p[2], 7, 1.5); await gm('await window.__r.sleep(600); return 1;'); await shot('volta_andando'); }
    C.acabou = await idle(n.id);
    await gm('await window.__r.sleep(2500); return 1;'); await cam(n.p[0], n.p[1], n.p[2], 4.5, 1); await shot('volta_no_lugar');
    const S = await gm('return window.__r.stop();'), back = S.filter((s, i) => i && s[5] === 'back' && Math.hypot(s[1] - S[i - 1][1], s[2] - S[i - 1][2]) > 0.005);
    const e = await ent(n.id);
    C.animVoltando = back.length ? +(back.filter(s => s[3] === 'walk').length / back.length).toFixed(2) : 0;
    C.dentroVolta = S.filter(s => s[4].length).length; C.invadidosVolta = [...new Set(S.flatMap(s => s[4]))].slice(0, 5);
    C.fim = { p: e.p, pose: e.pose, fur: e.fur, facing: e.facing, casa: n.p };
    C.atualizacoes = await pb(`return window.__upd['${n.id}'];`);
    pass.voltaAnimWalk = C.animVoltando > 0.7;
    pass.voltaSemAtravessar = C.dentroVolta === 0;
    pass.voltaSentado = C.acabou && dist(e.p, n.p) < 0.1 && e.pose === n.pose && e.fur === n.fur;
    pass.fugaMensagens = C.atualizacoes.length <= 6;
    }
  }

  // ---------------- 2) EMPURRÃO em sentado → assustado; desloca no máximo 1,5 m
  {
    const n = take(seated), C = { npc: n.id };
    if (PARTS.has('empurrao')) {
    out.empurrao = C;
    await setR(n.id, 'scared'); await hero('y9r_herA', uidA, n); await waitView('y9r_herA'); await cam(n.p[0], n.p[1], n.p[2], 5, 1);
    await gm(`window.__pos = []; window.__off = window.vtt.socket.on('entity.updated', m => { if (m.id === '${n.id}' && m.changes.position) window.__pos.push({ p: m.changes.position, react: !!m.changes.react }); }); return 1;`);
    await pa(`window.__sent.length = 0; window.vtt.actions.shove('y9r_herA', '${n.id}'); await window.__r.sleep(420); return 1;`);
    await shot('empurrao');
    await gm('await window.__r.sleep(1800); return 1;'); await shot('empurrao_depois');
    const P = await gm('return window.__pos;'), sent = await pa('return window.__sent.map(s => ({ t: s.t, push: s.p.push || null, k: s.r?.k || null, e: s.e || null }));');
    const first = P.find(x => !x.react);
    Object.assign(C, { sent, primeiro: first?.p || null, desloc: first ? +dist(first.p, n.p).toFixed(3) : null, k: sent.find(s => s.t === 'npc.provoke')?.k });
    pass.empurraoReage = C.k === 'scared';
    pass.empurraoDesloca = C.desloc !== null && C.desloc > 0.15 && C.desloc <= 1.5;
    await away('y9r_herA'); C.acabou = await idle(n.id);
    const e = await ent(n.id); C.fim = { p: e.p, pose: e.pose, fur: e.fur };
    pass.empurraoVoltaSentado = C.acabou && dist(e.p, n.p) < 0.1 && e.fur === n.fur;
    }
  }

  // ---------------- 3) SOCO (jogador, NPC sem ficha) → perseguir
  {
    const n = take(seated), C = { npc: n.id };
    if (PARTS.has('persegue')) {
    out.persegue = C;
    await setR(n.id, 'chase'); await hero('y9r_herB', uidB, n); await waitView('y9r_herB'); await cam(n.p[0], n.p[1], n.p[2], 8, 1.5);
    await gm(`window.__r.rec('${n.id}'); return 1;`);
    await pb(`window.__sent.length = 0; window.vtt.actions.punch('y9r_herB', '${n.id}'); return 1;`);
    C.comecou = await gm(`return await window.__r.until(() => window.vtt.store.entity('${n.id}').react, 12000);`);
    // o agressor sai correndo para onde há chão livre
    const goal = await gm(`const app = window.vtt, me = app.scenes.view('y9r_herB').displayPos, { fleeRoute, gridOf } = await import('/js/shared/npcRoute.js');
      const n = app.scenes.view('${n.id}').displayPos, R = fleeRoute(gridOf(app.physics), [me.x, me.z], [n.x, n.z], { y: me.y, r: 0.25, h: 1.7, max: 8 });
      const g = R ? R.pts.at(-1) : [me.x + 5, me.z]; await app.store.updateEntity('y9r_herB', { position: [g[0], me.y, g[1]] }); return [g[0], me.y, g[1]];`);
    await gm('await window.__r.sleep(1300); return 1;'); await shot('perseguicao');
    await gm('await window.__r.sleep(2500); return 1;');
    const e = await ent(n.id), S = await gm('return window.__r.stop();');
    C.alvo = goal; C.npcAgora = e.p; C.distFinal = +dist(e.p, goal).toFixed(2); C.distCasa = +dist(e.p, n.p).toFixed(2);
    C.dentro = S.filter(s => s[4].length).length;
    C.sent = await pb('return window.__sent.filter(s => s.t === "npc.provoke").map(s => s.r?.k || s.e);');
    pass.socoPersegue = C.comecou && C.sent[0] === 'chase' && C.distCasa > 1.5 && C.distFinal < 2.6;
    pass.persegueSemAtravessar = C.dentro === 0;
    await away('y9r_herB'); C.acabou = await idle(n.id);
    pass.persegueVolta = C.acabou && dist((await ent(n.id)).p, n.p) < 0.1;
    }
  }

  // ---------------- 4) GOLPE (jogador, NPC sem ficha: applyHit) → contra-ataque
  {
    const n = take(seated), C = { npc: n.id, comFicha: n.actor };
    if (PARTS.has('contra')) {
    out.contra = C;
    await setR(n.id, 'counter'); await hero('y9r_herA', uidA, n); await waitView('y9r_herA'); await cam(n.p[0], n.p[1], n.p[2], 5, 1);
    await pa(`window.__sent.length = 0; const app = window.vtt, { applyHit } = await import('/js/engine/actionMode.js'); const t = app.scenes.view('${n.id}').displayPos.clone(); t.y += 1;
      await applyHit(app, app.store.entity('y9r_herA'), { id: 'sword', name: 'Espada', kind: 'melee', damageType: 'cortante', fx: {} }, { kind: 'token', id: '${n.id}', point: t }, { amount: 2 }); return 1;`);
    C.comecou = await gm(`return await window.__r.until(() => window.vtt.store.entity('${n.id}').react, 12000);`);
    await gm(`await window.__r.until(() => window.vtt.store.entity('y9r_herA').stats.hp.value < 10, 12000); return 1;`);
    await shot('contra_ataque');
    await gm('await window.__r.sleep(6000); return 1;');
    C.pv = await gm(`return window.vtt.store.entity('y9r_herA').stats.hp.value;`);
    C.sent = await pa('return window.__sent.filter(s => s.t === "npc.provoke").map(s => s.r?.k || s.e);');
    pass.golpeContraAtaca = C.sent[0] === 'counter' && C.pv < 10 && C.pv >= 1;
    await away('y9r_herA'); C.acabou = await idle(n.id);
    pass.contraVolta = C.acabou && dist((await ent(n.id)).p, n.p) < 0.1;
    }
  }

  // ---------------- 5) NPC com ficha: golpe RECUSADO pelo servidor (parede no caminho) não provoca; sem a parede, provoca
  {
    const n = take(seated), C = { npc: n.id };
    if (PARTS.has('parede')) {
    out.parede = C;
    await setR(n.id, 'flee');
    C.ficha = await gm(`await window.vtt.socket.request('sheet.autoToken', { sceneId: window.vtt.store.viewSceneId, tokenId: '${n.id}' }); await window.__r.sleep(800); return !!window.vtt.store.entity('${n.id}').actorId;`);
    const h = await hero('y9r_herA', uidA, n); await waitView('y9r_herA');
    await gm(`const { createEntity } = await import('/js/shared/entities.js'), app = window.vtt, n = app.scenes.view('${n.id}').displayPos, hx = ${h[0]}, hz = ${h[2]};
      const mx = (n.x + hx) / 2, mz = (n.z + hz) / 2, dx = hz - n.z, dz = n.x - hx, l = Math.hypot(dx, dz) || 1;
      await app.store.createEntities([createEntity('wall', { id: 'y9r_wall', a: [mx - dx / l, mz - dz / l], b: [mx + dx / l, mz + dz / l], height: 3, thickness: 0.15 })]); await window.__r.sleep(800); return 1;`);
    await pa(`window.__sent.length = 0; const app = window.vtt, { applyHit } = await import('/js/engine/actionMode.js'); const t = app.scenes.view('${n.id}').displayPos.clone();
      await applyHit(app, app.store.entity('y9r_herA'), { id: 'sword', name: 'Espada', kind: 'melee', damageType: 'cortante', fx: {} }, { kind: 'token', id: '${n.id}', point: t }, { amount: 2, src: { sceneId: app.store.viewSceneId, attackerId: 'y9r_herA', targetId: '${n.id}', ranged: false } }); return 1;`);
    await gm('await window.__r.sleep(1500); return 1;');
    C.sent = await pa('return window.__sent.map(s => s.t);'); const e = await ent(n.id); C.react = e.react;
    pass.paredeSemReacao = C.ficha && !C.sent.includes('npc.provoke') && !e.react && dist(e.p, n.p) < 0.05;
    await gm(`await window.vtt.store.deleteEntities(['y9r_wall']); await window.__r.sleep(800); return 1;`);
    await pa(`window.__sent.length = 0; const app = window.vtt, { applyHit } = await import('/js/engine/actionMode.js'); const t = app.scenes.view('${n.id}').displayPos.clone();
      await applyHit(app, app.store.entity('y9r_herA'), { id: 'sword', name: 'Espada', kind: 'melee', damageType: 'cortante', fx: {} }, { kind: 'token', id: '${n.id}', point: t }, { amount: 2, src: { sceneId: app.store.viewSceneId, attackerId: 'y9r_herA', targetId: '${n.id}', ranged: false } }); return 1;`);
    await gm('await window.__r.sleep(1200); return 1;');
    C.semParede = await pa('return window.__sent.filter(s => s.t === "npc.provoke").map(s => s.r?.k || s.e);');
    pass.golpeComFichaReage = C.semParede[0] === 'flee';
    await away('y9r_herA'); C.acabou = await idle(n.id);
    }
  }

  // ---------------- 6) garçom atingido no meio do caminho: rumo da reação certo e rumo original no fim
  if (waiters.length && PARTS.has('garcom')) {
    const n = waiters[0], C = out.garcom = { npc: n.id, casa: n.p, facingCasa: n.facing };
    await setR(n.id, 'scared'); await cam(n.p[0], n.p[1], n.p[2], 9, 1.5);
    for (const p of [A.page, B.page]) await ev(p, `const a = window.vtt, v = a.scenes.view('${n.id}'); a.cameras.setMode('orbit'); a.engine.camera.position.set(v.targetPos.x + 5, v.targetPos.y + 7, v.targetPos.z + 5); a.cameras.controls.target.set(v.targetPos.x, v.targetPos.y, v.targetPos.z); a.cameras.controls.update(); return 1;`);
    const rumoNoPosto = () => gm(`await window.__r.until(() => { const w = window.vtt.scenes.view('${n.id}')._walk; return !w || (w.s < 0.01 && !w.turned); }, 60000); return window.vtt.store.entity('${n.id}').facing || 0;`);
    C.rumoAntes = await rumoNoPosto();
    C.saiu = await gm(`return await window.__r.until(() => (window.vtt.scenes.view('${n.id}')._walk?.s || 0) > 2, 60000);`);
    await hero('y9r_herA', uidA, n); await waitView('y9r_herA');
    C.desenhado = await pa(`return window.__r.pos('${n.id}');`);
    // cada tela calcula a própria rota de serviço (mods/npcWalkers.js) e elas podem divergir: aqui as duas refazem a rota agora,
    // para medir só a reação
    await Promise.all([gm, pa].map(f => f(`const w = window.vtt.scenes.view('${n.id}')._walk; if (w) w.key = ''; await window.__r.sleep(500); return 1;`)));
    await gm(`return await window.__r.until(() => (window.vtt.scenes.view('${n.id}')._walk?.s || 0) > 2, 60000);`);
    // a caminhada é desenhada em cada cliente: espera a tela da Ana alcançar a do mestre (a câmera dela acabou de chegar)
    for (let k = 0; k < 60; k++) { const [a, b] = await Promise.all([gm(`return window.__r.pos('${n.id}');`), pa(`return window.__r.pos('${n.id}');`)]); C.difAntes = +Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(2); if (C.difAntes < 0.4) break; await gm('await window.__r.sleep(500); return 1;'); }
    // diagnóstico: por que a tela da Ana anda (ou não) com o garçom
    const tela = () => `const app = window.vtt, v = app.scenes.view('${n.id}'), w = v._walk, c = app.engine.camera.position; return { cam: +Math.hypot(c.x - v.targetPos.x, c.y - v.targetPos.y, c.z - v.targetPos.z).toFixed(1), modo: app.cameras.mode, walk: w ? { s: +w.s.toFixed(2), r: !!w.r, len: w.r ? +w.r.R.len.toFixed(2) : null, lo: +w.lo.toFixed(2), hi: +w.hi.toFixed(2), cand: w.cand?.length } : null, visivel: v.root.visible };`;
    C.telaA = await pa(tela()); C.telaGM = await gm(tela());
    await pa(`window.__sent.length = 0; return 1;`);
    await gm(`window.__r.rec('${n.id}'); window.__face = []; window.vtt.socket.on('entity.updated', m => { if (m.id === '${n.id}' && 'facing' in m.changes) window.__face.push(m.changes.facing); }); return 1;`);
    await pa(`window.__sent.length = 0; window.vtt.actions.slap('y9r_herA', '${n.id}'); return 1;`);
    C.comecou = await gm(`return await window.__r.until(() => window.vtt.store.entity('${n.id}').react?.pts, 8000);`);
    C.sent = await pa('return window.__sent.map(s => s.r?.k || s.r?.ok || s.e);'); C.avisos = await pa('return [...document.querySelectorAll(".toast")].map(t => t.textContent).slice(-3);');
    const r = (await ent(n.id)).react; C.partida = r?.pts?.[0] || null;
    await gm('await window.__r.sleep(500); return 1;'); await shot('garcom_reage');
    const S = await gm('return window.__r.stop();');
    let jump = 0, look = 0, bad = 0; for (let i = 1; i < S.length; i++) { const d = Math.hypot(S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2]), ex = d - 4.5 * (S[i][0] - S[i - 1][0]) / 1000; if (ex > jump) { jump = ex; C.saltoEm = { d: +d.toFixed(3), dtMs: Math.round(S[i][0] - S[i - 1][0]), de: [S[i - 1][1], S[i - 1][2]], para: [S[i][1], S[i][2]], k: S[i][5] }; } if (S[i][5] === 'scared' && d > 0.02) { look++; const a = S[i][6] - Math.atan2(S[i][2] - S[i - 1][2], S[i][1] - S[i - 1][1]); if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.8) bad++; } }
    C.maiorSalto = +jump.toFixed(3); C.olhaErrado = look ? +(bad / look).toFixed(2) : null;
    await away('y9r_herA'); C.acabou = await idle(n.id);
    await gm('await window.__r.sleep(1500); return 1;');
    C.rumoDepois = await rumoNoPosto();
    C.rumoServidor = await gm(`return window.__face.at(-1);`);
    const e = await ent(n.id); C.fim = { p: e.p, facing: e.facing };
    // rumoServidor = o que o servidor gravou no fim (o de antes da reação); o cliente parado no posto tem que mostrar o mesmo
    pass.garcomRumoOriginal = Math.abs(C.rumoDepois - C.rumoServidor) < 0.01;
    pass.garcomReage = C.comecou && C.maiorSalto < 0.4 && C.olhaErrado !== null && C.olhaErrado < 0.25;
    pass.garcomVoltaAoPosto = C.acabou && dist(e.p, n.p) < 0.2;
    C.voltouAServir = await gm(`return await window.__r.until(() => (window.vtt.scenes.view('${n.id}')._walk?.s || 0) > 1, 60000);`);
    pass.garcomVoltaAServir = C.voltouAServir;
  }

  // ---------------- 7) mestre arrasta → solta
  {
    const n = take(seated), C = { npc: n.id };
    if (PARTS.has('arrasta')) {
    out.arrasta = C;
    await setR(n.id, 'flee'); await hero('y9r_herA', uidA, n); await waitView('y9r_herA'); await cam(n.p[0], n.p[1], n.p[2]);
    await pa(`window.__sent.length = 0; window.vtt.actions.slap('y9r_herA', '${n.id}'); return 1;`);
    C.comecou = await gm(`return await window.__r.until(() => window.vtt.store.entity('${n.id}').react?.pts, 8000);`);
    C.sent = await pa('return window.__sent.map(s => ({ t: s.t, pts: s.p.pts || null, r: s.r || s.e }));');
    C.toasts = await pa('return [...document.querySelectorAll(".toast")].map(t => t.textContent).slice(-4);');
    await gm(`const app = window.vtt, st = app.store, p = [${n.p[0]}, ${n.p[1]}, ${n.p[2]}];
      app.socket.send('drag', { t: 'drag', sceneId: st.viewSceneId, id: '${n.id}', position: p, facing: 0, hover: false, walk: false });
      await st.moveToken('${n.id}', p, 0); await window.__r.sleep(2500); return 1;`);
    const e = await ent(n.id), live = await gm(`return window.vtt.npcReact.active('${n.id}');`);
    C.fim = { p: e.p, react: e.react, live };
    pass.mestreArrastaSolta = C.comecou && !e.react && !live && dist(e.p, n.p) < 0.1;
    }
  }

  // ---------------- 8) combate ativo → só balão
  {
    const n = take(seated), C = { npc: n.id };
    if (PARTS.has('combate')) {
    out.combate = C;
    await setR(n.id, 'flee'); await hero('y9r_herA', uidA, n); await waitView('y9r_herA');
    await gm(`await window.vtt.socket.request('combat.update', { changes: { active: true } }); await window.__r.sleep(500); return 1;`);
    await pa(`window.__sent.length = 0; window.vtt.actions.slap('y9r_herA', '${n.id}'); await window.__r.sleep(3000); return 1;`);
    C.sent = await pa('return window.__sent.filter(s => s.t === "npc.provoke").map(s => s.r?.k || s.e);');
    const e = await ent(n.id); C.fim = { p: e.p, react: e.react };
    pass.combateNaoAnda = C.sent[0] === 'face' && !e.react && dist(e.p, n.p) < 0.05;
    await gm(`await window.vtt.socket.request('combat.update', { changes: { active: false } }); return 1;`);
    }
  }

  // ---------------- 9) 8 reagindo: custo do gancho por quadro; programas; ajustes do mestre
  if (PARTS.has('custo')) {
    const list = seated.filter(n => !used.has(n)).slice(0, 8), C = out.custo = { pedidos: list.length };
    for (const n of list) await setR(n.id, 'flee');
    await hero('y9r_herA', uidA, list[0]);
    C.ms = await gm(`const app = window.vtt, i = app.frameHooks.findIndex(f => String(f).includes('live.size')), orig = app.frameHooks[i], v = [];
      app.frameHooks[i] = dt => { const t0 = performance.now(); orig(dt); if (document.body) v.push(performance.now() - t0); };
      let max = 0; for (const id of ${JSON.stringify(list.map(n => n.id))}) await app.npcReact.provoke(id, 'y9r_herA', 'hit');
      for (let k = 0; k < 120; k++) { await window.__r.frame(); max = Math.max(max, ${JSON.stringify(list.map(n => n.id))}.filter(id => app.npcReact.active(id)).length); }
      app.frameHooks[i] = orig; return { medio: +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(4), quadros: v.length, ativos: max };`);
    pass.custoBaixo = C.ms.medio < 0.25; // o relógio do navegador tem passo de 0,1 ms
    out.menu = await gm(`const app = window.vtt, e = app.store.entity('${list[0].id}'); const m = app.contextMenuProviders.flatMap(f => { try { return f({ entity: e }) || []; } catch { return []; } }); const el = document.createElement('div'); app.settingsSections.find(s => /Rea/.test(s.title)).render(el); return { itens: m.filter(i => /rea/i.test(i.label || '')).map(i => i.label), caixas: el.querySelectorAll('input[type=checkbox]').length };`);
    pass.mestreMenu = out.menu.itens.length >= 1 && out.menu.caixas === 3;
  }

  out.programasDepois = await gm('return await window.__r.settle();');
  pass.semShaderNovo = out.programasDepois === out.programasAntes;
  return { ...out, pass, PASS: Object.values(pass).every(Boolean) };
};
