// V5 (pacote Q1) — banheiro, necessidades fisiológicas, nojo e higiene (cliente) — itens 70–77 e 86.
// Barras 💦 Bexiga, 💩 Intestino, 🤢 Nojo e 🧼 Sujeira (registerNeed do pacote N, bathroom/model.js), simuladas no
// servidor (server/mods/bathroom.js). Aqui: poças/pilhas/inundação/partículas (bathroom/render.js), menus, painel do
// vaso, janela do mestre, notificação de urgência, prompt de tapar o nariz, sons e animação (bathroom/ui.js).
// API: app.bathroom = { relieve(kind, { toiletId?, at?, tokenId? }), toiletPanel(id), tokenDialog(ids), flush(id),
//   plunge(id), toss(id, itemId), showerToggle(e), takeShower(e, tok), nose(id, on), stopAct(id), render, cfg() }.
import { registerEntityKind } from '../shared/entities.js';
import { bathCfg } from '../bathroom/model.js';
import { installBathRender } from '../bathroom/render.js';
import { installBathUI } from '../bathroom/ui.js';

export function install(app) {
  registerEntityKind('filth', () => ({ name: 'Sujeira do banheiro', list: [], n: 0, floods: {} }), 'Sujeira do banheiro');
  const render = installBathRender(app);
  const ui = installBathUI(app, render);
  app.bathroom = { ...ui, render, cfg: () => bathCfg(app.store.state?.settings) };
  app.needs?.refresh?.();
}
