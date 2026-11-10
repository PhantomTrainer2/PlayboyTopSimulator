// V5 — pacote G: fichas aleatórias (pedidos 34 e 40).
//   - Ficha nova (actor.create) ainda com os valores do modelo do sistema → atributos aleatórios coerentes com o
//     sistema (npc/randomSheet.js). Fichas que já vêm preenchidas (exemplos, cópias, importadas) ficam como estão.
//   - Token novo SEM ficha criado pelo mestre (gerador de mapas, criador de personagem, "Criar token aqui",
//     inimigos/aliados da biblioteca) → ganha uma ficha de NPC própria (folder '🎲 Automáticas'); cópias coladas de
//     um token com ficha automática ganham a SUA ficha (cada inimigo tem os próprios PV). NPCs também recebem
//     dinheiro no inventário (pedido 113, api.economy).
//   - Ao apagar o token, a ficha automática que ninguém mexeu (mesma assinatura) é apagada junto.
// Ajustes do mestre: room.settings.autoSheets = { actors: true, tokens: true }.
//   sheet.randomize { actorId }              mestre: rola a ficha de novo (mantém nome, inventário e notas)
//   sheet.autoToken { sceneId, tokenIds }    mestre: cria ficha aleatória para tokens sem ficha
import { rollSheet, npcTypeFor, isFreshData, isPcType } from '../../public/js/npc/randomSheet.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';
import { invOf, normItem } from '../../public/js/inventory/model.js';
import { coinsFor, npcPurse, currencyFor, moneyTotal } from '../../public/js/items/values.js';

export const AUTO_FOLDER = '🎲 Automáticas';
const KEEP = ['inventario', 'notas', 'historico', 'descricao', 'magias', 'rituais', 'poderes', 'habilidades', 'tracos', 'idiomas', 'acoes', 'armas', 'moedas', 'tibares'];

