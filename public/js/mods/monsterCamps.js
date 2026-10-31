// V5 (66) — pacote T2: acampamentos de monstros (cliente). O gerador fica em build/monsterCamp.js (importado aqui:
// registra o tipo de mapa "👺 Acampamento de monstros" e a construção da ferramenta 🏠) e os objetos em
// build/campAssets.js. Aqui:
//   - menu do chão (mestre): "👺 Acampamento de monstros aqui…" → tribo e tamanho, cria no ponto clicado (sem
//     terreno próprio: entra em qualquer mapa), em lotes, com o prisioneiro já vestido;
//   - app.monsterCamps = { tribes, build(opts), place(point, opts) → ids }.
import { buildMonsterCamp, CAMP_TRIBES, campGroundOps } from '../build/monsterCamp.js';
import { offsetEntities } from '../engine/generators.js';
import { h, modal } from '../ui/dom.js';

const BATCH = 80;

async function place(app, point, o = {}) {
  const st = app.store;
  if (!st.isGM) throw new Error('Só o mestre cria acampamentos');
  const sceneId = st.viewSceneId;
  if (!sceneId) throw new Error('Nenhuma cena aberta');
  const px = point?.[0] || 0, pz = point?.[2] || 0;
  const camp = buildMonsterCamp({ seed: Math.floor(Math.random() * 1e6), size: 'medium', ...o, origin: [px, pz] });
  const ents = structuredClone(camp.entities);
  const y = Number.isFinite(point?.[1]) ? point[1] : 0;
  if (y) offsetEntities(ents, 0, 0, y);
  // chão de terra batida (sem grama) no terreno da cena, se houver
  if (app.terrain?.mergeGenerated && Object.values(st.scene?.entities || {}).some(e => e.kind === 'terrain')) {
    await app.terrain.mergeGenerated({ kind: 'terrain', size: Math.ceil(camp.radius * 2 + 16), center: [px, pz], ops: campGroundOps(camp) }).catch(err => console.warn('[acampamento] terreno', err));
  }
  try { const { dressGenerated } = await import('../npc/cityFolk.js'); await dressGenerated(app, ents); } catch (err) { console.warn('[acampamento] NPCs', err); }
  // arte dos monstros pré-aquecida antes de criar (mesmo material dos tokens: nenhum shader novo)
  const kinds = new Set(ents.filter(e => e.monster?.id).map(e => e.monster.id));
  for (const id of kinds) await app.bestiary?.warm?.(id)?.catch?.(() => { });
  const ids = [];
  for (let i = 0; i < ents.length; i += BATCH) {
    const r = await st.createEntities(ents.slice(i, i + BATCH), sceneId);
    ids.push(...(r?.ids || []));
  }
  return { ids, camp };
}

export function install(app) {
  const st = app.store;
  app.monsterCamps = { tribes: CAMP_TRIBES, build: o => buildMonsterCamp(o), place: (point, o) => place(app, point, o) };

  app.contextMenuProviders.push(({ entity, point }) => {
    if (entity || !point || !st.isGM) return [];
    return [{
      icon: '👺', label: 'Acampamento de monstros aqui…', action: async () => {
        const tribe = h('select', [h('option', { value: '' }, 'Sorteada'), ...CAMP_TRIBES.map(([id, l]) => h('option', { value: id }, l))]);
        const size = h('select', [['small', 'Pequeno'], ['medium', 'Médio'], ['large', 'Grande']].map(([v, l]) => h('option', { value: v, selected: v === 'medium' }, l)));
        const ok = await modal({
          title: '👺 Acampamento de monstros',
          content: h('div.gen-grid', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px', alignItems: 'center' } },
            h('span', 'Tribo'), tribe, h('span', 'Tamanho'), size,
            h('div.hint', { style: { gridColumn: '1 / -1' } }, 'Paliçada de estacas, tendas, fogueira, torres de vigia, jaulas e saque — os monstros ganham ficha e armas. O portão fica virado para a câmera.')),
          buttons: [{ label: 'Cancelar', value: null }, { label: 'Criar', primary: true, value: true }],
        });
        if (!ok) return;
        // portão virado para a câmera
        const cam = app.engine?.camera?.position;
        const rot = cam ? Math.atan2(cam.x - point.x, cam.z - point.z) * 180 / Math.PI : 0;
        try {
          const r = await place(app, point.toArray(), { tribe: tribe.value || undefined, size: size.value, rotation: Math.round(rot) });
          app.toast(`👺 ${r.camp.name}: ${r.camp.monsters} monstros, ${r.ids.length} objetos.`, 'ok');
        } catch (err) { app.toast(err.message, 'error'); }
      },
    }];
  });
}
