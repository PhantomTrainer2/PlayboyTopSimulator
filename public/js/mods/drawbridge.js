// V8 W2-C (1): ponte levadiça (cliente). Regras no servidor: server/mods/drawbridge.js. Primitiva e contorno:
// build/medievalBridge.js.
//   - botão do mestre no menu do objeto (grupo Ambiente): levantar / abaixar a ponte;
//   - a animação lê o estado da entidade (userData.bridgeOpen do conteúdo) e o contorno de colisão é refeito quando
//     o estado muda (app.scenes.rebuildSegments), então o token não atravessa a ponte levantada.
import { registerDrawbridge, DRAWBRIDGE_TYPE } from '../build/medievalBridge.js';

export function install(app) {
  registerDrawbridge();
  const st = app.store;
  const isBridge = e => e?.kind === 'prop' && e.interact?.type === DRAWBRIDGE_TYPE;
  const open = e => e.interact?.state !== 'closed';
  const syncView = e => {
    const c = app.scenes.view?.(e.id)?.content;
    if (c?.userData) c.userData.bridgeOpen = open(e);
  };
  // mudança vinda do servidor (ou local): anima e refaz o contorno de colisão (paredes e fosso)
  app.scenes.on('entity.changed', (e, changes) => {
    if (!isBridge(e)) return;
    if (changes && !('interact' in changes) && !changes['interact.state']) return;
    syncView(e);
    app.scenes.rebuildSegments?.();
  });
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!isBridge(e) || !st.isGM || !st.state || st.isSpectator) return null;
    const up = !open(e);
    return [{
      icon: up ? '⬇️' : '⬆️', group: 'Ambiente',
      label: up ? 'Abaixar a ponte levadiça (liberar a passagem)' : 'Levantar a ponte levadiça (fechar o fosso)',
      action: () => st.interact(e.id, 'toggle').catch(err => app.toast(err?.message || String(err), 'error')),
    }];
  });
}
