// V5 (pacote Q2) — água, bombeiros e barro (cliente) — itens 78, 79 e 85.
// Torneiras que abrem e recipientes (copo, caneca, garrafa, cantil, jarra, regador, balde…) que enchem em qualquer água
// da cena; hidrantes com vazamento (registro aberto / quebrado) e mangueira; caminhão de bombeiros 'veh:firetruck'
// (tanque, sirene, mangueira do carretel ou acoplada ao hidrante, jato que apaga o fogo da grama e dos objetos); barro
// na chuva (pés/canelas, respingos correndo, corpo inteiro ao cair/deitar; banho e rio limpam).
// Servidor: server/mods/firewater.js. Modelo: firewater/model.js. API: app.firewater = { fill, drink, pour, sip,
//   takeHose, attachHose, jet, aimAt, hose, link, hydrantOp, tapToggle, vessels, nearestSource, render, mud, cfg() }.
import { fwCfg } from '../firewater/model.js';
import { installFwRender } from '../firewater/render.js';
import { installMud } from '../firewater/mud.js';
import { installFwUI } from '../firewater/ui.js';

export function install(app) {
  const render = installFwRender(app);
  const mud = installMud(app, render);
  const ui = installFwUI(app, render);
  app.firewater = { ...ui, render, mud, cfg: () => fwCfg(app.store.state?.settings) };
}
