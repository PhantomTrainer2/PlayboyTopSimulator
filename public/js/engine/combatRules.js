// V8 (2.1a / 2.1c): regras de combate compartilhadas entre a ficha, o modo ação, os ataques dirigidos e as habilidades.
//  - Distância antes dos dados: `rangeGate` (distância real entre tokens menos o raio do alvo) e `rangeOfLine` (alcance de uma
//    linha da ficha: arma pelo nome, item.range, "corpo a corpo", "9 m", "30 pés", "toque"…). Alcance desconhecido NUNCA bloqueia.
//  - Modo de Ação Livre: `freeRule` decide (bloquear / rolar d20 / nada) e `rollToHit` faz o d20 + bônus de ataque contra a CA.
import { templateList, normalizeWeapon } from './weapons.js';
import { keyMod, profBonus, defenseOf } from '../classes/rules.js';
import { structureBetween } from '../shared/reach.js';

export const FAR_MSG = 'Longe demais para realizar esta ação';
export const FREE_OFF_MSG = 'Modo de Ação Livre desligado pelo mestre';
/** Alcance corpo a corpo "da ficha" (m) e folga de medição (passos do arrasto, balanço do boneco). */
export const MELEE_REACH = 1.9;
const SLACK = 0.25;

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------------------------------------------------------------- distância
const posOf = (app, id) => {
  const v = app.scenes.view(id);
  if (v?.displayPos) return [v.displayPos.x, v.displayPos.y, v.displayPos.z];
  const e = app.store.entity(id);
  if (!e) return null;
  if (Array.isArray(e.position)) return e.position;
  if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2];
  return null;
};
const radiusOf = e => (e?.kind === 'token' ? Math.max(e.collider?.radius ?? 0.35, (e.size?.[0] ?? 1) * 0.3) : 0.2);

/** Distância (m) do atacante até o alvo (id de entidade ou ponto [x,y,z]): XZ + diferença de altura, menos o raio do alvo. null = sem posição. */
export function distanceTo(app, attackerId, target) {
  const a = posOf(app, attackerId);
  if (!a) return null;
  let b, rad = 0;
  if (Array.isArray(target)) b = target;
  else {
    b = posOf(app, target);
    rad = radiusOf(app.store.entity(target));
    // parede/porta/janela: ponto mais próximo do segmento
    const e = app.store.entity(target);
    if (e?.a && e?.b) {
      const [ax, az] = e.a, [bx, bz] = e.b, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((a[0] - ax) * dx + (a[2] - az) * dz) / l2));
      b = [ax + dx * t, b ? b[1] : 0, az + dz * t];
    }
  }
  if (!b) return null;
  const flat = Math.hypot(a[0] - b[0], a[2] - b[2]);
  const dy = Math.max(0, Math.abs(a[1] - b[1]) - 0.6); // pés a pés: meio metro de tolerância (degraus, tamanho do corpo)
  return Math.max(0, Math.hypot(flat, dy) - rad);
}

/** Mensagem "Longe demais…" se o alvo está além do alcance (+ folga); null = pode (ou alcance desconhecido). */
export function rangeGate(app, attackerId, target, range, { slack = SLACK } = {}) {
  const r = Number(range);
  if (!Number.isFinite(r) || r <= 0 || !attackerId || !target || target === attackerId) return null;
  const d = distanceTo(app, attackerId, target);
  if (d === null) return null;
  return d > r + slack ? FAR_MSG : null;
}

// V9 (2.1g): linha de visão do ataque — parede, porta fechada (e janela fechada no corpo a corpo) entre o peito do atacante e o
// alvo bloqueia ANTES de qualquer dado. Tiro passa pela janela (o vidro quebra: actionMode.castRay). Alvo que é a própria
// estrutura (parede/porta/janela) não passa por aqui. → mensagem | null
export const LOS_MSG = { wall: '🧱 Tem uma parede no caminho.', door: '🚪 A porta está fechada no caminho.', window: '🪟 A janela está fechada no caminho.' };
export function losGate(app, attackerId, targetId, { ranged = false } = {}) {
  if (!attackerId || !targetId || attackerId === targetId || typeof targetId !== 'string') return null;
  const t = app.store.entity(targetId);
  if (!t || (t.a && t.b)) return null;
  const a = posOf(app, attackerId), b = posOf(app, targetId);
  if (!a || !b) return null;
  const all = Object.values(app.store.scene?.entities || {}), skip = new Set([attackerId, targetId]);
  // tiro: janela fechada não bloqueia — vai no `skip` (NÃO tirar da lista: a janela continua sendo o vão que dispensa a parede
  // em volta, shared/reach.js `inOpening`; sem ela na lista a parede bloquearia o tiro pela janela)
  if (ranged) for (const e of all) if (e.kind === 'window') skip.add(e.id);
  const hit = structureBetween(all, [a[0], a[1] + 1.2, a[2]], [b[0], b[1] + (t.kind === 'token' ? 1.0 : 0.5), b[2]], skip);
  return hit ? (LOS_MSG[hit.kind] || LOS_MSG.wall) : null;
}

