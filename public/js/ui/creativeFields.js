// V5 (pedidos 48/49/22) — campos gerados a partir dos dados: parâmetros das primitivas (árvore, arbusto, letreiro,
// veículo…), campos de tipos sem formulário próprio (terreno, fogueira…), "todos os dados" de qualquer entidade/cena e
// campos em comum para edição em lote. Usado pelo inspetor (app.inspectorFieldProviders) e pelo modo criativo.
import { getPrimitive } from '../engine/primitives.js';
import { TREE_SPECIES, TREE_SEASONS, TREE_LIFE, FRUITS } from '../engine/nature.js';
import { getPath } from '../core/util.js';
import { FF_SHAPES, FF_PALETTE_LABELS } from '../build/flowerField.js';

// rótulos em português das chaves mais comuns (o resto aparece com o nome da chave)
const LABELS = {
  name: 'Nome', height: 'Altura', width: 'Largura', length: 'Comprimento', depth: 'Profundidade', size: 'Tamanho', radius: 'Raio',
  color: 'Cor', color2: 'Cor 2', bg: 'Fundo', text: 'Texto', title: 'Título', font: 'Fonte', style: 'Estilo', mode: 'Modo',
  species: 'Espécie', season: 'Estação', life: 'Ciclo de vida', fruit: 'Frutas', seed: 'Variação (semente)', wind: 'Vento',
  leafColor: 'Cor das folhas', blossomColor: 'Cor das flores', kind: 'Tipo', strength: 'Força', angle: 'Ângulo', gust: 'Rajadas',
  density: 'Densidade', flowers: 'Flores', count: 'Quantidade', intensity: 'Intensidade', animal: 'Animal', pattern: 'Desenho',
  pole: 'Mastro', w: 'Largura', d: 'Profundidade', h: 'Altura', state: 'Estado', hp: 'PV', maxHp: 'PV máximo', locked: 'Trancado',
  fuel: 'Combustível', speed: 'Velocidade', on: 'Ligado', off: 'Desligado', volume: 'Volume', opacity: 'Opacidade', rows: 'Linhas',
  cols: 'Colunas', items: 'Itens', level: 'Andar', groupId: 'Construção (grupo)', roof: 'Telhado', surface: 'Superfície', cook: 'Cozinha',
  enabled: 'Ligado', colorVariance: 'Variação de cor', maxHeight: 'Altura máxima', variant: 'Variante', label: 'Rótulo', icon: 'Ícone',
  type: 'Tipo', power: 'Potência', temp: 'Temperatura', set: 'Ajuste', fill: 'Cheio', amount: 'Quantidade', open: 'Aberto(a)',
};
export const labelFor = k => LABELS[k] || String(k).replace(/([a-z])([A-Z])/g, '$1 $2');

const opts = list => list.map(x => (Array.isArray(x) ? x : [x.id, x.label]));
// listas de valores conhecidos dos parâmetros (quando a primitiva combina)
const TREE = p => /^tree/.test(p);
const PARAM_ENUMS = [
  { key: 'species', when: TREE, options: () => opts(TREE_SPECIES) },
  { key: 'season', when: TREE, options: () => [['', '🔄 Da cena'], ...opts(TREE_SEASONS)] },
  { key: 'life', when: TREE, options: () => opts(TREE_LIFE) },
  { key: 'fruit', when: TREE, options: () => [['', '🚫 Sem frutas'], ...Object.entries(FRUITS).map(([id, f]) => [id, f.label])] },
  { key: 'kind', when: p => p === 'pack:bush', options: () => [['auto', '🔄 Pelo id (variado)'], ['deciduous', '🍂 Caducifólio (floresce)'], ['evergreen', '🌲 Perene']] },
  { key: 'mode', when: p => p === 'wind-zone', options: () => [['add', '💨 Sopra'], ['calm', '🛡️ Calmaria (abrigo)']] },
  // W3: campo de flores do mestre (build/flowerField.js)
  { key: 'shape', when: p => p === 'flowerfield', options: () => opts(FF_SHAPES) },
  { key: 'palette', when: p => p === 'flowerfield', options: () => opts(FF_PALETTE_LABELS) },
];
// parâmetros que não fazem sentido editar à mão (dados internos de crescimento/estado)
const SKIP_PARAMS = new Set(['planted']);

