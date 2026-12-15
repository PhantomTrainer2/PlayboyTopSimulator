// V8 (2.1c) — d20 de acerto contra a CA REAL de um alvo cuja ficha o jogador não pode ver.
// O jogador só recebe o resumo (stub, data = {}) das fichas alheias (server/handlers.js actorView), então o cliente não consegue
// ler a CA — antes assumia 10 (engine/combatRules.js rollToHit). Agora o cliente pede o golpe ao servidor:
//   combat.hitRoll { sceneId, targetId, bonus } → { nat, total, hit, crit }   (a CA NUNCA volta ao jogador)
// O servidor rola o d20 (o cliente não escolhe o total, então não dá para "sondar" a CA mandando totais), soma o bônus (limitado)
// e compara com a CA resolvida da ficha completa: mesmos caminhos e bônus de classe de classes/rules.js `defenseOf`, e os mesmos
// derivados/condições de ui/sheet.js `computeDerived` (a CA de vários sistemas é derivada, ex.: Ordem Paranormal = 10 + AGI + bônus).
import { BUILTIN_SYSTEMS } from '../rooms.js';
import { deepClone, deepMerge, getPath, setPath } from '../../public/js/core/util.js';
import { evaluate } from '../../public/js/shared/formula.js';

const AC_PATHS = ['ca', 'defesa', 'def', 'ac', 'armadura.valor', 'defesa.valor']; // = classes/rules.js defenseOf
const DEF_BONUS = { shield: 5, hexshield: 3, kekkai: 2, ward: 2, stance: 2, ki: 2, evasion: 2 }; // = classes/rules.js DEF_BONUS

export function register(api) {
  const { handlers, isGM, canSeeEntity } = api;

  /** Dados efetivos da ficha (padrões do tipo + dados + derivados + condições) — espelho de ui/sheet.js computeDerived. */
  function effectiveData(room, actor) {
    const system = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId];
    const types = system?.actorTypes || {};
    const key = actor.type && types[actor.type] ? actor.type : (system?.defaultActorType && types[system.defaultActorType] ? system.defaultActorType : Object.keys(types)[0]);
    const typeDef = key ? types[key] : {};
    const data = deepMerge(deepClone(typeDef.data || {}), deepClone(actor.data || {}));
    const derived = Object.entries(typeDef.derived || {});
    for (let pass = 0; pass < 6 && derived.length; pass++) {
      let changed = false;
      for (const [path, formula] of derived) {
        let v;
        try { v = evaluate(formula, data); } catch { continue; }
        if (getPath(data, path) !== v) { setPath(data, path, v); changed = true; }
      }
      if (!changed) break;
    }
    const conds = system?.conditions || [];
    for (const ef of actor.effects || []) {
      const c = conds.find(x => x.id === ef.conditionId);
      if (ef.expiresAt && ef.expiresAt < Date.now()) continue;
      const changes = c?.changes || ef.changes;
      if (!changes) continue;
      for (const [path, delta] of Object.entries(changes)) {
        let d = 0;
        try { d = typeof delta === 'number' ? delta : evaluate(delta, data); } catch { d = 0; }
        const cur = getPath(data, path);
        setPath(data, path, (typeof cur === 'number' ? cur : Number(cur) || 0) + d);
      }
    }
    return data;
  }

  /** CA/Defesa do token (mesma regra de classes/rules.js defenseOf). null = sem CA conhecida. */
  function defenseOfToken(room, tok) {
    const actor = tok.actorId ? room.state.actors?.[tok.actorId] : null;
    let v = null;
    if (actor) {
      const d = effectiveData(room, actor);
      for (const p of AC_PATHS) {
        const n = Number(getPath(d, p));
        if (Number.isFinite(n) && n > 0) { v = n; break; }
      }
    } else if (Number.isFinite(Number(tok.stats?.ac))) v = Number(tok.stats.ac);
    if (v === null) return null;
    for (const [k, rec] of Object.entries(tok.class?.active || {})) if (rec && DEF_BONUS[rec.look ?? k]) v += DEF_BONUS[rec.look ?? k];
    return v;
  }

  handlers['combat.hitRoll'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId] || room.state.scenes[room.state.activeSceneId];
    const tok = scene?.entities?.[msg.targetId];
    if (!tok || tok.kind !== 'token' || (!isGM(client) && !canSeeEntity(client, tok))) throw new Error('Alvo não encontrado');
    const bonus = Math.max(-20, Math.min(40, Math.round(Number(msg.bonus) || 0)));
    const ac = defenseOfToken(room, tok) ?? 10; // sem CA conhecida: 10 (igual ao comportamento do cliente)
    const nat = 1 + Math.floor(Math.random() * 20);
    const total = nat + bonus;
    return { nat, total, hit: nat === 20 || (nat !== 1 && total >= ac), crit: nat === 20 };
  };
}
