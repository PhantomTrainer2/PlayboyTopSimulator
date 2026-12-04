import { CLASSES, abilityByKey } from '../../public/js/classes/catalog.js'; // V8: valida condições de habilidade e alcance
// Pacote J — Classes e magias (servidor).
//  - libera token.class para o dono (classe, nível, recursos, efeitos ativos, áreas, invocações, marcas);
//  - guarda os ajustes de efeitos do MESTRE (room.state.classFx: tamanho, área, cor, nº de alvos/projéteis,
//    partículas, duração, CD por habilidade/classe/geral) e difunde para todos;
//  - "classes.effect": quem controla o lançador aplica/remove um efeito visual-persistente (bênção, escudo…)
//    em OUTRO token da mesma cena (jogadores não podem editar tokens alheios diretamente).
export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, PLAYER_TOKEN_KEYS, applyEntityChanges, scheduleSave, visibilityHooks, sendActorChange, clone, newId } = api;
  if (!PLAYER_TOKEN_KEYS.includes('class')) PLAYER_TOKEN_KEYS.push('class');

  // invisibilidade de classe (sumir nas sombras, camuflagem óptica, bomba de fumaça): o servidor esconde o
  // token de quem não é dono/mestre enquanto o efeito durar. Não usa token.concealed de propósito: o fantasma
  // do esconderijo troca a variante do material (transparent) e trava ~1,4 s compilando shader.
  const classHidden = e => e?.kind === 'token' && e.class?.active && Object.values(e.class.active).some(r => r && r.conceal && (!r.until || r.until > Date.now()));
  visibilityHooks?.push((client, e) => (classHidden(e) && !ownsEntity(client, client.room, e) ? false : undefined));

  const cfgOf = room => {
    const c = (room.state.classFx ||= {});
    c.global ||= {}; c.ab ||= {}; c.cls ||= {};
    return c;
  };
  const num = (v, a, b) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : null; };
  const color = v => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : null);
  // campos que o mestre pode ajustar (por habilidade ou por classe) e limites
  const FIELDS = {
    size: v => num(v, 0.1, 6), area: v => num(v, 0.5, 60), targets: v => num(v, 1, 30), count: v => num(v, 1, 60),
    particles: v => num(v, 0.05, 4), duration: v => num(v, 0.05, 20), effDur: v => num(v, 0, 86400), dc: v => num(v, 0, 40),
    color, color2: color, emoji: v => (typeof v === 'string' && v.length <= 8 ? v : null),
    autoApply: v => !!v, rollAttacks: v => !!v, playerSliders: v => !!v,
  };
  const clean = (path, value) => {
    const parts = String(path).split('.');
    if (!['global', 'ab', 'cls'].includes(parts[0])) return undefined;
    if (parts.some(p => !/^[\w-]{1,48}$/.test(p))) return undefined;
    if (value === null) return null; // remove o ajuste (volta ao padrão)
    const field = parts[parts.length - 1];
    if (parts.length === 2 && parts[0] !== 'global' && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value || {})) { const f = FIELDS[k]; const c = f ? f(v) : null; if (c !== null && c !== undefined) out[k] = c; }
      return out;
    }
    const f = FIELDS[field];
    if (!f) return undefined;
    const c = f(value);
    return c === null ? undefined : c;
  };

  handlers['classes.cfg.get'] = (client, room) => cfgOf(room);

  handlers['classes.cfg.set'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Só o mestre ajusta os efeitos de classe');
    const cfg = cfgOf(room);
    const changes = msg.changes || {};
    let n = 0;
    for (const [path, value] of Object.entries(changes)) {
      const v = clean(path, value);
      if (v === undefined) continue;
      const parts = path.split('.');
      let o = cfg;
      for (let i = 0; i < parts.length - 1; i++) o = (o[parts[i]] ||= {});
      if (v === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = v;
      n++;
    }
    if (msg.reset === true) { cfg.global = {}; cfg.ab = {}; cfg.cls = {}; n++; }
    if (n) { scheduleSave(room); broadcast(room, { t: 'classes.cfg', cfg }); }
    return cfg;
  };

  // V8 (2.1a): alcance da habilidade (espelho do cast() do cliente), com 1,5 m de folga. `abKey` = classId--id enviado pelo cliente; sem ele
  // (ou desconhecido) valem só os tetos antigos (80/60 m). Alvo único: range (padrão 1,5 m); ponto: range (9 m) + área; áreas em volta do
  // lançador/cone/linha: a área. O mestre não é limitado.
  const FAR = 'Longe demais para realizar esta ação';
  function checkReach(client, room, abKey, caster, target) {
    if (isGM(client) || !abKey) return;
    const ab = abilityByKey(abKey);
    if (!ab) return;
    const area = Number(cfgOf(room).ab?.[String(abKey)]?.area ?? ab.area ?? 3);
    const tgt = ab.tgt || 'one';
    let reach = null;
    if (tgt === 'one' || tgt === 'ally' || tgt === 'multi') reach = ab.range || 1.5;
    else if (tgt === 'point' || tgt === 'tp') reach = (ab.range || 9) + area;
    else if (tgt === 'self-area' || tgt === 'cone' || tgt === 'line') reach = area;
    else if (tgt === 'self') reach = 0;
    if (reach === null) return;
    const d = Math.hypot(caster.position[0] - target.position[0], caster.position[2] - target.position[2]);
    if (d > reach + 1.5) throw new Error(FAR);
  }

  const LOOK = /^[\w-]{1,24}$/;
  const cleanEffect = v => {
    if (v === null) return null;
    if (!v || typeof v !== 'object' || !LOOK.test(String(v.look || ''))) throw new Error('Efeito inválido');
    const out = { look: String(v.look) };
    if (v.conceal) out.conceal = true;
    for (const k of ['label', 'icon', 'emoji', 'by']) if (typeof v[k] === 'string') out[k] = v[k].slice(0, 60);
    for (const k of ['since', 'until', 'round0', 'rounds', 'size', 'area', 'count', 'particles']) { const n = Number(v[k]); if (Number.isFinite(n)) out[k] = n; }
    for (const k of ['color', 'color2']) if (color(v[k])) out[k] = v[k];
    return out;
  };

  handlers['classes.effect'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const caster = sc.entities[msg.casterId], target = sc.entities[msg.targetId];
    if (!caster || !target || target.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, caster)) throw new Error('Você não controla quem lançou');
    const key = String(msg.key || '');
    if (!LOOK.test(key)) throw new Error('Chave inválida');
    if (!isGM(client)) {
      const d = Math.hypot((caster.position[0] - target.position[0]), (caster.position[2] - target.position[2]));
      if (d > 80) throw new Error('Alvo longe demais');
    }
    if (msg.value !== null) checkReach(client, room, msg.ab, caster, target); // remover um efeito (endEffect) nunca é recusado por distância
    const value = cleanEffect(msg.value);
    const changes = target.class && typeof target.class === 'object'
      ? { [`class.active.${key}`]: value }
      : (value ? { class: { active: { [key]: value } } } : null);
    if (!changes) return { ok: true };
    applyEntityChanges(client, room, msg.sceneId, target, changes);
    return { ok: true };
  };

  // V8 (1.1c): habilidades de classe/magias que aplicam CONDIÇÃO num alvo (inclusive em si). Jogadores não gravam condições à mão (handlers.js
  // playerEffectsOk); esta rota é a "regra": quem controla o lançador (com classe ativa), mesma cena, ≤ 60 m, id/rótulo/ícone limpos, rodadas
  // numéricas limitadas, sem condições de morte (essas só pelo golpe que zera o PV). Só ACRESCENTA (ou atualiza as rodadas de um efeito igual).
  const DEATH = new Set(['morto', 'dead', 'morte', 'inconsciente', 'morrendo', 'caido', 'caído', 'prone', 'unconscious', 'dying']);
  const hits = new Map(); // cid → [timestamps]
  const CATALOG_TEMP_MAX = new Map(); // condição de queda/sono do catálogo → maior nº de rodadas de uma habilidade
  for (const cl of CLASSES) for (const a of cl.abilities || []) {
    const cid = String(a.cond?.id || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (DEATH.has(cid) && Number(a.cond.rounds) > 0) CATALOG_TEMP_MAX.set(cid, Math.max(CATALOG_TEMP_MAX.get(cid) || 0, Number(a.cond.rounds)));
  }
  for (const k of ['morto', 'dead', 'morte', 'morrendo', 'dying']) CATALOG_TEMP_MAX.delete(k);
  handlers['classes.cond'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const caster = sc.entities[msg.casterId], target = sc.entities[msg.targetId];
    if (!caster || caster.kind !== 'token' || !target || target.kind !== 'token') throw new Error('Token não encontrado');
    const gm = isGM(client);
    if (!gm) {
      if (!ownsEntity(client, room, caster)) throw new Error('Você não controla quem lançou');
      if (!caster.class || typeof caster.class !== 'object') throw new Error('Só quem tem classe usa habilidades com condição');
      if (Math.hypot(caster.position[0] - target.position[0], caster.position[2] - target.position[2]) > 60) throw new Error('Alvo longe demais');
      checkReach(client, room, msg.ab, caster, target); // V8 (2.1a)
      const now = Date.now();
      const list = (hits.get(client.cid) || []).filter(t => now - t < 10000);
      if (list.length >= 20) throw new Error('Calma — condições demais de uma vez');
      list.push(now); hits.set(client.cid, list);
    }
    const c = msg.cond || {};
    const id = String(c.id || '');
    if (!/^[\w-]{1,40}$/.test(id)) throw new Error('Condição inválida');
    const rounds = c.rounds == null || c.rounds === '' ? null : Math.max(1, Math.min(100, Math.round(Number(c.rounds))));
    if (rounds !== null && !Number.isFinite(rounds)) throw new Error('Rodadas inválidas');
    // V8: caído/inconsciente TEMPORÁRIOS existem no catálogo (investida, sedativo, sono…): passam se alguma habilidade do
    // catálogo aplica essa condição e as rodadas não excedem as dela. Morto/morrendo nunca vêm de habilidade.
    const nid = id.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (!gm && DEATH.has(nid)) {
      const max = CATALOG_TEMP_MAX.get(nid);
      if (!max || rounds === null || rounds > max) throw new Error('Esta condição não vem de habilidade');
    }
    const entry = { conditionId: id, label: String(c.label || id).slice(0, 40), icon: String(c.icon || '❗').slice(0, 8), rounds };
    const actor = target.actorId ? room.state.actors[target.actorId] : null;
    const cur = (actor ? actor.effects : target.effects) || [];
    const list = clone(cur);
    const ex = list.find(f => f.conditionId === id);
    if (ex) ex.rounds = rounds;
    else list.push({ id: newId('fx'), ...entry });
    if (actor) {
      const before = clone(actor);
      actor.effects = list;
      scheduleSave(room);
      sendActorChange(room, before, actor, { effects: list });
    } else applyEntityChanges(client, room, msg.sceneId, target, { effects: list });
    return { ok: true };
  };
}
