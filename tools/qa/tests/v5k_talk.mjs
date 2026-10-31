// V5-K (59): conversa entre 3 tokens (agradável, tensa, desagradável): virados para o centro, um fala e os outros
// reagem com gestos diferentes; as reações ciclam e mudam por tipo. Confere ao vivo a animação pintada de cada boneco,
// simula 40 rodadas pela mesma função dos clientes e tira prints. Sair andando: o grupo se refaz (3 → 2) e acaba com 1.
// Jogadoras: a 1ª puxa conversa com um NPC (entra direto) e com o token da 2ª (convite → ela aceita pela janela).
// Servidor recusa: puxar conversa por token alheio, gravar `social` em token alheio, conversa falsa por entity.update.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, look, anims, sleep } from './v5k_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const r = 1.3, P3 = a => [+(Math.cos(a) * r).toFixed(2), 0, +(Math.sin(a) * r).toFixed(2)];
  const S = await setup(page, { tree: null, wallZ: -12, tokens: [
    { name: 'Ana', kind: 'doll', at: P3(Math.PI / 2) }, { name: 'Bia', kind: 'doll', at: P3(Math.PI / 2 + 2.1) }, { name: 'Caio', kind: 'doll', at: P3(Math.PI / 2 - 2.1) },
    { name: 'Img', kind: 'image', at: [7, 0, 1] }, { name: 'Png', kind: 'png', at: [8.4, 0, -0.2] }, { name: 'Dani', kind: 'doll', at: [5.6, 0, -0.2] },
    { name: 'NPC', kind: 'doll', at: [-7, 0, 0] }, { name: 'Jog1', kind: 'doll', at: [-8.2, 0, 0.5] }, { name: 'Jog2', kind: 'doll', at: [-7.5, 0, -1.3] },
  ] });
  const ids = S.ids;
  const group = [ids.Ana, ids.Bia, ids.Caio];
  const center = [0, 0];
  out.moods = {};
  for (const mood of ['pleasant', 'tense', 'unpleasant']) {
    const res = await ev(page, `return await window.vtt.social.talk(${JSON.stringify(group)}, ${JSON.stringify(mood)});`);
    await sleep(1800);
    // ao vivo: animação pintada × reação calculada (2 amostras em rodadas diferentes)
    const live = [];
    for (let i = 0; i < 2; i++) {
      // longe da troca de rodada (o quadro pintado acompanha no quadro seguinte)
      await ev(page, `const st = window.vtt.store, { TALK_CYCLE, serverNow } = await import('/js/actions/social.js'); const s = st.entity(${JSON.stringify(group[0])}).social;
        for (let j = 0; j < 40; j++) { const ph = ((serverNow(window.vtt) - s.t) % TALK_CYCLE) / TALK_CYCLE; if (ph > 0.25 && ph < 0.7) break; await new Promise(r => setTimeout(r, 100)); } return 1;`);
      live.push(await ev(page, `const app = window.vtt, so = app.social, o = {};
        for (const id of ${JSON.stringify(group)}) { const v = app.scenes.view(id); o[app.store.entity(id).name] = { painted: v.custom.controller.curAnim, want: so.reaction(id).anim, speaking: so.reaction(id).speaking, k: so.reaction(id).k }; }
        return o;`));
      if (i === 0) {
        await look(page, [0, 0, 0], { yaw: mood === 'tense' ? 60 : 0, dist: 5.5, height: 0.7, wait: 600 });
        await page.screenshot({ path: `${outDir}/talk-${mood}.png` });
      }
      await sleep(3800);
    }
    // 40 rodadas simuladas com o estado gravado
    const sim = await ev(page, `const st = window.vtt.store, { talkReaction, TALK_CYCLE } = await import('/js/actions/social.js');
      const list = ${JSON.stringify(group)}.map(id => st.entity(id).social);
      const rounds = [];
      for (let k = 0; k < 40; k++) { const now = list[0].t + k * TALK_CYCLE + 10; rounds.push(list.map(s => ({ ...talkReaction(s, now, {}) }))); }
      const set = [...new Set(rounds.flat().map(x => x.anim))].sort();
      const oneSpeaker = rounds.every(r => r.filter(x => x.speaking).length === 1);
      const distinctListeners = rounds.every(r => { const l = r.filter(x => !x.speaking).map(x => x.anim); return new Set(l).size === l.length; });
      const changes = rounds.slice(1).filter((r, i) => r.some((x, j) => x.anim !== rounds[i][j].anim)).length;
      const speakers = new Set(rounds.map(r => r.findIndex(x => x.speaking))).size;
      const S0 = list.map(s => ({ g: s.g, m: s.m, n: s.n, N: s.N }));
      return { set, oneSpeaker, distinctListeners, changes, speakers, S0 };`);
    const facing = await ev(page, `const st = window.vtt.store, res = [];
      for (const id of ${JSON.stringify(group)}) { const e = st.entity(id), want = Math.atan2(${center[1]} - e.position[2], ${center[0]} - e.position[0]); let d = (e.facing || 0) - want; d = Math.atan2(Math.sin(d), Math.cos(d)); res.push(+Math.abs(d).toFixed(3)); }
      return res;`);
    out.moods[mood] = { res, live, sim, facing, liveOk: live.every(s => Object.values(s).every(x => x.painted === x.want)) };
  }
  // conjuntos por tipo: quem fala e as reações mudam com o tipo
  const M = out.moods;
  const inter = (a, b) => a.filter(x => b.includes(x));
  out.overlap = { pt: inter(M.pleasant.sim.set, M.tense.sim.set), pu: inter(M.pleasant.sim.set, M.unpleasant.sim.set), tu: inter(M.tense.sim.set, M.unpleasant.sim.set) };
  // token comum + PNG + boneco: balões e gestos
  await ev(page, `return await window.vtt.social.talk(${JSON.stringify([ids.Dani, ids.Img, ids.Png])}, 'pleasant');`);
  await look(page, [7, 0, 0.2], { yaw: 0, dist: 6, height: 0.8, wait: 5000 });
  await page.screenshot({ path: `${outDir}/talk-mixed.png` });
  out.mixed = await anims(page, { Dani: ids.Dani, Img: ids.Img, Png: ids.Png });
  out.imgBubble = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(ids.Img)}); return { bubble: !!v.act.bubble, anim: v.act.socAnim };`);
  // sair andando: 3 → 2 → acabou
  await ev(page, `await window.vtt.store.moveToken(${JSON.stringify(ids.Caio)}, [0, 0, -4], 0); return 1;`);
  await sleep(1500);
  out.after1 = await ev(page, `const st = window.vtt.store; return ${JSON.stringify(group)}.map(id => { const s = st.entity(id).social; return s ? { n: s.n, N: s.N } : null; });`);
  await ev(page, `await window.vtt.store.moveToken(${JSON.stringify(ids.Bia)}, [-3, 0, 3], 0); return 1;`);
  await sleep(1500);
  out.after2 = await ev(page, `const st = window.vtt.store; return ${JSON.stringify(group)}.map(id => st.entity(id).social || null);`);

  // ---------------- jogadoras
  const pm1 = [], pm2 = [];
  const J1 = await joinAsPlayer(browser, base, room, 'Jogadora1', pm1);
  const J2 = await joinAsPlayer(browser, base, room, 'Jogadora2', pm2);
  const u1 = await ev(J1.page, `return window.vtt.store.user.id;`), u2 = await ev(J2.page, `return window.vtt.store.user.id;`);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(ids.Jog1)}, { ownerIds: [${JSON.stringify(u1)}] }); await window.vtt.store.updateEntity(${JSON.stringify(ids.Jog2)}, { ownerIds: [${JSON.stringify(u2)}] }); return 1;`);
  await sleep(1500);
  const req = (p, t, m) => ev(p, `try { return { ok: true, r: await window.vtt.socket.request(${JSON.stringify(t)}, { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(m)} }) }; } catch (e) { return { ok: false, e: e.message }; }`);
  out.refuse = {
    talkForNpc: await req(J1.page, 'social.talk', { ids: [ids.NPC, ids.Jog1], mood: 'tense' }),
    socialOnNpc: await req(J1.page, 'entity.update', { id: ids.NPC, changes: { social: { k: 'dance', s: 'disco' } } }),
    socialOnOther: await req(J1.page, 'entity.update', { id: ids.Jog2, changes: { social: { k: 'dance', s: 'disco' } } }),
    fakeTalk: await req(J1.page, 'entity.update', { id: ids.Jog1, changes: { social: { k: 'talk', g: 'x', m: 'pleasant', n: 0, N: 2 } } }),
    leaveOther: await req(J1.page, 'social.leave', { tokenId: ids.Jog2 }),
  };
  // 1ª jogadora: conversa com o NPC (entra direto) e com a 2ª (convite)
  out.p1talk = await ev(J1.page, `return await window.vtt.social.talk(${JSON.stringify([ids.Jog1, ids.NPC, ids.Jog2])}, 'unpleasant');`);
  await sleep(1500);
  // a 2ª vê a janela de convite e aceita
  out.invite = await ev(J2.page, `const m = document.querySelector('.modal'); const txt = m?.textContent || ''; const b = [...(m?.querySelectorAll('button') || [])].find(x => /Entrar/.test(x.textContent)); b?.click(); return { txt: txt.slice(0, 160), clicked: !!b };`);
  await sleep(2000);
  out.joined = await ev(page, `const st = window.vtt.store; return ${JSON.stringify([ids.Jog1, ids.NPC, ids.Jog2])}.map(id => { const s = st.entity(id).social; return s ? { k: s.k, m: s.m, n: s.n, N: s.N } : null; });`);
  out.p2sees = await anims(J2.page, { Jog1: ids.Jog1, NPC: ids.NPC, Jog2: ids.Jog2 });
  await J1.ctx.close(); await J2.ctx.close();
  out.playerErrors = [...pm1, ...pm2].filter(m => /pageerror/.test(m));
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));

  const okMood = k => { const m = M[k]; return m.res?.joined?.length === 3 && m.liveOk && m.sim.oneSpeaker && m.sim.distinctListeners && m.sim.changes >= 30 && m.sim.speakers === 3 && m.facing.every(f => f < 0.05); };
  const speakOf = { pleasant: 'talk_happy', tense: 'talk_tense', unpleasant: 'talk_angry' };
  out.pass = okMood('pleasant') && okMood('tense') && okMood('unpleasant')
    && Object.entries(speakOf).every(([k, a]) => M[k].sim.set.includes(a) && Object.entries(speakOf).every(([k2, a2]) => k2 === k || !M[k].sim.set.includes(a2)))
    && out.overlap.pu.length <= 1 && out.overlap.pt.length <= 2 && out.overlap.tu.length <= 2
    && out.mixed.Dani !== 'idle' && (!S.puppetOk || out.mixed.Png !== 'idle') && !!out.imgBubble.anim
    && out.after1[2] === null && out.after1[0]?.N === 2 && out.after1[1]?.N === 2 && out.after2.every(x => x === null)
    && !out.refuse.talkForNpc.ok && !out.refuse.socialOnNpc.ok && !out.refuse.socialOnOther.ok && !out.refuse.fakeTalk.ok && !out.refuse.leaveOther.ok
    && out.p1talk?.joined?.length === 2 && out.p1talk?.invited?.length === 1 && out.invite.clicked
    && out.joined.every(x => x && x.k === 'talk' && x.N === 3) && Object.values(out.p2sees).every(a => a && a !== 'idle')
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
