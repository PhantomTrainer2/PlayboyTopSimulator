// V7 W3 — Campo de flores criado pelo MESTRE. Menu de contexto do chão → "Campo de flores aqui…" → diálogo
// (formato, largura, profundidade, densidade, paleta, borda, flores) → cria uma entidade 'prop' com primitive 'flowerfield'
// no ponto clicado. Parâmetros depois pelo painel de propriedades (creativeFields.js). Jogador não cria: o
// servidor já recusa prop de jogador (server/handlers.js, entity.create). Primitiva: public/js/build/flowerField.js.
import * as THREE from 'three';
import { createEntity } from '../shared/entities.js';
import { h, modal, toast } from '../ui/dom.js';
import { FF_SHAPES, FF_PALETTE_LABELS, FF_SIDE, FF_MAX, ffArea, ffDesc, bareMaterial, layerGeometry, setFlowerHeightSource, setFlowerCoverSource, flushPendingFlowerFields } from '../build/flowerField.js';
import { FLORA_CATALOG } from '../build/floraArchetypes.js';

export function install(app) {
  const terrain = () => app.scenes?.viewsOf?.('terrain')?.[0];
  // relevo: a flor usa a altura do terreno (mesma função do chão: view do terreno, como a grama e as manchas de flor)
  setFlowerHeightSource((x, z) => { const v = terrain(); const y = v?.surfaceHeightAt ? v.surfaceHeightAt(x, z) : null; return Number.isFinite(y) ? y : null; });
  // V9 (P2b): cobertura de grama no ponto (0..1; 0 sob piso) — decide se um campo japonês pode entrar no anel
  setFlowerCoverSource((x, z) => {
    const v = terrain();
    if (!v?._layerWeightAt || !v.flora) return 0;
    for (const q of v._ng || []) { const dx = x - q.cx, dz = z - q.cz; if (Math.abs(dx * q.c - dz * q.s) <= q.hw && Math.abs(dx * q.s + dz * q.c) <= q.hd) return 0; }
    const R = v.res, i = Math.max(0, Math.min(R - 1, Math.round((x - v.minX) / v.step))), j = Math.max(0, Math.min(R - 1, Math.round((z - v.minZ) / v.step)));
    return v._layerWeightAt(x, z, 0) * (v.gmask[j * R + i] / 255);
  });
  // campos montados antes do terreno (ordem das views ao abrir/recarregar) ou que mudaram de chão: reavaliados 1 vez por segundo
  setInterval(() => { try { flushPendingFlowerFields(); } catch (err) { console.warn('[campo de flores] relevo', err); } }, 1000);
  // V9 (P2b): sem terreno o 1º campo criaria o programa da flora em quadro de jogo: aquece junto com os demais
  let warm = null;
  const warmMesh = () => {
    if (warm) return warm;
    const g = layerGeometry('cup', 1);
    g.attributes.aOffset.array.set([0, 0, 0, 1]);
    warm = new THREE.Mesh(g, bareMaterial());
    warm.receiveShadow = true; warm.frustumCulled = false; warm.userData.noAO = true; warm.userData.noDepth = true;
    return warm;
  };
  app.scenes?.addWarmer?.('campo-flores', () => app.scenes.warmObject(warmMesh()));
  app.contextMenuProviders.push(({ entity: e, point }) => {
    const st = app.store;
    if (e || !point || !st?.state || st.isSpectator || !st.isGM) return [];
    return [{ icon: '🌸', label: 'Campo de flores aqui…', action: () => flowerFieldDialog(app, point) }];
  });
}

const MODES = [['auto', 'Pela paleta (acima)'], ['mono', 'Uma cor só'], ['mix', 'Mistura de cores'], ['species', 'Espécies (cores naturais)']];

