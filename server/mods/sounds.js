// V5 (pedidos 2 e 42) — sons editáveis pelo mestre (servidor).
// room.state.sounds = { [id do registro]: { url?, name?, volume?, rate?, mute?, synth?, mode? } }: só o que o
// mestre mudou (sem entrada = som original). Vai no estado inicial (filteredState) e é difundido a todos com
// { t: 'sounds', sounds } a cada mudança. Só o mestre grava; tudo é validado aqui.
const ID = /^[a-z0-9][\w.-]{0,79}$/i;
const MAX_ENTRIES = 1500;

function cleanRec(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Ajuste de som inválido');
  const out = {};
  if (v.url != null && v.url !== '') {
    const url = String(v.url);
    // só arquivos da própria mesa (upload/Biblioteca) — nada de links externos
    if (!/^\/assets\/[\w.\-%]+$/.test(url) || url.length > 300) throw new Error('Arquivo de áudio inválido (use um arquivo da mesa)');
    out.url = url;
    if (v.name != null) out.name = String(v.name).slice(0, 120);
  }
  if (v.volume != null) { const n = Number(v.volume); if (Number.isFinite(n)) out.volume = Math.min(3, Math.max(0, Math.round(n * 100) / 100)); }
  if (v.rate != null) { const n = Number(v.rate); if (Number.isFinite(n) && n > 0) out.rate = Math.min(4, Math.max(0.25, Math.round(n * 100) / 100)); }
  if (v.mute) out.mute = true;
  if (v.synth != null && v.synth !== '') {
    const s = String(v.synth);
    if (!/^[\w-]{1,40}$/.test(s)) throw new Error('Som do jogo inválido');
    out.synth = s;
  }
  if (v.mode != null && v.mode !== '') {
    if (!['once', 'each'].includes(v.mode)) throw new Error('Modo inválido');
    out.mode = v.mode;
  }
  // igual ao original: apaga a entrada
  if (!out.url && !out.mute && !out.synth && (out.volume ?? 1) === 1 && (out.rate ?? 1) === 1) return null;
  return out;
}

export function register(api) {
  const { handlers, broadcast, isGM, scheduleSave } = api;
  const soundsOf = room => {
    const s = room.state.sounds;
    if (s && typeof s === 'object' && !Array.isArray(s)) return s;
    return (room.state.sounds = {});
  };
  const publish = room => { scheduleSave(room); broadcast(room, { t: 'sounds', sounds: soundsOf(room) }); };

  handlers['sounds.get'] = (client, room) => soundsOf(room);

  // { id, value } ou { changes: { id: valor|null } } — null = volta ao original
  handlers['sounds.set'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Só o mestre edita os sons da mesa');
    const changes = msg.changes && typeof msg.changes === 'object' ? msg.changes : { [msg.id]: msg.value };
    const entries = Object.entries(changes);
    if (!entries.length || entries.length > 400) throw new Error('Nada para mudar');
    const sounds = soundsOf(room);
    const next = {};
    for (const [id, value] of entries) {
      if (!ID.test(String(id))) throw new Error('Id de som inválido');
      next[id] = cleanRec(value);
    }
    for (const [id, rec] of Object.entries(next)) {
      if (rec) sounds[id] = rec; else delete sounds[id];
    }
    if (Object.keys(sounds).length > MAX_ENTRIES) {
      for (const id of Object.keys(next)) delete sounds[id];
      throw new Error('Sons alterados demais nesta mesa');
    }
    publish(room);
    return { ok: true, sounds };
  };

  // restaura tudo (ou só os ids de uma lista/prefixo) ao original
  handlers['sounds.reset'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Só o mestre edita os sons da mesa');
    const sounds = soundsOf(room);
    const prefix = typeof msg.prefix === 'string' ? msg.prefix : null;
    const ids = Array.isArray(msg.ids) ? msg.ids.map(String) : null;
    for (const id of Object.keys(sounds)) {
      if ((!prefix && !ids) || (prefix && id.startsWith(prefix)) || (ids && ids.includes(id))) delete sounds[id];
    }
    publish(room);
    return { ok: true, sounds };
  };
}
