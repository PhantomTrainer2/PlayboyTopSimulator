// V8 A2 — 2.1h: conversa sentada — o ouvinte vira a cabeça (suave, ±70°) para quem fala; quem fala olha para um ouvinte.
// 3 personagens (boneco) e 1 modelo/PNG sentados em volta de uma mesa, conversando (social.talk). Confere: o alvo do olhar bate com
// quem fala (talkReaction), o giro é suave (lerp), limitado a 70°, o código "só cabeça" (H..h) entra na chave do quadro do boneco.
// Prints: talk-table.png (visão geral), talk-listener-N.png (cabeça virada em instantes diferentes).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, look, T } from './x5_a2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  await joinAsGM(page, base);
  await useDnd(page);
  const seat = [['Ana', 90], ['Beto', 210], ['Cida', 330]];
  const ids = {};
  for (const [name, ang] of seat) {
    const a = ang * Math.PI / 180;
    const c = await mkChar(page, { name, pos: [Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5] });
    ids[name] = c.id;
  }
  await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const ents = [createEntity('prop', { name: 'Mesa', primitive: 'table', position: [0, 0, 0] })];
    for (const [n, ang] of ${JSON.stringify(seat)}) { const a = ang * Math.PI / 180; ents.push(createEntity('prop', { name: 'Cadeira ' + n, primitive: 'chair', position: [Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35], rotation: [0, 0, 0] })); }
    await st.createEntities(ents); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  const sat = await ev(page, `
    const app = window.vtt, st = app.store; const ids = ${JSON.stringify(ids)}; const res = {};
    for (const [n, id] of Object.entries(ids)) {
      const chair = Object.values(st.scene.entities).find(e => e.name === 'Cadeira ' + n);
      await app.actions.sit(id, chair?.id); await new Promise(r => setTimeout(r, 700));
      const e = st.entity(id); const ang = Math.atan2(-e.position[2], -e.position[0]);
      await st.updateEntity(id, { facing: ang }); await new Promise(r => setTimeout(r, 300));
      res[n] = { pose: st.entity(id).pose, pos: st.entity(id).position.map(x => +x.toFixed(2)) };
    }
    return res;`);
  out.sat = sat;
  out.talk = await ev(page, `
    const app = window.vtt, st = app.store, ids = ${JSON.stringify(ids)};
    try { return await app.socket.request('social.talk', { sceneId: st.viewSceneId, ids: Object.values(ids), mood: 'pleasant' }); } catch (e) { return { err: e.message }; }`);
  await sleep(1500);
  out.social = await ev(page, `const st = window.vtt.store; return Object.fromEntries(Object.entries(${JSON.stringify(ids)}).map(([n, id]) => [n, st.entity(id).social ? { g: !!st.entity(id).social.g, n: st.entity(id).social.n, N: st.entity(id).social.N } : null]));`);
  await look(page, [0, 0.4, 0], { yaw: 0, dist: 4.2, height: 2.6, wait: 800 });
  await page.screenshot({ path: outDir + '/talk-table.png' });
  // amostra ~12 s: quem fala (talkReaction), para quem cada um olha, giro suave
  const samples = [];
  const SM = `
    const app = window.vtt, st = app.store, ids = ${JSON.stringify(ids)};
    const SO = await import('/js/actions/social.js'); const o = { anim: '', speaking: false, k: 0, spk: 0 };
    const now = SO.serverNow(app); const rows = {}; let spk = null;
    for (const [n, id] of Object.entries(ids)) { const e = st.entity(id); SO.talkReaction(e.social, now, o); if (o.speaking) spk = n; }
    for (const [n, id] of Object.entries(ids)) { const L = app.aim.talkLook(id); const v = app.scenes.view(id); const code = app.aim.codeFor(v, v.custom?.controller); rows[n] = { yaw: L ? +L.yaw.toFixed(3) : null, target: L ? Object.entries(ids).find(([, i]) => i === L.target)?.[0] || null : null, code }; }
    return { spk, rows, k: o.k };`;
  for (let i = 0; i < 40; i++) { samples.push(await ev(page, SM)); await sleep(300); if (i === 12) await page.screenshot({ path: outDir + '/talk-listener-a.png' }); if (i === 28) await page.screenshot({ path: outDir + '/talk-listener-b.png' }); }
  const lim = 70 * Math.PI / 180;
  let listenOk = 0, listenN = 0, speakOk = 0, speakN = 0, maxYaw = 0, codeSeen = false, maxStep = 0; const prev = {};
  for (const s of samples) {
    for (const [n, r] of Object.entries(s.rows)) {
      if (r.yaw != null) { maxYaw = Math.max(maxYaw, Math.abs(r.yaw)); if (prev[n] != null) maxStep = Math.max(maxStep, Math.abs(r.yaw - prev[n])); prev[n] = r.yaw; }
      if (r.code && /^H/.test(r.code)) codeSeen = true;
      if (!s.spk) continue;
      if (n === s.spk) { speakN++; if (r.target && r.target !== n) speakOk++; }
      else { listenN++; if (r.target === s.spk) listenOk++; }
    }
  }
  out.stats = { samples: samples.length, listenOk, listenN, speakOk, speakN, maxYaw: +maxYaw.toFixed(3), limit: +lim.toFixed(3), maxStep: +maxStep.toFixed(3), codeSeen };
  out.first = samples[5];
  // transição: quem fala muda (a cada 3,6 s) → o giro percorre os níveis (não pula)
  out.pass = !!(listenN > 20 && listenOk / listenN > 0.8 && speakN > 5 && speakOk / speakN > 0.8 && maxYaw <= lim + 0.02 && maxYaw > 0.25 && codeSeen && maxStep < 0.9);
  out.msgs = msgs.slice(0, 8);
  return out;
};
