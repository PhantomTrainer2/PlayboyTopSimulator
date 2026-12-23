// V9 (F3P-6b) — quem declara a origem (`src`) do ataque no cliente: corpo a corpo e tiro DIRIGIDO sim (d20 e dano), tiro por raio não;
// recusa do servidor no d20 não gera dano. Uso: node run.mjs <base> tests/y9_f3p_los_wire.mjs out/<pasta>
import { joinAsGM, mainEval } from '../lib.mjs';
import { joinPlayer } from './y9_lib.mjs';
export default async ({ page, browser, base, msgs }) => {
  const ev = async (pg, code) => { const r = await mainEval(pg, code, 90000); if (!r.ok) throw new Error(r.e); return r.r; };
  const roomId = await joinAsGM(page, base);
  const P = await joinPlayer(browser, base, roomId, 'Jogadora D', msgs);
  const pid = await ev(P.page, 'return window.vtt.store.user.id;');
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await app.socket.request('room.settings', { changes: { 'autoSheets.tokens': false } });
    const actor = (await app.socket.request('actor.create', { actor: { name: 'Alvo D', systemId: st.state.systemId || 'dnd5e', type: 'personagem', data: { pv: { value: 500, max: 500 } }, visibility: 'private' } })).id;
    const A = createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [${JSON.stringify(pid)}] });
    const T = createEntity('token', { name: 'Alvo', position: [0, 0, -1.2], actorId: actor, npcReact: 'off' }); // alvo parado: reagindo (V9 3.1) ele foge do alcance
    await st.createEntities([A, T]);
    await new Promise(r => setTimeout(r, 1500));
    const by = n => Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === n)?.id;
    return { A: by('Heroína'), T: by('Alvo') };`);
  const out = await ev(P.page, `
    const app = window.vtt, st = app.store, A = ${JSON.stringify(ids.A)}, T = ${JSON.stringify(ids.T)};
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 200 && !(app.scenes.view(A) && app.scenes.view(T)); i++) await wait(100);
    if (!(app.scenes.view(A) && app.scenes.view(T))) return { diag: { eA: !!st.entity(A), eT: !!st.entity(T), vA: !!app.scenes.view(A), vT: !!app.scenes.view(T), scene: st.viewSceneId, n: Object.keys(st.scene?.entities || {}).length } };
    const AM = await import('/js/engine/actionMode.js');
    const { LOS_MSG } = await import('/js/engine/combatRules.js');
    const real = app.socket.request.bind(app.socket);
    let log = [], block = false;
    app.socket.request = async (t, p, ...r) => {
      if (t !== 'combat.hitRoll' && t !== 'actor.applyDelta') return real(t, p, ...r);
      const e = { t, src: p.src || null }; log.push(e);
      if (t === 'combat.hitRoll' && block) throw new Error(LOS_MSG.wall);
      try { const v = await real(t, p, ...r); e.ok = true; return t === 'combat.hitRoll' ? { nat: 20, total: 30, hit: true, crit: true } : v; }
      catch (err) { e.error = err.message; throw err; }
    };
    const th = () => ({ kind: 'token', id: T, point: app.scenes.view(T).displayPos.clone().setY(1), distance: 1.2 });
    const out = {};
    const run = async (name, fn) => { log = []; let r; try { r = await fn(); } catch (err) { r = { err: String(err.stack || err) }; } await wait(600); out[name] = { log, damage: r?.damage ?? null, missed: !!r?.missed, err: r?.err || null, none: r === null }; };
    await run('melee', () => AM.meleeStrike(app, A, { targetHit: th() }));
    await run('meleeFound', () => AM.meleeStrike(app, A, { dir: app.scenes.view(T).displayPos.clone().sub(app.scenes.view(A).displayPos) }));
    await run('shot', () => AM.fireShot(app, A, th().point, { targetHit: th(), def: { id: 'qa-gun', name: 'Pistola QA', kind: 'firearm', damage: '1d4', damageType: 'perfurante', range: 30 } }));
    await run('shotRay', () => AM.fireShot(app, A, th().point, { def: { id: 'qa-gun', name: 'Pistola QA', kind: 'firearm', damage: '1d4', damageType: 'perfurante', range: 30 } }));
    block = true;
    await run('meleeRefused', () => AM.meleeStrike(app, A, { targetHit: th() }));
    return out;`);
  if (out.diag) return { out, PASS: false };
  const src = (o, t) => o.log.find(e => e.t === t);
  const ok = (e, ranged) => !!e?.ok && e.src?.attackerId === ids.A && e.src?.targetId === ids.T && e.src?.ranged === ranged && !!e.src?.sceneId;
  const pass = {
    melee_hitRollSrc: ok(src(out.melee, 'combat.hitRoll'), false),
    melee_damageSrc: ok(src(out.melee, 'actor.applyDelta'), false),
    meleeFound_src: ok(src(out.meleeFound, 'combat.hitRoll'), false) && ok(src(out.meleeFound, 'actor.applyDelta'), false),
    shot_hitRollSrcRanged: ok(src(out.shot, 'combat.hitRoll'), true),
    shot_damageSrcRanged: ok(src(out.shot, 'actor.applyDelta'), true),
    ray_noSrc: !!src(out.shotRay, 'actor.applyDelta')?.ok && out.shotRay.log.every(e => e.src === null),
    refused_noDamage: !!src(out.meleeRefused, 'combat.hitRoll') && !src(out.meleeRefused, 'actor.applyDelta') && out.meleeRefused.missed,
  };
  return { out, pass, PASS: Object.values(pass).every(Boolean) };
};
