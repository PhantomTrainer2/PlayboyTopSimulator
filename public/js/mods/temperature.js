// V5 (pacote O) — temperatura (cliente): frio na neve e calor (itens 108, 92), roupas quentes e fontes de calor
// editáveis pelo mestre (94), pele perdendo a cor e tremendo de frio (95), ar-condicionado e aquecedor com controle
// remoto e sons (107), bebidas geladas/sorvetes e quentes que dão resistência por minutos reais (109).
// Simulação no servidor (server/mods/temperature.js); aqui: objetos 3D, interface, HUD, sons e o tom de pele.
// API: app.temperature = { cfg, sceneDialog, clothesDialog, sourcesDialog, tokenDialog, devicePanel, deviceConfig,
//   sourceDialog, showRange, hideRange, info(tokenId) }.
import '../temperature/model.js'; // registra as barras 🥶 Frio / 🥵 Calor (registerNeed do pacote N)
import '../temperature/devices.js'; // ar-condicionado e aquecedores no catálogo (categoria Climatização)
import { installTemperatureUI } from '../temperature/ui.js';
import { installTint } from '../temperature/tint.js';

export function install(app) {
  const ui = installTemperatureUI(app);
  const tint = installTint(app, () => !!(ui.cfg.on && ui.cfg.tint));
  ui.tint = tint;
  ui.info = tokenId => app.socket.request('temp.info', { sceneId: app.store.viewSceneId, tokenId }).then(r => r.info);
  app.temperature = ui;
  app.needs?.refresh?.();
}