/** Campos do formulário para um valor qualquer (path já completo). */
function fieldFor(path, k, v, extra = {}) {
  const label = extra.label || labelFor(k);
  if (typeof v === 'boolean') return { path, label, type: 'checkbox', ...extra };
  if (typeof v === 'number') return { path, label, type: 'number', step: Math.abs(v) >= 20 ? 1 : Math.abs(v) >= 2 ? 0.1 : 0.01, ...extra };
  if (typeof v === 'string') {
    if (/^#[0-9a-f]{6}$/i.test(v)) return { path, label, type: 'color', ...extra };
    if (v.length > 300) return null;
    return { path, label, type: v.length > 50 || v.includes('\n') ? 'textarea' : 'text', rows: 3, ...extra };
  }
  if (Array.isArray(v)) {
    if ((v.length === 2 || v.length === 3) && v.every(n => typeof n === 'number')) return { path, label, type: v.length === 3 ? 'vec3' : 'vec2', step: 0.05, ...extra };
    return jsonLen(v) <= 4000 ? { path, label: label + ' (lista, JSON)', type: 'textarea', rows: 3, json: true, ...extra } : null;
  }
  if (v && typeof v === 'object') return jsonLen(v) <= 4000 ? { path, label: label + ' (JSON)', type: 'textarea', rows: 3, json: true, ...extra } : null;
  if (v === null || v === undefined) return { path, label: label + ' (vazio)', type: 'text', ...extra };
  return null;
}
function jsonLen(v) { try { return JSON.stringify(v).length; } catch { return Infinity; } }

/** Parâmetros da primitiva (e.params + padrões do registro) — árvore, arbusto, letreiro, veículo, bandeira… */
export function paramFields(e) {
  if (e?.kind !== 'prop' || !e.primitive) return null;
  const def = getPrimitive(e.primitive);
  if (!def) return null;
  const vals = { ...(def.defaults || {}), ...(e.params || {}) };
  const out = [];
  for (const [k, v] of Object.entries(vals)) {
    if (k.startsWith('_') || SKIP_PARAMS.has(k) || /[.\s]/.test(k)) continue;
    const path = 'params.' + k;
    const en = PARAM_ENUMS.find(x => x.key === k && x.when(e.primitive));
    // o valor padrão do registro aparece no formulário (o inspetor preenche "default" quando a entidade não tem)
    const dflt = def.defaults && k in def.defaults ? def.defaults[k] : undefined;
    const f = en ? { path, label: labelFor(k), type: 'select', options: en.options(), default: dflt } : fieldFor(path, k, v, dflt !== undefined ? { default: dflt } : {});
    if (f) out.push(f);
  }
  return out.length ? [{ section: `🧩 Parâmetros — ${def.label || e.primitive}` }, ...out] : null;
}

/** Campos de tipos/módulos sem formulário próprio no inspetor (terreno, fogueira, veículo…). */
export function kindFields(e, app) {
  if (!e) return null;
  if (e.kind === 'terrain') return terrainFields(app);
  const out = [];
  const t = e.interact?.type;
  if (e.kind === 'prop' && t === 'fire') {
    out.push({ section: '🔥 Fogo' },
      { type: 'button', text: e.interact.state === 'off' ? '🔥 Acender (luz e chamas juntas)' : '💨 Apagar', action: () => app.interaction.interactWith(app.store.entity(e.id) || e) },
      { path: 'interact.cook', label: 'Dá para cozinhar aqui', type: 'checkbox' });
  }
  if (e.kind === 'prop' && t === 'vehicle') {
    out.push({ section: '🚗 Veículo' },
      { path: 'interact.hp', label: 'PV do veículo', type: 'number', step: 1 },
      { path: 'interact.maxHp', label: 'PV máximo', type: 'number', step: 1 },
      { type: 'button', text: '🧬 Estado de direção (combustível, chave, vidros…) em "Todos os dados"', action: () => app.creative?.openData?.(e.id) });
  }
  if (e.kind === 'prop' && e.groupId) out.push({ section: '🏠 Construção' }, { type: 'button', text: '🏠 Selecionar a construção inteira', action: () => app.creative?.selectGroup?.(e.groupId) });
  return out.length ? out : null;
}

/** Terreno: grama (quantidade, altura, cores…) + atalhos do pincel. */
export function terrainFields(app) {
  return [
    { section: '🏔️ Terreno' },
    { type: 'button', text: '🖌️ Pincel: relevo, estradas, pintura, cortar/repor grama (Y)', action: () => app.creative?.useTool?.('terrain') },
    { type: 'button', text: '📐 Tamanho da área do terreno…', action: () => app.terrain?.tool?.askArea?.() },
    // V9 (4.2): aba "Flora" do mestre (zonas de cor e flores)
    { type: 'button', text: '🌾 Editor de flora', action: () => { const i = app.sideTabs?.buttons.findIndex(b => b.title === 'Flora') ?? -1; if (i < 0) { app.toast?.('Editor de flora indisponível nesta mesa', 'info', 2500); return; } app.toggleSidebar?.(false); app.sideTabs.select(i); } },
    { path: 'maxHeight', label: 'Altura máxima do relevo (m)', type: 'number', step: 0.5, hint: 'Mudar aqui achata/estica o relevo pintado' },
    { section: '🌾 Grama e flores do chão' },
    { path: 'grass.enabled', label: 'Mostrar grama', type: 'checkbox', default: true },
    { path: 'grass.density', label: 'Densidade', type: 'range', min: 0, max: 60, step: 1, default: 22 },
    { path: 'grass.height', label: 'Altura (m)', type: 'range', min: 0.08, max: 1.6, step: 0.02, default: 0.35 },
    { path: 'grass.width', label: 'Largura', type: 'range', min: 0.4, max: 3, step: 0.05, default: 1 },
    { path: 'grass.colorVariance', label: 'Variação de cor', type: 'range', min: 0, max: 0.6, step: 0.01, default: 0.25 },
    { path: 'grass.wind', label: 'Vento', type: 'range', min: 0, max: 2, step: 0.05, default: 0.6 },
    { path: 'grass.flowers', label: 'Flores', type: 'range', min: 0, max: 0.3, step: 0.01, default: 0.05 },
    { path: 'grass.color', label: 'Cor da grama', type: 'color', default: '#4c7a31' },
  ];
}

/** Caminhos que um conjunto de campos já cobre. */
export function coveredPaths(fields) {
  const s = new Set();
  for (const f of fields || []) if (f?.path) s.add(f.path);
  return s;
}

/**
 * "Todos os dados": um campo para cada valor do objeto que os formulários curados não cobrem (números, textos,
 * cores, vetores; listas/objetos pequenos em JSON). Blocos grandes (pintura do terreno, decalques…) ficam de fora.
 * Devolve { fields, skipped: [caminhos grandes demais] }.
 */
export function dataFields(obj, { exclude = new Set(), skipTop = ['id', 'kind', 'entities'], maxDepth = 3 } = {}) {
  const fields = [], skipped = [];
  const walk = (o, prefix, depth) => {
    for (const [k, v] of Object.entries(o || {})) {
      const path = prefix ? prefix + '.' + k : k;
      if ((!prefix && skipTop.includes(k)) || k.startsWith('_') || /[.\s]/.test(k) || exclude.has(path)) continue;
      if (path === 'grass.zones' || path === 'grass.flowerMix') continue; // V9 (4.2): têm editor próprio (aba Flora)
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const n = Object.keys(v).length;
        if (depth < maxDepth && n > 0 && n <= 40) {
          // objeto parcialmente coberto pelos formulários: mostra só o que falta
          const before = fields.length;
          fields.push({ section: '▸ ' + path });
          walk(v, path, depth + 1);
          if (fields.length === before + 1) fields.pop();
          continue;
        }
        if (n === 0) continue;
      }
      const f = fieldFor(path, k, v);
      if (f) fields.push(f); else skipped.push(path);
    }
  };
  walk(obj, '', 0);
  return { fields, skipped };
}

