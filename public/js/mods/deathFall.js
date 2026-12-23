// V9 (2.3b): morreu escalando e o servidor limpou `climbing`. Se em 9 s o corpo ainda estiver no ar no servidor (ragdoll desligado
// nos Ajustes ou queda interrompida), quem controla o corpo manda a posição do chão logo abaixo (gore.ragdoll aceita: deathState.dropOk).
// V9 (F3P-6a): o mesmo para quem morreu em movimento e o servidor adotou uma posição no ar. Só vale a posição vinda do servidor
// (`by` nulo): corpo que o mestre levanta ou pendura de propósito não é derrubado.
export function install(app) {
  const st = app.store;
  const timers = new Map(); // tokenId → temporizador em curso (um por corpo)
  app.scenes.on('entity.changed', (e, changes, msg) => {
    if (!e || e.kind !== 'token' || !changes || !app.scenes.isDead(e)) return;
    const unclimbed = 'climbing' in changes && changes.climbing === null;
    const served = 'position' in changes && msg?.by === null && !e.vehicleId && !e.mountId && !e.furniture && e.pose !== 'swim' && airborne(e);
    if ((!unclimbed && !served) || timers.has(e.id)) return;
    const users = st.state?.users || {};
    const playerOwned = (e.ownerIds || []).some(u => users[u]?.role === 'player' && users[u]?.online);
    if (!(st.isGM ? !playerOwned || st.ownsEntityStrict?.(e) : st.ownsEntityStrict?.(e))) return;
    timers.set(e.id, setTimeout(() => {
      timers.delete(e.id);
      const x = st.entity(e.id);
      if (!x || !app.scenes.isDead(x) || x.climbing) return;
      const [px, py, pz] = x.position, g = app.scenes.surfaceHeightAt(px, pz, py + 0.3, x.id);
      if (!Number.isFinite(g) || py - g <= 0.3) return; // o ragdoll já assentou
      app.socket.request('gore.ragdoll', { sceneId: st.viewSceneId, tokenId: x.id, position: [px, +g.toFixed(3), pz], facing: x.facing || 0 }).catch(() => { });
    }, 9000));
  });
  function airborne(e) {
    const [px, py, pz] = e.position, g = app.scenes.surfaceHeightAt(px, pz, py + 0.3, e.id);
    return Number.isFinite(g) && py - g > 0.3;
  }
}
