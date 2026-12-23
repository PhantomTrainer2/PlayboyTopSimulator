// V8 (2.3c) — Veículo "prestes a explodir": quando o PV zera, o servidor grava vehicle.doom { t0, fuse } (o pavio do
// explosivo do mestre, padrão 7 s) e avisa com o fx 'veh.doom'. Aqui: aviso visível e sonoro para todos (faixa com a
// contagem + bipe cada vez mais rápido). O fogo vem do sistema de fogo dos objetos (e.burn). Sem material nem malha nova.
export function installDoom(app, mgr) {
  const st = app.store;
  const doomed = new Map(); // id → { end (ms do servidor), beepAt }
  let banner = null, tick = 0;
  const serverNow = () => app.socket?.serverNow?.() ?? Date.now();

  const arm = (e, fuse = null) => {
    const d = e?.vehicle?.doom;
    if (!d) { doomed.delete(e?.id); return; }
    if (doomed.has(e.id)) return;
    doomed.set(e.id, { end: (d.t0 || serverNow()) + (fuse ?? d.fuse ?? 7000), beepAt: 0, warned: false });
  };
  const scan = () => { doomed.clear(); for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'prop' && e.vehicle?.doom) arm(e); };
  st.on('load', scan);
  st.on('view.scene', scan);
  st.on('entity.updated', (sid, e) => { if (sid === st.viewSceneId && e?.kind === 'prop') arm(e); });
  st.on('entity.deleted', () => { for (const id of [...doomed.keys()]) if (!st.entity(id)) doomed.delete(id); });

  app.registerFx('veh.doom', fx => {
    const e = st.entity(fx.id);
    if (!e) return;
    arm(e, Number(fx.fuse) || null);
    const inside = st.myTokens().some(t => t.vehicleId === fx.id);
    app.toast(inside ? `🔥 ${e.name || 'O veículo'} vai explodir em ${Math.round((Number(fx.fuse) || 7000) / 1000)} s — SAIA AGORA (${app.keys?.label('veh.enter') || 'F'})!` : `🔥 ${e.name || 'Um veículo'} está pegando fogo e vai explodir — afaste-se!`, 'error', 6000);
  });

  const ensureBanner = () => {
    if (banner) return banner;
    banner = document.createElement('div');
    banner.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:9000;padding:6px 16px;border-radius:8px;background:rgba(150,10,10,.88);color:#fff;font:700 15px system-ui,sans-serif;box-shadow:0 2px 14px #000a;pointer-events:none;display:none;letter-spacing:.3px';
    document.body.append(banner);
    return banner;
  };

  // V9 (3.2c): com um carro prestes a explodir a até 40 m de um token meu (ou do que eu sigo em 3ª pessoa), a posição viva é
  // amostrada a cada 120 ms (interaction.js → server/mods/livePos.js)
  const nearDoom = () => {
    const mine = st.myTokens(), follow = app.cameras.followTarget;
    for (const id of doomed.keys()) {
      const v = app.scenes.view(id);
      if (!v) continue;
      const p = v.root.position;
      if (follow?.displayPos && follow.displayPos.distanceTo(p) <= 40) return true;
      for (const t of mine) if (app.scenes.view(t.id)?.displayPos.distanceTo(p) <= 40) return true;
    }
    return false;
  };

  app.frameHooks.push(dt => {
    if (!doomed.size) { if (app.interaction.auditMs) app.interaction.auditMs = null; if (banner && banner.style.display !== 'none') banner.style.display = 'none'; return; }
    if ((tick += dt) < 0.1) return;
    tick = 0;
    app.interaction.auditMs = nearDoom() ? 120 : null;
    const now = serverNow(), cam = app.engine.camera.position;
    let best = null, bestD = 1e9;
    for (const [id, d] of doomed) {
      const e = st.entity(id), view = app.scenes.view(id);
      if (!e || !e.vehicle?.doom || e.vehicle?.wreck) { doomed.delete(id); continue; }
      const left = Math.max(0, (d.end - now) / 1000);
      const dist = view ? cam.distanceTo(view.root.position) : 1e9;
      if (dist < 90 && now >= d.beepAt) {
        // bipe cada vez mais rápido (1,0 s → 0,18 s)
        d.beepAt = now + Math.max(180, Math.min(1000, left * 160));
        try { app.audio.playOneShot('bell', { position: [view.root.position.x, view.root.position.y + 1, view.root.position.z], volume: 0.7, rate: 2.2 - Math.min(1, left / 8) * 0.5 }); } catch { /* sem áudio */ }
      }
      if (dist < bestD) { bestD = dist; best = { e, left, dist }; }
    }
    const b = ensureBanner();
    if (best && best.dist < 90) { b.style.display = 'block'; b.textContent = `💥 ${best.e.name || 'Veículo'} explode em ${best.left.toFixed(1).replace('.', ',')} s`; }
    else b.style.display = 'none';
  });
  return { doomed };
}
