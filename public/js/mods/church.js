// V5 (60) — pacote F: igreja (cliente). Os objetos e o gerador ficam em build/church.js (importado pelo construtor).
// Aqui: o SINO da torre — "Tocar o sino" (E, duplo clique, menu); o servidor (server/mods/church.js) grava
// interact.rungAt e difunde o toque; cada cliente sintetiza as badaladas em 3D (cadeia do áudio: distância,
// oclusão, reverb). O mestre pode trocar o som pelo registro de sons ('igreja.sino'), se existir.
const PARTIALS = [[0.5, 0.55, 9], [1, 1, 6], [1.19, 0.5, 4.5], [1.5, 0.35, 3.5], [2, 0.42, 3], [2.5, 0.22, 2.2], [2.67, 0.2, 2], [3.01, 0.15, 1.6], [4.17, 0.08, 1.1]];

function ring(app, pos, strikes = 4) {
  const audio = app.audio, ctx = audio?.context;
  if (!ctx || ctx.state !== 'running') return;
  const rec = audio.sfxOf?.('igreja.sino') || null;
  if (rec && (rec.mute || rec.volume <= 0)) return;
  const out = audio.spatialSource?.('effects', { refDistance: 14, maxDistance: 500, rolloff: 0.55 });
  const dest = out ? out.input : (audio.buses?.effects || ctx.destination);
  out?.setPosition(pos, true);
  const vol = 0.55 * (rec ? rec.volume : 1);
  const file = rec ? audio.sfxBuffer?.(rec) : null;
  const t0 = ctx.currentTime + 0.05;
  const f0 = 196; // sol grave
  for (let s = 0; s < strikes; s++) {
    const t = t0 + s * 1.7;
    if (file) { const src = ctx.createBufferSource(); src.buffer = file; const g = ctx.createGain(); g.gain.value = vol; src.connect(g); g.connect(dest); src.start(t); continue; }
    // golpe do badalo: ruído curto + parciais inarmônicos do sino com decaimentos diferentes
    for (const [ratio, amp, dec] of PARTIALS) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.value = f0 * ratio * (1 + (s % 2) * 0.003);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * amp * 0.35, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dec + 0.05);
    }
  }
  if (out) setTimeout(() => out.dispose(), (strikes * 1.7 + 10) * 1000);
}

export function install(app) {
  const st = app.store;
  const isBell = e => e?.kind === 'prop' && e.interact?.type === 'bell';
  app.interactLabelProviders?.push(e => (isBell(e) ? 'Tocar o sino' : null));
  app.contextMenuProviders.push(({ entity: e }) => (isBell(e) ? [{ icon: '🔔', label: 'Tocar o sino', action: () => app.interaction.interactWith(e, 'toggle') }] : null));
  st.on('interact', m => {
    if (m?.result !== 'ring') return;
    const e = st.entity(m.entityId);
    if (!isBell(e)) return;
    const h = (e.params?.h || 12) - 0.7;
    ring(app, [e.position[0], e.position[1] + h, e.position[2]]);
  });
  app.church = { ring: (pos, n) => ring(app, pos, n) };
}
