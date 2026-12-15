// V8 (2.4c) — soltar itens do inventário sobre objetos do mapa (alvos registrados em app.inventoryDropTargets,
// lidos por inventory/ui.js no "soltar no canvas", antes do ramo de contêiner/chão).
//   - Fusível → gerador (ou → quadro de disjuntores): encaixa o cilindro no disjuntor ligado ao gerador (power.fuse).
//     O item pode vir da mochila, da MÃO (token.held.item) ou do SOLO (janela de um saco/contêiner no chão): o servidor só consome
//     cilindro da mochila do token, então mão/solo primeiro vão para a mochila (app.dropSource.toBackpack) e depois encaixam.
// (chave/tábuas → porta/janela/baú: mods/doorlocks.js · controle remoto → ar-condicionado: temperature/ui.js)
export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');

  /**
   * Garante o item na mochila do token que age, pelo caminho que o servidor já valida (sem protocolo novo):
   *  - mão (ctx.held): inv.stow (mods/stow.js: confere espaço/peso e avisa); solo (ctx.ref = saco/contêiner no chão): inv.move até
   *    o token (alcance de 2 m, parede e tranca valem); mochila/ficha: já está lá. → true se o item está na mochila.
   */
  async function toBackpack(item, ctx) {
    const tok = ctx.token;
    if (!tok) return false;
    if (ctx.held) return !!(await app.stow?.stowHeld(tok));
    const src = ctx.ref && !String(ctx.ref).startsWith('actor:') ? st.entity(ctx.ref) : null;
    if (src && src.kind !== 'token') { await app.inventory.move(ctx.ref, tok.id, ctx.itemId, 1, { as: tok.id }); return true; }
    return true;
  }
  app.dropSource = { toBackpack };

  (app.inventoryDropTargets ||= []).push((item, ent, ctx) => {
    if (item.kind !== 'fuse' || !ent || ent.kind !== 'prop') return false;
    const type = ent.interact?.type;
    let breakerId = null, generatorId = null;
    if (type === 'generator' && ent.generatorFor) { breakerId = ent.generatorFor; generatorId = ent.id; }
    else if (type === 'breaker') breakerId = ent.id;
    if (!breakerId) return false;
    const tok = ctx.token;
    if (!tok) { app.toast('Use o cilindro com um personagem.', 'info'); return true; }
    if (!st.isGM && Math.hypot(tok.position[0] - ent.position[0], tok.position[2] - ent.position[2]) > 3.2) { app.toast('Chegue mais perto (até 2,5 m) para encaixar o cilindro.', 'info'); return true; }
    toBackpack(item, ctx)
      .then(ok => ok ? app.socket.request('power.fuse', { sceneId: st.viewSceneId, entityId: breakerId, generatorId, tokenId: tok.id, action: 'insert' }) : null)
      .then(r => {
        if (!r) return; // não chegou na mochila (o aviso já saiu)
        app.audio?.playOneShot('lever', { position: ent.position, volume: 0.8 });
        app.toast(`🔋 Cilindro encaixado (${r?.fuses ?? '?'}/${r?.need ?? '?'})${r?.running ? ' — a energia voltou!' : ''}`, 'ok', 3000);
      })
      .catch(toastErr);
    return true;
  });
}