function flowerFieldDialog(app, point) {
  const sel = (list, v) => h('select', {}, ...list.map(([id, label]) => h('option', { value: id, selected: id === v }, label)));
  const num = (v, min, max, step) => h('input', { type: 'number', value: v, min, max, step });
  const shape = sel(FF_SHAPES, 'rect'), w = num(8, 1, FF_SIDE, 0.5), d = num(8, 1, FF_SIDE, 0.5), dens = num(3, 0.5, 20, 0.5), pal = sel(FF_PALETTE_LABELS, 'mix');
  const soft = num('', 0, 20, 0.5); soft.placeholder = 'auto';
  const mode = sel(MODES, 'auto');
  const species = h('select', { multiple: true, size: 6, style: { minWidth: '180px' } }, ...FLORA_CATALOG.filter(e => !e.water && !e.leaf).map(e => h('option', { value: e.id }, e.label)));
  const c1 = h('input', { type: 'color', value: '#d9241a' }), c2 = h('input', { type: 'color', value: '#f2c230' });
  const info = h('div.hint', { style: { marginTop: '6px', fontSize: '12px', opacity: 0.8 } });
  const row = (label, el) => h('label', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', margin: '4px 0', alignItems: 'center' } }, h('span', label), el);
  const rSp = row('Espécies (Ctrl+clique)', species), rC1 = row('Cor', c1), rC2 = row('2ª cor', c2);
  const clamp = (v, a, b, def) => Math.min(b, Math.max(a, Number(v) || def));
  const params = () => {
    const p = { shape: shape.value, w: clamp(w.value, 1, FF_SIDE, 8), d: clamp(d.value, 1, FF_SIDE, 8), density: clamp(dens.value, 0.5, 20, 3), palette: pal.value };
    if (soft.value !== '') p.soft = Math.min(20, Math.max(0, Number(soft.value) || 0));
    if (mode.value !== 'auto') p.mix = { mode: mode.value, sp: [...species.selectedOptions].map(o => o.value), cols: mode.value === 'mono' ? [c1.value] : mode.value === 'mix' ? [c1.value, c2.value] : [], spread: 'bands' };
    return p;
  };
  // densidade que de fato vai aparecer: o anel limita campos grandes; sem anel, o teto é de plantas
  const effective = p => {
    const f = ffDesc(p, { position: [point.x, point.y, point.z] }), ring = app.scenes?.viewsOf?.('terrain')?.[0]?.flora;
    return ring ? ring.fieldDensity(f) : Math.min(f.density, 12, FF_MAX / ffArea(f.shape, f.w, f.d));
  };
  const count = p => Math.max(1, Math.round(ffArea(p.shape, p.w, p.d) * effective(p)));
  const refresh = () => {
    rSp.style.display = mode.value === 'auto' ? 'none' : 'flex';
    rC1.style.display = mode.value === 'mono' || mode.value === 'mix' ? 'flex' : 'none';
    rC2.style.display = mode.value === 'mix' ? 'flex' : 'none';
    const p = params(), e = effective(p);
    info.textContent = `Densidade efetiva: ${e.toFixed(e < 1 ? 2 : 1).replace('.', ',')} flores/m² (cerca de ${count(p)} flores).`
      + (e < p.density - 0.05 ? ' Campo grande: a densidade é reduzida para não pesar.' : '') + ' Redondo usa só a largura como diâmetro.';
  };
  for (const el of [shape, w, d, dens, pal, soft, mode, species, c1, c2]) el.addEventListener('input', refresh);
  refresh();
  const content = h('div', row('Formato', shape), row('Largura (m) / diâmetro', w), row('Profundidade (m)', d), row('Densidade (flores por m²)', dens), row('Paleta', pal), row('Borda suave (m)', soft), row('Flores', mode), rSp, rC1, rC2, info);
  return modal({
    title: '🌸 Campo de flores', width: 400, content,
    buttons: [
      { label: 'Cancelar', value: null },
      { label: 'Criar aqui', primary: true, value: params },
    ],
  }).then(async v => {
    if (!v) return;
    const st = app.store;
    const seed = 1 + Math.floor(Math.random() * 99998);
    const n = count(v);
    const ent = createEntity('prop', {
      name: 'Campo de flores', primitive: 'flowerfield', params: { ...v, seed },
      position: [point.x, point.y, point.z], collider: 'none', castShadow: false, receiveShadow: true,
      surface: 'grass', noCompanions: true,
    });
    try { await st.createEntity(ent); toast(`🌸 Campo criado (cerca de ${n} flores).`, 'info'); }
    catch (err) { toast(err.message || 'Não foi possível criar o campo.', 'error'); }
  });
}
