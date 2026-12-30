// V9 (4.2): aba "Flora" do mestre (zonas de cor da grama e tipos de flores). Só interface: as ações ficam no editor
// (mods/floraEditor.js), recebido como `ed`. A aba é montada uma vez só; cada seção se refaz apenas quando os dados dela
// mudam (senão o seletor de cor e o controle deslizante perderiam o foco no meio do ajuste).
import { FLORA_CATALOG, drawSpeciesIcon } from '../../build/floraArchetypes.js';
import { h, clear } from '../dom.js';
import { FLORA_PRESETS, MAX_ZONES } from '../../shared/floraSpec.js';

export const SHAPE_BUTTONS = [
  ['all', '🗺️', 'Mapa inteiro'], ['circle', '⭕', 'Círculo'], ['rect', '▭', 'Retângulo'], ['poly', '⬠', 'Contorno'], ['stroke', '🖌️', 'Pincel'],
];
export const MODE_BUTTONS = [['auto', 'Como no mapa'], ['none', 'Nenhuma'], ['mono', 'Uma cor só'], ['mix', 'Mistura'], ['species', 'Espécies']];
const SPREADS = [['even', 'Espalhadas'], ['carpet', 'Tapete'], ['bands', 'Faixas que se fundem']];
const HINTS = {
  circle: 'Arraste do centro para fora.', rect: 'Arraste de um canto ao outro.', stroke: 'Arraste pintando a faixa.',
  poly: 'Clique nos cantos; Enter ou clique no 1º ponto fecha; Esc cancela.',
  split: 'Arraste uma linha atravessando a zona.', field: 'Clique no mapa onde o campo deve ficar.',
};

/** Controles da ferramenta 'flora-zona' (barra de opções da ferramenta). */
export function renderToolOptions(ed, box) {
  box.append(h('span.hint', HINTS[ed.mode] || ''));
  if (ed.mode === 'stroke') box.append(slider('Raio do pincel', 0.5, 20, 0.5, ed.brush, v => { ed.brush = v; }, v => v + ' m'));
  if (ed.mode === 'poly') box.append(h('button.mini', { onclick: () => ed.closePoly() }, 'Fechar contorno'));
  box.append(h('button.mini', { onclick: () => ed.release() }, 'Cancelar'));
}

// ---------------------------------------------------------------- controles
const blur = e => e.target.blur?.();   // devolve o Ctrl+Z ao mapa (atalhos ignoram campos com foco)

function slider(label, min, max, step, value, onInput, fmt = v => String(v)) {
  const out = h('span.fl-val', fmt(value));
  return h('label.fl-row', h('span', label),
    h('input', { type: 'range', min, max, step, value, oninput: e => { const v = Number(e.target.value); out.textContent = fmt(v); onInput(v); }, onchange: blur }), out);
}
const color = (value, onInput, title) => h('input', { type: 'color', value, title, oninput: e => onInput(e.target.value), onchange: blur });
const swatch = c => h('span.fl-swatch', { style: { background: c } });

// ícones das espécies: desenhados uma vez (a partir da própria geometria) e copiados
const icons = new Map();
function speciesIcon(id, size = 44) {
  const c = h('canvas.fl-icon', { width: size, height: size });
  const ctx = c.getContext?.('2d');
  if (!ctx) return c;
  try {
    let src = icons.get(id);
    if (!src) { src = h('canvas', { width: size, height: size }); drawSpeciesIcon(src.getContext('2d'), id, size); icons.set(id, src); }
    ctx.drawImage(src, 0, 0);
  } catch (e) { console.warn('[flora] ícone', id, e); }
  return c;
}

