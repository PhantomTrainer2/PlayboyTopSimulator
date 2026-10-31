// Pacote J — Classes e magias (servidor).
//  - libera token.class para o dono (classe, nível, recursos, efeitos ativos, áreas, invocações, marcas);
//  - guarda os ajustes de efeitos do MESTRE (room.state.classFx: tamanho, área, cor, nº de alvos/projéteis,
//    partículas, duração, CD por habilidade/classe/geral) e difunde para todos;
//  - "classes.effect": quem controla o lançador aplica/remove um efeito visual-persistente (bênção, escudo…)
//    em OUTRO token da mesma cena (jogadores não podem editar tokens alheios diretamente).
export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, PLAYER_TOKEN_KEYS, applyEntityChanges, scheduleSave, visibilityHooks } = api;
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
    const value = cleanEffect(msg.value);
    const changes = target.class && typeof target.class === 'object'
      ? { [`class.active.${key}`]: value }
      : (value ? { class: { active: { [key]: value } } } : null);
    if (!changes) return { ok: true };
    applyEntityChanges(client, room, msg.sceneId, target, changes);
    return { ok: true };
  };
}
