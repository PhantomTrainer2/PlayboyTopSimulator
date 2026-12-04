// V8 (2.2b) — "Arrastar o corpo": puxa um cadáver pelo chão (corpo deitado atrás de quem puxa, ~0,9 m; pose de puxar).
// Entra no menu do botão direito do cadáver (mestre e jogador) por um provedor próprio; o filtro do menu do cadáver
// (mods/corpse.js, `app.corpseMenu.allow`) recebe o rótulo pelo ponto de extensão. Sem rolagem: carregar/arrastar morto
// nunca pede teste (rules/hooks.js). A velocidade pela Força está em actions/gait.js.
import { actingToken, flatDist, B } from '../actions/util.js';
import { carry } from '../actions/carry.js';

export function install(app) {
  const st = app.store;
  const provider = ({ entity: e }) => {
    if (!st.state || st.isSpectator || !e || e.kind !== 'token' || !app.scenes.isDead(e)) return [];
    // o filtro do menu do cadáver (jogadores) é resolvido na hora: a ordem de instalação dos mods não importa
    const cm = app.corpseMenu;
    if (cm && !cm._dragAllow) { cm._dragAllow = true; cm.allow.push(/^Arrastar o corpo/); }
    const actor = actingToken(app, { exclude: e.id, near: e.position });
    if (!actor || actor.id === e.id || app.scenes.isDead(actor) || (!st.isGM && app.scenes.isDown(actor)) || B.carriers.has(actor.id)) return [];
    if (actor.carry?.id || B.carriers.has(e.id) || e.carry?.id || flatDist(actor.position, e.position) >= 25) return [];
    return [{ icon: '🪢', label: 'Arrastar o corpo', action: () => carry(app, actor.id, e.id, 'drag') }];
  };
  app.contextMenuProviders.push(provider);
  app.corpseDrag = { carryDrag: (carrierId, targetId) => carry(app, carrierId, targetId, 'drag') };
}
