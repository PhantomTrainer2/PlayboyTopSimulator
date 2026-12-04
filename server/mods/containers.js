// V8 (2.4a) — Contêineres com conteúdo escolhido pelo mestre (baú, caixão, sarcófago).
//   container.fill { sceneId, id, category }   (SÓ o mestre)
//     category: gold | bones | corpse | treasure | arms  → itens REAIS no inventário (com modelo 3D no recipiente);
//               corpse/bones também marcam `container.visual` ('corpse' | 'skeleton': corpo/esqueleto deitado dentro);
//               person | hostage | vampire | mimic        → ao ABRIR por um jogador, o servidor cria um TOKEN saindo do
//               recipiente (o mímico substitui o baú) e avisa o mestre em sussurro;
//               trap                                       → ao ser aberto por um jogador, dispara 2d6 perfurante no token
//               dele (caminho de dano da destruição, uma vez só) + efeito (fx 'cont.trap');
//               empty                                      → esvazia.
//   Estado guardado na entidade: entity.container = { fill, visual?, spawn?, trap?: { armed, dice }, spent? }.
//   (Limitação: o cliente recebe a entidade inteira — um jogador curioso poderia ler `container.spawn/trap` no console.)
// O gatilho de "abrir" usa entityChangeHooks (interact.state → 'open' por um não-mestre), pois shops.js define o
// interactHooks.storage por cima de qualquer encadeamento feito aqui (ordem alfabética de carregamento).
import { coinItem } from '../../public/js/items/values.js';
import { monsterById } from '../../public/js/dnd/monsters.js';
import { monsterTokenFields } from '../../public/js/dnd/build.js';

