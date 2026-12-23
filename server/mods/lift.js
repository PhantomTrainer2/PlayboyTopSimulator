// V9 (2.3f): levantar um móvel pesado com um teste de Força para olhar embaixo · V9 (F3P-1): empurrar de verdade (muda de lugar).
//  · 'lift.try' { sceneId, tokenId, propId, rollId?, skipped? } — o teste ('lift', atributo Força) é rolado no cliente e conferido
//    aqui (api.rulesCheck.requireCheck), como destroy/climb/repair. Sem ficha o teste é pulado (skipped).
//  · O que tem embaixo é decidido UMA vez por móvel (`prop.lifted = { at, by }`): a lista do mestre (`prop.under`) vence; senão 45%
//    de chance de 1 item da tabela 'under' do loot (semente = id do móvel), pelo tema da cena/sistema da mesa.
//  · O achado vira um saquinho no chão (mesmo formato de inv.drop) e todos veem a inclinação (fx 'prop.lift').
//  · 'lift.push' { sceneId, tokenId, propId, rollId?, skipped?, y? } — anda até 1 m para longe de quem empurra; a varredura de
//    colisão é daqui (shared/propBox.js, caixas geradas). O que está em cima e as luzes vão junto. fx 'prop.push' antes das posições.
//  · 'lift.undoPush' { sceneId, propId } — só o mestre: desfaz o último empurrão daquele móvel, se nada foi mexido depois.
import { fillLoot } from '../../public/js/build/loot.js';
import { isLiftableProp, liftDcOf, pushDcOf, edgeDist, pushPlan, PUSH_REACH } from '../../public/js/shared/propBox.js';

const PUSH_MS = 700;      // duração da animação nos clientes
const PUSH_KEEP = 10;     // empurrões guardados por mesa para o desfazer (só na memória)
const r3 = n => Math.round(n * 1000) / 1000;

