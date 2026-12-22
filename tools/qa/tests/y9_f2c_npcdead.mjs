// V9 (2.3d) — NPC morto não conversa, não vende, não negocia; cadáver não é "parede dura".
// Mestre + Jogadora. Três vendedores (token com `shop`):
//   V  = "Vendedor" COM ficha (PV 2), neutro — a JOGADORA mata com um golpe (applyHit: caminho normal do jogo, glory desligado);
//   V2 = "Vendedor2" sem ficha — o MESTRE mata (actions.kill → pose 'dead');
//   M  = "Mercador" sem ficha, só com a condição 'dead' (sem pose).
// Mede: estado de morte (servidor e clientes), ação padrão (clique/F) que abre a loja, shop.buy, npc.sell e social.talk pela jogadora,
// e a colisão (physics.constrain, a mesma conta do andar) atravessando o corpo humano e uma montaria morta.
// Passa (depois da correção): nenhum vivo compra/vende/conversa com V, V2 ou M; a loja não abre; V fica morto para todos;
// o corpo não bloqueia (avanço ≥ 95% do pedido).
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
export default async ({ page, browser, base, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const S = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    const sys = st.system(st.state.settings.defaultSystem), type = Object.keys(sys.actorTypes || {})[0], base = createActorData(sys, type);
    const res = sys.damageResource || 'pv';
    const data = { ...base.data, [res]: { ...(base.data[res] || {}), value: 2, max: 2 } };
    const a = await app.socket.request('actor.create', { actor: { name: 'Vendedor', systemId: sys.id, type: base.type, data, visibility: 'all' } });
    const doll = { collider: { radius: 0.25, height: 1.7 } }; // sem boneco: menos carga (o teste é de regras e colisão)
    const shop = { name: 'Loja QA', free: true, items: [{ id: 'i1', name: 'Pao', price: 0, service: true }] };
    await st.createEntities([
      createEntity('token', { name: 'Heroi', position: [0, 0, 0], facing: 0, ownerIds: [pid], inventory: { slots: 6, items: [{ id: 'r1', name: 'Anel', qty: 1, data: { price: 100 } }] }, ...doll }),
      createEntity('token', { name: 'Vendedor', actorId: a.id, position: [1.4, 0, 0], facing: Math.PI, disposition: 'neutral', shop, ...doll }),
      createEntity('token', { name: 'Vendedor2', position: [0, 0, 2], disposition: 'neutral', shop, ...doll }),
      createEntity('token', { name: 'Mercador', position: [1.2, 0, -1.6], disposition: 'neutral', shop, ...doll }),
      createEntity('prop', { name: 'Cavalo', primitive: 'mount:horse', position: [-4, 0, 0], rotation: [0, 0, 0] }),
    ]);
    await new Promise(r => setTimeout(r, 4000));
    const id = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    return { H: id('Heroi'), V: id('Vendedor'), V2: id('Vendedor2'), M: id('Mercador'), horse: id('Cavalo'), actor: a.id, sid: st.viewSceneId, res };
  `);
  // colisão com a montaria VIVA (referência: o cavalo de pé bloqueia)
  const cross = `(() => { const app = window.vtt, st = app.store, h = st.entity(${JSON.stringify(S.H)});
    const go = (a, b) => { const r = app.physics.constrain(h, a, b); const want = Math.hypot(b[0] - a[0], b[2] - a[2]); const got = ((r.pos[0] - a[0]) * (b[0] - a[0]) + (r.pos[2] - a[2]) * (b[2] - a[2])) / want; return { blocked: r.blocked, frac: +(got / want).toFixed(3) }; };
    return { body: go([-1.6, 0, 2], [1.6, 0, 2]), horse: go([-6, 0, 0], [-2, 0, 0]) }; })()`;
  const live = await ev(page, `return ${cross};`);
  // mortes: mestre mata V2 (pose) e marca M (só condição) e o cavalo (dead)
  await ev(page, `
    const app = window.vtt, st = app.store;
    await app.actions.kill(${JSON.stringify(S.V2)}, { ask: false });
    await st.updateEntity(${JSON.stringify(S.M)}, { effects: [{ id: 'fxqa', conditionId: 'dead', label: 'Morto', icon: '☠' }] });
    await st.updateEntity(${JSON.stringify(S.horse)}, { dead: true });
    await new Promise(r => setTimeout(r, 1500));
    return true;`);
  // a jogadora mata V com um golpe (caminho normal: dano na ficha → killTarget)
  const kill = await ev(P.page, `
    const app = window.vtt, st = app.store;
    for (let i = 0; i < 40 && !st.entity(${JSON.stringify(S.V)}); i++) await new Promise(r => setTimeout(r, 250));
    const AM = await import('/js/engine/actionMode.js');
    const def = { id: 'unarmed', name: 'Desarmado', kind: 'melee', damage: '1d3', damageType: 'contundente', range: 1.4 };
    let err = null;
    try { await AM.applyHit(app, st.entity(${JSON.stringify(S.H)}), def, { kind: 'token', id: ${JSON.stringify(S.V)}, point: null }, { amount: 5 }); } catch (e) { err = String(e.message || e); }
    await new Promise(r => setTimeout(r, 3000));
    return { err };`);
  const deadState = who => ev(who, `
    const app = window.vtt, st = app.store, ids = ${JSON.stringify({ V: S.V, V2: S.V2, M: S.M })};
    const o = {};
    for (const [k, id] of Object.entries(ids)) { const e = st.entity(id); const a = st.actor(e?.actorId); o[k] = { pose: e?.pose || null, isDead: !!app.scenes.isDead(e), effects: (a ? a.effects : e?.effects || []).map(f => f.conditionId), pv: a?.data?.[${JSON.stringify(S.res)}]?.value ?? null }; }
    return o;`);
  const gmView = await deadState(page);
  const plView = await deadState(P.page);
  // a jogadora tenta interagir com os três mortos
  const tries = await ev(P.page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId, H = ${JSON.stringify(S.H)};
    const q = async (t, p) => { try { const r = await app.socket.request(t, { sceneId: sid, ...p }); return { ok: true, r: JSON.stringify(r).slice(0, 120) }; } catch (e) { return { ok: false, e: String(e.message || e).slice(0, 120) }; } };
    const out = {};
    for (const [k, id] of Object.entries(${JSON.stringify({ V: S.V, V2: S.V2, M: S.M })})) {
      const e = st.entity(id);
      document.querySelectorAll('.chest-win').forEach(x => x.closest('.window, .win, [class*=window]')?.remove());
      const act = app.interaction.defaultActionFor?.(e, {});
      let opened = false;
      if (typeof act === 'function') { try { await act(); } catch { } await new Promise(r => setTimeout(r, 500)); opened = document.body.innerText.includes('Loja QA'); }
      out[k] = {
        defaultAction: typeof act === 'function', shopOpened: opened,
        buy: await q('shop.buy', { entityId: id, itemId: 'i1', tokenId: H, qtd: 1 }),
        sell: await q('npc.sell', { tokenId: H, targetId: id, itemId: 'r1', qty: 1 }),
        talk: await q('social.talk', { ids: [H, id], mood: 'pleasant' }),
      };
      await q('social.leave', { tokenId: H }).catch?.(() => null);
    }
    return out;`);
  const dead = await ev(page, `return ${cross};`);
  const bad = x => x.defaultAction || x.shopOpened || x.buy.ok || x.sell.ok || x.talk.ok;
  const pass = {
    V_deadForAll: gmView.V.isDead && plView.V.isDead,
    V_noTrade: !bad(tries.V), V2_noTrade: !bad(tries.V2), M_noTrade: !bad(tries.M),
    bodyWalkThrough: dead.body.frac >= 0.95, deadHorseWalkThrough: dead.horse.frac >= 0.95,
  };
  return { S, kill, gmView, plView, tries, collision: { live, dead }, pass, PASS: Object.values(pass).every(Boolean) };
};