export function register(api) {
  const { handlers, isGM, broadcast, scheduleSave, newId, clone, sendActorChange } = api;
  const origActorCreate = handlers['actor.create'];
  const origEntityCreate = handlers['entity.create'];
  const origEntityDelete = handlers['entity.delete'];
  const origSceneDelete = handlers['scene.delete'];
  const cfg = room => ({ actors: true, tokens: true, ...(room.state.settings?.autoSheets || {}) });
  const systemOf = (room, id) => room.state.systems?.[id] || BUILTIN_SYSTEMS[id] || null;
  const sig = data => { const s = JSON.stringify(data || {}); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + s.length; };
  // V7 (10): o inventário único (server/mods/invlink.js) escreve na ficha automática; se ela estava intocada, continua
  // "intocada" (a limpeza ao apagar o token ainda a reconhece)
  api.autoSheets = { pristine: a => !!a?.auto && a.auto.sig === sig(a.data), touch: a => { if (a?.auto) a.auto.sig = sig(a.data); } };

  // ---------------------------------------------------------------- 40: ficha nova com atributos aleatórios
  if (origActorCreate) handlers['actor.create'] = (client, room, msg) => {
    try {
      const raw = msg?.actor;
      if (raw && cfg(room).actors !== false && !raw.noRandom) {
        const sysId = raw.systemId || room.state.settings.defaultSystem;
        const sys = systemOf(room, sysId);
        const type = raw.type || sys?.defaultActorType;
        if (sys && isFreshData(sys, type, raw.data)) {
          raw.data = rollSheet(sys, type, { npc: !isPcType(sys, type), base: raw.data && Object.keys(raw.data).length ? raw.data : null, name: raw.name });
        }
      }
    } catch (err) { console.warn('[fichas aleatórias] actor.create', err); }
    return origActorCreate(client, room, msg);
  };

  /** Cria a ficha automática de um token (sem enviar o token). Retorna o id da ficha. */
  function autoActorFor(client, room, raw) {
    const sysId = room.state.settings.defaultSystem;
    const sys = systemOf(room, sysId);
    if (!sys) return null;
    const mount = isMount(raw);
    // token que o mestre deu a um jogador: ficha de personagem, do jogador
    const owners = (Array.isArray(raw.ownerIds) ? raw.ownerIds : []).filter(u => room.state.users?.[u] && room.state.users[u].role !== 'gm');
    const pc = !mount && owners.length > 0;
    const human = !mount && (!!raw.npc || !!raw.shop || !/lobo|urso|zumbi|criatura|monstro|fera|besta|dem[oô]nio|aranha|cobra|serpente/i.test(raw.name || ''));
    const disp = mount ? 'friendly' : raw.disposition || 'neutral';
    let type = pc ? sys.defaultActorType : npcTypeFor(sys, disp, { human, creature: mount });
    let data = null;
    // V5 (pacote U): provedores de ficha (monstros do bestiário, personagem do criador de D&D — server/mods/dnd.js)
    if (!pc) for (const p of api.autoSheetProviders || []) {
      let got = null;
      try { got = p(room, raw, sys); } catch (err) { console.warn('[fichas aleatórias] provedor', err); }
      if (got?.data) { data = got.data; type = got.type || type; break; }
    }
    data ||= rollSheet(sys, type, { npc: !pc, disposition: disp, name: raw.name, role: mount ? 'animal' : raw.npc?.role });
    const r = origActorCreate(client, room, { actor: { name: String(raw.name || (pc ? 'Personagem' : 'NPC')).slice(0, 120), img: null, type, systemId: sys.id, data, ownerIds: owners, visibility: 'owners', folder: AUTO_FOLDER } });
    const a = room.state.actors[r.id];
    if (a) a.auto = { tokenId: raw.id, sig: sig(a.data), at: Date.now() };
    return r.id;
  }
  /** Montaria de animal (prop 'mount:*' dos veículos): também ganha ficha (pedido 34). */
  const isMount = raw => raw?.kind === 'prop' && /^mount:/.test(String(raw.primitive || ''));
  const usedBy = (room, actorId, exceptId) => {
    for (const sc of Object.values(room.state.scenes || {})) for (const e of Object.values(sc.entities || {})) if (e.actorId === actorId && e.id !== exceptId) return true;
    return false;
  };
  const ID_RE = /^[\w-]{3,64}$/;

  // ---------------------------------------------------------------- 34/40: token novo sem ficha → ficha automática (+ dinheiro)
  if (origEntityCreate) handlers['entity.create'] = (client, room, msg) => {
    const made = [];
    try {
      const c = cfg(room);
      const scene = room.state.scenes[msg?.sceneId];
      if (scene && isGM(client) && c.tokens !== false) {
        const list = (msg.entities || [msg.entity]).filter(Boolean);
        const cur = currencyFor(room.state.settings || {});
        for (const raw of list) {
          if (!(raw.kind === 'token' || isMount(raw)) || raw.noSheet || raw.companionOf) continue;
          const a = raw.actorId ? room.state.actors[raw.actorId] : null;
          const reuse = a && !(a.auto && a.folder === AUTO_FOLDER && usedBy(room, a.id, raw.id));
          if (reuse) continue;
          if (!(raw.id && ID_RE.test(raw.id) && !scene.entities[raw.id])) raw.id = newId('e');
          const id = autoActorFor(client, room, raw);
          if (!id) continue;
          raw.actorId = id;
          made.push(id);
          // NPC com dinheiro no inventário (pedido 113) — token de jogador não
          if (raw.kind === 'token' && !room.state.actors[id]?.ownerIds?.length && room.state.settings?.economy?.npcMoney !== false && !raw.walletSeeded && !moneyTotal(raw.inventory?.items || [])) {
            const amount = npcPurse(raw, cur);
            const items = Array.isArray(raw.inventory?.items) ? raw.inventory.items : [];
            raw.walletSeeded = true;
            if (amount > 0) raw.inventory = { ...(raw.inventory || {}), slots: Math.max(Number(raw.inventory?.slots) || 12, items.length + 3), items: [...items, ...coinsFor(amount, cur).items.map(x => normItem(x, () => newId('it')))] };
          }
        }
      }
    } catch (err) { console.warn('[fichas aleatórias] entity.create', err); }
    try { return origEntityCreate(client, room, msg); }
    catch (err) { for (const id of made) dropActor(room, id); throw err; }
  };

  function dropActor(room, id) {
    if (!room.state.actors[id]) return;
    delete room.state.actors[id];
    scheduleSave(room);
    broadcast(room, { t: 'actor.deleted', id });
  }
  /** Fichas automáticas sem token em nenhuma cena e sem mudanças desde a criação → apaga. */
  function sweep(room) {
    const used = new Set();
    for (const sc of Object.values(room.state.scenes || {})) for (const e of Object.values(sc.entities || {})) if (e.actorId) used.add(e.actorId);
    for (const a of Object.values(room.state.actors || {})) {
      if (!a.auto || used.has(a.id)) continue;
      if (a.auto.sig === sig(a.data) && !(a.effects || []).length) dropActor(room, a.id);
      else delete a.auto; // alguém mexeu: vira uma ficha comum
    }
  }
  if (origEntityDelete) handlers['entity.delete'] = (client, room, msg) => {
    const scene = room.state.scenes[msg?.sceneId];
    const hadAuto = scene && (msg.ids || [msg.id]).some(id => { const e = scene.entities[id]; return e?.actorId && room.state.actors[e.actorId]?.auto; });
    const r = origEntityDelete(client, room, msg);
    if (hadAuto) { try { sweep(room); } catch (err) { console.warn('[fichas aleatórias] limpeza', err); } }
    return r;
  };
  if (origSceneDelete) handlers['scene.delete'] = (client, room, msg) => {
    const r = origSceneDelete(client, room, msg);
    try { sweep(room); } catch (err) { console.warn('[fichas aleatórias] limpeza', err); }
    return r;
  };

  // ---------------------------------------------------------------- mestre: rolar de novo / criar para tokens antigos
  handlers['sheet.randomize'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre rola a ficha de novo');
    const a = room.state.actors[msg.actorId];
    if (!a) throw new Error('Ficha não encontrada');
    const sys = systemOf(room, a.systemId);
    if (!sys) throw new Error('Sistema não encontrado');
    const tok = Object.values(room.state.scenes || {}).flatMap(sc => Object.values(sc.entities || {})).find(e => e.actorId === a.id);
    let data = null;
    // V5 (pacote U): monstro do bestiário → rola os PV do próprio monstro de novo
    if (a.data?.monstroId) for (const p of api.autoSheetProviders || []) { try { const got = p(room, { name: a.name, monster: { id: a.data.monstroId, rollHp: true } }, sys, { reroll: true }); if (got?.data) { data = got.data; break; } } catch { } }
    data ||= rollSheet(sys, a.type, { npc: !isPcType(sys, a.type), reroll: true, disposition: isMount(tok) ? 'friendly' : tok?.disposition || 'neutral', name: a.name, role: isMount(tok) ? 'animal' : tok?.npc?.role });
    for (const k of KEEP) if (a.data?.[k] != null && !(Array.isArray(a.data[k]) && !a.data[k].length) && a.data[k] !== '') data[k] = a.data[k];
    const before = clone(a);
    a.data = data;
    if (a.auto) a.auto.sig = sig(a.data);
    scheduleSave(room);
    sendActorChange(room, before, a, { data });
    return { ok: true };
  };
  handlers['sheet.autoToken'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const ids = (Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(Boolean).slice(0, 500);
    let n = 0;
    for (const id of ids) {
      const e = sc.entities[id];
      if (!e || !(e.kind === 'token' || isMount(e)) || (e.actorId && room.state.actors[e.actorId])) continue;
      const aid = autoActorFor(client, room, { ...e });
      if (!aid) continue;
      api.applyEntityChanges(client, room, msg.sceneId, e, { actorId: aid });
      n++;
    }
    return { ok: true, n };
  };
}
