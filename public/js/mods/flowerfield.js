// V7 W3 — Campo de flores criado pelo MESTRE. Menu de contexto do chão → "Campo de flores aqui…" → diálogo
// (formato, largura, profundidade, densidade, paleta) → cria uma entidade 'prop' com primitive 'flowerfield'
// no ponto clicado. Parâmetros depois pelo painel de propriedades (creativeFields.js). Jogador não cria: o
// servidor já recusa prop de jogador (server/handlers.js, entity.create). Primitiva: public/js/build/flowerField.js.
import { createEntity } from '../shared/entities.js';
import { h, modal, toast } from '../ui/dom.js';
import { FF_SHAPES, FF_PALETTE_LABELS, ffCount, setFlowerHeightSource, flushPendingFlowerFields } from '../build/flowerField.js';

export function install(app) {
  // relevo: a flor usa a altura do terreno (mesma função do chão: view do terreno, como a grama e as manchas de flor)
  setFlowerHeightSource((x, z) => { const v = app.scenes?.viewsOf?.('terrain')?.[0]; const y = v?.surfaceHeightAt ? v.surfaceHeightAt(x, z) : null; return Number.isFinite(y) ? y : null; });
  // campos montados antes do terreno (ordem das views ao abrir/recarregar) refazem o relevo quando ele aparece
  setInterval(() => { try { flushPendingFlowerFields(); } catch (err) { console.warn('[campo de flores] relevo', err); } }, 1000);
  app.contextMenuProviders.push(({ entity: e, point }) => {
    const st = app.store;
    if (e || !point || !st?.state || st.isSpectator || !st.isGM) return [];
    return [{ icon: '🌸', label: 'Campo de flores aqui…', action: () => flowerFieldDialog(app, point) }];
  });
}

function flowerFieldDialog(app, point) {
  const sel = (list, v) => h('select', {}, ...list.map(([id, label]) => h('option', { value: id, selected: id === v }, label)));
  const num = (v, min, max, step) => h('input', { type: 'number', value: v, min, max, step });
  const shape = sel(FF_SHAPES, 'rect'), w = num(8, 1, 60, 0.5), d = num(8, 1, 60, 0.5), dens = num(3, 0.5, 20, 0.5), pal = sel(FF_PALETTE_LABELS, 'mix');
  const info = h('div.hint', { style: { marginTop: '6px', fontSize: '12px', opacity: 0.8 } });
  const refresh = () => {
    const n = ffCount({ shape: shape.value, w: +w.value, d: +d.value, density: +dens.value });
    info.textContent = `Cerca de ${n} flores (teto 4000 por campo). V8: as espécies da paleta formam faixas de cor que se fundem, com vento e fade por distância. Redondo usa só a largura como diâmetro.`;
  };
  for (const el of [shape, w, d, dens, pal]) el.addEventListener('input', refresh);
  refresh();
  const row = (label, el) => h('label', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', margin: '4px 0', alignItems: 'center' } }, h('span', label), el);
  const content = h('div', row('Formato', shape), row('Largura (m) / diâmetro', w), row('Profundidade (m)', d), row('Densidade (flores por m²)', dens), row('Paleta', pal), info);
  return modal({
    title: '🌸 Campo de flores', width: 380, content,
    buttons: [
      { label: 'Cancelar', value: null },
      {
        label: 'Criar aqui', primary: true, value: () => ({
          shape: shape.value, w: Math.min(60, Math.max(1, +w.value || 8)), d: Math.min(60, Math.max(1, +d.value || 8)),
          density: Math.min(20, Math.max(0.5, +dens.value || 3)), palette: pal.value,
        }),
      },
    ],
  }).then(async v => {
    if (!v) return;
    const st = app.store;
    const seed = 1 + Math.floor(Math.random() * 99998);
    const ent = createEntity('prop', {
      name: 'Campo de flores', primitive: 'flowerfield', params: { ...v, seed },
      position: [point.x, point.y, point.z], collider: 'none', castShadow: false, receiveShadow: true,
      surface: 'grass', noCompanions: true,
    });
    try { await st.createEntity(ent); toast(`🌸 Campo criado (${ffCount(v)} flores).`, 'info'); }
    catch (err) { toast(err.message || 'Não foi possível criar o campo.', 'error'); }
  });
}
