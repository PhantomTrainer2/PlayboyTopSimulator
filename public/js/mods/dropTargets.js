// V8 (2.4c) — soltar itens do inventário sobre objetos do mapa (alvos registrados em app.inventoryDropTargets,
// lidos por inventory/ui.js no "soltar no canvas", antes do ramo de contêiner/chão).
//   - Fusível → gerador (ou → quadro de disjuntores): encaixa o cilindro no disjuntor ligado ao gerador (power.fuse).
// (chave/tábuas → porta/janela/baú: mods/doorlocks.js · controle remoto → ar-condicionado: temperature/ui.js)
export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  (app.inventoryDropTargets ||= []).push((item, ent, ctx) => {
    if (item.kind !== 'fuse' || !ent || ent.kind !== 'prop') return false;
    const type = ent.interact?.type;
    let breakerId = null, generatorId = null;
    if (type === 'generator' && ent.generatorFor) { breakerId = ent.generatorFor; generatorId = ent.id; }
    else if (type === 'breaker') breakerId = ent.id;
    if (!breakerId) return false;
    const tok = ctx.token;
    if (!tok) { app.toast('Use o cilindro com um personagem.', 'info'); return true; }
    if (ctx.held) { app.toast('Guarde o cilindro na mochila para encaixá-lo.', 'info'); return true; }
    if (!st.isGM && Math.hypot(tok.position[0] - ent.position[0], tok.position[2] - ent.position[2]) > 3.2) { app.toast('Chegue mais perto (até 2,5 m) para encaixar o cilindro.', 'info'); return true; }
    app.socket.request('power.fuse', { sceneId: st.viewSceneId, entityId: breakerId, generatorId, tokenId: tok.id, action: 'insert' })
      .then(r => { app.audio?.playOneShot('lever', { position: ent.position, volume: 0.8 }); app.toast(`🔋 Cilindro encaixado (${r?.fuses ?? '?'}/${r?.need ?? '?'})${r?.running ? ' — a energia voltou!' : ''}`, 'ok', 3000); })
      .catch(toastErr);
    return true;
  });
}
