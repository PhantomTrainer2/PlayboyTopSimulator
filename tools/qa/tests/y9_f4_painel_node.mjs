// V9 (4.2): aba "Flora" do mestre sem navegador: mods/floraEditor.js (lógica, envio, desfazer com o Store real, ferramenta)
// e ui/panels/floraPanel.js (montada num DOM mínimo simulado). No último commit reprova (os módulos não existem).
// Uso: node tools/qa/tests/y9_f4_painel_node.mjs
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = new URL('../../../', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === 'three') return { url: ${JSON.stringify(new URL('node_modules/three/build/three.module.js', root).href)}, shortCircuit: true };
    return next(spec, ctx);
  }`), pathToFileURL('./'));

const out = { pass: false, falhas: [], medidas: {} };
const ok = (cond, nome, extra) => { if (!cond) out.falhas.push(extra === undefined ? nome : nome + ': ' + JSON.stringify(extra)); };
const done = () => { out.pass = !out.falhas.length; console.log(JSON.stringify(out, null, 1)); process.exit(out.pass ? 0 : 1); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- DOM mínimo
class Node_ { }
class El extends Node_ {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase(); this.childNodes = []; this.style = {}; this.dataset = {}; this.attrs = {}; this.listeners = {}; this.className = ''; this._text = '';
    const el = this, list = () => el.className.split(/\s+/).filter(Boolean);
    this.classList = {
      add: (...c) => { el.className = [...new Set([...list(), ...c])].join(' '); }, remove: (...c) => { el.className = list().filter(x => !c.includes(x)).join(' '); },
      contains: c => list().includes(c),
    };
  }
  get firstChild() { return this.childNodes[0] || null; }
  appendChild(c) { this.childNodes.push(c); c.parentNode = this; return c; }
  append(...cs) { for (const c of cs) this.appendChild(c instanceof Node_ ? c : textNode(String(c))); }
  removeChild(c) { this.childNodes.splice(this.childNodes.indexOf(c), 1); return c; }
  setAttribute(k, v) { this.attrs[k] = v; this[k] = v; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter(f => f !== fn); }
  set textContent(v) { this.childNodes = []; this._text = String(v); }
  get textContent() { return this._text + this.childNodes.map(c => c.textContent).join(''); }
  blur() { }
  getContext() { return null; }
  fire(type, value) { const ev = { target: this, stopPropagation() { }, preventDefault() { } }; if (value !== undefined) this.value = value; for (const f of this.listeners[type] || []) f(ev); }
  all(pred, acc = []) { if (pred(this)) acc.push(this); for (const c of this.childNodes) c.all?.(pred, acc); return acc; }
}
const textNode = t => Object.assign(new Node_(), { textContent: t });
const winListeners = [];
const observers = [];
globalThis.Node = Node_;
globalThis.document = { createElement: t => new El(t), createTextNode: textNode, body: new El('body'), activeElement: null, addEventListener() { } };
globalThis.window = {
  addEventListener: (t, fn) => winListeners.push([t, fn]),
  removeEventListener: (t, fn) => { const i = winListeners.findIndex(w => w[0] === t && w[1] === fn); if (i >= 0) winListeners.splice(i, 1); },
};
globalThis.MutationObserver = class { constructor(fn) { this.fn = fn; observers.push(this); } observe() { } };
const press = key => { for (const [t, fn] of [...winListeners]) if (t === 'keydown') fn({ key, preventDefault() { }, stopImmediatePropagation() { } }); };

// relógio do histórico (o Store junta edições com menos de 1,5 s): avança à mão entre as ações
let clock = 1e12;
Date.now = () => clock;

let E, S, THREE, Store, util, ARCH;
try {
  E = await import(new URL('public/js/mods/floraEditor.js', root).href);
  S = await import(new URL('public/js/shared/floraSpec.js', root).href);
  ({ Store } = await import(new URL('public/js/state/store.js', root).href));
  util = await import(new URL('public/js/core/util.js', root).href);
  ARCH = await import(new URL('public/js/build/floraArchetypes.js', root).href);
  THREE = await import('three');
} catch (e) { out.falhas.push('módulos ausentes: ' + e.message); done(); }

/** App falso com o Store de verdade; o socket faz o papel do servidor (aplica e devolve entity.updated). */
function makeApp() {
  const handlers = {}, sent = [], toasts = [], previews = [];
  const socket = {
    on: (t, fn) => { handlers[t] = fn; },
    request: async (type, msg) => {
      if (type !== 'entity.update') return {};
      for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
        const data = JSON.parse(JSON.stringify(u.changes));
        sent.push(data);
        await null;
        handlers['entity.updated']({ sceneId: msg.sceneId, id: u.id, changes: data });
      }
      return {};
    },
  };
  const store = new Store(socket);
  const terrain = { id: 't1', kind: 'terrain', size: 64, grass: { density: 22, color: '#4c7a31' } };
  store.state = { id: 'r', scenes: { s1: { id: 's1', entities: { t1: terrain } } } };
  store.viewSceneId = 's1';
  const view = { e: terrain, minX: -32, minZ: -32, size: 64, surfaceHeightAt: () => 0, flora: { densLimit: a => (a === 'cover' ? 1 : 3) }, _applyGrassSettings: g => previews.push(g) };
  const tools = new Map();
  const interaction = {
    tool: 'select', customTools: tools,
    registerTool: d => tools.set(d.id, d),
    setTool(id) { const p = tools.get(this.tool); if (p && this.tool !== id) p.onDeactivate?.(); this.tool = id; tools.get(id)?.onActivate?.(); },
  };
  const scene = new THREE.Scene();
  let flowers = 0;
  const app = {
    store, interaction, extraPanels: [], toast: (m, t) => toasts.push([m, t]), engine: { scene, camera: { position: new THREE.Vector3(0, 10, 10) } },
    scenes: { viewsOf: k => (k === 'terrain' && app.hasTerrain ? [view] : []), groundPoint: () => null, on() { } },
    terrain: { tool: { _hit: ndc => ({ x: ndc.x, z: ndc.z }), _ensureTerrain: async () => { app.hasTerrain = true; return view; } } },
    contextMenuProviders: [() => [], () => [{ label: 'Campo de flores aqui…', action: () => flowers++ }]],
    hasTerrain: true, sent, toasts, previews, view, terrainEnt: terrain, flowerCalls: () => flowers,
  };
  E.install(app);
  return app;
}
const grassOf = app => JSON.parse(JSON.stringify(app.terrainEnt.grass));
const zonesOf = app => E.zoneEntries(app.terrainEnt.grass.zones);
const settle = async () => { await wait(5); clock += 2000; };
const B0 = { button: 0, buttons: 1 };
const drag = (app, a, b) => {
  const t = app.interaction.customTools.get('flora-zona');
  t.onPointerDown(B0, { x: a[0], z: a[1] });
  t.onPointerMove(B0, { x: b[0], z: b[1] });
  t.onPointerUp({ button: 0 });
};

// ---------------------------------------------------------------- registro
{
  const app = makeApp();
  const p = app.extraPanels[0], t = app.interaction.customTools.get('flora-zona');
  ok(app.extraPanels.length === 1 && p.id === 'flora' && p.label === 'Flora' && p.gm === true && !p.player, 'aba só do mestre, rótulo Flora', p);
  ok(t && t.gm === true, 'ferramenta só do mestre');
}

// ---------------------------------------------------------------- lógica pura
{
  let zones = {};
  for (let i = 0; i < 24; i++) Object.assign(zones, unkey(E.addZone(zones, { s: 'circle', p: [[i, 0]] }).changes));
  function unkey(ch) { return Object.fromEntries(Object.entries(ch).map(([k, v]) => [k.slice('grass.zones.'.length), v])); }
  ok(E.zoneEntries(zones).length === 24, '24 zonas aceitas', E.zoneEntries(zones).length);
  ok(E.addZone(zones, { s: 'circle', p: [[0, 0]] }) === null, '25ª recusada');
  const any = Object.keys(zones)[0];
  ok(E.duplicateZone(zones, any) === null, '25ª por duplicar recusada');
  ok(E.splitChanges(zones, any, [0, -50], [0, 50]).error === 'limit', '25ª por dividir recusada', E.splitChanges(zones, any, [0, -50], [0, 50]));
  ok(Object.keys(zones).every(id => /^z[a-z0-9]{6}$/.test(id)), 'ids z + 6', Object.keys(zones).slice(0, 3));

  const tied = { za: S.normZone({ s: 'all', o: 1 }), zb: S.normZone({ s: 'all', o: 1 }) };
  const before = E.zoneEntries(tied).map(q => q.id);
  const ch = E.moveZone(tied, before[1], 1);
  for (const [k, v] of Object.entries(ch)) tied[k.slice(12)] = v;
  ok(E.zoneEntries(tied)[0].id === before[1], 'subir com ordem empatada', E.zoneEntries(tied));
  ok(E.moveZone(tied, before[1], 1) === null, 'topo não sobe');

  const long = Array.from({ length: 900 }, (_, i) => [i * 0.4, 0]);
  const thin = E.thinPath(long, 1);
  ok(thin.length <= 200 && thin[0][0] === 0 && thin[thin.length - 1][0] === long[899][0], 'traço longo afinado sem perder o fim', [thin.length, thin[thin.length - 1]]);

  const all = S.normZone({ s: 'all' });
  const [a, b] = S.splitZone(all, [-10, -20], [15, 30]);
  const inside = loop => loop.length > 3 && loop.every(([x, z]) => x >= -32.01 && x <= 32.01 && z >= -32.01 && z <= 32.01);
  ok(inside(E.outlineLoop(a, [-32, -32, 32, 32])) && inside(E.outlineLoop(b, [-32, -32, 32, 32])), 'contorno de mapa dividido fica no terreno');
  for (const z of [all, S.normZone({ s: 'circle', p: [[0, 0]], r: 5 }), S.normZone({ s: 'rect', p: [[0, 0]], a: 30 }), S.normZone({ s: 'stroke', p: [[0, 0], [8, 0], [8, 8]], r: 2 }), S.normZone({ s: 'stroke', p: [[0, 0]], r: 2 })]) {
    const l = E.outlineLoop(z, [-32, -32, 32, 32]);
    ok(l.length > 4 && l.length < 1600 && l.every(p => p.every(Number.isFinite)), 'contorno ' + z.s, l.length);
  }

  // densidade efetiva: a mesma conta do anel
  const { FloraRing } = await import(new URL('public/js/engine/floraRing.js', root).href);
  const limit = arch => (arch === 'cover' ? 1 : arch === 'bouquet' ? 2 : 4);
  for (const sp of [['poppy'], ['poppy', 'clover'], ['poppy', 'daisy', 'lily', 'lotus'], ['fern']]) {
    const mix = S.normMix({ mode: 'species', sp, dens: 6 });
    const real = FloraRing.prototype._mixPlan.call({ densLimit: limit, biomeId: 'x', biome: { zones: [] } }, mix).dens;
    const got = E.effectiveDensity(mix, ARCH.FLORA_CATALOG, limit);
    ok(Math.abs(real - got) < 1e-9, 'densidade efetiva = anel ' + sp.join('+'), [real, got]);
  }
  ok(E.effectiveDensity(S.normMix({ mode: 'none' }), ARCH.FLORA_CATALOG, limit) === 0, 'nenhuma = 0');
}

// ---------------------------------------------------------------- ações, uma mensagem cada, e desfazer/refazer
{
  const app = makeApp(), ed = app.floraEditor;
  const snaps = [grassOf(app)];
  const step = async (nome, fn, msgs = 1, keys = null) => {
    const n = app.sent.length;
    await fn();
    await settle();
    ok(app.sent.length - n === msgs, nome + ': mensagens', app.sent.length - n);
    if (keys !== null) ok(Object.keys(app.sent[app.sent.length - 1] || {}).length === keys, nome + ': chaves', app.sent[app.sent.length - 1]);
    snaps.push(grassOf(app));
  };
  await step('mapa inteiro', () => ed.create('all'), 1, 1);
  const base = ed.sel;
  await step('círculo', () => ed.create('circle', { p: [[0, 0]], r: 8 }), 1, 1);
  const circ = ed.sel;
  await step('modelo de cor', () => ed.setLook({ c1: '#a5662a', c2: '#7d7a2c' }), 1, 1);
  ok(app.terrainEnt.grass.zones[circ].c1 === '#a5662a', 'cor aplicada');
  await step('flores da zona', () => ed.setFlowers(ed.mixForMode(null, 'mono')), 1, 1);
  ok(app.terrainEnt.grass.zones[circ].fl.cols[0] === '#d9241a' && app.terrainEnt.grass.zones[circ].fl.sp[0] === 'poppy', '"Uma cor só" nasce com cor e espécie', app.terrainEnt.grass.zones[circ].fl);
  await step('descer', () => ed.move(circ, -1), 1, 2);
  ok(zonesOf(app)[1].id === circ, 'desceu');
  await step('esconder', () => ed.toggle(circ), 1, 1);
  ok(app.terrainEnt.grass.zones[circ].off === true, 'escondida');
  await step('duplicar', () => ed.duplicate(circ), 1, 1);
  await step('dividir', () => ed.split(base, [0, -40], [0, 40]), 1, 2);
  ok(zonesOf(app).length === 4, '4 zonas depois de dividir', zonesOf(app).length);
  await step('remover', () => ed.remove(circ), 1, 1);
  ok(!(circ in app.terrainEnt.grass.zones), 'chave removida');
  await step('flores do mapa', () => ed.setMapFlowers(ed.mixForMode(null, 'species')), 1, 1);
  await step('flores do mapa: como no mapa', () => ed.setMapFlowers(null), 1, 1);

  const nz = g => JSON.stringify({ zones: Object.entries(g.zones || {}).sort(), mix: g.flowerMix ?? null });
  let undone = 0;
  for (let i = snaps.length - 2; i >= 0; i--) {
    await app.store.undo(); await wait(2);
    ok(nz(grassOf(app)) === nz(snaps[i]), 'Ctrl+Z passo ' + (i + 1));
    undone++;
  }
  for (let i = 1; i < snaps.length; i++) { await app.store.redo(); await wait(2); ok(nz(grassOf(app)) === nz(snaps[i]), 'Ctrl+Y passo ' + i); }
  out.medidas.passosDesfeitos = undone;

  // 25ª pelo controlador, com aviso
  while (zonesOf(app).length < 24) { ed.create('circle', { p: [[1, 1]], r: 2 }); await settle(); }
  const n = app.sent.length;
  await ed.create('circle', { p: [[2, 2]], r: 2 }); ed.duplicate(ed.sel); ed.split(ed.sel, [1, -40], [1, 40]); await settle();
  ok(zonesOf(app).length === 24 && app.sent.length === n && app.toasts.filter(t => /Limite de 24/.test(t[0])).length === 3, '25ª recusada com aviso', [zonesOf(app).length, app.sent.length - n, app.toasts.slice(-3)]);
}

// limite respeitado mesmo com cliques mais rápidos que a resposta do servidor
{
  const app = makeApp(), ed = app.floraEditor;
  for (let i = 0; i < 30; i++) ed.create('circle', { p: [[i, 0]], r: 2 });   // sem esperar
  await wait(60);
  ok(zonesOf(app).length === 24, 'rajada não passa de 24', zonesOf(app).length);
}

// ---------------------------------------------------------------- prévia contínua
{
  const app = makeApp(), ed = app.floraEditor;
  await ed.create('circle', { p: [[0, 0]], r: 6 }); await settle();
  const id = ed.sel, orig = app.terrainEnt.grass.zones[id].f, n = app.sent.length;
  const patches = app.terrainEnt.grass.flowerPatches = [{ x: 0, z: 0, r: 3, colors: ['#ff2a1a'] }];
  for (const f of [4, 5, 7, 9]) ed.setLook({ f }, true);
  ok(app.terrainEnt.grass.zones[id].f === orig && app.sent.length === n, 'prévia não mexe no store nem envia');
  await wait(140);
  ok(app.previews.length && app.previews[app.previews.length - 1].zones[id].f === 9, 'prévia local em ~100 ms');
  ok(app.sent.length === n, 'ainda não enviou antes de 250 ms');
  ok(app.previews.at(-1).flowerPatches === patches && app.terrainEnt.grass.flowerPatches === patches, 'prévia não copia as manchas de flor (não as refaz)');
  await wait(220);
  ok(app.sent.length === n + 1 && app.terrainEnt.grass.zones[id].f === 9, 'um envio só depois de parar', app.sent.length - n);
  clock += 2000;
  await app.store.undo(); await wait(2);
  ok(app.terrainEnt.grass.zones[id].f === orig, 'desfazer volta ao valor anterior ao arrasto', app.terrainEnt.grass.zones[id].f);
}

// ---------------------------------------------------------------- ferramenta
{
  const app = makeApp(), ed = app.floraEditor;
  app.hasTerrain = false;   // cena sem terreno: o desenho não se perde
  ed.startDraw('circle'); ok(app.interaction.tool === 'flora-zona', 'ferramenta ligada');
  drag(app, [0, 0], [3, 4]); await wait(20);
  let z = zonesOf(app)[0]?.z;
  ok(app.hasTerrain && z?.s === 'circle' && Math.abs(z.r - 5) < 0.01, 'arrastar cria círculo (criando o terreno)', z);
  ok(app.interaction.tool === 'select', 'ferramenta solta depois de criar');
  ed.startDraw('rect'); drag(app, [0, 0], [10, 6]); await wait(20);
  z = zonesOf(app)[0].z; ok(z.s === 'rect' && z.w === 10 && z.d === 6 && z.p[0][0] === 5 && z.p[0][1] === 3, 'arrastar cria retângulo', z);
  ed.brush = 3; ed.startDraw('stroke'); drag(app, [0, 0], [12, 0]); await wait(20);
  z = zonesOf(app)[0].z; ok(z.s === 'stroke' && z.r === 3 && z.p.length === 2, 'arrastar pinta traço', z);

  const t = app.interaction.customTools.get('flora-zona');
  const click = (x, zz) => { t.onPointerDown(B0, { x, z: zz }); t.onPointerUp({ button: 0 }); };
  ed.startDraw('poly'); click(0, 0); click(10, 0); click(10, 10); press('Enter'); await wait(20);
  ok(zonesOf(app)[0].z.s === 'poly' && zonesOf(app)[0].z.p.length === 3, 'contorno fechado com Enter', zonesOf(app)[0].z);
  ed.startDraw('poly'); click(0, 0); click(8, 0); click(8, 8); click(0, 8); click(0.1, 0.1); await wait(20);
  ok(zonesOf(app)[0].z.p.length === 4 && app.interaction.tool === 'select', 'clique no 1º ponto fecha', zonesOf(app)[0].z.p);
  const count = zonesOf(app).length;
  ed.startDraw('poly'); click(0, 0); click(5, 0); app.interaction.setTool('select'); await wait(20);
  ok(zonesOf(app).length === count && !ed.draft && !ed.lines.draft.parent && !winListeners.some(w => w[0] === 'keydown'), 'Esc cancela e limpa');

  const rect = zonesOf(app).find(q => q.z.s === 'rect').id, n = app.sent.length;
  ed.startDraw('split', rect); drag(app, [5, -5], [5, 12]); await wait(20);
  ok(zonesOf(app).length === count + 1 && app.sent.length === n + 1 && Object.keys(app.sent[n]).length === 2, 'arrastar linha divide em um envio', app.sent[n]);
  ed.startDraw('split', rect); drag(app, [100, 100], [110, 100]); await wait(20);
  ok(app.sent.length === n + 1 && app.interaction.tool === 'flora-zona', 'linha fora da zona não envia e mantém a ferramenta');
  app.interaction.setTool('select');
  ed.startDraw('field'); drag(app, [1, 1], [1, 1]);
  ok(app.flowerCalls() === 1 && app.interaction.tool === 'select', 'campo de flores solto abre o diálogo existente');
  t.onActivate(); t.onPointerDown({ button: 2, buttons: 2 }, { x: 0, z: 0 });
  ok(!ed.draft, 'botão direito não desenha');
}

// ---------------------------------------------------------------- aba montada (DOM simulado)
{
  const app = makeApp(), ed = app.floraEditor;
  const pane = new El('div'); pane.classList.add('tab-pane', 'active');
  app.extraPanels[0].render(pane);
  const find = (k, v) => pane.all(el => el.dataset?.[k] === v)[0];
  const click = async el => { if (!el) throw new Error('botão ausente'); el.fire('click'); await wait(15); clock += 2000; };
  try {
    ok(pane.all(el => el.tagName === 'BUTTON' && el.dataset.preset).length === 10, '10 modelos de cor');
    ok(['all', 'circle', 'rect', 'poly', 'stroke'].every(s => find('shape', s)), '5 formas de zona');
    ok(/Zonas \(0\/24\)/.test(pane.textContent), 'contador de zonas');
    await click(find('shape', 'all'));                                   // 1 clique
    ok(zonesOf(app).length === 1 && /Zonas \(1\/24\)/.test(pane.textContent), 'mapa inteiro pelo botão');
    const id = ed.sel;
    await click(find('preset', 'geada'));
    ok(app.terrainEnt.grass.zones[id].c1 === '#6f9a8a', 'modelo aplicado pelo botão');
    await click(pane.all(el => el.dataset?.mode === 'mix')[0]);          // 1º bloco = flores da zona
    ok(app.terrainEnt.grass.zones[id].fl?.mode === 'mix', 'modo Mistura na zona', app.terrainEnt.grass.zones[id].fl);
    const species = pane.all(el => el.dataset?.species);
    ok(species.length === ARCH.FLORA_CATALOG.length, 'grade com o catálogo inteiro', species.length);
    await click(find('species', 'daisy'));
    ok(app.terrainEnt.grass.zones[id].fl.sp.includes('daisy') && app.terrainEnt.grass.zones[id].fl.sp.includes('poppy'), 'seleção múltipla', app.terrainEnt.grass.zones[id].fl.sp);
    const add = pane.all(el => el.tagName === 'BUTTON' && el.textContent === '+ cor')[0];
    await click(add);
    ok(app.terrainEnt.grass.zones[id].fl.cols.length === 1, 'acrescentar cor');
    ok(/efetiva nesta qualidade/.test(pane.textContent), 'densidade efetiva mostrada');
    const dens = pane.all(el => el.tagName === 'INPUT' && el.attrs.max === 6)[0];
    const n = app.sent.length;
    dens.fire('input', '3'); dens.fire('input', '4'); await wait(330); clock += 2000;
    ok(app.sent.length === n + 1 && app.terrainEnt.grass.zones[id].fl.dens === 4, 'controle deslizante envia uma vez', [app.sent.length - n, app.terrainEnt.grass.zones[id].fl]);
    await click(pane.all(el => el.dataset?.mode === 'none').at(-1));      // último bloco = mapa inteiro
    ok(app.terrainEnt.grass.flowerMix?.mode === 'none', 'flores do mapa inteiro', app.terrainEnt.grass.flowerMix);
    await click(find('act', 'eye'));
    ok(app.terrainEnt.grass.zones[id].off === true, 'olho');
    await click(find('act', 'dup'));
    ok(zonesOf(app).length === 2, 'duplicar pelo botão');
    await click(find('act', 'split'));
    ok(app.interaction.tool === 'flora-zona' && ed.mode === 'split', 'botão dividir liga a ferramenta');
    const box = new El('div'); app.interaction.customTools.get('flora-zona').renderOptions(box);
    ok(/Arraste uma linha/.test(box.textContent), 'opções da ferramenta');
    ok(app.engine.scene.children.includes(ed.lines.sel), 'contorno da zona escolhida no mapa');
    // fechar o painel (outra aba / barra recolhida) solta a ferramenta e o contorno
    pane.classList.remove('active'); for (const o of observers) o.fn();
    ok(app.interaction.tool === 'select' && !app.engine.scene.children.includes(ed.lines.sel), 'fechar a aba solta tudo');
    pane.classList.add('active'); for (const o of observers) o.fn();
    ok(app.engine.scene.children.includes(ed.lines.sel), 'reabrir mostra o contorno');
    document.body.classList.add('side-collapsed'); for (const o of observers) o.fn();
    ok(!app.engine.scene.children.includes(ed.lines.sel), 'recolher a barra também solta');
    document.body.classList.remove('side-collapsed'); for (const o of observers) o.fn();
    await click(find('act', 'del'));
    ok(zonesOf(app).length === 1, 'remover pelo botão');
  } catch (e) { out.falhas.push('aba: ' + e.stack.split('\n').slice(0, 3).join(' | ')); }
}
done();
