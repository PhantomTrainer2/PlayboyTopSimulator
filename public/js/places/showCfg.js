// V5 (pacote P, item 103) — configuração do show de luzes da boate (dados puros: gerador, cliente e servidor).
// scene.club = { on, mode, speed, bpm, sync, strobe, lasers, heads, ball, colors[4], intensity, house } — só o mestre
// muda (scene.update exige mestre no servidor).
export const MODES = [
  ['balada', '🔥 Balada pesada'], ['disco', '🪩 Disco'], ['arcoiris', '🌈 Arco-íris'], ['chill', '🌙 Lounge (suave)'], ['mono', '🎨 Uma cor'], ['strobe', '⚡ Só estrobo'],
];
export const DEFAULT_CLUB = { on: true, mode: 'balada', speed: 1, bpm: 128, sync: true, strobe: true, lasers: true, heads: true, ball: true, colors: ['#ff2fb0', '#00e5ff', '#b6ff00', '#9b5cff'], intensity: 1, house: 0.12 };
export const clubCfg = scene => ({ ...DEFAULT_CLUB, ...(scene?.club || {}), colors: (scene?.club?.colors?.length ? scene.club.colors : DEFAULT_CLUB.colors).slice(0, 4) });
