// V6 (item 26) — NPCs easter egg (servidor).
//  - Ajustes do mestre em room.state.settings.easterEggs = { on, solo, group, series: { id: bool } }: o 'room.settings'
//    já exige mestre; aqui os valores são conferidos e limpos (tipos, faixas, séries conhecidas) antes de gravar.
//  - Ficha coerente: token com npc.egg ganha a ficha automática (server/mods/npcsheets.js) rolada várias vezes e
//    escolhida pelos atributos marcantes do personagem (Jane: carisma/sabedoria; House: inteligência…), com a
//    ocupação e a descrição nas notas da ficha.
import { rollSheet, npcTypeFor } from '../../public/js/npc/randomSheet.js';
import { EGG_CHARS, EGG_SERIES } from '../../public/js/npc/eggCatalog.js';

const TAG_RE = {
  for: /^(for|forca|força|str|strength)$/i, des: /^(des|destreza|agi|agilidade|dex|dexterity)$/i, con: /^(con|constituicao|constituição|vig|vigor)$/i,
  int: /^(int|inteligencia|inteligência|intelecto|edu|educacao|educação)$/i, sab: /^(sab|sabedoria|wis|pod|poder|per|percepcao|percepção)$/i,
  car: /^(car|carisma|cha|pre|presenca|presença|apa|aparencia|aparência)$/i,
};
const ATTR_KEYS = ['atributos', 'caracteristicas', 'características', 'attributes', 'atributo', 'stats'];
const numOf = v => (typeof v === 'number' ? v : v && typeof v === 'object' ? +(v.value ?? v.valor ?? v.base ?? v.total ?? NaN) : +v);

/** Nota de 0..1: quanto os atributos marcantes do personagem estão entre os mais altos da ficha. */
function score(data, tags) {
  const k = ATTR_KEYS.find(x => data?.[x] && typeof data[x] === 'object');
  if (!k) return 0;
  const at = data[k], vals = Object.entries(at).map(([n, v]) => [n, numOf(v)]).filter(([, v]) => Number.isFinite(v));
  if (!vals.length) return 0;
  const max = Math.max(...vals.map(v => v[1])) || 1;
  let s = 0;
  tags.forEach((t, i) => { const hit = vals.find(([n]) => TAG_RE[t]?.test(n)); if (hit) s += (hit[1] / max) * (1 - i * 0.25); });
  return s;
}
const NOTE_KEYS = ['notas', 'notes', 'descricao', 'descrição', 'historico', 'histórico', 'biografia', 'background'];

export function register(api) {
  const { handlers } = api;
  // ---------------------------------------------------------------- ajustes (limpeza no servidor)
  const origSettings = handlers['room.settings'];
  if (origSettings) handlers['room.settings'] = (client, room, msg) => {
    const ch = msg?.changes;
    if (ch && typeof ch === 'object') for (const key of Object.keys(ch)) {
      if (!/^easterEggs(\.|$)/.test(key)) continue;
      const v = ch[key];
      const m = key.match(/^easterEggs\.(on|solo|group|series\.(\w+))$/);
      if (key === 'easterEggs') { // objeto inteiro
        const o = v && typeof v === 'object' ? v : {};
        const n = x => (Number.isFinite(+x) ? Math.max(1, Math.min(100000, Math.round(+x))) : 100);
        ch[key] = { on: o.on !== false, solo: n(o.solo), group: n(o.group), series: Object.fromEntries(Object.keys(EGG_SERIES).filter(id => o.series?.[id] === false).map(id => [id, false])) };
      } else if (!m || (m[2] && !EGG_SERIES[m[2]])) delete ch[key];
      else if (m[1] === 'on' || m[2]) ch[key] = !!v;
      else ch[key] = Number.isFinite(+v) ? Math.max(1, Math.min(100000, Math.round(+v))) : 100;
    }
    return origSettings(client, room, msg);
  };

  // ---------------------------------------------------------------- ficha do personagem
  api.autoSheetProviders ||= [];
  api.autoSheetProviders.push((room, raw, sys) => {
    const ch = raw?.kind === 'token' && raw.npc?.egg ? EGG_CHARS[raw.npc.egg] : null;
    if (!ch || !sys) return null;
    const type = npcTypeFor(sys, 'neutral', { human: true });
    let best = null, bs = -1;
    for (let i = 0; i < 16; i++) {
      const d = rollSheet(sys, type, { npc: true, disposition: ch.fighter ? 'hostile' : 'neutral', name: ch.name, role: raw.npc.role });
      const s = score(d, ch.stats || []);
      if (s > bs) { bs = s; best = d; }
    }
    if (!best) return null;
    const text = `${ch.name} — ${ch.job}. ${ch.bio} (${EGG_SERIES[ch.series]?.label || ''})`;
    const nk = NOTE_KEYS.find(k => typeof best[k] === 'string');
    if (nk) best[nk] = best[nk] ? `${text}\n\n${best[nk]}` : text; else best.notas = text;
    if (typeof best.ocupacao === 'string') best.ocupacao = ch.job;
    return { type, name: ch.name, data: best };
  });
}
