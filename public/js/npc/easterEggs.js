// V6 (item 26) — ponto CENTRAL dos NPCs easter egg. Todo NPC humano aleatório gerado (mapas do gerador, casa/
// estabelecimento avulso, mapa desenhado) passa por aqui ANTES de ser criado e vestido:
//   - cada NPC (adulto, sem loja/função fixa) tem 1 chance em `solo` (padrão 100) de virar um personagem;
//   - cada GRUPO (família da casa, gente conversando na praça/mesa/calçada) tem 1 chance em `group` (padrão 100) de
//     virar o elenco inteiro de uma série — o grupo passa a ter o tamanho do elenco (ganha gente ao lado do grupo ou
//     perde os que sobram) e todos conversam juntos;
//   - no máximo 1 de cada personagem por mapa (conta o que já existe na cena e o que já saiu neste sorteio);
//   - época: séries modernas em mapas modernos/cyberpunk; Assassin's Creed em medievais/feudais (npc/eggCatalog.js).
// Acampamentos de monstros e monstros não passam por aqui. Ajustes do mestre: ⚙️ Ajustes → "🎭 NPCs especiais".
import { EGG_CHARS, EGG_SERIES, eggCfg, eraOfToken, seriesFor } from './eggCatalog.js';
import { createEntity } from '../shared/entities.js';
import { itemBox, PACK_FOOTPRINTS as PACK, overlap } from '../engine/generators.js';

/** Papéis que NÃO viram personagem (têm loja/função, são hostis ou não são gente comum). */
const FIXED = /vendor|cashier|butcher|pharmacist|jeweler|gunsmith|barber|waiter|barista|icecream|bartender|librarian|cultist|executioner|gravedigger|monster|animal|prisoner|guard|soldier|knight|king|queen|prince|priest|smith|stablehand|innkeeper|merchant|mount/;
const FAMILY = /^(resident|child)$/;
const r3 = n => Math.round(n * 1000) / 1000;

/** RNG (semente opcional, para testes reproduzíveis). */
function rng(seed) {
  if (seed == null) return Math.random;
  let a = 0; for (const ch of String(seed)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 1) | 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** O token pode virar personagem? (NPC humano gerado, sem loja nem papel fixo) */
export function eggEligible(e, { child = true } = {}) {
  if (e?.kind !== 'token' || !e.npc || e.npc.egg || e.monster || e.shop || e.hidden) return false;
  if (e.disposition === 'hostile' || e.media?.url) return false;
  if (FIXED.test(String(e.npc.role || ''))) return false;
  if (!child && e.npc.age === 'child') return false;
  return true;
}

/** Receita do boneco do personagem (cacheada). C = { normalize } de characters/catalog.js. */
const _rec = new Map();
export function eggRecipe(id, C) {
  if (_rec.has(id)) return _rec.get(id);
  const ch = EGG_CHARS[id];
  if (!ch) return null;
  const L = ch.look || {};
  const base = C.DEFAULT_RECIPE ? JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)) : {};
  const preset = C.BASE_PRESETS?.[ch.base] || {};
  // V8 G5: rosto por preset de FACE_PRESETS (fv 2) — traços do preset; L.face sobrepõe (cor, expressão, maquiagem).
  // Receitas antigas (fv 1, já salvas nas mesas) não passam por aqui: ficam como estão.
  // V8 fv 3 (w3): ovos novos usam FACE_PRESETS_V3 (fv 3, anime) com eyeTilt e browAngle do preset.
  // Gate do dono: fv 3 só quando o mestre ligou "Rostos novos (anime) em NPCs gerados"; desligado = fv 2 como antes.
  const v3 = (() => { try { return !!C.npcFaceV3On?.(); } catch { return false; } })();
  const FP = ((v3 ? C.FACE_PRESETS_V3 : C.FACE_PRESETS) || []).find(p => p.id === L.face?.preset);
  const fromPreset = FP ? { fv: v3 ? 3 : 2, preset: FP.id, shape: FP.shape, eyes: FP.eyes, brows: FP.brows, nose: FP.nose, mouth: FP.mouth, jaw: FP.jaw, chin: FP.chin, cheekbones: FP.cheekbones, hw: FP.hw, fh: FP.fh, eyeSize: FP.eyeSize, eyeSpacing: FP.eyeSpacing, ...(v3 ? { eyeTilt: FP.eyeTilt, browAngle: FP.browAngle } : {}), browThick: FP.browThick, noseSize: FP.noseSize, noseWidth: FP.noseWidth, mouthWidth: FP.mouthWidth, lips: FP.lips, freckles: FP.freckles ?? 0 } : {};
  const r = {
    ...base, v: 2, name: ch.name, seed: 1000 + Object.keys(EGG_CHARS).indexOf(id) * 37, base: ch.base,
    body: { ...(base.body || {}), ...(preset.body || {}), ...(L.body || {}) },
    face: { ...(base.face || {}), ...(preset.face || {}), ...fromPreset, ...(L.face || {}) },
    hair: { ...(base.hair || {}), facial: 'none', highlight: '', ...(L.hair || {}) },
    clothes: { ...(base.clothes || {}), ...(L.clothes || {}) },
    acc: { ...(base.acc || {}), neck: { id: 'none' }, ...(L.acc || {}) },
    marks: [...new Set([...(FP?.marks || []), ...(L.marks || [])])], weapons: L.weapons || [],
  };
  const out = C.normalize ? C.normalize(r) : r;
  _rec.set(id, out);
  return out;
}

