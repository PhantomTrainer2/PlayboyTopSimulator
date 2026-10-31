// V5 — pacote W (pedido 115): monstros de terror — SÓ o mestre.
//   horror.list                 mestre: projetos salvos na mesa (room.state.horror.designs) — jogadores nunca recebem
//   horror.save { design }      mestre: salva/atualiza um projeto (normalizado aqui: horror/spec.js)
//   horror.delete { id }        mestre
// Guarda de mensagens: jogador não cria token de monstro (entity.create com `horror`/receita com `horror`), não transforma
// o próprio token (entity.update/actor.update) e não usa horror.* — o servidor recusa com aviso.
// Ficha automática (provedor das fichas do pacote G, como o bestiário do U): token com `horror` → D&D 5e: bloco de
// monstro (CA, PV em dados, ataques pelas partes — garras, mordida, arma gigante, correntes, tentáculos —, Presença
// Aterrorizante, Grito Horrendo…); outros sistemas: ficha de criatura hostil + traços nas notas. "Rolar de novo" funciona.
import { normalizeDesign, horrorStats, presetById } from '../../public/js/horror/spec.js';
import { monsterData } from '../../public/js/dnd/build.js';
import { rollSheet, npcTypeFor } from '../../public/js/npc/randomSheet.js';

const MAX_DESIGNS = 300;
const ID_RE = /^[\w-]{1,40}$/;
const DENY = 'Só o mestre cria monstros de terror';
const mentionsHorror = v => { try { return JSON.stringify(v ?? null).includes('"horror"'); } catch { return true; } };

export function register(api) {
  const { handlers, isGM, scheduleSave, broadcast, newId, messageGuards } = api;
  const store = room => {
    const h = room.state.horror;
    if (h && typeof h === 'object' && h.designs && typeof h.designs === 'object') return h;
    return (room.state.horror = { designs: {} });
  };
  const toGMs = (room, msg) => broadcast(room, null, c => (isGM(c) ? msg : null));
  const findDesign = (room, id) => (typeof id === 'string' && (store(room).designs[id] || presetById(id)?.design)) || null;

  handlers['horror.list'] = (client, room) => {
    if (!isGM(client)) throw new Error(DENY);
    return { designs: Object.values(store(room).designs) };
  };
  handlers['horror.save'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error(DENY);
    const s = store(room);
    const d = normalizeDesign(msg?.design);
    if (!d.id || !ID_RE.test(d.id) || presetById(d.id)) d.id = newId('hx');
    if (!s.designs[d.id] && Object.keys(s.designs).length >= MAX_DESIGNS) throw new Error('Monstros salvos demais nesta mesa');
    s.designs[d.id] = { ...d, savedAt: Date.now() };
    scheduleSave(room);
    toGMs(room, { t: 'horror.designs', designs: Object.values(s.designs) });
    return { ok: true, id: d.id, design: s.designs[d.id] };
  };
  handlers['horror.delete'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error(DENY);
    const s = store(room);
    if (!s.designs[msg?.id]) throw new Error('Monstro não encontrado');
    delete s.designs[msg.id];
    scheduleSave(room);
    toGMs(room, { t: 'horror.designs', designs: Object.values(s.designs) });
    return { ok: true };
  };

  // ---------------------------------------------------------------- jogador não cria nem vira monstro
  messageGuards?.push((client, room, msg) => {
    if (!msg || isGM(client)) return undefined;
    const t = String(msg.t || '');
    if (t.startsWith('horror.')) throw new Error(DENY);
    if (t === 'entity.create' && (msg.entities || [msg.entity]).some(e => e && (e.horror || e.media?.recipe?.horror))) throw new Error(DENY);
    if (t === 'entity.update' && (msg.updates || [{ changes: msg.changes }]).some(u => mentionsHorror(u?.changes))) throw new Error(DENY);
    if (t === 'actor.update' && mentionsHorror(msg.changes)) throw new Error(DENY);
    return undefined;
  });

  // ---------------------------------------------------------------- ficha automática do monstro
  api.autoSheetProviders ||= [];
  api.autoSheetProviders.push((room, raw, sys, ctx = {}) => {
    const h = raw?.horror && typeof raw.horror === 'object' ? raw.horror : null;
    let design = null;
    if (h?.design) design = normalizeDesign({ ...h.design, id: h.id || h.design.id });
    else if (h?.id) design = findDesign(room, h.id);
    const mid = raw?.monster?.id;
    if (!design && typeof mid === 'string' && mid.startsWith('terror:')) design = findDesign(room, mid.slice(7));
    if (!design) return null;
    if (h?.design) delete h.design; // o token fica leve: id + sons
    if (h && design.nd) h.nd = design.nd;
    const m = horrorStats(design);
    if (sys?.id === 'dnd5e') {
      const type = sys.actorTypes?.monstro ? 'monstro' : sys.defaultActorType;
      const data = monsterData(m, { roll: !!h?.rollHp || !!ctx.reroll });
      data.monstroId = 'terror:' + (design.id || 'x');
      return { type, name: raw.name || design.name, data };
    }
    if (!sys) return null;
    const type = npcTypeFor(sys, 'hostile', { creature: true });
    const data = rollSheet(sys, type, { npc: true, disposition: 'hostile', name: raw.name || design.name });
    const traits = [...m.traits, ...m.actions].map(([n, d]) => `• ${n}: ${d}`).join('\n');
    const atks = m.attacks.map(([n, b, dmg, tp, note]) => `• ${n}: +${b} para acertar, ${dmg} ${tp}${note ? ` (${note})` : ''}`).join('\n');
    data.notas = `🧟 ${design.name} — monstro de terror (${m.size}, ameaça ${m.nd}).\n${atks}\n${traits}${design.notes ? '\n' + design.notes : ''}`.slice(0, 4000);
    return { type, name: raw.name || design.name, data };
  });
}