export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, applyEntityChanges, scheduleSave, newId, createEntity, canSeeEntity } = api;
  const MEDIEVAL = new Set(['dnd5e', 'tormenta20']), HORROR = new Set(['coc7', 'ordem-paranormal']);
  const lastAt = new Map(); // `${roomId}|${tokenId}` → ts
  const fin = n => Number.isFinite(n);
  const hash01 = seed => { // número em [0, 1) estável a partir do id do móvel
    let h = 2166136261;
    for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const themeOf = (room, sc, tok) => {
    if (sc?.lootTheme) return sc.lootTheme;
    const a = tok?.actorId && room.state.actors[tok.actorId];
    const sys = a?.systemId || room.state.settings?.defaultSystem;
    return MEDIEVAL.has(sys) ? 'medieval' : HORROR.has(sys) ? 'horror' : 'modern';
  };
  // móvel com alguém sentado ou escondido
  const seatedOn = (sc, prop) => Object.values(sc.entities || {}).some(t => t.kind === 'token' && t.furniture?.id === prop.id);
  /** Itens achados embaixo (lista de itens completos, com id). */
  function underItems(room, sc, tok, prop) {
    const mk = it => ({ ...it, id: 'it' + Math.floor(Math.random() * 2 ** 31).toString(36), kind: it.kind || 'generic', qty: Math.max(1, Math.round(Number(it.qty) || 1)) });
    if (Array.isArray(prop.under)) return prop.under.filter(it => it && it.name).map(mk);
    if (hash01('under|' + prop.id) < 0.55) return [];
    const it = fillLoot('under', { theme: themeOf(room, sc, tok), seed: prop.id, id: prop.id })[0];
    return it ? [mk(it)] : [];
  }

  /** Conferências comuns ao levantar e ao empurrar. tooFar(tok, prop) → frase de "chegue mais perto" ou null. */
  function common(client, room, msg, verb, tooFar) {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    if (api.isDeadTok?.(room, tok) || api.isDownTok?.(room, tok)) throw new Error(`Você não está em condições de ${verb} nada.`);
    if (tok.vehicleId || tok.climbing || tok.furniture || tok.carry) throw new Error('Você está ocupado demais para isso.');
    const prop = sc.entities[msg.propId];
    if (!isLiftableProp(prop)) throw new Error(`Isso não dá para ${verb}.`);
    if (!Array.isArray(tok.position) || !Array.isArray(prop.position) || !tok.position.every(fin) || !prop.position.every(fin)) throw new Error('Posição inválida');
    const far = tooFar(tok, prop);
    if (far) throw new Error(far);
    const wall = api.reach?.check?.(client, room, msg.sceneId, prop.id, tok.id);
    if (wall) throw new Error(wall);
    return { sc, tok, prop };
  }

  handlers['lift.try'] = (client, room, msg) => {
    const { sc, tok, prop } = common(client, room, msg, 'levantar', (t, p) =>
      (Math.hypot(p.position[0] - t.position[0], p.position[2] - t.position[2]) > 2.2 || Math.abs(p.position[1] - t.position[1]) > 1.5 ? '💪 Chegue mais perto (até 2 m).' : null));
    if (seatedOn(sc, prop)) throw new Error('Isso não dá para levantar.');
    const dc = liftDcOf(prop); // V9 (F3P-6c): CD calculada aqui (tamanho desconhecido: aceita 10 ou mais)
    if (dc === null) throw new Error('Pesado demais para levantar.');
    const dx = prop.position[0] - tok.position[0], dz = prop.position[2] - tok.position[2];
    const key = room.state.id + '|' + tok.id, now = Date.now();
    if (now - (lastAt.get(key) || 0) < 3000) throw new Error('Calma — espere um instante para tentar de novo.');
    // teste de Força (mesa com a regra ligada e personagem com ficha): conferido no chat, uma vez só
    if (!isGM(client)) {
      if (!api.rulesCheck) throw new Error('Regras indisponíveis');
      api.rulesCheck.requireCheck(client, room, msg, 'lift', tok, dc ?? 10);
    }
    lastAt.set(key, now);
    let found = [];
    if (!prop.lifted) {
      found = underItems(room, sc, tok, prop);
      applyEntityChanges(client, room, msg.sceneId, prop, { lifted: { at: now, by: tok.id } });
      if (found.length) {
        const len = Math.hypot(dx, dz) || 1, ux = -dx / len, uz = -dz / len; // do móvel para o token
        const e = createEntity('prop', {
          name: found.length > 1 ? `🎒 Achados embaixo (${found.length})` : `${found[0].icon || ''} ${found[0].name}`.trim(),
          primitive: 'pack:sack', position: [+(prop.position[0] + ux * 0.7).toFixed(3), tok.position[1], +(prop.position[2] + uz * 0.7).toFixed(3)],
          rotation: [0, Math.random() * 6.28, 0], scale: [0.5, 0.5, 0.5], collider: 'none',
          inventory: { slots: 4, items: found, dropped: true },
        });
        e.id = newId('e');
        sc.entities[e.id] = e;
        scheduleSave(room);
        broadcast(room, null, cl => ((isGM(cl) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(cl, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    broadcast(room, { t: 'fx', sceneId: msg.sceneId, fx: { type: 'prop.lift', id: prop.id, dir: [+(dx / len).toFixed(3), +(dz / len).toFixed(3)], ok: true }, by: 'sistema' });
    return { ok: true, found: found.map(i => i.name) };
  };

  // ---------------------------------------------------------------- V9 (F3P-1): empurrar de verdade
  const pushes = new WeakMap(); // room → [{ sid, list: [{ id, from, to }], by, at }]
  const pushAt = new Map();     // `${roomId}|${tokenId}` → ts (intervalo próprio, separado do levantar)

  /** Efeito primeiro, posições depois: o cliente guarda de onde cada coisa saiu antes de ela mudar. */
  function movePushed(client, room, sceneId, sc, list, extra = {}) {
    const live = list.filter(m => sc.entities[m.id]);
    broadcast(room, { t: 'fx', sceneId, fx: { type: 'prop.push', ids: live.map(m => m.id), from: list[0].from, to: list[0].to, ms: PUSH_MS, ...extra }, by: 'sistema' });
    for (const m of live) applyEntityChanges(client, room, sceneId, sc.entities[m.id], { position: m.to.slice() });
  }

  handlers['lift.push'] = (client, room, msg) => {
    const { sc, tok, prop } = common(client, room, msg, 'empurrar', (t, p) =>
      (edgeDist(p, t.position) > PUSH_REACH || Math.abs(p.position[1] - t.position[1]) > 1.5 ? '🫸 Chegue mais perto (até 1,2 m da borda do móvel).' : null));
    const plan = pushPlan(sc, prop, tok, { gm: isGM(client) });
    if (plan.error) throw new Error(plan.error);
    // altura: o chão é medido no cliente; degrau maior que 25 cm não passa
    let dy = 0;
    if (fin(msg.y)) {
      dy = msg.y - prop.position[1];
      if (Math.abs(dy) > 0.25) throw new Error('⛰️ O chão ali é desnivelado.');
    }
    const key = room.state.id + '|' + tok.id, now = Date.now();
    if (now - (pushAt.get(key) || 0) < 1500) throw new Error('Calma — espere um instante para tentar de novo.');
    // só agora o teste é gasto: tudo o que podia recusar o empurrão já foi conferido
    if (!isGM(client)) {
      if (!api.rulesCheck) throw new Error('Regras indisponíveis');
      api.rulesCheck.requireCheck(client, room, msg, 'push', tok, pushDcOf(prop));
    }
    pushAt.set(key, now);
    const dx = plan.dir[0] * plan.dist, dz = plan.dir[1] * plan.dist;
    const list = [prop, ...plan.items].map(e => ({ id: e.id, from: e.position.slice(0, 3), to: [r3(e.position[0] + dx), r3(e.position[1] + dy), r3(e.position[2] + dz)] }));
    movePushed(client, room, msg.sceneId, sc, list);
    let hist = pushes.get(room);
    if (!hist) pushes.set(room, (hist = []));
    hist.push({ sid: msg.sceneId, list, by: client.user.id, at: now });
    if (hist.length > PUSH_KEEP) hist.splice(0, hist.length - PUSH_KEEP);
    return { ok: true, dist: plan.dist, why: plan.why };
  };

  handlers['lift.undoPush'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode fazer isso');
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const hist = pushes.get(room) || [];
    let i = hist.length - 1;
    while (i >= 0 && !(hist[i].sid === msg.sceneId && hist[i].list[0].id === msg.propId)) i--;
    // só os objetos são conferidos: a luz companheira pode ter sido regravada pelo cliente do mestre (ui/objectCatalog.js)
    const moved = m => {
      const e = sc.entities[m.id];
      return !e || (e.kind === 'prop' && Math.hypot(e.position[0] - m.to[0], e.position[1] - m.to[1], e.position[2] - m.to[2]) > 0.02);
    };
    if (i < 0 || hist[i].list.some(moved)) throw new Error('O móvel já foi mexido depois.');
    movePushed(client, room, msg.sceneId, sc, hist[i].list.map(m => ({ id: m.id, from: m.to, to: m.from })), { undo: true });
    hist.splice(i, 1);
    return { ok: true };
  };
}
