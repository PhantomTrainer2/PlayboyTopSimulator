// V7 (W2k, item 33) — elevador do shopping (cliente): botão direito na cabine → "Ir ao N.º andar" (um item por andar).
// Precisa de um token seu dentro da cabine do andar em que ele está (até 2,6 m). A validação é do servidor
// (server/mods/mallElevator.js); a porta anima sozinha pelo estado (places/assetsMall.js).
export function install(app) {
  const st = app.store;
  const nameOf = L => (L === 0 ? 'térreo' : `${L}º andar`);
  /** Meu token mais perto da cabine, no mesmo andar e a até 2,6 m. */
  const tokenAt = cab => {
    let best = null;
    for (const v of app.scenes.tokens()) {
      if (!v.root.visible || !(st.isGM || st.ownsEntity(v.e))) continue;
      const p = v.displayPos;
      if (Math.abs(p.y - cab.position[1]) > 1.2) continue;
      const d = Math.hypot(p.x - cab.position[0], p.z - cab.position[2]);
      if (d <= 2.6 && (!best || d < best.d)) best = { v, d };
    }
    return best;
  };
  const ride = async (cab, toLevel) => {
    const near = tokenAt(cab);
    if (!near) return app.toast('🛗 Entre na cabine (até 2,6 m) com o seu token.', 'info');
    try {
      await app.socket.request('elevator.ride', { sceneId: st.viewSceneId, cabinId: cab.id, tokenId: near.v.e.id, toLevel });
      app.toast(`🛗 ${near.v.e.name || 'Token'} foi ao ${nameOf(toLevel)}.`, 'ok');
      const dest = Object.values(st.scene?.entities || {}).find(x => x.kind === 'prop' && x.elevator?.group === cab.elevator.group && x.elevator.level === toLevel);
      const following = app.cameras?.mode === 'follow' && app.cameras.followTarget === near.v;
      if (dest && !following) app.cameras?.focusOn?.(dest.position);
    } catch (err) { app.toast(err.message || String(err), 'error'); }
  };
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e?.elevator) return null;
    const others = Object.values(st.scene?.entities || {}).filter(x => x.kind === 'prop' && x.elevator?.group === e.elevator.group && x.id !== e.id);
    return others.sort((a, b) => a.elevator.level - b.elevator.level).map(d => ({ icon: '🛗', label: d.elevator.roof ? 'Ir à cobertura (estacionamento)' : `Ir ao ${nameOf(d.elevator.level)}`, action: () => ride(e, d.elevator.level) }));
  });
}
