// V5 (93) — pacote F: fogueiras e lareiras (cliente). Os objetos ficam em build/assetsFire.js (lareira de pedra,
// lareira moderna, fogueira grande, fogueira de quintal) + a fogueira e o braseiro antigos (engine/assetPack.js).
//   - E / duplo clique / menu: "Acender o fogo" · "Apagar o fogo" (interact 'fire' → server/mods/fires.js liga e
//     desliga a luz e as chamas companheiras);
//   - crepitar 3D dos fogos acesos mais perto (FireSounds de destruction/sounds.js: mesmo sub-barramento "fogo"
//     do mixer, oclusão/reverb; no máx. 3 ao mesmo tempo, atualizado 4×/s);
//   - mestre: "acender/apagar todos os fogos da cena";
//   - cenas antigas (anfitrião do mestre, uma vez por cena): fogueiras/braseiros sem interação ganham o
//     interact 'fire' e a luz/chama soltas criadas pelos geradores ao lado deles viram companheiras.
import { FIRE_IDS, isLit } from '../build/assetsFire.js';
import { FireSounds } from '../destruction/sounds.js';

const FIRE_PRIMS = new Set([...FIRE_IDS, 'campfire', 'brazier'].map(id => 'pack:' + id));
const SIZE = { 'pack:bonfire': 1.8, 'pack:campfire': 1.1, 'pack:brazier': 0.8, 'pack:fireplace': 1, 'pack:fireplace-modern': 0.7, 'pack:fire-pit': 0.9 };
export const isFireProp = e => e?.kind === 'prop' && (e.interact?.type === 'fire' || (FIRE_PRIMS.has(e.primitive) && !e.interact?.type));

export function install(app) {
  const st = app.store;
  const ids = new Set();
  const rescan = () => { ids.clear(); for (const e of Object.values(st.scene?.entities || {})) if (isFireProp(e)) ids.add(e.id); };
  app.scenes.on('loaded', () => { rescan(); scheduleFix(); });
  app.scenes.on('entity.added', e => { if (isFireProp(e)) ids.add(e.id); });
  app.scenes.on('entity.changed', e => { if (isFireProp(e)) ids.add(e.id); else ids.delete(e.id); });
  app.scenes.on('entity.removed', id => ids.delete(id));
  rescan();

  const toggle = (e, action = 'toggle') => app.interaction.interactWith(e, action);
  app.interactLabelProviders?.push(e => (isFireProp(e) && e.interact?.type === 'fire' ? (isLit(e) ? 'Apagar o fogo' : 'Acender o fogo') : null));
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!isFireProp(e) || e.interact?.type !== 'fire') return null;
    const out = [{ icon: isLit(e) ? '💨' : '🔥', label: isLit(e) ? 'Apagar o fogo' : 'Acender o fogo', action: () => toggle(e) }];
    if (st.isGM) {
      const all = [...ids].map(id => st.entity(id)).filter(x => x?.interact?.type === 'fire');
      if (all.length > 1) {
        out.push({ icon: '🔥', label: `Acender todos os fogos da cena (${all.length})`, action: () => all.filter(x => !isLit(x)).forEach(x => toggle(x, 'on')) });
        out.push({ icon: '💨', label: `Apagar todos os fogos da cena (${all.length})`, action: () => all.filter(x => isLit(x)).forEach(x => toggle(x, 'off')) });
      }
    }
    return out;
  });

  // ---------------------------------------------------------------- crepitar
  const sounds = new FireSounds(app, 3);
  let acc = 0, wasAny = false;
  const list = [];
  app.frameHooks.push(dt => {
    if ((acc += dt) < 0.25) return;
    acc = 0;
    const L = app.cameras?.target || app.engine.camera.position;
    list.length = 0;
    for (const id of ids) {
      const e = st.entity(id);
      if (!e || !isLit(e) || e.hidden && !st.isGM) continue;
      const p = e.position;
      const d = Math.hypot(p[0] - L.x, p[2] - L.z);
      if (d > 32) continue;
      const fy = e.primitive === 'pack:brazier' ? 1 : e.primitive === 'pack:fireplace-modern' ? 0.45 : e.primitive === 'pack:fire-pit' ? 0.35 : 0.15;
      list.push({ id, pos: [p[0], p[1] + fy, p[2]], size: SIZE[e.primitive] || 1, d });
    }
    if (!list.length) { if (wasAny) { sounds.clear(); wasAny = false; } return; }
    list.sort((a, b) => a.d - b.d);
    sounds.sync(list);
    wasAny = true;
  });

  // ---------------------------------------------------------------- cenas antigas
  const fixed = new Set();
  let fixT = null;
  function scheduleFix() { clearTimeout(fixT); fixT = setTimeout(fixScene, 3000); }
  async function fixScene() {
    const sid = st.viewSceneId;
    if (!sid || fixed.has(sid) || !st.isAutomationHost) return;
    fixed.add(sid);
    const ents = Object.values(st.scene?.entities || {});
    const legacy = ents.filter(e => e.kind === 'prop' && FIRE_PRIMS.has(e.primitive) && !e.interact?.type);
    if (!legacy.length) return;
    const free = ents.filter(x => (x.kind === 'light' || (x.kind === 'emitter' && x.effect === 'fire')) && !x.companionOf);
    const ups = [];
    for (const f of legacy) {
      const near = free.filter(x => Math.hypot(x.position[0] - f.position[0], x.position[2] - f.position[2]) < 1.2 && x.position[1] - f.position[1] < 2.2 && x.position[1] >= f.position[1] - 0.2);
      const ry = f.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
      const on = !near.some(x => x.off);
      ups.push({ id: f.id, changes: { interact: { type: 'fire', state: on ? 'on' : 'off', cook: true } } });
      for (const x of near) {
        free.splice(free.indexOf(x), 1);
        const dx = x.position[0] - f.position[0], dy = x.position[1] - f.position[1], dz = x.position[2] - f.position[2];
        ups.push({ id: x.id, changes: { companionOf: f.id, companionOffset: [+(dx * c - dz * s).toFixed(3), +dy.toFixed(3), +(dx * s + dz * c).toFixed(3)] } });
      }
    }
    try { await st.updateEntities(ups, sid); } catch (err) { console.warn('[fogo] cena antiga', err); }
  }
  st.on('view.scene', () => scheduleFix());

  app.fires = { isFireProp, isLit, toggle, list: () => [...ids].map(id => st.entity(id)).filter(Boolean), sounds };
}
