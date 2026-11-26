// V7 (U-atmosfera2, blocos 3 e 4): ajustes do mestre da atmosfera cyberpunk, gravados em room.state.settings.cyberAtmos.
// O 'room.settings' já exige mestre (requireGM); aqui só se aceitam as chaves conhecidas: booleanos (<cat>) e
// intensidades 0..1 (<cat>_int, número; fora disso a chave é descartada).
// V7 (item 26): 'traffic' = tráfego de carros (liga/desliga; densidade em traffic_int, 0..1; mestre)
// V9 (W3): 'walk' = pedestres visuais nas calçadas (cliente: public/js/mods/cyberPedestrians.js); densidade em walk_int
const KEYS = ['on', 'holo', 'air', 'rail', 'steam', 'rain', 'fog', 'sound', 'traffic', 'walk'];
const LEVEL_KEYS = ['holo', 'air', 'steam', 'fog', 'sound', 'traffic', 'walk'];

export function register(api) {
  const { handlers } = api;
  const orig = handlers['room.settings'];
  if (!orig) return;
  handlers['room.settings'] = (client, room, msg) => {
    const ch = msg?.changes;
    if (ch && typeof ch === 'object') for (const key of Object.keys(ch)) {
      if (!/^cyberAtmos(\.|$)/.test(key)) continue;
      const m = key.match(/^cyberAtmos\.(\w+)$/);
      const lv = m && m[1].match(/^(\w+)_int$/);
      if (lv && LEVEL_KEYS.includes(lv[1])) {
        const n = Number(ch[key]);
        if (typeof ch[key] !== 'number' || !Number.isFinite(n)) { delete ch[key]; continue; }
        ch[key] = Math.min(1, Math.max(0, n));
        continue;
      }
      if (!m || !KEYS.includes(m[1])) { delete ch[key]; continue; }
      ch[key] = ch[key] !== false;
    }
    return orig(client, room, msg);
  };
}
