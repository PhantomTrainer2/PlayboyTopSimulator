// V7 (W2c, 16) — pegar mercadoria das feirinhas (barracas "pack:market-stall" com loja). Mesmo contrato das prateleiras
// (server/mods/shelves.js): o item sai "não pago" (data.unpaid = id da barraca) e o caixa/vendedor cobra por
// shelf.pay; shelf.unpaid "return" devolve ao estoque porque o item usa o mesmo mapa de estoque (`shelf.taken`) com a
// chave "st-<tipo>-<produto>". Só barracas com loja (interact.type 'shop') e nunca as de terror (sem loja).
//   stall.take { sceneId, stallId, goodId, qty?, tokenId }   jogador perto (≤ 2,8 m, sem parede no meio) / mestre
import { STALL_KINDS, stallGood } from '../../public/js/places/stallGoods.js';
import { SHELF_STOCK } from '../../public/js/places/products.js';
import { currencyFor, unitValue, formatValue } from '../../public/js/items/values.js';

const PRIM = 'pack:market-stall';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, broadcast, newId, scheduleSave } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const cur = room => currencyFor(room.state.settings || {});
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  /** Tipo de barraca como o desenho mostra (sem params.kind a barraca é "fruit", igual a buildStall). */
  const kindOf = e => (STALL_KINDS[e?.params?.kind] ? e.params.kind : 'fruit');
  function tokenOf(client, room, sc, id) {
    const t = sc.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Você não controla este token');
    if (!isGM(client) && api.isDeadToken?.(room, t)) throw new Error('Personagem morto não pega nada');
    return t;
  }
  /** Mensagem só para o mestre e quem fez. */
  function whisper(room, client, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'system', text, speaker: { name: '🧺' }, rollMode: 'self', whisper: [client.user.id] };
    room.state.chat.push(out);
    scheduleSave(room);
    broadcast(room, null, cl => (isGM(cl) || cl.user.id === client.user.id ? { t: 'chat.message', message: out } : null));
  }

  handlers['stall.take'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const stall = sc.entities[msg.stallId];
    if (!stall || stall.kind !== 'prop' || stall.primitive !== PRIM || stall.interact?.type !== 'shop' || (!isGM(client) && stall.hidden)) throw new Error('Barraca não encontrada');
    const kind = kindOf(stall);
    const good = stallGood(kind, String(msg.goodId || ''));
    if (!good) throw new Error('Essa mercadoria não está nesta barraca');
    const tok = tokenOf(client, room, sc, msg.tokenId);
    if (!isGM(client)) {
      if (dist(tok.position, stall.position) > 2.8 || Math.abs((tok.position[1] || 0) - (stall.position[1] || 0)) > 2.4) throw new Error('Chegue mais perto da barraca');
      const wall = api.reach?.blocked?.(room, msg.sceneId, tok, stall);
      if (wall) throw new Error(api.reach.message?.(wall) || 'Tem uma parede no caminho');
    }
    const key = `st-${kind}-${good.id}`;
    const taken = Number(stall.shelf?.taken?.[key]) || 0;
    const stock = Number(stall.shelf?.stock) > 0 ? Number(stall.shelf.stock) : SHELF_STOCK;
    const left = Math.max(0, stock - taken);
    if (!left) throw new Error('Acabou esse produto nesta barraca');
    const qty = Math.max(1, Math.min(left, 10, Math.round(Number(msg.qty) || 1)));
    const it = {
      kind: good.kind, name: good.name, icon: good.icon, qty, weight: good.w,
      data: { preset: 'pp-' + key, price: good.price, unpaid: stall.id, tags: ['Feira', STALL_KINDS[kind].label], prop: { primitive: 'pack:stall-good', params: { kind, id: good.id } } },
    };
    const r = api.inventory.add(room, msg.sceneId, tok.id, it, client);
    const got = r?.placed ?? qty;
    if (!got) throw new Error('Não coube na mochila');
    applyEntityChanges(SYS, room, msg.sceneId, stall, { [`shelf.taken.${key}`]: taken + got });
    const price = unitValue(it, cur(room)) * got;
    whisper(room, client, `🧺 ${tok.name || 'Alguém'} pegou ${got > 1 ? got + '× ' : ''}${good.icon} ${good.name} da barraca — ainda não pago (${formatValue(price, cur(room))}).`);
    return { ok: true, qty: got, name: good.name, unpaid: true, price, text: formatValue(price, cur(room)) };
  };
}