/** Bloco de flores (zona escolhida ou mapa inteiro). `mix` = FlowerMix|null; set(mix, contínuo). */
function flowerBlock(ed, mix, set, rebuild) {
  const mode = mix?.mode || 'auto';
  const cur = mix || { mode: 'auto', sp: [], cols: [], dens: 1.5, spread: 'even' };
  const change = (patch, live) => { Object.assign(cur, patch); set(cur, live); };
  const modes = h('div.fl-btns', ...MODE_BUTTONS.map(([id, label]) => h('button.mini' + (id === mode ? '.primary' : ''), {
    dataset: { mode: id }, onclick: () => { set(ed.mixForMode(mix, id), false); rebuild(); },
  }, label)));
  const box = h('div', modes);
  if (mode === 'auto' || mode === 'none') return box;

  box.append(h('div.fl-grid', ...FLORA_CATALOG.map(s => h('button.fl-species' + (cur.sp.includes(s.id) ? '.on' : ''), {
    title: s.label + (s.leaf ? ' (folhagem)' : s.water ? ' (só na água)' : ''), dataset: { species: s.id },
    onclick: () => { const sp = cur.sp.includes(s.id) ? cur.sp.filter(x => x !== s.id) : [...cur.sp, s.id].slice(-24); change({ sp }); rebuild(); },
  }, speciesIcon(s.id), h('small', s.label)))));
  if (!cur.sp.length) box.append(h('div.hint', 'Sem espécie escolhida: valem as do bioma do mapa.'));

  if (mode === 'mono') box.append(h('label.fl-row', h('span', 'Cor'), color(cur.cols[0] || '#d9241a', v => change({ cols: [v, ...cur.cols.slice(1)] }, true), 'Cor de todas as flores')));
  if (mode === 'mix') {
    box.append(h('div.fl-row', h('span', 'Cores'), h('div.fl-cols',
      ...cur.cols.map((c, i) => h('span.fl-col',
        color(c, v => { const cols = [...cur.cols]; cols[i] = v; change({ cols }, true); }, 'Cor ' + (i + 1)),
        h('button.mini', { title: 'Tirar esta cor', onclick: () => { change({ cols: cur.cols.filter((_, k) => k !== i) }); rebuild(); } }, '×'))),
      cur.cols.length < 12 ? h('button.mini', { title: 'Acrescentar cor', onclick: () => { change({ cols: [...cur.cols, ['#d9241a', '#f2c230', '#f7f3ea', '#8f5fd0', '#3f63d8'][cur.cols.length % 5]] }); rebuild(); } }, '+ cor') : null)));
    if (!cur.cols.length) box.append(h('div.hint', 'Sem cores escolhidas: cada espécie usa as suas.'));
  }

  const eff = h('div.hint');
  const showEff = () => {
    const e = ed.density(cur);
    eff.textContent = e === null ? `Densidade pedida: ${cur.dens} flores/m² (o limite da qualidade gráfica vale por cima)`
      : `Densidade pedida: ${cur.dens} · efetiva nesta qualidade: ${e.toFixed(1)} flores/m²`;
  };
  box.append(slider('Densidade', 0, 6, 0.1, cur.dens, v => { change({ dens: v }, true); showEff(); }, v => v.toFixed(1)), eff);
  showEff();
  box.append(h('label.fl-row', h('span', 'Distribuição'), h('select', { onchange: e => { change({ spread: e.target.value }); blur(e); } },
    ...SPREADS.map(([v, l]) => h('option', { value: v, selected: v === cur.spread }, l)))));
  return box;
}

