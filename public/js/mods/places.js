// V5 (pacote P) — estabelecimentos e objetos: produtos-paródia (91), sorveterias (110), cafeterias (111), boates (102)
// com show de luzes (103) e fontes termais (88). Este mod liga as peças:
//   - registra os objetos 3D (places/assets.js, places/assetsClub.js) e os geradores (places/gen.js);
//   - põe os produtos no conteúdo dos móveis gerados (geladeira, armário, remédios…) e o preço deles no pacote G;
//   - show de luzes: 1 atualização por quadro (só com objetos de show na cena), janela do mestre e menus;
//   - fonte termal: entrar/sair, sentar relaxando (places/onsen.js).
// API: app.places = { show: { open(), state(), set(patch) }, soak(tokenId, poolId), leave(tokenId), products }
import '../places/gen.js';
import { registerPlaces } from '../places/assets.js';
import { CLUB_DEFS } from '../places/assetsClub.js';
import { PRODUCTS, extendLoot, registerProductPrices, productItem } from '../places/products.js';
import { LOOT_TABLES } from '../build/loot.js';
import { setPriceRef } from '../items/values.js';
import { SHOW, updateShow, openShowWindow, setTaggedLights, clubCfg } from '../places/show.js';
import { installOnsen, soak, leave } from '../places/onsen.js';

const SHOW_PRIMS = new Set(['dance-floor', 'dj-booth', 'club-speaker', 'moving-head', 'laser-fx', 'mirror-ball', 'strobe-light', 'led-bar'].map(id => 'pack:' + id));
export const isShowProp = e => e?.kind === 'prop' && SHOW_PRIMS.has(e.primitive);

export function install(app) {
  const st = app.store;
  // depois do pacote de assets do núcleo: a gôndola e o expositor refrigerado ganham os produtos com rótulo
  registerPlaces(CLUB_DEFS);
  extendLoot(LOOT_TABLES);
  registerProductPrices(setPriceRef);

  // ---------------------------------------------------------------- show de luzes
  let fixtures = 0, scanT = null;
  const rescan = () => {
    scanT = null;
    const ents = Object.values(st.scene?.entities || {});
    fixtures = ents.filter(isShowProp).length;
    setTaggedLights(ents.filter(e => e.kind === 'light' && (e.show === 'stage' || e.show === 'house')));
    SHOW.fixtures = fixtures;
  };
  const later = () => { if (!scanT) scanT = setTimeout(rescan, 250); };
  app.scenes.on('loaded', later);
  app.scenes.on('entity.added', e => { if (isShowProp(e) || e?.kind === 'light') later(); });
  app.scenes.on('entity.removed', later);
  app.scenes.on('entity.changed', e => { if (e?.kind === 'light' && e.show) later(); });
  rescan();
  let wasOn = false;
  app.frameHooks.push(dt => {
    if (!fixtures) { if (wasOn) { updateShow(app, dt, { ...clubCfg(st.scene), on: false }); wasOn = false; } return; }
    const cfg = clubCfg(st.scene);
    updateShow(app, Math.min(0.1, dt), cfg);
    wasOn = SHOW.on;
  });
  const setShow = patch => st.updateScene(st.viewSceneId, { club: { ...clubCfg(st.scene), ...patch } });
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!st.isGM) return null;
    const lightTag = e?.kind === 'light' && (e.show === 'stage' || e.show === 'house');
    if (!isShowProp(e) && !lightTag) return null;
    const c = clubCfg(st.scene);
    return [
      { icon: '🪩', label: 'Show de luzes…', action: () => openShowWindow(app) },
      { icon: c.on ? '⏹' : '▶', label: c.on ? 'Desligar o show de luzes' : 'Ligar o show de luzes', action: () => setShow({ on: !c.on }).catch(err => app.toast(err.message, 'error')) },
    ];
  });

  // ---------------------------------------------------------------- fonte termal
  installOnsen(app);

  app.places = {
    show: { open: () => openShowWindow(app), state: () => ({ ...SHOW, cols: SHOW.cols.map(c => '#' + c.getHexString()), cfg: clubCfg(st.scene) }), set: setShow },
    soak: (tokenId, poolId) => soak(app, tokenId, poolId),
    leave: tokenId => leave(app, tokenId),
    products: { list: () => Object.values(PRODUCTS), item: productItem },
  };
}