// ---------------------------------------------------------------- alcance de uma linha da ficha
const UNIT = { m: 1, metro: 1, metros: 1, ft: 0.3, feet: 0.3, foot: 0.3, pe: 0.3, pes: 0.3, casa: 1.5, casas: 1.5, quadrado: 1.5, quadrados: 1.5, sq: 1.5 };
const RX_REACH = /(?:alcance|range|distancia|\bdist\.?|\bate\b)\D{0,14}?(\d+(?:[.,]\d+)?)(?:\s*\/\s*\d+(?:[.,]\d+)?)?\s*(metros?|m|ft|feet|foot|pes?|casas?|quadrados?|sq)\b/;
/**
 * Alcance dito em texto livre: "alcance 9 m", "Range 30/120 ft", "alcance 1,5 m", "corpo a corpo", "toque", "pessoal".
 * → { range } (m) | { self: true } | null (nada reconhecível). Só números depois de "alcance/distância/até" contam: "deslocamento 9 m"
 * ou "raio de 6 m" (área) não viram alcance.
 */
export function reachFromText(text) {
  const t = norm(text);
  if (!t.trim()) return null;
  let range = null;
  const m = RX_REACH.exec(t);
  if (m) range = parseFloat(m[1].replace(',', '.')) * (UNIT[m[2]] ?? 1);
  const melee = /corpo a corpo|corpo-a-corpo|\bmelee\b|\btoque\b|\btouch\b|\bcac\b/.test(t);
  if (melee) return { range: Math.max(range || 0, MELEE_REACH), melee: true };
  if (range !== null && Number.isFinite(range) && range > 0) return { range };
  if (/\b(pessoal|self|si mesmo|em si)\b/.test(t)) return { self: true };
  return null;
}

let _wcache = null;
function weaponByName(app, name) {
  const n = norm(name).replace(/\s*[—-]\s*(dano|ataque|acerto|teste).*$/, '').replace(/\(.*?\)/g, '').trim();
  if (n.length < 4) return null;
  if (!_wcache) { try { _wcache = templateList().map(normalizeWeapon); } catch { _wcache = []; } }
  const lib = Object.values(app.store.library?.('weapons') || {}).map(normalizeWeapon);
  let best = null;
  for (const d of [...lib, ..._wcache]) {
    const dn = norm(d.name);
    if (dn.length < 4 || !(n.includes(dn) || dn.includes(n))) continue;
    if (!best || dn.length > norm(best.name).length) best = d;
  }
  return best;
}

/**
 * Alcance (m) de uma linha da ficha. line = { name, description, range, flavor }. null = desconhecido ou sem checagem
 * (pessoal/self). Ordem: item.range → texto ("alcance 9 m", "corpo a corpo", "toque") → arma pelo nome (engine/weapons.js).
 */
export function rangeOfLine(app, line) {
  if (!line) return null;
  const r = Number(line.range);
  if (Number.isFinite(r) && r > 0) return r;
  if (typeof line.range === 'string') { const t = reachFromText(line.range) || reachFromText(`alcance ${line.range}`); if (t?.range) return t.range; if (t?.self) return null; }
  const txt = reachFromText([line.description, line.name, line.flavor].filter(Boolean).join(' . '));
  if (txt?.self) return null;
  if (txt?.range) return txt.range;
  const def = weaponByName(app, line.name || line.flavor);
  if (def?.range) return def.kind === 'melee' ? Math.max(def.range, MELEE_REACH) : def.range;
  return null;
}

// ---------------------------------------------------------------- modo de ação livre (2.1c)
export const freeActionOn = app => app.store.state?.settings?.freeAction !== false;
export const combatActive = app => !!app.store.state?.combat?.active;

/**
 * Como a ação livre trata este ataque do token: 'block' (mestre desligou: nenhum dano em ninguém nem no cenário), 'roll' (d20 +
 * ataque contra a CA, depois dano) ou null (nada a fazer: combate ativo segue a economia de ações; mestre isento do bloqueio).
 */
export function freeRule(app, tokenId, opts = {}) {
  if (!app.store.state || combatActive(app)) return null;
  const on = freeActionOn(app);
  if (app.store.isGM) return on && !opts.forceKill && !opts.forceBreak && !opts.noDamage ? 'roll' : null;
  return on ? 'roll' : 'block';
}

