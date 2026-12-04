// V8 (2.4g) — Batidas fortes em portas e janelas (só o mestre; também com um monstro/NPC hostil do mestre a ≤ 2,5 m).
//   door.knock { sceneId, id, power?, single?, tokenId?, loop?, stop? }  → fx 'door.knock' para todos (3 pancadas graves com som
//   espacial, tremor da folha, poeira, tremor de câmera de quem está perto). loop = repete a sequência a intervalos irregulares
//   (terror) até `stop` (ou 10 min, ou a porta sumir). O jogador não chama a rota.
const MAX_LOOPS = 6;
const LOOP_MAX_MS = 10 * 60 * 1000;

export function register(api) {
  const { handlers, broadcast, isGM } = api;
  const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
  const r2 = n => Math.round(n * 100) / 100;
  const loops = new Map(); // "sala|cena|porta" → { timer, until }

  const isPropDoor = e => e?.kind === 'prop' && (e.interact?.type === 'door' || /^door:/.test(e.primitive || ''));
  const okKind = e => e && (e.kind === 'door' || e.kind === 'window' || isPropDoor(e));
  const pointOf = e => {
    if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + (e.kind === 'window' ? (e.sill ?? 0.9) + (e.height ?? 1.2) / 2 : 1.2), (e.a[1] + e.b[1]) / 2];
    const p = Array.isArray(e.position) ? e.position : [0, 0, 0];
    return [p[0], p[1] + 1.2, p[2]];
  };
  const keyOf = (room, sid, id) => `${room.state.id}|${sid}|${id}`;

  function knock(room, sid, e, { power = 1, n = 3, tokenId = null } = {}) {
    const p = pointOf(e);
    broadcast(room, { t: 'fx', sceneId: sid, by: null, fx: { type: 'door.knock', id: e.id, power: r2(power), n, p: p.map(r2), tokenId: tokenId || null, at: Date.now() } });
  }
  function stop(room, sid, id) {
    const k = keyOf(room, sid, id), L = loops.get(k);
    if (L) { clearTimeout(L.timer); loops.delete(k); }
    return !!L;
  }
  function start(room, sid, id, power, tokenId) {
    stop(room, sid, id);
    const mine = [...loops.keys()].filter(k => k.startsWith(room.state.id + '|'));
    if (mine.length >= MAX_LOOPS) throw new Error('Já há batidas demais em repetição — pare alguma.');
    const k = keyOf(room, sid, id);
    const L = { until: Date.now() + LOOP_MAX_MS, timer: null };
    loops.set(k, L);
    const step = () => {
      const e = room.state.scenes[sid]?.entities?.[id];
      if (!e || !okKind(e) || Date.now() > L.until || loops.get(k) !== L) { loops.delete(k); return; }
      knock(room, sid, e, { power, tokenId });
      L.timer = setTimeout(step, 2600 + Math.random() * 4200);
      L.timer.unref?.();
    };
    L.timer = setTimeout(step, 1800 + Math.random() * 1500);
    L.timer.unref?.();
  }

  handlers['door.knock'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sid = msg.sceneId;
    const sc = room.state.scenes[sid];
    if (!sc) throw new Error('Cena não encontrada');
    const e = sc.entities[msg.id];
    if (!okKind(e)) throw new Error('Isto não é uma porta nem uma janela');
    if (msg.stop) return { ok: true, stopped: stop(room, sid, e.id) };
    const power = clamp(msg.power, 0.2, 3, 1);
    let tokenId = null;
    if (typeof msg.tokenId === 'string') {
      const t = sc.entities[msg.tokenId];
      if (t?.kind !== 'token') throw new Error('Token não encontrado');
      const p = pointOf(e);
      if (Math.hypot(t.position[0] - p[0], t.position[2] - p[2]) > 2.6) throw new Error('O monstro está longe demais da porta (até 2 m).');
      tokenId = t.id;
    }
    knock(room, sid, e, { power, n: msg.single ? 1 : 3, tokenId });
    if (msg.loop) start(room, sid, e.id, power, tokenId);
    return { ok: true, looping: loops.has(keyOf(room, sid, e.id)) };
  };
  handlers['door.knock.loops'] = (client, room) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const pre = room.state.id + '|';
    return { ok: true, loops: [...loops.keys()].filter(k => k.startsWith(pre)).map(k => k.slice(pre.length)) };
  };
}
