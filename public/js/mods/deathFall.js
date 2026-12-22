// V9 (2.3b): morreu escalando e o servidor limpou `climbing`. Se em 9 s o corpo ainda estiver no ar no servidor (ragdoll desligado
// nos Ajustes ou queda interrompida), quem controla o corpo manda a posição do chão logo abaixo (gore.ragdoll aceita: deathState.dropOk).
export function install(app) {
  const st = app.store;
  app.scenes.on('entity.changed', (e, changes) => {
    if (!e || e.kind !== 'token' || !changes || !('climbing' in changes) || changes.climbing !== null || !app.scenes.isDead(e)) return;
    const users = st.state?.users || {};
    const playerOwned = (e.ownerIds || []).some(u => users[u]?.role === 'player' && users[u]?.online);
    if (!(st.isGM ? !playerOwned || st.ownsEntityStrict?.(e) : st.ownsEntityStrict?.(e))) return;
    setTimeout(() => {
      const x = st.entity(e.id);
      if (!x || !app.scenes.isDead(x) || x.climbing) return;
      const [px, py, pz] = x.position, g = app.scenes.surfaceHeightAt(px, pz, py + 0.3, x.id);
      if (!Number.isFinite(g) || py - g <= 0.3) return; // o ragdoll já assentou
      app.socket.request('gore.ragdoll', { sceneId: st.viewSceneId, tokenId: x.id, position: [px, +g.toFixed(3), pz], facing: x.facing || 0 }).catch(() => { });
    }, 9000);
  });
}