let _toastT = 0;
/** Aviso "Modo de Ação Livre desligado pelo mestre" (no máximo 1 a cada 2 s: arma automática não enche a tela). */
export function toastFreeOff(app) {
  const t = performance.now();
  if (t - _toastT < 2000) return;
  _toastT = t;
  app.toast(FREE_OFF_MSG, 'error');
}

/** Bônus de ataque do token (perícia "ataque" da ficha; sem ficha: proficiência do nível + Força/Destreza). */
export function attackMod(app, token, melee) {
  try { const s = app.rules?.skill?.(token.id, 'attack'); if (s && Number.isFinite(s.mod)) return Math.max(-5, Math.min(15, Math.round(s.mod))); } catch { /* sem regras */ }
  const level = token.class?.level || 1;
  try { return profBonus(level) + keyMod(app, token.id, melee ? 'for' : 'des', level); } catch { return 2; }
}

// registro compacto no chat: um cartão por atacante→alvo a cada ~1,4 s (arma automática não inunda o chat)
const _pend = new Map();
function logRoll(app, attacker, target, line) {
  const key = attacker + '→' + target;
  let r = _pend.get(key);
  if (!r) { r = { attacker, target, lines: [] }; _pend.set(key, r); setTimeout(() => flush(key), 1400); }
  r.lines.push(line);
  function flush(k) {
    const x = _pend.get(k); _pend.delete(k);
    if (!x) return;
    app.postChat({ type: 'system', text: `🎲 **${x.attacker}** → **${x.target}**: ${x.lines.join(' · ')}` }).catch(() => { });
  }
}

/**
 * Ação livre ligada: d20 + bônus de ataque contra a CA do alvo. Estruturas (parede, porta, janela) são acerto automático; objeto
 * comum tem CA 10; token usa a CA/Defesa da ficha (10 se não houver). Rola em silêncio (não espera a animação dos dados 3D) e
 * registra uma linha compacta no chat. `mod` soma/subtrai do d20 (distância, mira). → { hit, crit, auto, nat, total, ac }
 */
export async function rollToHit(app, token, hit, { melee = true, mod = 0, name = '', src = null } = {}) {
  const kind = hit?.kind;
  if (!kind || kind === 'ground') return { hit: true, auto: true };
  if (kind === 'wall' || kind === 'door' || kind === 'structure' || kind === 'window') return { hit: true, auto: true };
  const bonus = attackMod(app, token, melee) + Math.round(mod);
  // CA do alvo: a da ficha quando este cliente a enxerga; ficha oculta (jogador vê só o resumo) → o SERVIDOR rola e compara com a CA
  // real (server/mods/hitRoll.js, combat.hitRoll) e devolve só acerto/erro — a CA e a ficha nunca chegam ao jogador.
  let ac = 10, hidden = false;
  if (kind === 'token') {
    const own = defenseOf(app, hit.id);
    if (own !== null) ac = own;
    else if (!app.store.isGM && app.store.entity(hit.id)?.actorId) hidden = true;
  }
  let nat, total, ok;
  if (hidden) {
    try {
      const r = await app.socket.request('combat.hitRoll', { sceneId: app.store.viewSceneId, targetId: hit.id, bonus, ...(src ? { src } : {}) }); // V9 (F3P-6b)
      ({ nat, total, hit: ok } = r);
      if (!Number.isFinite(nat) || !Number.isFinite(total) || typeof ok !== 'boolean') throw new Error('resposta inválida');
    } catch (err) {
      // V9 (F3P-6b): recusa por linha de visão (server/mods/attackSight.js) não é falta de resposta: o golpe não sai
      if (Object.values(LOS_MSG).includes(err?.message)) { app.toast(err.message, 'error'); return { hit: false, blocked: true, nat: 0, total: 0 }; }
      hidden = false; nat = undefined; // servidor sem o módulo / sem resposta: cai na CA 10 (comportamento antigo)
    }
  }
  if (nat === undefined) {
    try { nat = (await app.rollFormula('1d20', { silent: true, actorId: token.actorId || null, tokenId: token.id })).total; }
    catch { nat = 1 + Math.floor(Math.random() * 20); }
    total = nat + bonus;
    ok = nat === 20 || (nat !== 1 && total >= ac);
  }
  const tgt = app.store.entity(hit.id);
  const sign = bonus >= 0 ? '+' : '−';
  logRoll(app, token.name || 'Token', tgt?.name || (kind === 'prop' ? 'objeto' : 'alvo'),
    `d20 (${nat}) ${sign}${Math.abs(bonus)}${name ? ' ' + name : ''} = ${total} vs CA ${hidden ? '🔒' : ac} — ${nat === 20 ? '💥 crítico' : ok ? '🎯 acertou' : nat === 1 ? '💨 falha crítica' : '💨 errou'}`);
  return { hit: ok, crit: nat === 20, nat, total, ac: hidden ? null : ac };
}