/** Caixas que bloqueiam (móveis/objetos com pegada, tokens) e paredes do andar, para pôr gente nova ao lado do grupo. */
function blockers(ents, L) {
  const boxes = [], walls = [];
  for (const e of ents) {
    if ((e.level ?? 0) !== L) continue;
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') { if (e.a && e.b) walls.push([e.a, e.b]); continue; }
    if (e.kind === 'token' && e.position) { boxes.push({ x0: e.position[0] - 0.4, x1: e.position[0] + 0.4, z0: e.position[2] - 0.4, z1: e.position[2] + 0.4 }); continue; }
    if (e.kind !== 'prop' || !e.position) continue;
    const id = String(e.primitive || '');
    if (id === 'floor' || id === 'roof' || id === 'tree') continue;
    const key = id.startsWith('pack:') ? id.slice(5) : id;
    if (!PACK[key]) continue;
    if (PACK[key][4] === 'none' && !/table|counter|bar|desk|stand|shelf/.test(key)) continue;
    boxes.push(itemBox(key, e.position[0], e.position[2], e.rotation?.[1] || 0, 0.15));
  }
  return { boxes, walls };
}
const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
};
/** Lugar livre perto de (cx, cz): anéis de 0,9–1,6 m; não cruza parede entre o centro e o ponto. */
function freeNear(cx, cz, B, R) {
  for (const rad of [0.95, 1.2, 1.5, 1.8]) {
    const a0 = R() * Math.PI * 2;
    for (let k = 0; k < 10; k++) {
      const a = a0 + k * (Math.PI * 2 / 10), x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      const b = { x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 };
      if (B.boxes.some(q => overlap(b, q))) continue;
      if (B.walls.some(([wa, wb]) => segDist(x, z, wa, wb) < 0.45)) continue;
      // não atravessa parede (o grupo fica no mesmo cômodo)
      let cut = false;
      for (const [wa, wb] of B.walls) { if (segsCross(cx, cz, x, z, wa, wb)) { cut = true; break; } }
      if (cut) continue;
      B.boxes.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 });
      return [x, z];
    }
  }
  return null;
}
function segsCross(ax, az, bx, bz, p, q) {
  const d = (x1, z1, x2, z2, x3, z3) => (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1);
  const d1 = d(p[0], p[1], q[0], q[1], ax, az), d2 = d(p[0], p[1], q[0], q[1], bx, bz), d3 = d(ax, az, bx, bz, p[0], p[1]), d4 = d(ax, az, bx, bz, q[0], q[1]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Veste o token como o personagem (mantém posição, pose, assento, grupo, papel e conversa). */
function dressAs(e, id, C) {
  const ch = EGG_CHARS[id], rec = eggRecipe(id, C);
  e.name = ch.name;
  const npc = { ...e.npc, egg: id, series: ch.series, base: ch.base };
  if (npc.role === 'child' || npc.role === 'student') npc.role = 'resident';
  delete npc.age;
  e.npc = npc;
  if (rec) {
    e.media = { type: 'doll', recipe: rec };
    if (C.dollTokenSize) e.size = C.dollTokenSize(rec);
    e.collider = { ...(e.collider || {}), radius: 0.25, height: +(rec.body?.height || 1.75).toFixed(2) };
  }
  return e;
}

/** Conversa (formato do pacote K, igual ao Folk de build/city.js). */
function talk(list, R) {
  if (list.length < 2) { for (const t of list) delete t.social; return; }
  const g = 'cv' + Math.floor(R() * 1e9).toString(36) + Date.now().toString(36).slice(-4);
  const cx = list.reduce((a, t) => a + t.position[0], 0) / list.length, cz = list.reduce((a, t) => a + t.position[2], 0) / list.length;
  list.forEach((t, n) => {
    t.social = { k: 'talk', g, m: 'pleasant', n, N: list.length, t: 0, p: t.position.slice(), c: [r3(cx), r3(cz)] };
    if (!t.pose || t.pose === 'stand') { const dx = cx - t.position[0], dz = cz - t.position[2]; if (Math.hypot(dx, dz) > 0.05) t.facing = r3(Math.atan2(dz, dx)); }
  });
}

/** Grupos de NPCs: famílias (mesma casa) e conversas (social.g). Devolve [{ kind, list }]. */
export function findGroups(ents) {
  const out = [], inFam = new Set();
  const fam = new Map();
  for (const e of ents) if (e.kind === 'token' && e.npc && e.groupId && FAMILY.test(e.npc.role || '') && eggEligible(e)) { const l = fam.get(e.groupId) || []; l.push(e); fam.set(e.groupId, l); }
  for (const l of fam.values()) if (l.length >= 2) { out.push({ kind: 'family', list: l }); for (const e of l) inFam.add(e); }
  const conv = new Map();
  for (const e of ents) if (e.kind === 'token' && e.social?.k === 'talk' && e.social.g && !inFam.has(e)) { const l = conv.get(e.social.g) || []; l.push(e); conv.set(e.social.g, l); }
  for (const l of conv.values()) { const ok = l.filter(e => eggEligible(e)); if (ok.length >= 2) out.push({ kind: 'talk', list: ok }); }
  return out;
}

/**
 * Sorteio dos easter eggs numa lista de entidades ANTES de criar (muta a lista: veste, acrescenta ou tira tokens).
 * opts: { settings (room.state.settings), existing (entidades já na cena), seed, C: { normalize, DEFAULT_RECIPE,
 *   BASE_PRESETS, dollTokenSize } }. Devolve { solo, groups, chars: [ids], npcs (elegíveis) }.
 */
export function applyEasterEggs(ents, opts = {}) {
  const cfg = eggCfg(opts.settings);
  const stats = { solo: 0, groups: 0, chars: [], series: [], npcs: 0 };
  if (!cfg.on || !Array.isArray(ents)) return stats;
  const R = rng(opts.seed);
  const C = opts.C || {};
  const used = new Set();
  for (const e of opts.existing || []) if (e?.kind === 'token' && e.npc?.egg) used.add(e.npc.egg);
  for (const e of ents) if (e?.kind === 'token' && e.npc?.egg) used.add(e.npc.egg);
  const free = id => !used.has(id);
  const take = (e, id) => { used.add(id); dressAs(e, id, C); stats.chars.push(id); };
  const all = ents.filter(e => eggEligible(e));
  stats.npcs = all.length;
  const converted = new Set(), dropped = new Set();

  // ---- grupos: 1 em `group` vira o elenco inteiro de uma série
  for (const G of findGroups(ents)) {
    if (R() * cfg.group >= 1) continue;
    const era = eraOfToken(G.list[0]);
    const cands = seriesFor(era, cfg).map(sid => ({ sid, cast: EGG_SERIES[sid].cast.filter(free) })).filter(s => s.cast.length >= 2);
    if (!cands.length) continue;
    // preferência: série inteira ainda livre
    const full = cands.filter(s => s.cast.length === EGG_SERIES[s.sid].cast.length);
    const pick = (full.length ? full : cands)[Math.floor(R() * (full.length ? full : cands).length)];
    const cast = pick.cast;
    // âncora: quem está em pé (ou o primeiro); adultos e sentados primeiro ficam com os papéis
    const members = G.list.slice().sort((a, b) => (a.npc.age === 'child') - (b.npc.age === 'child'));
    const anchor = members.find(t => !t.pose || t.pose === 'stand') || members[0];
    const L = anchor.level ?? 0, y = anchor.position[1];
    const keep = members.slice(0, cast.length), extra = members.slice(cast.length);
    for (const t of extra) dropped.add(t);
    const B = blockers(ents.filter(e => !dropped.has(e)), L);
    const list = [];
    keep.forEach((t, i) => { take(t, cast[i]); converted.add(t); list.push(t); });
    // família espalhada pela casa: quem está em pé longe da âncora vem para perto (mesmo cômodo)
    if (G.kind === 'family') for (const t of list) {
      if (t === anchor || (t.pose && t.pose !== 'stand') || (t.level ?? 0) !== L) continue;
      if (Math.hypot(t.position[0] - anchor.position[0], t.position[2] - anchor.position[2]) < 4) continue;
      const p = freeNear(anchor.position[0], anchor.position[2], B, R);
      if (p) { t.position = [r3(p[0]), y, r3(p[1])]; delete t.furniture; }
    }
    // faltou gente: o resto do elenco chega ao lado do grupo
    for (let i = keep.length; i < cast.length; i++) {
      const c = G.kind === 'talk' && anchor.social?.c ? anchor.social.c : [anchor.position[0], anchor.position[2]];
      const p = freeNear(c[0], c[1], B, R) || freeNear(anchor.position[0], anchor.position[2], B, R);
      if (!p) break;
      const t = createEntity('token', {
        name: EGG_CHARS[cast[i]].name, position: [r3(p[0]), y, r3(p[1])], facing: 0, disposition: 'neutral', level: L,
        ...(anchor.groupId ? { groupId: anchor.groupId } : {}),
        npc: { role: FAMILY.test(anchor.npc.role || '') ? 'resident' : (anchor.npc.role === 'child' ? 'citizen' : anchor.npc.role || 'citizen'), seed: Math.floor(R() * 1e9), ...(anchor.npc.era ? { era: anchor.npc.era } : {}) },
        showName: !!anchor.showName, vision: { enabled: false, range: 10, mode: 'normal' },
      });
      ents.push(t);
      take(t, cast[i]); converted.add(t); list.push(t);
    }
    // todos conversando (quem está sentado longe só fica sentado)
    const near = list.filter(t => (t.level ?? 0) === L && Math.hypot(t.position[0] - anchor.position[0], t.position[2] - anchor.position[2]) < 4.5);
    for (const t of list) if (!near.includes(t)) delete t.social;
    talk(near, R);
    stats.groups++; stats.series.push(pick.sid);
  }
  if (dropped.size) for (let i = ents.length - 1; i >= 0; i--) if (dropped.has(ents[i])) ents.splice(i, 1);

  // ---- isolados: 1 em `solo` por NPC adulto (inclusive quem está num grupo que não virou série)
  for (const e of all) {
    if (converted.has(e) || dropped.has(e) || !eggEligible(e, { child: false })) continue;
    if (R() * cfg.solo >= 1) continue;
    const era = eraOfToken(e);
    const role = String(e.npc.role || '');
    const pool = [];
    for (const sid of seriesFor(era, cfg)) for (const id of EGG_SERIES[sid].cast) if (free(id)) {
      // afinidade: no hospital, a equipe do House aparece mais
      const w = sid === 'house' && /doctor|nurse|patient|visitor/.test(role) ? 8 : 1;
      for (let k = 0; k < w; k++) pool.push(id);
    }
    if (!pool.length) continue;
    take(e, pool[Math.floor(R() * pool.length)]);
    stats.solo++;
  }
  return stats;
}

/**
 * Atalho do cliente: lê os ajustes da mesa e a cena atual (se for criar nela), carrega o boneco e aplica.
 * sceneId: cena de destino (null = cena nova, sem nada). Devolve as estatísticas (e avisa o mestre).
 */
export async function eggsForGenerated(app, ents, { sceneId = null, quiet = false } = {}) {
  try {
    const st = app.store;
    const cfg = eggCfg(st.state?.settings);
    if (!cfg.on) return null;
    const C = await import('../characters/catalog.js');
    let dollTokenSize = null;
    try { ({ dollTokenSize } = await import('../characters/dollMedia.js')); } catch { /* sem boneco: só nome e marca */ }
    const existing = sceneId ? Object.values(st.state?.scenes?.[sceneId]?.entities || {}) : [];
    const stats = applyEasterEggs(ents, { settings: st.state?.settings, existing, C: { normalize: C.normalize, DEFAULT_RECIPE: C.DEFAULT_RECIPE, BASE_PRESETS: C.BASE_PRESETS, FACE_PRESETS: C.FACE_PRESETS, dollTokenSize } });
    if (stats.chars.length && !quiet && st.isGM) app.toast?.(`🎭 Personagem especial no mapa: ${stats.chars.map(id => EGG_CHARS[id].name).join(', ')}`, 'info', 7000);
    return stats;
  } catch (err) { console.warn('[easter eggs]', err); return null; }
}
