// V5 (pacote N) — necessidades e condições (cliente): fome, sede, cansaço e estômago (itens 25 e 87) e estados com
// animação aplicados pelo mestre (item 112). Base genérica: public/js/needs/registry.js (registerNeed para os próximos
// pacotes); simulação no servidor (server/mods/needs.js). API: app.needs = { cfg, list, value, mods, dialog, states,
// rest, drawHud, registerNeed }.
import { installNeedsClient } from '../needs/client.js';
import { installNeedsUI } from '../needs/ui.js';
import { registerNeed, needList, needValue, needOn, tracked } from '../needs/registry.js';
import { heldNutrition, scaleNutrition } from '../needs/nutrition.js';
import { bodyMods } from '../needs/states.js';

export function install(app) {
  const client = installNeedsClient(app);
  const ui = installNeedsUI(app, client);
  app.needs = {
    registerNeed,
    list: needList,
    cfg: () => client.cfg,
    value: (tokenOrId, id) => needValue(typeof tokenOrId === 'string' ? app.store.entity(tokenOrId) : tokenOrId, id),
    mods: tokenOrId => bodyMods(client.cfg, typeof tokenOrId === 'string' ? app.store.entity(tokenOrId) : tokenOrId),
    dialog: ids => ui.needsDialog(ids),
    states: () => ui.statesEditor(),
    rest: (id, kind = 'long', now = false) => ui.rest(id, kind, now),
    drawHud: ui.drawHud,
    refresh: client.refreshAll,
    /** Mensagem de recusa se o estômago não comporta (o servidor confere de novo) — ou null. */
    block(tokenId, n) {
      const st = app.store, tok = st.entity(tokenId), cfg = client.cfg;
      if (!tok || !n || !cfg.on || !needOn(cfg, 'stomach')) return null;
      const owners = [...(tok.ownerIds || []), ...(st.actor(tok.actorId)?.ownerIds || [])].filter(u => st.state.users?.[u]?.role === 'player');
      if (!tracked(cfg, tok, owners.length > 0)) return null;
      const v = needValue(tok, 'stomach');
      if (n.stomach > 0 && v + n.stomach > 104) return v >= 97 ? '🫃 Estômago cheio — não cabe mais nada agora (espere digerir).' : `🫃 Não cabe tudo isso agora (estômago ${Math.round(v)}%).`;
      return null;
    },
    /** Uma mordida/gole do que está na mão (fração do objeto). */
    biteBlock(tokenId, frac) { const tok = app.store.entity(tokenId); return tok?.held ? app.needs.block(tokenId, scaleNutrition(heldNutrition(tok.held), frac)) : null; },
  };
}