/** Converte em texto JSON os valores dos campos marcados json (para mostrar no formulário). */
export function jsonView(view, fields) {
  for (const f of fields) {
    if (!f.json) continue;
    const parts = f.path.split('.');
    let o = view;
    for (let i = 0; i < parts.length - 1 && o; i++) o = o[parts[i]];
    const k = parts.at(-1);
    if (o && o[k] && typeof o[k] === 'object') o[k] = JSON.stringify(o[k]);
  }
  return view;
}

/**
 * Edição em lote: campos (do inspetor + parâmetros) presentes em TODOS os selecionados, com o mesmo tipo.
 * Fora: posição/pontos (cada um tem o seu), botões e campos personalizados. mixed = caminhos com valores diferentes.
 * ents = um representante de cada tipo (os campos dependem só do tipo); all = todos os selecionados.
 */
export function batchFields(ents, fieldsOf, all = ents) {
  if (!ents.length) return { fields: [], mixed: new Set() };
  const NO = new Set(['position', 'a', 'b', 'actorId', 'ownerIds', 'name', 'target', 'attachTo']);
  const lists = ents.map(e => (fieldsOf(e) || []).filter(f => f.path && !NO.has(f.path) && f.type !== 'button' && f.type !== 'custom' && !f.json));
  const [first, ...rest] = lists;
  const fields = [];
  for (const f of first) {
    if (!rest.every(l => l.some(g => g.path === f.path && (g.type || 'text') === (f.type || 'text')))) continue;
    fields.push({ ...f });
  }
  // parâmetros da peça primeiro (espécie, estação, cor…): é o que mais se edita em lote
  fields.sort((x, y) => (y.path.startsWith('params.') ? 1 : 0) - (x.path.startsWith('params.') ? 1 : 0));
  const mixed = new Set();
  for (const f of fields) {
    const v0 = JSON.stringify(getPath(all[0], f.path) ?? null);
    if (all.some(e => JSON.stringify(getPath(e, f.path) ?? null) !== v0)) mixed.add(f.path);
  }
  return { fields, mixed };
}
