// Pacote J — regras das classes sobre QUALQUER sistema de ficha (D&D 5e, Tormenta20, Ordem Paranormal,
// CoC 7e, Genérico): modificador do atributo-chave, proficiência, CD, bônus de ataque, Defesa do alvo,
// testes de resistência (pela resistência equivalente do sistema) e condições (pelo nome equivalente).
// Usa app.rules (pacote K) quando existe; sem ficha, cai em valores razoáveis pelo nível.
import { getPath } from '../core/util.js';
import { pickSystemSave } from '../scripting/sandbox.js';

const ATTR = {
  dnd5e: { base: 'atributos', keys: { for: 'for', des: 'des', con: 'con', int: 'int', sab: 'sab', car: 'car' }, mod: v => Math.floor((v - 10) / 2) },
  tormenta20: { base: 'atributos', keys: { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR' }, mod: v => v },
  generic: { base: 'atributos', keys: { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR' }, mod: v => v },
  'ordem-paranormal': { base: 'atributos', keys: { for: 'FOR', des: 'AGI', con: 'VIG', int: 'INT', sab: 'PRE', car: 'PRE' }, mod: v => v },
  coc7: { base: 'caracteristicas', keys: { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'POD', car: 'APA' }, mod: v => Math.floor((v - 50) / 10) },
};
const K_SKILL = { for: 'strength', des: 'dexterity', con: 'constitution' };

export function actorOfToken(app, tokenId) {
  const st = app.store;
  const tok = st.entity(tokenId);
  const a = tok?.actorId ? st.actor(tok.actorId) : null;
  return { tok, actor: a && !a.stub ? a : null };
}
const dataOf = (app, actor) => { try { return app.scenes.getActorData(actor) || actor.data || {}; } catch { return actor?.data || {}; } };

/** Modificador do atributo-chave (for/des/con/int/sab/car) do token. */
export function keyMod(app, tokenId, key, level = 1) {
  if (K_SKILL[key]) { const s = app.rules?.skill?.(tokenId, K_SKILL[key]); if (s && Number.isFinite(s.mod)) return Math.round(s.mod); }
  const { actor } = actorOfToken(app, tokenId);
  if (actor) {
    const sys = app.store.system(actor.systemId);
    const map = ATTR[sys?.id] || ATTR[actor.systemId];
    const d = dataOf(app, actor);
    if (map) {
      const v = Number(getPath(d, `${map.base}.${map.keys[key]}`));
      if (Number.isFinite(v)) return map.mod(v);
    }
    for (const k of [key, key.toUpperCase()]) {
      const v = Number(getPath(d, `atributos.${k}`));
      if (Number.isFinite(v)) return v > 30 ? Math.floor((v - 50) / 10) : v > 5 ? Math.floor((v - 10) / 2) : v;
    }
  }
  return 2 + Math.floor((level - 1) / 6); // sem ficha: cresce com o nível
}
export const profBonus = level => Math.ceil(Math.max(1, level) / 4) + 1;

export function classDC(app, tokenId, def, level) { return 8 + profBonus(level) + keyMod(app, tokenId, def.key || 'int', level); }

/** Bônus de ataque: armas usam a perícia "ataque" do pacote K quando houver. */
export function attackBonus(app, tokenId, def, level, kind) {
  if (kind === 'arma') { const s = app.rules?.skill?.(tokenId, 'attack'); if (s && Number.isFinite(s.mod)) return Math.round(s.mod); }
  return profBonus(level) + keyMod(app, tokenId, def.key || 'int', level);
}

// bônus de Defesa dos efeitos de classe ativos no alvo
const DEF_BONUS = { shield: 5, hexshield: 3, kekkai: 2, ward: 2, stance: 2, ki: 2, evasion: 2 };
/** Defesa/CA do alvo (null se não houver). */
export function defenseOf(app, tokenId) {
  const { tok, actor } = actorOfToken(app, tokenId);
  let v = null;
  if (actor) {
    const d = dataOf(app, actor);
    for (const p of ['ca', 'defesa', 'def', 'ac', 'armadura.valor', 'defesa.valor']) {
      const n = Number(getPath(d, p));
      if (Number.isFinite(n) && n > 0) { v = n; break; }
    }
  } else if (Number.isFinite(Number(tok?.stats?.ac))) v = Number(tok.stats.ac);
  if (v === null) return null;
  for (const [k, rec] of Object.entries(tok?.class?.active || {})) if (rec && DEF_BONUS[rec.look ?? k]) v += DEF_BONUS[rec.look ?? k];
  return v;
}

/** Teste de resistência do alvo pela resistência equivalente do sistema dele. → { ok, total, label } */
export async function rollSave(app, tokenId, kind, dc) {
  const { actor } = actorOfToken(app, tokenId);
  const sys = actor ? app.store.system(actor.systemId) : null;
  const save = sys ? pickSystemSave(sys, kind) : null;
  const formula = save?.formula || '1d20';
  let r;
  try { r = await app.rollFormula(formula, { actorId: actor?.id || null, silent: true }); }
  catch { r = await app.rollFormula('1d20', { silent: true }); }
  let ok;
  if (save?.target) {
    const tv = Number(getPath(dataOf(app, actor), String(save.target).replace(/^@/, '')));
    ok = Number.isFinite(tv) ? r.total <= tv : r.total >= dc;
  } else ok = r.total >= dc;
  return { ok, total: r.total, label: save?.label || 'Resistência', target: !!save?.target };
}

// condições equivalentes entre sistemas
const COND = {
  amedrontado: ['amedrontado', 'assustado', 'abalado', 'apavorado', 'medo', 'frightened'],
  caido: ['caido', 'caído', 'prone', 'derrubado', 'deitado'],
  atordoado: ['atordoado', 'stunned', 'pasmo', 'paralisado'],
  cego: ['cego', 'blinded', 'ofuscado'],
  inconsciente: ['inconsciente', 'unconscious', 'desacordado', 'dormindo', 'desmaiado'],
  agarrado: ['agarrado', 'enredado', 'restrito', 'grappled', 'restrained', 'imovel', 'imóvel'],
  fascinado: ['fascinado', 'enfeiticado', 'enfeitiçado', 'charmed'],
  enfeiticado: ['enfeiticado', 'enfeitiçado', 'charmed', 'fascinado'],
  lento: ['lento', 'lentidao', 'lentidão', 'slowed'],
  queimando: ['queimando', 'em chamas', 'burning', 'chamas'],
};
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Aplica uma condição usando o id equivalente do sistema do alvo (ou um efeito com rótulo próprio). */
export async function applyCond(app, tokenId, cond, casterId = null, abKey = null) {
  if (!cond?.id) return;
  const st = app.store;
  const { tok, actor } = actorOfToken(app, tokenId);
  const sys = actor ? st.system(actor.systemId) : st.system(st.state?.settings?.defaultSystem);
  const names = (COND[cond.id] || [cond.id]).map(norm);
  const found = (sys?.conditions || []).find(c => names.includes(norm(c.id)) || names.includes(norm(c.label)));
  // V8 (1.1c): jogador não grava condições à mão — a habilidade pede ao servidor (classes.cond: lançador dele, mesma cena, ≤ 60 m, sem morte)
  if (!st.isGM) {
    const caster = (casterId && st.entity(casterId)) || st.myTokens().find(t => t.class) || null;
    if (!caster || !tok) return;
    const entry = found ? { id: found.id, label: found.label, icon: found.icon } : { id: cond.id, label: cond.label, icon: cond.icon };
    await app.socket.request('classes.cond', { sceneId: st.viewSceneId, casterId: caster.id, targetId: tokenId, cond: { ...entry, rounds: cond.rounds ?? null }, ab: abKey || undefined }); // V8 (2.1a): `ab` = habilidade de origem (o servidor confere o alcance)
    const p = tok.position;
    if (p) app.playFx({ type: 'float', position: [p[0], p[1] + (tok.size?.[1] ?? 1.6) + 0.6, p[2]], text: `${entry.icon || '❗'} ${entry.label || entry.id}`, color: '#ffd23f' });
    return;
  }
  if (found) return app.applyCondition(tokenId, found.id, cond.rounds ?? null);
  // sem equivalente: efeito com rótulo/ícone da habilidade (mesmo formato do núcleo)
  const list = JSON.parse(JSON.stringify((actor ? actor.effects : tok?.effects) || []));
  const ex = list.find(f => f.conditionId === cond.id);
  if (ex) ex.rounds = cond.rounds ?? null;
  else list.push({ id: 'fx' + Math.random().toString(36).slice(2, 9), conditionId: cond.id, label: cond.label || cond.id, icon: cond.icon || '❗', rounds: cond.rounds ?? null });
  if (actor) await st.updateActor(actor.id, { effects: list });
  else if (tok && st.isGM) await st.updateEntity(tokenId, { effects: list });
  const p = tok?.position;
  if (p) app.playFx({ type: 'float', position: [p[0], p[1] + (tok.size?.[1] ?? 1.6) + 0.6, p[2]], text: `${cond.icon || '❗'} ${cond.label || cond.id}`, color: '#ffd23f' });
}

/** Soma só dos dados de uma rolagem (crítico = rolar de novo e somar os dados extras). */
export const diceTotal = r => (r?.terms || []).filter(t => t.sides).reduce((sum, t) => sum + (Number(t.subtotal) || 0), 0);
