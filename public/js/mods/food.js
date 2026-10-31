// Comidas (pacote G): app.food para o pacote B (comer/beber) e um "comer" simples quando B não existe.
// Entidade de comida: prop `pack:food-*` com `food: { edible, drink, portions, max, alcohol? }`.
// O prato diminui sozinho conforme as porções (build/foodAssets.js); o servidor desconta (food.consume).
import { FOOD } from '../engine/generators.js';

export function install(app) {
  const st = app.store;
  const idOf = e => String(e?.primitive || '').replace(/^pack:/, '');
  const info = e => {
    if (!e?.food && !FOOD[idOf(e)]) return null;
    const meta = FOOD[idOf(e)] || {};
    const f = e.food || { portions: meta.portions || 1, max: meta.portions || 1 };
    return { id: e.id, name: e.name || meta.label, edible: f.edible !== false, drink: !!(f.drink ?? meta.drink), alcohol: !!(f.alcohol ?? meta.alcohol), portions: Number(f.portions) || 0, max: Number(f.max) || Number(meta.portions) || 1, steam: !!meta.steam, kind: idOf(e) };
  };
  app.food = {
    TYPES: FOOD,
    info,
    isFood: e => !!info(e),
    /** Consome n porções (servidor valida); retorna { portions, max }. */
    consume: (id, n = 1) => app.socket.request('food.consume', { sceneId: st.viewSceneId, entityId: id, amount: n }),
    refill: id => app.socket.request('food.refill', { sceneId: st.viewSceneId, entityId: id }),
    /** Comidas perto de um ponto (para o pacote B escolher o que comer). */
    near: (pos, radius = 2) => Object.values(st.scene?.entities || {}).filter(e => info(e) && Math.hypot(e.position[0] - pos[0], e.position[2] - pos[2]) <= radius && Math.abs((e.position[1] || 0) - (pos[1] || 0)) < 2),
  };

  // fallback (sem o pacote B): dá uma mordida/gole com som e mensagem curta
  async function eat(e) {
    const f = info(e);
    if (!f) return;
    if (f.portions <= 0) { app.toast(`🍽️ ${f.name}: acabou.`, 'info'); return; }
    try {
      const r = await app.food.consume(e.id, 1);
      app.audio?.playOneShot('pickup', { position: e.position, volume: 0.5 });
      app.toast(`${f.drink ? '🥤 Um gole de' : '🍽️ Uma garfada de'} ${f.name} (${r.portions}/${r.max}).`, 'ok', 2500);
    } catch (err) { app.toast(err.message, 'error'); }
  }
  const bEats = () => typeof app.actions?.eat === 'function' || typeof app.actions?.consume === 'function';
  app.contextMenuProviders.push(({ entity: e }) => {
    const f = info(e);
    if (!f) return null;
    const items = [];
    if (!bEats()) items.push({ icon: f.drink ? '🥤' : '🍽️', label: `${f.drink ? 'Beber' : 'Comer'} (${f.portions}/${f.max})`, disabled: f.portions <= 0, action: () => eat(e) });
    if (st.isGM) items.push({ icon: '🔄', label: 'Repor o prato', action: () => app.food.refill(e.id).catch(err => app.toast(err.message, 'error')) });
    return items;
  });
  app.defaultActions.push(e => (info(e) && !bEats() && !st.isGM ? () => eat(e) : null));
}
