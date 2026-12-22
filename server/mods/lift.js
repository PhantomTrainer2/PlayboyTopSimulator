// V9 (2.3f): levantar / empurrar (inclinar) um móvel pesado com um teste de Força para olhar embaixo.
//  · 'lift.try' { sceneId, tokenId, propId, rollId?, skipped? } — o teste ('lift', atributo Força) é rolado no cliente e conferido
//    aqui (api.rulesCheck.requireCheck), como destroy/climb/repair. Sem ficha o teste é pulado (skipped).
//  · O que tem embaixo é decidido UMA vez por móvel (`prop.lifted = { at, by }`): a lista do mestre (`prop.under`) vence; senão 45%
//    de chance de 1 item da tabela 'under' do loot (semente = id do móvel), pelo tema da cena/sistema da mesa.
//  · O achado vira um saquinho no chão (mesmo formato de inv.drop) e todos veem a inclinação (fx 'prop.lift').
//  · "Empurrar" = a mesma inclinação; o móvel NÃO muda de lugar (mudaria colisão e rotas).
import { fillLoot } from '../../public/js/build/loot.js';

export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, applyEntityChanges, scheduleSave, newId, createEntity, canSeeEntity } = api;
  const LIFTABLE = /table|mesa|desk|crate|caixote|caixa|box|barrel|barril|rock|pedra|stone|boulder|rocha|shelf|estante|bookcase|cabinet|arm[aá]rio|chest|ba[uú]|sof[aá]|bench|banco|trunk/i;
  const NEVER = /(^|:)(floor|roof|stairs?)\b|^(veh|mount):|\b(bed|cama|bunk|beliche|mattress|colch[aã]o)\b/i;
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
  const liftable = (room, sc, prop) => {
    if (!prop || prop.kind !== 'prop') return false;
    if (prop.liftable === false) return false;
    if (prop.interact?.locked || prop.gmOnly) return false;
    if (prop.liftable !== true) {
      const id = String(prop.primitive || '');
      if (NEVER.test(id) || NEVER.test(String(prop.name || ''))) return false;
      if (!LIFTABLE.test(id) && !LIFTABLE.test(String(prop.name || ''))) return false;
    }
    // móvel com alguém sentado ou escondido
    for (const t of Object.values(sc.entities || {})) if (t.kind === 'token' && t.furniture?.id === prop.id) return false;
    return true;
  };
  /** Itens achados embaixo (lista de itens completos, com id). */
  function underItems(room, sc, tok, prop) {
    const mk = it => ({ ...it, id: 'it' + Math.floor(Math.random() * 2 ** 31).toString(36), kind: it.kind || 'generic', qty: Math.max(1, Math.round(Number(it.qty) || 1)) });
    if (Array.isArray(prop.under)) return prop.under.filter(it => it && it.name).map(mk);
    if (hash01('under|' + prop.id) < 0.55) return [];
    const it = fillLoot('under', { theme: themeOf(room, sc, tok), seed: prop.id, id: prop.id })[0];
    return it ? [mk(it)] : [];
  }

  handlers['lift.try'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    if (api.isDeadTok?.(room, tok) || api.isDownTok?.(room, tok)) throw new Error('Você não está em condições de levantar nada.');
    if (tok.vehicleId || tok.climbing || tok.furniture || tok.carry) throw new Error('Você está ocupado demais para isso.');
    const prop = sc.entities[msg.propId];
    if (!liftable(room, sc, prop)) throw new Error('Isso não dá para levantar.');
    if (!Array.isArray(tok.position) || !Array.isArray(prop.position) || !tok.position.every(fin) || !prop.position.every(fin)) throw new Error('Posição inválida');
    const dx = prop.position[0] - tok.position[0], dz = prop.position[2] - tok.position[2];
    if (Math.hypot(dx, dz) > 2.2 || Math.abs(prop.position[1] - tok.position[1]) > 1.5) throw new Error('💪 Chegue mais perto (até 2 m).');
    const wall = api.reach?.check?.(client, room, msg.sceneId, prop.id, tok.id);
    if (wall) throw new Error(wall);
    const key = room.state.id + '|' + tok.id, now = Date.now();
    if (now - (lastAt.get(key) || 0) < 3000) throw new Error('Calma — espere um instante para tentar de novo.');
    // teste de Força (mesa com a regra ligada e personagem com ficha): conferido no chat, uma vez só
    if (!isGM(client)) {
      if (!api.rulesCheck) throw new Error('Regras indisponíveis');
      api.rulesCheck.requireCheck(client, room, msg, 'lift', tok);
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
}