// ---------------------------------------------------------------- aba
export function renderFloraPanel(ed, el) {
  const section = (title) => {
    const head = h('div.fl-title', title), body = h('div.fl-body'), box = h('div.fl-section', head, body);
    return { box, head, body, sig: null };
  };
  const S = { zones: section('Zonas'), add: section('Nova zona'), look: section('Cor'), flowers: section('Flores'), map: section('Mapa inteiro'), field: section('Campo de flores solto') };
  const hint = h('div.hint', 'Esta cena ainda não tem terreno: ele é criado junto com a primeira zona.');
  clear(el).append(h('div.fl-panel', hint, ...Object.values(S).map(s => s.box)));

  const update = (s, sig, build) => { if (s.sig === sig) return; s.sig = sig; clear(s.body); s.body.append(...build().filter(Boolean)); };
  const redo = s => () => { s.sig = null; refresh(); };

  function zoneRow({ id, z }, i, n) {
    const btn = (icon, title, act, fn, off) => h('button.mini', { title, dataset: { act }, disabled: !!off, onclick: ev => { ev.stopPropagation(); fn(); } }, icon);
    return h('div.fl-zone' + (ed.sel === id ? '.sel' : '') + (z.off ? '.off' : ''), { dataset: { zone: id }, onclick: () => ed.select(ed.sel === id ? null : id) },
      swatch(z.c1), swatch(z.c2), h('span.fl-name', z.n),
      btn(z.off ? '🚫' : '👁️', z.off ? 'Mostrar' : 'Esconder', 'eye', () => ed.toggle(id)),
      btn('▲', 'Subir (fica por cima)', 'up', () => ed.move(id, 1), i === 0),
      btn('▼', 'Descer', 'down', () => ed.move(id, -1), i === n - 1),
      btn('⧉', 'Duplicar', 'dup', () => ed.duplicate(id)),
      btn('✂️', 'Dividir (arraste uma linha sobre a zona)', 'split', () => ed.startDraw('split', id)),
      btn('🗑', 'Remover', 'del', () => ed.remove(id)),
    );
  }

  function refresh() {
    const list = ed.entries();
    if (ed.sel && !list.some(q => q.id === ed.sel)) ed.sel = null;
    const picked = list.find(q => q.id === ed.sel) || null;
    const z = picked?.z || null;
    hint.style.display = ed.view() ? 'none' : '';

    S.zones.head.textContent = `Zonas (${list.length}/${MAX_ZONES})`;
    update(S.zones, JSON.stringify([ed.sel, list.map(q => [q.id, q.z.n, q.z.c1, q.z.c2, q.z.off])]), () => (list.length
      ? list.map((q, i) => zoneRow(q, i, list.length))
      : [h('div.hint', 'Nenhuma zona. Crie uma abaixo.')]));

    update(S.add, String(ed.drawing()), () => [h('div.fl-btns', ...SHAPE_BUTTONS.map(([id, icon, label]) => h('button.mini' + (ed.drawing() === id ? '.primary' : ''), {
      dataset: { shape: id }, onclick: () => { if (id === 'all') ed.createAll(); else ed.startDraw(id); },
    }, `${icon} ${label}`)))]);

    // cor: da zona escolhida; sem escolha, o padrão da próxima zona nova
    const look = z || ed.style;
    S.look.head.textContent = z ? `Cor — ${z.n}` : 'Cor da próxima zona';
    const lookSig = () => JSON.stringify([ed.sel, ...['n', 'c1', 'c2', 'm', 'sc', 'f', 'k'].map(k => (ed.current() || ed.style)[k])]);
    const set = (patch, live) => { ed.setLook(patch, live); S.look.sig = lookSig(); };
    update(S.look, lookSig(), () => [
      h('div.fl-presets', ...FLORA_PRESETS.map(p => h('button.fl-preset', {
        title: p.label, dataset: { preset: p.id }, onclick: () => { set({ c1: p.c1, c2: p.c2 }); redo(S.look)(); },
      }, swatch(p.c1), swatch(p.c2), h('small', p.label)))),
      z ? h('label.fl-row', h('span', 'Nome'), h('input', { type: 'text', value: z.n, maxLength: 40, onchange: e => { set({ n: e.target.value.trim() || 'Zona' }); blur(e); } })) : null,
      h('label.fl-row', h('span', 'Cores'), color(look.c1, v => set({ c1: v }, true), 'Cor 1'), color(look.c2, v => set({ c2: v }, true), 'Cor 2 (manchas)')),
      slider('Mistura', 0, 1, 0.05, look.m, v => set({ m: v }, true), v => Math.round(v * 100) + '%'),
      slider('Manchas', 0.5, 40, 0.5, look.sc, v => set({ sc: v }, true), v => v + ' m'),
      slider('Borda suave', 0, 20, 0.5, look.f, v => set({ f: v }, true), v => v + ' m'),
      slider('Força', 0, 1, 0.05, look.k, v => set({ k: v }, true), v => Math.round(v * 100) + '%'),
    ]);

    S.flowers.head.textContent = z ? `Flores — ${z.n}` : 'Flores';
    const flSig = () => JSON.stringify([ed.sel, ed.current()?.fl ?? null]);
    update(S.flowers, flSig(), () => (z
      ? [flowerBlock(ed, z.fl, (m, live) => { ed.setFlowers(m, live); S.flowers.sig = flSig(); }, redo(S.flowers))]
      : [h('div.hint', 'Escolha uma zona na lista para mudar as flores só dela.')]));

    const mapSig = () => JSON.stringify(ed.mapMix());
    update(S.map, mapSig(), () => [flowerBlock(ed, ed.mapMix(), (m, live) => { ed.setMapFlowers(m, live); S.map.sig = mapSig(); }, redo(S.map))]);

    update(S.field, String(ed.drawing() === 'field'), () => [
      h('button.mini' + (ed.drawing() === 'field' ? '.primary' : ''), { dataset: { act: 'field' }, onclick: () => ed.startDraw('field') }, '🌸 Criar campo de flores…'),
      h('div.hint', 'Um objeto de flores que pode ser movido e apagado como os outros.'),
    ]);
  }
  refresh();
  return refresh;
}
