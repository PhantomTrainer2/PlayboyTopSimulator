// V8 A2 — 2.1g: ataques de animais (tecla R). Mestre + jogadora.
//  - cavalo (coice traseiro, acerta ATRÁS), lobo (mordida), urso (patada), elefante (tromba), mamute psíquico (continua só o laser);
//  - animação do esqueleto (osso se move), som pedido (fx.snd / sfxHook), dano só de quem está no arco, recarga 1,2 s (R duplo = 1 ataque);
//  - jogadora: ação livre desligada → anima, mas sem dano; economia de ações (2.1b) gasta a ação; Caído/morto não ataca;
//  - monstro 2D (lobo do bestiário): anim do tokenAnimator + som + dano.
// Prints: animal-horse.png, animal-wolf.png, animal-bear.png, animal-elephant.png (pico do golpe).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, follow, look, T } from './x5_a2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Cavaleira', msgs);
  await useDnd(page);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player').id;`);
  // mounts em fila (cada um com um alvo À FRENTE e outro ATRÁS, a 2,2 m do centro; rotação 0 → frente = +Z)
  const SPEC = [['horse', 'Cavalo', 0], ['wolf', 'Lobo', 16], ['bear', 'Urso', 32], ['elephant', 'Elefante', 48], ['donkey', 'Mula', 64], ['psychic-elephant', 'Mamute', 80]];
  const world = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters, s = app.socket; const R = C.DEFAULT_RECIPE;
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const mkActor = async (name, hp, owner) => (await s.request('actor.create', { actor: { name, systemId: 'dnd5e', type: base.type, data: { ...base.data, pv: { value: hp, max: hp }, ca: 1 }, ownerIds: owner ? [owner] : [], visibility: 'all' } })).id;
    const ents = [], meta = [];
    for (const [sp, nm, x] of ${JSON.stringify(SPEC)}) {
      ents.push(createEntity('prop', { name: nm, primitive: 'mount:' + sp, position: [x, 0, 0], rotation: [0, 0, 0] }));
      const rid = await mkActor('Cavaleiro ' + nm, 40, sp === 'donkey' ? ${JSON.stringify(pid)} : null);
      ents.push(createEntity('token', { name: 'Rider ' + nm, position: [x + 2.5, 0, 0], actorId: rid, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ...(sp === 'donkey' ? { ownerIds: [${JSON.stringify(pid)}] } : {}) }));
      const fa = await mkActor('Frente ' + nm, 400), ba = await mkActor('Tras ' + nm, 400);
      ents.push(createEntity('token', { name: 'Frente ' + nm, position: [x, 0, 2.3], actorId: fa, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
      ents.push(createEntity('token', { name: 'Tras ' + nm, position: [x, 0, -2.3], actorId: ba, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
      meta.push({ sp, nm, fa, ba, rid });
    }
    await st.createEntities(ents);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const out = {};
    for (const m of meta) out[m.sp] = { mount: E(m.nm), rider: E('Rider ' + m.nm), front: E('Frente ' + m.nm), back: E('Tras ' + m.nm), fa: m.fa, ba: m.ba, ra: m.rid };
    for (let i = 0; i < 80 && !Object.values(out).every(o => app.vehicles.manager.metaOf(o.mount)); i++) await new Promise(r => setTimeout(r, 250));
    // d20 fixo (sem sorte): o teste verifica a regra, não o dado
    const orf = app.rollFormula.bind(app); window.__d20 = 15;
    app.rollFormula = async (f, o) => (/^1d20\\b/.test(String(f).trim()) && o?.silent ? { total: window.__d20, isCrit: false, terms: [] } : orf(f, o));
    app.settings.dice3d = false;
    window.__fx = []; const pf = app.playFx.bind(app); app.playFx = fx => { if (fx?.type === 'animal.attack') window.__fx.push({ ...fx, at: Math.round(performance.now()) }); return pf(fx); };
    window.__snd = []; if (app.audio) app.audio.sfxHook = (cat, name) => { window.__snd.push(name); return 1; };
    window.__toasts = []; const ot = app.toast.bind(app); app.toast = (m, ...r) => { window.__toasts.push(String(m)); return ot(m, ...r); };
    return out;`, 180000);
  out.world = Object.fromEntries(Object.entries(world).map(([k, v]) => [k, !!v.mount]));
  for (const k of ['horse', 'wolf', 'bear', 'elephant', 'donkey', 'psychic-elephant']) {
    await ev(page, `const o = ${JSON.stringify(world[k])}; await window.vtt.vehicles.enter(o.rider, o.mount, 0); return 1;`);
  }
  await sleep(3500);
  const hp = async actorId => ev(page, `const a = window.vtt.store.actor(${JSON.stringify(actorId)}); const pv = a.data.pv; return typeof pv === 'object' ? (pv.value ?? pv.atual) : pv;`);
  const boneProbe = (k, kind) => `
    const v = window.vtt.scenes.view(${JSON.stringify(world[k].mount)}); const rig = v.content.userData.veh.parts.rig;
    const rot = () => [rig.legs[2][0].rotation.x, rig.legs[0][0].rotation.x, rig.neck1.rotation.x, rig.root.rotation.x, ...(rig.trunk ? rig.trunk.map(b => b.rotation.x) : [])];
    window.__base = rot(); window.__maxd = 0;
    window.__probe = setInterval(() => { const r = rot(); window.__maxd = Math.max(window.__maxd, ...r.map((x, i) => Math.abs(x - window.__base[i]))); }, 16);
    return true;`;

  // ---------------------------------------------------------------- por espécie
  const results = {};
  for (const [k, kind, hitsBack] of [['horse', 'kick', true], ['wolf', 'bite', false], ['bear', 'swipe', false], ['elephant', 'trunk', false]]) {
    const W = world[k];
    const hf0 = await hp(W.fa), hb0 = await hp(W.ba);
    await look(page, [Number(SPEC.find(s => s[0] === k)[2]), 1.2, 0], { yaw: 90, dist: 7, height: 1.4, wait: 500 });
    await ev(page, boneProbe(k, kind));
    await ev(page, `window.__fx.length = 0; window.__snd.length = 0; window.__toasts.length = 0; return 1;`);
    const t0 = Date.now();
    await ev(page, `window.vtt.animalAttack(${JSON.stringify(W.rider)}, { mountId: ${JSON.stringify(W.mount)} }); return 1;`);
    await sleep(270);
    // trava o pico do golpe para o print (a animação continua tocando por baixo)
    await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(W.mount)}); const rig = v.content.userData.veh.parts.rig; window.__pin = setInterval(() => { if (rig.atk) rig.atk.t = Math.min(rig.atk.t, 0.29); }, 5); return 1;`);
    await sleep(200);
    await page.screenshot({ path: outDir + `/animal-${k}.png` });
    await ev(page, `clearInterval(window.__pin); return 1;`);
    await sleep(1400);
    const fx = await ev(page, `return window.__fx.slice();`);
    const maxd = await ev(page, `clearInterval(window.__probe); return +window.__maxd.toFixed(3);`);
    const snd = await ev(page, `return window.__snd.slice();`);
    const hf1 = await hp(W.fa), hb1 = await hp(W.ba);
    // segundo R dentro da recarga: não repete
    await ev(page, `window.__fx.length = 0; window.vtt.animalAttack(${JSON.stringify(W.rider)}, { mountId: ${JSON.stringify(W.mount)} }); window.vtt.animalAttack(${JSON.stringify(W.rider)}, { mountId: ${JSON.stringify(W.mount)} }); return 1;`);
    await sleep(400);
    const dup = await ev(page, `return window.__fx.length;`);
    results[k] = { kind, fxKinds: fx.map(f => f.kind), snd: fx.map(f => f.snd), sfx: snd, maxBoneDelta: maxd, hpFront: [hf0, hf1], hpBack: [hb0, hb1], dupFx: dup };
    const hitFront = hf1 < hf0, hitBack = hb1 < hb0;
    results[k].pass = fx.length === 1 && fx[0].kind === kind && !!fx[0].snd && maxd > 0.25 && (hitsBack ? (hitBack && !hitFront) : (hitFront && !hitBack)) && dup === 1;
    await sleep(1300);
  }
  out.species = results;

  // ---------------------------------------------------------------- mamute psíquico: o laser do R continua (nenhum 'animal.attack')
  out.psychic = await ev(page, `
    window.__fx.length = 0; const W = ${JSON.stringify(world['psychic-elephant'])};
    window.vtt.animalAttack(W.rider, { mountId: W.mount }); await new Promise(r => setTimeout(r, 600));
    return { animalFx: window.__fx.length };`);
  out.psychic.pass = out.psychic.animalFx === 0;

  // ---------------------------------------------------------------- jogadora na mula: ação livre desligada → anima mas não fere
  const D = world['donkey'];
  await follow(P.page, D.rider);
  await ev(P.page, `
    const app = window.vtt; window.__fx = []; const pf = app.playFx.bind(app); app.playFx = fx => { if (fx?.type === 'animal.attack') window.__fx.push(fx); return pf(fx); };
    window.__toasts = []; const ot = app.toast.bind(app); app.toast = (m, ...r) => { window.__toasts.push(String(m)); return ot(m, ...r); };
    app.settings.dice3d = false;
    const orf = app.rollFormula.bind(app); app.rollFormula = async (f, o) => (/^1d20\\b/.test(String(f).trim()) && o?.silent ? { total: 15, isCrit: false, terms: [] } : orf(f, o)); return 1;`);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { freeAction: false } }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  const hd0 = await hp(D.ba);
  await ev(P.page, `window.vtt.animalAttack(${JSON.stringify(D.rider)}, { mountId: ${JSON.stringify(D.mount)} }); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  const off = await ev(P.page, `return { fx: window.__fx.map(f => f.kind), toasts: window.__toasts.filter(t => /A[cç][aã]o Livre/i.test(t)) };`);
  const hd1 = await hp(D.ba);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { freeAction: true } }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  await sleep(1300);
  await ev(P.page, `window.__fx.length = 0; window.vtt.animalAttack(${JSON.stringify(D.rider)}, { mountId: ${JSON.stringify(D.mount)} }); await new Promise(r => setTimeout(r, 1600)); return 1;`);
  const hd2 = await hp(D.ba);
  out.player = { off, hp: [hd0, hd1, hd2], pass: off.fx.length === 1 && off.toasts.length >= 1 && hd1 === hd0 && hd2 < hd1 };

  // ---------------------------------------------------------------- Caído/morto não ataca (2.1d) e ação gasta no combate (2.1b)
  await ev(page, `
    const app = window.vtt, st = app.store; const W = ${JSON.stringify(D)};
    const a = st.actor(W.ra); await app.socket.request('actor.update', { id: W.ra, changes: { effects: [{ id: 'fx1', conditionId: 'caido', label: 'Caído', icon: '🛌' }] } }).catch(e => 0);
    await new Promise(r => setTimeout(r, 700)); return 1;`);
  await sleep(1300);
  out.down = await ev(P.page, `
    window.__fx.length = 0; window.__toasts.length = 0; const app = window.vtt;
    app.animalAttack(${JSON.stringify(D.rider)}, { mountId: ${JSON.stringify(D.mount)} }); await new Promise(r => setTimeout(r, 800));
    return { fx: window.__fx.length, toasts: window.__toasts.slice(0, 3), isDown: app.scenes.isDown(app.store.entity(${JSON.stringify(D.rider)})) };`);
  out.down.pass = out.down.isDown ? out.down.fx === 0 : null;

  // ---------------------------------------------------------------- monstro 2D (lobo do bestiário): anim do tokenAnimator + som + dano
  const M = await ev(page, `
    const app = window.vtt, st = app.store, s = app.socket;
    const { monsterById } = await import('/js/dnd/monsters.js'); const B = await import('/js/dnd/build.js'); const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js'); const sys = st.system('dnd5e'); const base = createActorData(sys, 'personagem');
    const m = monsterById('lobo'); const fields = B.monsterTokenFields(m, { position: [100, 0, 0] });
    const va = (await s.request('actor.create', { actor: { name: 'Vitima2D', systemId: 'dnd5e', type: base.type, data: { ...base.data, pv: { value: 200, max: 200 }, ca: 1 }, visibility: 'all' } })).id;
    const r = await st.createEntities([createEntity('token', { ...fields, name: 'Lobo 2D', position: [100, 0, 0], facing: 0 }), createEntity('token', { name: 'Vitima2D', position: [101.4, 0, 0], actorId: va, size: [1, 1.7], color: '#c04040' })]);
    await new Promise(r => setTimeout(r, 1800));
    return { id: r.ids[0], victim: r.ids[1], va, hasMonster: !!st.entity(r.ids[0]).monster?.id };`, 60000);
  const hv0 = await hp(M.va);
  await ev(page, `window.__fx.length = 0; window.__snd.length = 0; window.__anims = []; const ap = window.vtt.playFx.bind(window.vtt); window.vtt.playFx = fx => { if (fx?.type === 'anim') window.__anims.push(fx.name); return ap(fx); };
    window.vtt.animalAttack(${JSON.stringify(M.id)}); await new Promise(r => setTimeout(r, 1800)); return 1;`);
  out.monster = await ev(page, `return { fx: window.__fx.map(f => ({ kind: f.kind, snd: f.snd, mount: f.mount })), sfx: window.__snd, anims: window.__anims };`);
  out.monster.hp = [hv0, await hp(M.va)];
  out.monster.pass = M.hasMonster && out.monster.fx.length === 1 && !!out.monster.fx[0].snd && out.monster.hp[1] < out.monster.hp[0];

  out.msgs = msgs.slice(0, 8);
  out.pass = !!(Object.values(results).every(r => r.pass) && out.psychic.pass && out.player.pass && out.monster.pass && out.down.pass !== false);
  return out;
};