const CATEGORIES = new Set(['gold', 'bones', 'corpse', 'person', 'hostage', 'vampire', 'treasure', 'arms', 'trap', 'mimic', 'empty']);
const LABELS = { gold: 'Ouro/Moedas', bones: 'Ossos/Esqueleto', corpse: 'Cadáver', person: 'Pessoa viva', hostage: 'Refém', vampire: 'Vampiro', treasure: 'Tesouros/Artefatos', arms: 'Armas/Itens', trap: 'Armadilha', mimic: 'Mímico', empty: 'Vazio' };
const FILLABLE = /^(pack:(chest|coffin|sarcophagus)|chest)$/;

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, postSystem, newId, entityChangeHooks, createEntity, broadcast, canSeeEntity, scheduleSave } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const sample = (arr, n) => { const p = arr.slice(), out = []; while (out.length < n && p.length) out.push(p.splice(Math.floor(Math.random() * p.length), 1)[0]); return out; };
  const gen = (name, icon, weight, qty = 1, data = null) => ({ kind: 'generic', name, icon, qty, weight, ...(data ? { data } : {}) });
  const sceneOf = (room, sid) => { const s = room.state.scenes[sid]; if (!s) throw new Error('Cena não encontrada'); return s; };

  /** Itens e metadados de uma categoria. */
  function build(cat) {
    switch (cat) {
      case 'gold': return { items: [coinItem('po', rnd(12, 90)), ...(Math.random() < 0.5 ? [coinItem('pp', rnd(10, 40))] : []), ...(Math.random() < 0.35 ? [{ kind: 'generic', name: 'Barra de ouro', icon: '🥇', qty: 1, weight: 1, data: { value: 100 } }] : [])] };
      case 'bones': return { visual: 'skeleton', items: [gen('Crânio', '💀', 0.5), gen('Ossos', '🦴', 2, rnd(2, 5)), ...(Math.random() < 0.4 ? [gen('Anel de ouro', '💍', 0.01, 1, { value: 50 })] : [])] };
      case 'corpse': return { visual: 'corpse', items: sample([gen('Carteira', '👛', 0.2, 1, { money: rnd(5, 60) }), gen('Relógio de pulso', '⌚', 0.1), gen('Anel de ouro', '💍', 0.01, 1, { value: 50 }), gen('Diário manchado', '📓', 0.3), gen('Chave pequena', '🗝️', 0.05), gen('Rosário', '📿', 0.05)], rnd(1, 3)) };
      case 'treasure': return { items: sample([gen('Rubi', '💎', 0.05, 1, { value: 500 }), gen('Esmeralda', '💎', 0.05, 1, { value: 400 }), gen('Safira', '💎', 0.05, 1, { value: 450 }), gen('Colar de pérolas', '📿', 0.1, 1, { value: 250 }), gen('Cálice de ouro', '🏆', 0.8, 1, { value: 300 }), gen('Coroa antiga', '👑', 1, 1, { value: 800 }), gen('Amuleto antigo', '📿', 0.1, 1, { value: 150 }), gen('Barra de ouro', '🥇', 1, 1, { value: 100 }), gen('Anel de ouro', '💍', 0.01, 1, { value: 50 })], rnd(3, 5)) };
      case 'arms': return { items: [...sample([{ kind: 'weapon', name: 'Espada longa', icon: '🗡️', qty: 1, weight: 1.5, data: { weaponId: 'tpl:espada' } }, { kind: 'weapon', name: 'Adaga', icon: '🗡️', qty: 1, weight: 0.5, data: { weaponId: 'tpl:adaga' } }, { kind: 'weapon', name: 'Machado', icon: '🪓', qty: 1, weight: 2, data: { weaponId: 'tpl:machado' } }, { kind: 'weapon', name: 'Pistola', icon: '🔫', qty: 1, weight: 1, data: { weaponId: 'tpl:pistola' } }, { kind: 'weapon', name: 'Revólver', icon: '🔫', qty: 1, weight: 1, data: { weaponId: 'tpl:revolver' } }], rnd(2, 3)), ...sample([{ kind: 'potion', name: 'Poção de cura', icon: '🧪', qty: 1, weight: 0.3, data: { effect: 'heal', amount: '2d4+2' } }, { kind: 'ammo', name: 'Munição 9mm', icon: '🔫', qty: 1, weight: 0.2, data: { caliber: '9mm', rounds: 12 } }, gen('Pergaminho', '📜', 0.05)], 2)] };
      case 'trap': return { items: [coinItem('po', rnd(3, 25))], trap: { armed: true, dice: '2d6', type: 'perfurante' } };
      case 'person': case 'hostage': case 'vampire': case 'mimic': return { items: [], spawn: cat };
      default: return { items: [] };
    }
  }

  const ownerFn = (room, sid, e) => {
    const sc = room.state.scenes[sid];
    return sc && e && sc.entities[e.id] === e;
  };

  handlers['container.fill'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre escolhe o conteúdo');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    if (!e || e.kind !== 'prop') throw new Error('Objeto não encontrado');
    if (!FILLABLE.test(String(e.primitive || '')) && !(e.interact?.type === 'chest' || e.interact?.type === 'storage')) throw new Error('Este objeto não guarda conteúdo escolhido');
    const cat = String(msg.category || '');
    if (!CATEGORIES.has(cat)) throw new Error('Categoria inválida');
    const b = build(cat);
    // inventário novo (itens reais); o baú da V3 (interact.items) migra junto
    api.inventory.commit(room, msg.sceneId, e.id, b.items || [], client);
    const container = cat === 'empty' ? null : { fill: cat, ...(b.visual ? { visual: b.visual } : {}), ...(b.spawn ? { spawn: b.spawn } : {}), ...(b.trap ? { trap: b.trap } : {}) };
    applyEntityChanges(client, room, msg.sceneId, e, { container });
    return { ok: true, label: LABELS[cat], items: (b.items || []).length };
  };

  // ---------------------------------------------------------------- gatilhos ao abrir
  const front = (e, d = 1.1) => { const r = e.rotation?.[1] || 0; return [e.position[0] + Math.sin(r) * d, e.position[1] || 0, e.position[2] + Math.cos(r) * d]; };
  function whisperGM(room, text, fromUid) {
    const gms = [...new Set([...room.clients].filter(c => c.user && isGM(c)).map(c => c.user.id))];
    if (!gms.length) return;
    const out = { id: newId('m'), ts: Date.now(), userId: fromUid || null, type: 'system', text, speaker: { name: '⚙️' }, rollMode: 'self', whisper: gms };
    room.state.chat.push(out);
    broadcast(room, null, cl => (isGM(cl) ? { t: 'chat.message', message: out } : null));
  }
  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  const openerToken = (client, room, sc, e) => {
    let best = null, bd = 6;
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || !ownsEntity(client, room, t)) continue;
      const d = Math.hypot(t.position[0] - e.position[0], t.position[2] - e.position[2]);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };
  function spawnToken(room, sceneId, raw) {
    const r = handlers['entity.create'](SYS, room, { sceneId, entities: [raw] });
    return r?.ids?.[0] || r?.entities?.[0]?.id || null;
  }
  function removeEntity(room, sceneId, e) {
    const sc = room.state.scenes[sceneId];
    if (!sc?.entities[e.id]) return;
    delete sc.entities[e.id];
    scheduleSave(room);
    broadcast(room, null, cl => (canSeeEntity(cl, e) ? { t: 'entity.deleted', sceneId, ids: [e.id] } : null));
  }

  entityChangeHooks?.push((client, room, sceneId, e, changes) => {
    if (!e || e.kind !== 'prop' || !e.container || changes?.['interact.state'] !== 'open') return;
    if (!client?.user?.id || client === SYS || isGM(client)) return; // só jogador abrindo
    const c = e.container;
    const sc = room.state.scenes[sceneId];
    if (!sc || !ownerFn(room, sceneId, e)) return;
    const who = openerToken(client, room, sc, e);
    const name = who?.name || client.user.name || 'Alguém';
    const label = e.name || 'o recipiente';
    // ---- armadilha (uma vez)
    if (c.trap?.armed) {
      const amount = rnd(1, 6) + rnd(1, 6);
      applyEntityChanges(SYS, room, sceneId, e, { 'container.trap.armed': false });
      fx(room, sceneId, { type: 'cont.trap', position: [e.position[0], (e.position[1] || 0) + 0.6, e.position[2]] });
      if (who && api.destruction?.hurt) api.destruction.hurt(room, sceneId, [{ id: who.id, amount, type: 'perfurante' }], e.position);
      postSystem(room, `🪤 Era uma armadilha! ${name} abriu ${label} e levou ${amount} de dano perfurante (2d6).`, client.user.id);
      whisperGM(room, `🪤 Armadilha disparada em «${label}» por ${name}: ${amount} de dano (2d6 perfurante)${who ? '' : ' — nenhum token perto para ferir'}.`, client.user.id);
      return;
    }
    // ---- saem pessoas / monstro
    if (c.spawn) {
      const kind = c.spawn;
      const pos = front(e);
      const common = { position: pos, facing: +(((e.rotation?.[1] || 0) + Math.PI / 2)).toFixed(3) };
      let raw = null, what = '';
      if (kind === 'mimic') {
        const m = monsterById('mimico');
        if (!m) return;
        raw = { kind: 'token', ...monsterTokenFields(m, { position: [e.position[0], e.position[1] || 0, e.position[2]], name: 'Mímico', disposition: 'hostile' }), facing: common.facing };
        what = 'um Mímico';
      } else if (kind === 'vampire') {
        const m = monsterById('vampiro');
        if (!m) return;
        raw = { kind: 'token', ...monsterTokenFields(m, { position: pos, name: 'Vampiro', disposition: 'hostile' }), facing: common.facing };
        what = 'um Vampiro';
      } else {
        const hostage = kind === 'hostage';
        raw = { kind: 'token', name: hostage ? 'Refém' : pick(['Viajante', 'Camponês', 'Prisioneiro', 'Sobrevivente']), position: pos, facing: common.facing, disposition: 'neutral', npc: { role: 'citizen', seed: rnd(1, 1e9), mood: hostage ? 'haunted' : 'neutral' }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, ...(hostage ? { hact: { k: 'cower', t: 0, p: pos } } : {}) };
        what = hostage ? 'um refém' : 'uma pessoa';
      }
      try {
        spawnToken(room, sceneId, raw);
      } catch (err) { console.warn('[contêiner] não criou o token', err.message); return; }
      fx(room, sceneId, { type: 'cont.spawn', position: [e.position[0], (e.position[1] || 0) + 0.5, e.position[2]], mimic: kind === 'mimic' });
      whisperGM(room, `📦 ${name} abriu «${label}» e saiu ${what} de dentro (token criado).`, client.user.id);
      if (kind === 'mimic') { postSystem(room, `👹 ${label} era um Mímico!`, client.user.id); removeEntity(room, sceneId, e); }
      else applyEntityChanges(SYS, room, sceneId, e, { 'container.spawn': null, 'container.spent': true });
    }
  });
}
