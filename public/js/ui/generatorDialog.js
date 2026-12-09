// Aba "🏗️ Construir" (mestre): gerador de cenários com pré-visualização 2D, ferramenta 🏠 para
// posicionar casas/prédios, controle de telhados e menu de contexto de construções (groupId).
import * as THREE from 'three';
import { h, clear, confirm } from './dom.js';
import { createScene, ENTITY_KINDS, cellMeters } from '../shared/entities.js';
import '../engine/architecture.js'; // registra floor/roof/stairs/column/fence
import {
  MAP_TYPES, MAP_SIZES, HOUSE_STYLES, HOUSE_MATERIALS, ROOF_STYLES, FLOOR_H, PACK_FOOTPRINTS,
  generateMap, generateHouse, offsetEntities,
} from '../engine/generators.js';
import { generateEstablishment, ESTABLISHMENTS, CULTURES } from '../build/establishments.js'; // registra os estabelecimentos
import '../build/horror.js'; // registra o gerador de terror
import '../build/church.js'; // V5 (60): igreja (sozinha e nas vilas/cidades)
import { autoCounts } from '../build/city.js'; // V5 (T1): cidades/vilas inteiras, formatos, contadores, vila e cidade de terror
import '../build/themes.js'; // registra Japão feudal, Tóquio e cyberpunk
import '../build/themeCity.js'; // V6 (25): Tóquio, cyberpunk e Japão feudal no padrão das cidades/vilas (por cima dos de themes.js)
import '../build/themeWar.js'; // V7 (45): campo de guerra futurista genérico (tipo de mapa "Campo de guerra")
import '../build/warMaps.js'; // V8 W2 (H): variantes de guerra (cidade em ruínas, planeta industrial, deserto com fortaleza)
import '../build/warFortress.js'; // V8 W (8.1): mundo-fortaleza gótico em guerra (tipo de mapa "Mundo-fortaleza gótico")
import '../build/assetsAsia.js';
import '../build/assetsCyber.js';
import '../build/cyberBlockAssets.js'; // V7 (U, 1-2): contêiner, horta, caixa d'água, chaminé, casa empilhada, telhados
import '../build/assetsHorror.js';
import '../build/assetsSilent.js'; // V7 (T, 21): cartazes de desaparecido, fita, abismo, papéis, barricada
import { install as installDoors } from '../build/doorsClient.js';
import { DOOR_TYPES } from '../build/doorTypes.js';
import { findRooms, roomAt, decorate, DARK_SCENE } from '../build/horrorDecor.js';
import { analyzeImage, planToEntities, drawAnalysis } from '../build/imageMap.js';
import { WATER_KINDS, decorateWaterFallback } from '../build/waterDecor.js';
import { validateMap } from '../build/validate.js';
import { linkCave } from '../build/caveLink.js'; // V7-Y (3, item 40): caverna gerada e ligada por ATP à entrada do morro
import { MEDIA_TYPES } from '../engine/entities/tokenView.js';

const CATS = [['mapa', '🗺️ Mapas'], ['estab', '🏪 Estabelecimentos'], ['tema', '🌏 Temas'], ['terror', '🩸 Terror']];
const SHOP_KINDS = [['', 'Aleatória'], ['clothes', 'Roupas'], ['weapons', 'Armas'], ['accessories', 'Joias e acessórios'], ['barber', 'Cabeleireiro'], ['general', 'Armazém']];

/** NPCs gerados (vendedores, cabeleireiro…) ganham um visual aleatório: boneco do pacote A ou folha 2D. */
export async function dressNpcs(app, sceneId, ids) {
  const st = app.store;
  if (MEDIA_TYPES.doll && app.shops?.importStyles) for (const id of ids) {
    const e = st.entity(id, sceneId), sh = e?.kind === 'token' ? e.shop : e?.interact?.shop;
    if (sh && (sh.kind === 'barber' || sh.kind === 'clothes') && !sh.charStyles) await app.shops.importStyles(id, { quiet: true }).catch(() => { });
  }
  const npcs = ids.map(id => st.entity(id, sceneId)).filter(e => e?.kind === 'token' && e.npc && !e.media?.url && !e.media?.recipe).slice(0, 8);
  if (!npcs.length) return;
  const doll = !!MEDIA_TYPES.doll;
  let made = 0;
  for (const e of npcs) {
    try {
      const seed = e.npc.seed || Math.floor(Math.random() * 1e9);
      const A = doll ? await import('../characters/catalog.js').catch(() => null) : null;
      const era = e.npc.era || (e.shop?.style === 'medieval' ? 'medieval' : null);
      const rand = s => (app.characters?.randomRecipe || A?.randomRecipe)(s, era ? { era } : {});
      if (A?.randomRecipe || app.characters?.randomRecipe) { await st.updateEntity(e.id, { media: { type: 'doll', recipe: { ...rand(seed), name: e.name } } }, sceneId); made++; continue; }
      const pd = await import('../engine/paperDoll.js');
      let recipe = app.characters?.randomRecipe?.(seed) || pd.randomRecipe(seed);
      recipe = { ...recipe, name: e.name, weapon: { ...(recipe.weapon || {}), type: 'none' } };
      if (e.npc.role === 'barber') recipe.outfit = { ...(recipe.outfit || {}), top: 'shirt', topColor: '#f1faee' };
      if (e.npc.role === 'butcher') recipe.outfit = { ...(recipe.outfit || {}), top: 'shirt', topColor: '#f8f8f8', accentColor: '#b3141f' };
      if (app.characters?.normalize) recipe = app.characters.normalize(recipe);
      let media;
      if (doll) media = { type: 'doll', recipe };
      else { const { buildCharacterMedia } = await import('./charCreator.js'); media = await buildCharacterMedia(app, recipe); }
      await st.updateEntity(e.id, { media }, sceneId);
      made++;
    } catch (err) { console.warn('[npc]', err); }
  }
  if (made) app.toast(`🧑 ${made} NPC(s) vestido(s) (vendedores, atendentes, cabeleireiro).`, 'ok');
}

const BATCH = 80;
const randSeed = () => Math.floor(Math.random() * 999999) + 1;

/** Opção de "tema" por tipo de mapa (vira opts[key] no gerador). */
const THEMES = {
  dungeon: { key: 'material', label: 'Paredes', options: [['stone', 'Pedra'], ['brick', 'Tijolo'], ['rock', 'Rocha bruta']] },
  tavern: { key: 'material', label: 'Construção', options: [['wood', 'Madeira'], ['stone', 'Pedra'], ['brick', 'Tijolo'], ['plaster', 'Reboco']] },
  // V7-Y (1): relevo das vilas (colinas é o padrão; plano = como era antes)
  village: { key: 'relief', label: 'Relevo', options: [['hills', 'Colinas e morros'], ['soft', 'Suave'], ['plain', 'Plano']] },
  // V7-Y (1): a cidade medieval também tem relevo (muralha, castelo em morro, rio num vale)
  'medieval-city': { key: 'relief', label: 'Relevo', options: [['hills', 'Colinas e morros'], ['soft', 'Suave'], ['plain', 'Plano']] },
  city: { key: 'night', label: 'Horário', options: [['auto', 'Aleatório'], ['day', 'Dia'], ['night', 'Noite']] },
  'japan-modern': { key: 'night', label: 'Horário', options: [['auto', 'Aleatório'], ['day', 'Dia'], ['night', 'Noite']] }, // V6 (25)
};

// ------------------------------------------------------------------ pré-visualização 2D
const FLOOR_COLORS = {
  wood: '#8a6a45', planks: '#7d5f3e', parquet: '#9a7148', stone: '#6d6d70', cobblestone: '#5f5d5a', tiles: '#93a4ab',
  carpet: '#7a3a3a', marble: '#cfcac2', asphalt: '#2f3033', concrete: '#7f8083', rock: '#4d4844', dirt: '#6b5236',
};
const WALL_COLORS = { wood: '#b0855a', stone: '#b9b6ae', brick: '#b5634a', metal: '#9fb0bf', concrete: '#a9a9a9', plaster: '#e6e0d4', rock: '#8c8378', wallpaper: '#d9cbb4' };
const TERRAIN_COLORS = { grass: '#34502a', dirt: '#7a6040', stone: '#76746f', sand: '#b8a57a' };

function previewBounds(ents) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const add = (x, z) => { if (!Number.isFinite(x) || !Number.isFinite(z)) return; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); };
  for (const e of ents) {
    if (e.kind === 'terrain') { const r = (e.size || 0) / 2, c = e.center || [0, 0]; add(c[0] - r, c[1] - r); add(c[0] + r, c[1] + r); continue; }
    if (e.a) add(...e.a);
    if (e.b) add(...e.b);
    if (e.position) add(e.position[0], e.position[2]);
  }
  if (!Number.isFinite(minX)) return { minX: -10, minZ: -10, size: 20 };
  const size = Math.max(maxX - minX, maxZ - minZ, 8) + 3;
  return { minX: (minX + maxX) / 2 - size / 2, minZ: (minZ + maxZ) / 2 - size / 2, size };
}

/** Planta baixa das entidades geradas (um andar por vez). */
export function drawLayout(canvas, ents, level = 0) {
  const W = Math.max(200, Math.round(canvas.clientWidth || 320));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = W * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#14161b'; g.fillRect(0, 0, W, W);
  if (!ents?.length) return;
  const b = previewBounds(ents);
  const k = W / b.size;
  const X = x => (x - b.minX) * k, Z = z => (z - b.minZ) * k;
  const onLevel = e => (e.level ?? 0) === level;
  const rect = (e, w, d, fill, stroke, cz = 0) => {
    g.save();
    g.translate(X(e.position[0]), Z(e.position[2]));
    g.rotate(-(e.rotation?.[1] || 0));
    g.fillStyle = fill; g.fillRect((-w / 2) * k, (cz - d / 2) * k, w * k, d * k);
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.strokeRect((-w / 2) * k, (cz - d / 2) * k, w * k, d * k); }
    g.restore();
  };
  const line = (a, bb, color, width) => { g.strokeStyle = color; g.lineWidth = Math.max(1.2, width); g.lineCap = 'round'; g.beginPath(); g.moveTo(X(a[0]), Z(a[1])); g.lineTo(X(bb[0]), Z(bb[1])); g.stroke(); };
  const dot = (e, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(X(e.position[0]), Z(e.position[2]), r, 0, Math.PI * 2); g.fill(); };

  for (const e of ents) if (e.kind === 'terrain') {
    const c = e.center || [0, 0], r = (e.size || 0) / 2;
    for (const op of e.ops || []) {
      if (op.op === 'fill') { g.fillStyle = TERRAIN_COLORS[op.layer] || '#34502a'; g.fillRect(X(c[0] - r), Z(c[1] - r), 2 * r * k, 2 * r * k); }
      else if (op.op === 'stroke' && op.mode === 'paint' && op.points?.length) {
        g.strokeStyle = TERRAIN_COLORS[op.layer] || '#7a6040'; g.lineWidth = (op.radius || 1) * 2 * k; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); op.points.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); if (op.points.length === 1) g.lineTo(X(op.points[0][0]) + 0.1, Z(op.points[0][1])); g.stroke();
      }
    }
  }
  for (const e of ents) if (e.kind === 'water') rect(e, e.size?.[0] || 3, e.size?.[1] || 3, 'rgba(40,120,160,.75)');
  for (const e of ents) if (e.kind === 'prop' && e.primitive === 'floor' && onLevel(e)) rect(e, e.params?.w || 1, e.params?.d || 1, FLOOR_COLORS[e.params?.material] || '#666');
  for (const e of ents) if (e.kind === 'zone') {
    g.save(); g.setLineDash([3, 2]); g.strokeStyle = '#ff5050'; g.lineWidth = 1.5;
    const s = e.size || [1.5, 1, 1.5]; g.strokeRect(X(e.position[0] - s[0] / 2), Z(e.position[2] - s[2] / 2), s[0] * k, s[2] * k); g.restore();
  }
  for (const e of ents) if (e.kind === 'prop' && onLevel(e) && !e.roof && e.primitive !== 'floor') {
    const p = e.params || {}, id = e.primitive || '';
    if (id === 'stairs') {
      rect(e, p.w || 1.2, p.length || 3, '#c9a26b', '#5b4426', (p.length || 3) / 2);
      continue;
    }
    if (id === 'tree') { dot(e, Math.max(2, (p.height || 6) * 0.22 * k), p.species === 'dead' ? '#5b4a3a' : '#1f3d1c'); continue; }
    if (id === 'column') { dot(e, Math.max(1.5, (p.radius || 0.25) * k), '#bbb'); continue; }
    if (id === 'fence') { rect(e, p.length || 2, 0.12, p.style === 'iron' ? '#222' : p.style === 'stone' ? '#888' : '#8a6a45'); continue; }
    const pk = id.startsWith('pack:') ? PACK_FOOTPRINTS[id.slice(5)] : (PACK_FOOTPRINTS[id] || null); // 'veh:*' também
    const w = pk ? pk[0] : (p.w || p.width || 0.7), d = pk ? pk[1] : (p.d || p.depth || 0.7);
    const s = e.scale || [1, 1, 1];
    rect(e, w * (s[0] || 1), d * (s[2] || 1), id === 'chest' || id.includes('chest') ? '#d4a43a' : '#a9845b', 'rgba(0,0,0,.45)');
  }
  for (const e of ents) if (e.kind === 'wall' && onLevel(e) && e.render !== false) line(e.a, e.b, WALL_COLORS[e.material] || '#ddd', (e.thickness || 0.2) * k);
  for (const e of ents) if (e.kind === 'window' && onLevel(e)) line(e.a, e.b, '#7fd8ff', 0.18 * k);
  for (const e of ents) if (e.kind === 'door' && onLevel(e)) line(e.a, e.b, '#ff9a3c', 0.22 * k);
  for (const e of ents) if (e.kind === 'emitter' && onLevel(e)) dot(e, 2.5, '#ff7a2a');
  for (const e of ents) if (e.kind === 'light' && onLevel(e)) { g.globalAlpha = 0.18; dot(e, Math.min(26, (e.distance || 6) * k * 0.35), '#ffd27a'); g.globalAlpha = 1; dot(e, 2, '#ffe9a8'); }
  for (const e of ents) if (e.kind === 'note') dot(e, 3.5, '#5ad1ff');
  for (const e of ents) if (e.kind === 'token' && onLevel(e)) dot(e, 4, '#c77dff');
  for (const e of ents) if (e.kind === 'prop' && onLevel(e) && (e.interact?.type === 'switch' || e.interact?.type === 'breaker')) dot(e, 2, '#ffe14d');
  // escala
  g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '10px sans-serif';
  const meters = b.size > 60 ? 10 : b.size > 25 ? 5 : 1.5;
  g.fillRect(8, W - 10, meters * k, 2); g.fillText(`${meters} m`, 8, W - 14);
}

const maxLevel = ents => ents.reduce((m, e) => (e.kind === 'wall' || e.kind === 'prop') && !e.roof ? Math.max(m, e.level ?? 0) : m, 0);

/** Canvas de pré-visualização + seletor de andar. */
function previewBox() {
  const canvas = h('canvas.gen-preview');
  const levelSel = h('select', { style: { width: 'auto' } });
  const stat = h('span.gen-stat');
  let ents = [], level = 0;
  const redraw = () => drawLayout(canvas, ents, level);
  levelSel.addEventListener('change', () => { level = +levelSel.value; redraw(); });
  const el = h('div', canvas, h('div.gen-row', { style: { justifyContent: 'space-between', marginTop: '4px' } }, stat, levelSel));
  return {
    el, redraw,
    set(list, info = '') {
      ents = list || [];
      const n = maxLevel(ents);
      if (level > n) level = 0;
      clear(levelSel);
      for (let i = 0; i <= n; i++) levelSel.append(h('option', { value: String(i) }, i === 0 ? 'Térreo' : `${i}º andar`));
      levelSel.value = String(level);
      levelSel.style.display = n > 0 ? '' : 'none';
      stat.textContent = info;
      redraw();
    },
  };
}

// ------------------------------------------------------------------ utilidades
function injectStyle() {
  if (document.getElementById('gen-style')) return;
  document.head.append(h('style#gen-style', `
.gen-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.gen-card { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 7px 2px; border: 1px solid var(--border); border-radius: 8px; background: var(--panel-2); color: var(--text); font-size: 11px; cursor: pointer; }
.gen-card .ic { font-size: 20px; line-height: 1.2; }
.gen-card.active { border-color: var(--accent); background: rgba(124, 92, 255, .2); }
.gen-grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 8px; align-items: center; font-size: 12px; margin-top: 8px; }
.gen-grid select, .gen-grid input[type=number] { width: 100%; }
.gen-checks { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; margin: 8px 0; }
.gen-checks label { display: flex; align-items: center; gap: 5px; cursor: pointer; }
.gen-row { display: flex; gap: 6px; align-items: center; }
.gen-row > input[type=number] { flex: 1; min-width: 0; }
.gen-preview { width: 100%; aspect-ratio: 1; display: block; border: 1px solid var(--border); border-radius: 8px; background: #14161b; margin-top: 8px; }
.gen-stat { font-size: 11px; color: var(--text-dim); }
.gen-actions { display: flex; gap: 6px; margin-top: 8px; }
.gen-actions button { flex: 1; }
`));
}

const selectEl = (options, value, onchange) => {
  const s = h('select', { onchange: e => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value;
  return s;
};
const numberEl = (value, min, max, step, onchange) => h('input', { type: 'number', value: String(value), min: String(min), max: String(max), step: String(step), onchange: e => onchange(+e.target.value) });
const check = (label, value, onchange) => h('label', h('input', { type: 'checkbox', checked: !!value, onchange: e => onchange(e.target.checked) }), label);
function seedRow(get, set) {
  const inp = numberEl(get(), 1, 999999, 1, v => set(Math.max(1, Math.round(v) || 1)));
  return { el: h('div.gen-row', inp, h('button.mini', { title: 'Sortear semente', onclick: () => { set(randSeed()); inp.value = String(get()); } }, '🎲')), sync: () => { inp.value = String(get()); } };
}

/** Converte overrides de cena em mudanças com caminho ("environment.fog"...) para scene.update. */
function flattenScene(sc, keys = ['environment', 'weather']) {
  const out = {};
  for (const k of keys) if (sc?.[k]) for (const [sub, v] of Object.entries(sc[k])) out[`${k}.${sub}`] = v;
  return out;
}

export async function createInBatches(app, ents, sceneId, onProgress) {
  const ids = [];
  for (let i = 0; i < ents.length; i += BATCH) {
    const r = await app.store.createEntities(ents.slice(i, i + BATCH), sceneId);
    ids.push(...(r?.ids || []));
    onProgress?.(Math.min(ents.length, i + BATCH), ents.length);
  }
  return ids;
}

/** Remove tipos que o servidor ainda não conhece (ex.: 'terrain' sem o módulo de terreno). */
function supported(ents) {
  const skipped = new Set();
  const ok = ents.filter(e => (ENTITY_KINDS.includes(e.kind) ? true : (skipped.add(e.kind), false)));
  return { ok, skipped: [...skipped] };
}

// ------------------------------------------------------------------ instalação
export function install(app) {
  const st = app.store;
  const S = {
    type: 'dungeon', cat: 'mapa', style: 'modern', culture: '', shopKind: '', layout: '', size: 'medium', theme: {}, seed: randSeed(), building: 'house', furnish: true, lights: true, traps: true, sky: true, dest: 'new', water: 'none',
    towerShape: 'round', towerRoof: false, // V8 (D2): forma da torre (redonda/quadrada) e telhado cônico
    moat: 'off', cave: true, medPreset: 'day', // V8 (D3b): medPreset = Dia (Golden Hour) / Noite da cidade medieval; V8-Y (2): fosso com água, Desligado por padrão ('auto' = só cidade grande em qualidade alta); caverna (cidade medieval)
    decor: { dirt: true, destruction: true, blood: true, monsters: true, darker: true, intensity: 0.7 }, lastDecor: [],
    img: { file: null, an: null, ppm: 20, ppmAuto: true, threshold: 0, doors: true, colors: true, furnish: true, asFloor: false, style: 'modern', dest: 'new', res: null, mode: 'auto', outside: 'auto', asFloorSet: false, furnishSet: false },
    house: { style: 'medieval', material: 'wood', width: 9, depth: 7.5, floors: 1, roof: 'gable', rotation: 0, seed: randSeed(), furnish: true, interiorWalls: true },
    grass: { amt: 'normal', h: 0 }, // V5 (46): quantidade e altura da grama dos mapas gerados
    counts: {}, // V5 (58): quantas construções de cada tipo, por tipo de mapa (vazio = automático)
    map: null, houseRes: null, busy: false,
  };
  const sceneEnts = () => Object.values(st.scene?.entities || {});
  const groupOf = gid => sceneEnts().filter(e => e.groupId === gid);
  const roofsIn = list => list.filter(e => e.kind === 'prop' && e.roof);
  const setRoofs = (roofs, hidden) => roofs.length && st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: hidden } }))).catch(err => app.toast(err.message, 'error'));

  // ---------- gerador de mapa
  function mapOpts() {
    const o = { size: S.size, seed: S.seed, furnish: S.furnish, lights: S.lights, traps: S.traps };
    const meta = MAP_TYPES.find(t => t.id === S.type);
    if (meta?.styles) o.style = S.style;
    if (meta?.culture && S.culture) o.culture = S.culture;
    if (meta?.shop && S.shopKind) o.shopKind = S.shopKind;
    if (meta?.layouts && S.layout) o.layout = S.layout;
    if (S.type === 'tower') { o.shape = S.towerShape; if (S.towerRoof) o.roof = 'cone'; }
    if (meta?.counts) { const c = S.counts[S.type]; if (c && Object.keys(c).length) o.counts = { ...c }; }
    if (S.type === 'medieval-city') {
      // V8-Y (2): 'auto' liga o fosso só em cidade grande e com qualidade alta/ultra (o custo do fosso pesa em qualidade média)
      const hiQ = ['alta', 'ultra'].includes(app.engine?.settings?.preset);
      o.moat = S.moat === 'auto' && !hiQ ? 'off' : S.moat; o.cave = S.cave; o.preset = S.medPreset;
    }
    const th = THEMES[S.type];
    if (th) {
      const v = S.theme[S.type] ?? th.options[0][0];
      if (th.key === 'night') { if (v !== 'auto') o.night = v === 'night'; } else o[th.key] = v;
    }
    return o;
  }
  // V5 (46): grama dos mapas gerados (o terreno do mapa leva a escolha; depois continua editável no 🖌️)
  const GRASS_AMT = [['none', 'Nenhuma'], ['few', 'Pouca'], ['normal', 'Normal (do mapa)'], ['many', 'Muita'], ['dense', 'Densa']];
  const GRASS_K = { none: 0, few: 0.5, normal: 1, many: 2, dense: 4 };
  function applyGrassOpts(map) {
    const k = GRASS_K[S.grass.amt] ?? 1;
    for (const e of map?.entities || []) {
      if (e.kind !== 'terrain') continue;
      const g = (e.grass ||= {});
      if (k === 0) g.enabled = false;
      else { g.enabled = true; g.density = Math.min(60, Math.round((g.density ?? 22) * k * 10) / 10); }
      if (S.grass.h > 0) g.height = S.grass.h;
    }
  }
  function runMap() {
    try {
      S.map = generateMap(S.type, mapOpts());
      applyGrassOpts(S.map);
      // água (pedido 15): o pacote D decide; sem ele, a versão simples do construtor
      if (S.water && S.water !== 'none') {
        const opts = { kind: S.water, seed: S.seed };
        const r = app.water?.decorateMap ? app.water.decorateMap(S.map, opts) : decorateWaterFallback(S.map, opts);
        if (r?.entities) S.map = r;
      }
    }
    catch (err) { console.error('[gerador]', err); S.map = null; app.toast('Falha ao gerar: ' + err.message, 'error'); }
    return S.map;
  }

  // ---------- decoração macabra (pedido 61): cômodo onde está a seleção/câmera ou o cenário inteiro
  async function decorateLive(scope) {
    const sceneId = st.viewSceneId;
    if (!sceneId) return;
    const ents = sceneEnts();
    const rooms = findRooms(ents);
    if (!rooms.length) { app.toast('Nenhum cômodo (piso de construção) nesta cena.', 'info'); return; }
    let target = rooms;
    if (scope === 'room') {
      const sel = app.interaction.selectedEntities()[0];
      const p = sel?.position ? [sel.position[0], sel.position[2]] : sel?.a ? [(sel.a[0] + sel.b[0]) / 2, (sel.a[1] + sel.b[1]) / 2] : [app.cameras.target.x, app.cameras.target.z];
      const L = typeof sel?.level === 'number' ? sel.level : (app.levels?.viewLevel ?? null);
      const r = roomAt(rooms, p[0], p[1], L) || roomAt(rooms, p[0], p[1]);
      if (!r) { app.toast('Selecione algo dentro de um cômodo (ou centralize a câmera nele).', 'info'); return; }
      target = [r];
    }
    const res = decorate(ents, target, { ...S.decor, seed: Date.now() });
    // V7 (T, 3): monstros aleatórios e corpos (tokens) da decoração ficam prontos e vestidos antes de criar
    try { const { dressGenerated } = await import('../npc/cityFolk.js'); await dressGenerated(app, res.create); } catch (err) { console.warn('[decorar] tokens', err); }
    try {
      const ups = res.update.filter(u => u.id).map(u => ({ id: u.id, changes: u.changes }));
      if (ups.length) await st.updateEntities(ups);
      const ids = res.create.length ? await createInBatches(app, res.create, sceneId) : [];
      S.lastDecor = ids;
      if (S.decor.blood && app.blood?.splatter) for (const r of target.slice(0, 6)) app.blood.splatter([(r.x0 + r.x1) / 2, r.y + 0.05, (r.z0 + r.z1) / 2], { amount: 1.5 });
      if (S.decor.darker && scope === 'scene') await st.updateScene(sceneId, DARK_SCENE).catch(() => { });
      app.toast(`🩸 ${target.length} cômodo(s) decorado(s): ${ids.length} objeto(s) novo(s), ${ups.length} alterado(s).`, 'ok');
    } catch (err) { app.toast('Erro ao decorar: ' + err.message, 'error'); }
  }

  // ---------- planta de imagem (pedido 50)
  async function analyzePlan(prev, stat) {
    const I = S.img;
    if (!I.file) return;
    stat.textContent = '🔎 Lendo a imagem (worker)…';
    try {
      // V7: escala automática no worker (grade da imagem = 1,5 m por quadrado; senão o tamanho do desenho), calculada
      // UMA vez — antes a "sugerida" realimentava a si mesma (e ficava presa entre imagens) e o mapa saía com 3–6 m
      I.an = await analyzeImage(I.file, { ppm: I.ppmAuto ? null : I.ppm, threshold: I.threshold || null, doors: I.doors, colors: I.colors, mode: I.mode, outside: I.outside });
      const r = I.an.result;
      if (I.ppmAuto) { I.ppm = Math.round(I.an.ppmUsed * 10) / 10; I.onPpm?.(I.ppm); }
      // battlemap: a própria imagem é o chão e já traz os móveis desenhados (o mestre pode mudar)
      if (!I.asFloorSet) I.setAsFloor?.(r.mode === 'map');
      if (!I.furnishSet) I.setFurnish?.(r.mode !== 'map');
      drawAnalysis(prev, I.an);
      I.res = planToEntities(I.an, { ppm: I.ppm, style: I.style, furnish: I.furnish, useAsFloor: I.asFloor, seed: S.seed });
      const v = validateMap(I.res.entities);
      const s = I.res.stats;
      const kind = r.mode === 'map' ? '🗺️ battlemap' : '📐 planta';
      const scl = r.ppmSrc === 'grid' ? `grade da imagem: 1 quadrado = 1,5 m (${Math.round(r.grid.period / I.an.scale)} px)` : r.ppmSrc === 'auto' ? `escala estimada: ${I.ppm} px/m (ajuste se precisar)` : `${I.ppm} px/m`;
      stat.textContent = `${kind} · ${s.walls} paredes · ${s.doors} portas · ${s.rooms} cômodos${s.water ? ` · ${s.water} água` : ''}${s.grass ? ` · ${s.grass} grama` : ''} · ${I.res.size[0]}×${I.res.size[1]} m · ${scl}${v.errors.length ? ` · ⚠️ ${v.errors.length} problema(s)` : ' · ✔ ok'}`;
      if (v.errors.length) console.warn('[planta] validação', v.errors);
    } catch (err) { console.error('[planta]', err); stat.textContent = 'Falha ao ler a imagem: ' + err.message; }
  }
  async function createPlan(btn, stat) {
    const I = S.img;
    if (!I.res || S.busy) return;
    S.busy = true; btn.disabled = true;
    try {
      const res = planToEntities(I.an, { ppm: I.ppm, style: I.style, furnish: I.furnish, useAsFloor: I.asFloor, seed: S.seed, name: I.file?.name?.replace(/\.[^.]+$/, '') });
      let sceneId, ents = res.entities;
      let bg = null;
      const [ox, oz] = res.offset || [0, 0]; // V7: deslocamento que alinha a grade da imagem com a da mesa
      if (I.asFloor && app.uploadFile) {
        stat.textContent = 'Enviando a imagem…';
        const asset = await app.uploadFile(I.file);
        bg = { image: asset.url, width: res.size[0], height: res.size[1], offsetX: ox, offsetZ: oz, color: '#3b3d40' };
      }
      if (I.dest === 'new') {
        const sc = { ...res.scene, ...(bg ? { background: bg } : {}) };
        const r = await app.socket.request('scene.create', { scene: createScene({ ...sc, name: res.scene.name }) });
        sceneId = r.id;
      } else {
        sceneId = st.viewSceneId;
        const t = app.cameras.target, cs = cellMeters(st.scene);
        const dx = Math.round(t.x / cs) * cs, dz = Math.round(t.z / cs) * cs;
        offsetEntities(ents, dx, dz);
        if (bg) await st.updateScene(sceneId, { 'background.image': bg.image, 'background.width': bg.width, 'background.height': bg.height, 'background.offsetX': dx + ox, 'background.offsetZ': dz + oz });
      }
      stat.textContent = 'Criando objetos…';
      await createInBatches(app, ents, sceneId, (n, total) => { stat.textContent = `Criando objetos ${n}/${total}…`; });
      if (I.dest === 'new') st.viewScene(sceneId);
      app.toast(`🖼️ Planta criada: ${res.stats.walls} paredes, ${res.stats.doors} portas, ${res.stats.rooms} cômodos mobiliados.`, 'ok');
      stat.textContent = '';
    } catch (err) { app.toast('Erro ao criar a planta: ' + err.message, 'error'); stat.textContent = ''; }
    finally { S.busy = false; btn.disabled = false; }
  }

  async function commitMap(btn, status) {
    if (S.busy) return;
    const res = S.map || runMap();
    if (!res) return;
    const meta = MAP_TYPES.find(t => t.id === S.type);
    const { ok, skipped } = supported(structuredClone(res.entities));
    let ents = ok;
    S.busy = true; btn.disabled = true;
    try {
      let sceneId;
      if (S.dest === 'new') {
        const base = S.sky ? res.scene : { bounds: res.scene.bounds, grid: res.scene.grid, background: res.scene.background };
        const r = await app.socket.request('scene.create', { scene: createScene({ ...base, name: `${meta?.label || 'Mapa'} #${S.seed}` }) });
        sceneId = r.id;
      } else {
        sceneId = st.viewSceneId;
        if (!sceneId) throw new Error('Nenhuma cena aberta');
        const t = app.cameras.target, cs = cellMeters(st.scene);
        offsetEntities(ents, Math.round(t.x / cs) * cs, Math.round(t.z / cs) * cs);
        // V5 (6): a cena já tem terreno → ele é ampliado para cobrir o mapa novo e recebe as estradas/relevo dele
        if (sceneEnts().some(e => e.kind === 'terrain')) {
          const tNew = ents.find(e => e.kind === 'terrain');
          ents = ents.filter(e => e.kind !== 'terrain');
          if (tNew && app.terrain?.mergeGenerated) { status.textContent = 'Ampliando o terreno…'; await app.terrain.mergeGenerated(tNew).catch(err => console.warn('[gerador] terreno', err)); }
        }
        // V8 (D3a): chaves especiais de um mapa anterior (vila: sol 3200 K, céu, grade invisível) não vazam para o mapa novo
        // (só limpa o que a cena atual tem e o mapa novo não define; null = sem valor nos leitores do motor)
        const env = res.scene?.environment || {}, curEnv = st.scene?.environment || {}, reset = {};
        if (st.scene?.grid?.baseOpacity != null || res.scene?.grid?.baseOpacity != null) reset['grid.baseOpacity'] = res.scene?.grid?.baseOpacity ?? null;
        for (const k of ['sunKelvin', 'sunElevationMax', 'skyColor', 'bloomStrength', 'bloomThreshold', 'moonIntensity']) if (curEnv[k] != null || env[k] != null) reset[`environment.${k}`] = env[k] ?? null;
        if (S.sky) await st.updateScene(sceneId, { ...reset, ...flattenScene(res.scene) });
      }
      // V6 (26): NPCs easter egg (raros, 1 de cada por mapa) — ponto central: npc/easterEggs.js
      try { const { eggsForGenerated } = await import('../npc/easterEggs.js'); await eggsForGenerated(app, ents, { sceneId: S.dest === 'new' ? null : sceneId }); } catch (err) { console.warn('[gerador] easter eggs', err); }
      // V5 (T1): NPCs vestidos antes de criar (elenco de receitas compartilhadas — npc/cityFolk.js)
      try { const { dressGenerated } = await import('../npc/cityFolk.js'); await dressGenerated(app, ents); } catch (err) { console.warn('[gerador] NPCs', err); }
      status.textContent = 'Criando objetos…';
      const ids = await createInBatches(app, ents, sceneId, (n, total) => { status.textContent = `Criando objetos ${n}/${total}…`; });
      // V7-Y (3, item 40): a entrada da caverna do morro vira um par de ATPs com uma caverna gerada (cena nova)
      const caveIdx = res.city?.cave ? ents.findIndex(e => e.kind === 'gmarea' && e.name === 'Entrada da caverna') : -1;
      if (caveIdx >= 0 && S.cave !== false) {
        const cityAtp = ids.length === ents.length ? ids[caveIdx] : Object.values(st.state.scenes[sceneId]?.entities || {}).find(e => e.kind === 'gmarea' && e.name === 'Entrada da caverna')?.id;
        if (cityAtp) {
          status.textContent = 'Gerando a caverna…';
          try { await linkCave(app, { seed: S.seed, citySid: sceneId, cityAtp, createInBatches }); app.toast('🕳️ Caverna gerada: a entrada do morro leva a ela (ATP).', 'ok'); }
          catch (err) { console.warn('[gerador] caverna', err); app.toast('Caverna não ligada: ' + err.message, 'error'); }
        }
      }
      if (S.dest === 'new') st.viewScene(sceneId);
      setTimeout(() => dressNpcs(app, sceneId, ids), 300);
      status.textContent = '';
      app.toast(`✅ ${meta?.label || 'Mapa'} gerado (${ents.length} objetos)`, 'ok');
      if (skipped.length) app.toast(`Ignorado (tipo não instalado): ${skipped.join(', ')}`, 'info', 6000);
    } catch (err) {
      status.textContent = '';
      app.toast('Erro ao criar o cenário: ' + err.message, 'error');
    } finally { S.busy = false; btn.disabled = false; }
  }

  // ---------- casas
  const houseOpts = (extra = {}) => ({ ...S.house, ...extra });
  /** Casa/prédio ou estabelecimento (centrado na origem; a ferramenta desloca). */
  function buildOne(origin = [0, 0], baseY = 0) {
    if (S.building === 'house') return generateHouse(houseOpts({ origin, baseY }));
    const r = generateEstablishment(S.building, { seed: S.house.seed, style: S.house.style, size: 'medium', culture: S.culture || undefined, shopKind: S.shopKind || undefined });
    const ents = r.entities.filter(e => !(e.kind === 'note' && e.name === 'Entrada'));
    offsetEntities(ents, origin[0], origin[1], baseY);
    return { entities: ents, size: r.building.size, floors: r.building.floors, groupId: r.building.groupId };
  }
  function runHouse() {
    try { S.houseRes = buildOne(); } catch (err) { console.error('[casa]', err); S.houseRes = null; }
    return S.houseRes;
  }
  async function placeHouse(origin, baseY = 0) {
    if (S.busy || !st.viewSceneId) return;
    S.busy = true;
    try {
      const res = buildOne(origin, baseY);
      // V6 (26): NPCs easter egg também na construção avulsa
      try { const { eggsForGenerated } = await import('../npc/easterEggs.js'); await eggsForGenerated(app, res.entities, { sceneId: st.viewSceneId }); } catch (err) { console.warn('[casa] easter eggs', err); }
      const ids = await createInBatches(app, res.entities, st.viewSceneId);
      app.toast(`🏠 ${S.building !== 'house' ? (ESTABLISHMENTS.find(x => x.id === S.building)?.label || 'Estabelecimento') : S.house.floors >= 6 ? 'Prédio' : 'Casa'} criado(a) (${ids.length} objetos)`, 'ok');
      setTimeout(() => dressNpcs(app, st.viewSceneId, ids), 300);
      S.house.seed = randSeed();
      houseUi?.syncSeed();
      runHouse(); houseUi?.refresh();
      rebuildGhost();
    } catch (err) { app.toast('Erro ao criar a casa: ' + err.message, 'error'); }
    finally { S.busy = false; }
  }

  // fantasma do contorno que segue o mouse
  let ghost = null, ghostPos = null;
  function rebuildGhost() {
    if (!ghost) return;
    const res = S.houseRes || runHouse();
    const [w, d] = res?.size || [S.house.width, S.house.depth];
    const hgt = (res?.floors || S.house.floors || 1) * FLOOR_H;
    for (const c of [...ghost.children]) { c.geometry.dispose(); c.material.dispose(); ghost.remove(c); }
    const box = new THREE.BoxGeometry(w, hgt, d); box.translate(0, hgt / 2, 0);
    const fill = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x7c5cff, transparent: true, opacity: 0.14, depthWrite: false }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0xa58bff }));
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5).rotateX(-Math.PI / 2).translate(0, 0.05, d / 2 + 0.5), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.8, depthWrite: false }));
    for (const o of [fill, edges, front]) { o.userData.helper = true; o.userData.noAO = true; o.raycast = () => { }; ghost.add(o); }
    ghost.rotation.y = S.building === 'house' ? (S.house.rotation || 0) * Math.PI / 180 : 0;
  }
  function snapOrigin(p) {
    const res = S.houseRes || runHouse();
    const [w, d] = res?.size || [S.house.width, S.house.depth];
    const rot = S.building === 'house' ? ((S.house.rotation || 0) % 180 + 180) % 180 : 0;
    const ex = rot ? d : w, ez = rot ? w : d;
    const gr = st.scene?.grid || {}, cs = cellMeters(st.scene);
    const ox = gr.offsetX || 0, oz = gr.offsetZ || 0;
    const sx = Math.round((p.x - ox - ex / 2) / cs) * cs + ex / 2 + ox;
    const sz = Math.round((p.z - oz - ez / 2) / cs) * cs + ez / 2 + oz;
    return [Math.round(sx * 1000) / 1000, Math.round(sz * 1000) / 1000];
  }
  const groundY = g => (g.normal?.y > 0.7 && g.point.y > -3 && g.point.y < 2.5 ? Math.round(g.point.y * 100) / 100 : 0);
  const onKey = ev => {
    if (app.interaction.tool !== 'house' || ev.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (ev.key === 'r' || ev.key === 'R') {
      S.house.rotation = ((S.house.rotation || 0) + (ev.shiftKey ? 270 : 90)) % 360;
      houseUi?.syncRotation(); runHouse(); houseUi?.refresh(); rebuildGhost();
      if (ghostPos) { const [x, z] = snapOrigin(ghostPos); ghost.position.set(x, ghost.position.y, z); }
    }
  };
  app.interaction.registerTool({
    id: 'house', icon: '🏠', label: 'Posicionar casa', gm: true, cursor: 'crosshair',
    onActivate() {
      if (!ghost) { ghost = new THREE.Group(); ghost.userData.helper = true; ghost.visible = false; }
      app.engine.scene.add(ghost);
      rebuildGhost();
      window.addEventListener('keydown', onKey);
    },
    onDeactivate() {
      window.removeEventListener('keydown', onKey);
      if (ghost) { ghost.removeFromParent(); ghost.visible = false; }
      ghostPos = null;
    },
    onPointerMove(ev, ndc) {
      const g = app.scenes.groundPoint(ndc);
      if (!g || !ghost) { if (ghost) ghost.visible = false; return; }
      ghostPos = g.point.clone();
      const [x, z] = snapOrigin(g.point);
      ghost.position.set(x, groundY(g), z);
      ghost.visible = true;
    },
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const g = app.scenes.groundPoint(ndc);
      if (!g) return;
      placeHouse(snapOrigin(g.point), groundY(g));
    },
    renderOptions(box) {
      box.append(h('span.gen-stat', `${S.house.floors} andar(es) · ${S.house.width}×${S.house.depth} m · R gira 90° · Esc sai`));
    },
  });

  // ---------- telhados: estado roofHidden → visibilidade (fallback enquanto a PropView não trata)
  const applyRoof = id => {
    if (app.scenes.handlesRoofHidden) return;
    const e = st.entity(id), v = app.scenes.view(id);
    if (e?.roof && v?.root) v.root.visible = !e.roofHidden;
  };
  const applyAllRoofs = () => { for (const e of sceneEnts()) if (e.roof) applyRoof(e.id); };
  st.on('entity.created', (sid, e) => { if (e?.roof && sid === st.viewSceneId) setTimeout(() => applyRoof(e.id), 0); });
  st.on('entity.updated', (sid, e) => { if (e?.roof && sid === st.viewSceneId) setTimeout(() => applyRoof(e.id), 0); });
  st.on('view.scene', () => setTimeout(applyAllRoofs, 0));
  st.on('load', () => setTimeout(applyAllRoofs, 0));

  // ---------- menu de contexto de construções
  app.contextMenuProviders.push(({ entity }) => {
    if (!entity?.groupId || !st.isGM) return null;
    const group = groupOf(entity.groupId);
    if (group.length < 2) return null;
    const roofs = roofsIn(group);
    const hidden = roofs.length && roofs.every(r => r.roofHidden);
    return [
      { icon: '🏠', label: `Selecionar construção inteira (${group.length})`, action: () => app.interaction.select(group.map(e => e.id)) },
      roofs.length ? { icon: '🏚️', label: hidden ? 'Mostrar telhado' : 'Ocultar telhado', action: () => setRoofs(roofs, !hidden) } : null,
      {
        icon: '🗑', label: 'Excluir construção', danger: true,
        action: async () => {
          if (!(await confirm('Excluir construção', `Apagar ${group.length} objetos (paredes, portas, móveis, luzes…) desta construção?`))) return;
          app.interaction.clearSelection?.();
          st.deleteEntities(groupOf(entity.groupId).map(e => e.id)).catch(err => app.toast(err.message, 'error'));
        },
      },
    ].filter(Boolean);
  });

  installDoors(app);

  /** Grama do terreno desta cena: liga/desliga, densidade, altura e o pincel (cortar/repor/alta). */
  function sceneGrassBox() {
    const box = h('div');
    let timer = 0;
    const pend = {};
    const draw = () => {
      clear(box);
      const t = sceneEnts().find(e => e.kind === 'terrain');
      box.append(h('div.lp-section', h('span', '🌾 Grama desta cena')));
      if (!t) { box.append(h('div.hint', 'Esta cena não tem terreno (gere um mapa ao ar livre ou pinte com o pincel 🖌️).')); return; }
      const g = { enabled: true, density: 22, height: 0.35, ...(t.grass || {}) };
      const send = (path, v) => {
        pend['grass.' + path] = v;
        const view = app.scenes.viewsOf?.('terrain')?.[0];
        view?._applyGrassSettings?.({ ...view.grassCfg, [path]: v });
        clearTimeout(timer);
        timer = setTimeout(() => { const ch = { ...pend }; for (const k of Object.keys(pend)) delete pend[k]; st.updateEntity(t.id, ch).catch(err => app.toast(err.message, 'error')); }, 220);
      };
      const range = (label, min, max, step, val, fmt, path) => {
        const out = h('span.gen-stat', fmt(val));
        return [h('span', label), h('div.gen-row', h('input', { type: 'range', min, max, step, value: val, oninput: e => { const v = +e.target.value; out.textContent = fmt(v); send(path, v); } }), out)];
      };
      const brush = (mode, label, title) => h('button', { title, onclick: () => { app.interaction.setTool('terrain'); const tool = app.terrain?.tool; if (tool) { tool.modeId = mode; app._renderToolOptions?.(); } } }, label);
      box.append(
        h('div.gen-checks', check('Mostrar grama', g.enabled !== false, v => send('enabled', v))),
        h('div.gen-grid', ...range('Quantidade', 0, 60, 1, g.density ?? 22, v => String(Math.round(v)), 'density'), ...range('Altura', 0.08, 1.6, 0.02, g.height ?? 0.35, v => v.toFixed(2) + ' m', 'height')),
        h('div.gen-actions', brush('cut', '✂️ Cortar grama', 'Pincel: corta a grama por onde passar (Shift repõe) sem mudar o chão'), brush('regrow', '🌱 Repor', 'Pincel: devolve a grama cortada'), brush('tall', '📏 Alta/baixa', 'Pincel: grama mais alta (Shift: mais baixa)')),
        h('div.hint', 'Pisos, ruas e casas nunca têm grama (também nos mapas antigos). Mais opções (cor, flores, vento) no pincel 🖌️ → 🌾.'),
      );
    };
    draw();
    return { el: box, draw };
  }

  /**
   * V5 (58): quantas construções de cada tipo (vazio = automático pelo tamanho; o número sugerido aparece apagado).
   * Tipos de mapa com outra coisa para contar (ex.: enigmas da masmorra) informam countsLabel/countsHint e
   * autoText (texto no lugar do número automático, ex. "sorteio").
   */
  function countsBox(meta) {
    const cs = (S.counts[S.type] ||= {});
    const auto = meta.autoText ? {} : autoCounts(S.type, S.size);
    const autoLabel = id => meta.autoText || `${auto[id] ?? 0} auto`;
    const grid = h('div.gen-grid', { style: { gridTemplateColumns: 'auto 58px auto 58px', marginTop: '4px' } });
    for (const [id, label, icon] of meta.counts) {
      const inp = h('input', {
        type: 'number', min: '0', max: id.startsWith('house') ? '80' : '30', step: '1', placeholder: autoLabel(id), value: cs[id] ?? '', title: `${label} — vazio = ${meta.autoText || `automático (${auto[id] ?? 0})`}`,
        onchange: e => { const v = e.target.value; if (v === '') delete cs[id]; else cs[id] = Math.max(0, Math.round(+v) || 0); refreshMapRef?.(); },
      });
      grid.append(h('span', { title: label }, `${icon} ${label}`), inp);
    }
    const n = Object.keys(cs).length;
    const det = h('details', { style: { gridColumn: '1 / -1' }, ...(n ? { open: true } : {}) },
      h('summary', `${meta.countsLabel || '🏢 Quantas construções'}${n ? ` (${n} escolhida(s))` : ` (${meta.autoText || 'automático'})`}`),
      grid,
      h('div.gen-actions', h('button.mini', { onclick: () => { S.counts[S.type] = {}; drawThemeRef?.(); refreshMapRef?.(); } }, '↺ Tudo automático')),
      h('div.hint', meta.countsHint || 'Vazio = automático pelo tamanho do mapa. Muitas construções deixam o mapa maior (ele cresce para caber) e mais pesado.'));
    return det;
  }
  let refreshMapRef = null, drawThemeRef = null;

  // ---------- painel
  let houseUi = null;
  app.extraPanels.push({
    icon: '🏗️', label: 'Construir', gm: true,
    render(el) {
      injectStyle();
      // --- cenário
      const mapPrev = previewBox();
      const status = h('span.gen-stat');
      const desc = h('div.hint');
      const themeRow = h('div.gen-grid');
      const cards = h('div.gen-cards');
      let timer = 0;
      const refreshMap = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const r = runMap();
          if (!r) return mapPrev.set([], '');
          const b = r.scene.bounds;
          let check = '';
          try { const v = validateMap(r.entities); check = v.errors.length ? ` · ⚠️ ${v.errors.length} problema(s)` : ' · ✔ caminhos e escadas ok'; if (v.errors.length) console.warn('[gerador] validação', v.errors); } catch (err) { console.warn(err); }
          const ci = r.city ? ` · ${r.city.placed}/${r.city.wanted} construções · ${r.entities.filter(e => e.kind === 'token').length} NPCs` : '';
          mapPrev.set(r.entities, `${r.entities.length} objetos · ${b ? `${b.size}×${b.size} m` : ''}${ci}${check}`);
        }, 60);
      };
      const catRow = h('div.chip-row');
      const drawCats = () => { clear(catRow); for (const [c, l] of CATS) catRow.append(h('button.chip' + (c === S.cat ? '.active' : ''), { onclick: () => { S.cat = c; const first = MAP_TYPES.find(t => (t.cat || 'mapa') === c); if (first) S.type = first.id; drawCats(); drawCards(); drawTheme(); refreshMap(); } }, l)); };
      const drawCards = () => {
        clear(cards);
        for (const t of MAP_TYPES.filter(t => (t.cat || 'mapa') === S.cat)) cards.append(h('button.gen-card' + (t.id === S.type ? '.active' : ''), { title: t.desc, onclick: () => { S.type = t.id; drawCards(); drawTheme(); refreshMap(); } }, h('span.ic', t.icon), t.label));
        desc.textContent = MAP_TYPES.find(t => t.id === S.type)?.desc || '';
      };
      const drawTheme = () => {
        clear(themeRow);
        const th = THEMES[S.type];
        const meta = MAP_TYPES.find(t => t.id === S.type) || {};
        if (th) themeRow.append(h('span', th.label), selectEl(th.options, S.theme[S.type] ?? th.options[0][0], v => { S.theme[S.type] = v; refreshMap(); }));
        // V7-Y (2, 3): fosso com água em volta da muralha (cidades médias e grandes) e entrada de caverna no morro
        if (S.type === 'medieval-city') themeRow.append(h('span', 'Fosso'), selectEl([['off', 'Desligado (padrão)'], ['auto', 'Automático (cidade grande, qualidade alta)'], ['on', 'Ligado']], S.moat, v => { S.moat = v; refreshMap(); }), check('Caverna ligada (ATP)', S.cave, v => { S.cave = v; refreshMap(); }), h('span', 'Luz'), selectEl([['day', 'Dia (fim de tarde dourado)'], ['night', 'Noite']], S.medPreset, v => { S.medPreset = v; refreshMap(); }));
        if (meta.styles) themeRow.append(h('span', 'Época'), selectEl(meta.styles, S.style, v => { S.style = v; refreshMap(); }));
        if (meta.culture) themeRow.append(h('span', 'Cozinha'), selectEl([['', 'Aleatória'], ...CULTURES.map(c => [c.id, c.label])], S.culture, v => { S.culture = v; refreshMap(); }));
        if (meta.shop) themeRow.append(h('span', 'Loja'), selectEl(SHOP_KINDS, S.shopKind, v => { S.shopKind = v; refreshMap(); }));
        if (meta.layouts) themeRow.append(h('span', meta.layoutsLabel || 'Formato'), selectEl([['', meta.layoutsAuto || 'Aleatório'], ...meta.layouts], meta.layouts.some(l => l[0] === S.layout) ? S.layout : '', v => { S.layout = v; refreshMap(); }));
        if (S.type === 'tower') themeRow.append(h('span', 'Forma'), selectEl([['round', 'Redonda'], ['square', 'Quadrada']], S.towerShape, v => { S.towerShape = v; drawTheme(); refreshMap(); }), ...(S.towerShape === 'round' ? [check('Telhado cônico', S.towerRoof, v => { S.towerRoof = v; refreshMap(); })] : []));
        if (meta.counts) themeRow.append(countsBox(meta));
        themeRow.style.display = themeRow.childElementCount ? '' : 'none';
      };
      const seed = seedRow(() => S.seed, v => { S.seed = v; refreshMap(); });
      refreshMapRef = refreshMap; drawThemeRef = drawTheme;
      const destSel = selectEl([['new', 'Nova cena'], ['here', 'Cena atual (no centro da vista)']], S.dest, v => { S.dest = v; });
      const genBtn = h('button.primary', { onclick: () => commitMap(genBtn, status) }, '✨ Gerar');
      drawCats(); drawCards(); drawTheme();

      // --- grama da cena atual (V5, 46): quantidade, altura e pincel de cortar/repor
      const grassUi = sceneGrassBox();

      // --- casas
      const housePrev = previewBox();
      let htimer = 0;
      const refresh = () => {
        clearTimeout(htimer);
        htimer = setTimeout(() => {
          const r = runHouse();
          if (!r) return housePrev.set([], '');
          housePrev.set(r.entities.filter(e => !e.roof), `${r.entities.length} objetos · ${r.size[0]}×${r.size[1]} m · ${r.floors} andar(es)`);
          rebuildGhost();
        }, 60);
      };
      const hs = S.house;
      const hseed = seedRow(() => hs.seed, v => { hs.seed = v; refresh(); });
      const rotSel = selectEl([['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']], String(hs.rotation), v => { hs.rotation = +v; refresh(); });
      houseUi = { refresh, syncSeed: hseed.sync, syncRotation: () => { rotSel.value = String(hs.rotation); } };
      const toolBtn = h('button.primary', { onclick: () => app.interaction.setTool(app.interaction.tool === 'house' ? 'select' : 'house') }, '🏠 Posicionar casa');
      const hereBtn = h('button', {
        title: 'Cria a casa no centro da vista (alvo da câmera)',
        onclick: () => { const t = app.cameras.target; placeHouse(snapOrigin(t), 0); },
      }, '📍 No centro da vista');
      app.interaction.on?.('tool', id => toolBtn.classList.toggle('active', id === 'house'));

      // --- telhados
      const roofStat = h('span.gen-stat');
      const countRoofs = () => { const r = roofsIn(sceneEnts()); roofStat.textContent = `${r.length} telhado(s) nesta cena · ${r.filter(x => x.roofHidden).length} oculto(s)`; return r; };

      el.append(
        h('div.lp-section', h('span', '🗺️ Gerar cenário')),
        catRow, cards, desc,
        h('div.gen-grid',
          h('span', 'Tamanho'), selectEl(MAP_SIZES.map(s => [s.id, s.label]), S.size, v => { S.size = v; drawTheme(); refreshMap(); }),
          h('span', 'Semente'), seed.el,
        ),
        themeRow,
        h('div.gen-checks',
          check('Mobília', S.furnish, v => { S.furnish = v; refreshMap(); }),
          check('Luzes', S.lights, v => { S.lights = v; refreshMap(); }),
          check('Armadilhas', S.traps, v => { S.traps = v; refreshMap(); }),
          check('Aplicar céu e clima', S.sky, v => { S.sky = v; }),
        ),
        h('div.gen-grid', h('span', 'Água'), selectEl(WATER_KINDS, S.water, v => { S.water = v; refreshMap(); }), h('span', 'Destino'), destSel),
        h('div.gen-grid', { title: 'Mapas ao ar livre (vila, floresta, cemitério, acampamento, Japão feudal). Depois de gerar, a grama continua editável abaixo e no pincel 🖌️.' },
          h('span', '🌾 Grama'), selectEl(GRASS_AMT, S.grass.amt, v => { S.grass.amt = v; refreshMap(); }),
          h('span', 'Altura'), (() => {
            const out = h('span.gen-stat', S.grass.h > 0 ? S.grass.h.toFixed(2) + ' m' : 'do mapa');
            return h('div.gen-row', h('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: S.grass.h, oninput: e => { S.grass.h = +e.target.value; out.textContent = S.grass.h > 0 ? S.grass.h.toFixed(2) + ' m' : 'do mapa'; }, onchange: () => refreshMap() }), out);
          })(),
        ),
        ...(app.water?.decorateMap ? [] : [h('div.hint', 'Água: versão simples do construtor (o módulo de água completo, quando instalado, assume).')]),
        mapPrev.el,
        h('div.gen-actions', h('button', { title: 'Nova semente', onclick: () => { S.seed = randSeed(); seed.sync(); refreshMap(); } }, '🎲 Outra versão'), genBtn),
        status,
        // V5 (pacote X, pedido 7): prancheta para desenhar o mapa (estradas, água, zonas, cômodos, pontos, relevo)
        h('div.gen-actions',
          h('button', { 'data-act': 'mapdraw-open', title: 'Prancheta vista de cima: desenhe estradas, rios, lagos, zonas (casas, lojas, praça, floresta…), cômodos, pontos e relevo; o gerador cria o mapa a partir do desenho', onclick: () => app.mapDraw?.open({ size: { small: 80, medium: 120, large: 160 }[S.size] || 120, style: /city/.test(S.type) ? 'modern' : 'medieval', horror: /horror/.test(S.type), counts: S.counts[/city/.test(S.type) ? S.type : 'village'] || {}, grass: { ...S.grass }, sky: S.sky, seed: S.seed }) }, '✏️ Desenhar mapa'),
          h('button', { 'data-act': 'mapdraw-over', title: 'Abre a prancheta com o mapa desta cena (estradas, água, construções e florestas detectadas) para desenhar por cima', onclick: () => app.mapDraw?.open({ over: true, grass: { ...S.grass } }) }, '🖍️ Desenhar sobre o mapa atual'),
        ),

        grassUi.el,

        h('div.lp-section', h('span', '🏠 Casas e prédios')),
        h('div.gen-grid',
          h('span', 'Construção'), selectEl([['house', '🏠 Casa / prédio'], ...ESTABLISHMENTS.map(x => [x.id, `${x.icon} ${x.label}`])], S.building, v => { S.building = v; refresh(); }),
          h('span', 'Estilo'), selectEl(HOUSE_STYLES.map(s => [s.id, s.label]), hs.style, v => { hs.style = v; refresh(); }),
          h('span', 'Material'), selectEl(HOUSE_MATERIALS.map(s => [s.id, s.label]), hs.material, v => { hs.material = v; refresh(); }),
          h('span', 'Largura (m)'), numberEl(hs.width, 4.5, 45, 1.5, v => { hs.width = Math.min(45, Math.max(4.5, Math.round(v / 1.5) * 1.5)); refresh(); }),
          h('span', 'Profund. (m)'), numberEl(hs.depth, 4.5, 45, 1.5, v => { hs.depth = Math.min(45, Math.max(4.5, Math.round(v / 1.5) * 1.5)); refresh(); }),
          h('span', 'Andares'), numberEl(hs.floors, 1, 12, 1, v => { hs.floors = Math.min(12, Math.max(1, Math.round(v) || 1)); refresh(); }),
          h('span', 'Telhado'), selectEl(ROOF_STYLES.map(s => [s.id, s.label]), hs.roof, v => { hs.roof = v; refresh(); }),
          h('span', 'Rotação'), rotSel,
          h('span', 'Semente'), hseed.el,
        ),
        h('div.gen-checks',
          check('Mobília e luzes', hs.furnish, v => { hs.furnish = v; refresh(); }),
          check('Paredes internas', hs.interiorWalls, v => { hs.interiorWalls = v; refresh(); }),
        ),
        h('div.hint', '6+ andares vira prédio. Estabelecimentos usam o estilo e a semente daqui e a cozinha/loja escolhidas no gerador acima. Na ferramenta: clique no chão para posicionar, R gira 90° (só casas).'),
        housePrev.el,
        h('div.gen-actions', toolBtn, hereBtn),

        h('div.lp-section', h('span', '🚪 Portas')),
        h('div.gen-cards', DOOR_TYPES.map(t => h('button.gen-card', { title: `Colocar: ${t.label} — perto de uma parede encaixa nela; longe vira objeto solto`, onclick: () => app.doors?.setTool(t.id) }, h('span.ic', t.icon), t.label.split(' (')[0]))),
        h('div.hint', 'Clique num modelo e depois no mapa: verde = encaixa na parede (corta o vão e entra na construção); laranja = porta solta (R gira). Clique direito numa porta: configurar (modelo, lado de correr, sensor automático), soltar, encaixar ou prender a uma construção. Também no catálogo de objetos, categoria "Portas".'),

        h('div.lp-section', h('span', '🩸 Decorar (terror)')),
        h('div.gen-checks',
          check('Sujeira', S.decor.dirt, v => { S.decor.dirt = v; }),
          check('Destruição', S.decor.destruction, v => { S.decor.destruction = v; }),
          check('Sangue', S.decor.blood, v => { S.decor.blood = v; }),
          check('Monstros', S.decor.monsters, v => { S.decor.monsters = v; }),
          check('Mais sombrio', S.decor.darker, v => { S.decor.darker = v; }),
        ),
        h('div.gen-grid', h('span', 'Intensidade'), h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: S.decor.intensity, oninput: e => { S.decor.intensity = +e.target.value; } })),
        h('div.gen-actions',
          h('button', { title: 'Cômodo do objeto selecionado (ou onde a câmera está)', onclick: () => decorateLive('room') }, '🚪 Este cômodo'),
          h('button.primary', { onclick: () => decorateLive('scene') }, '🏚️ Cenário inteiro'),
          h('button', { title: 'Apaga os objetos criados pela última decoração', onclick: () => { if (S.lastDecor.length) st.deleteEntities(S.lastDecor).then(() => app.toast('Decoração desfeita.', 'ok')).catch(err => app.toast(err.message, 'error')); S.lastDecor = []; } }, '↶'),
        ),
        h('div.hint', 'Paredes sujas (infiltração, mofo, rachaduras), teias, entulho, móveis quebrados, janelas estilhaçadas, sangue (mãos, arrastos, poças, corpos, vísceras), monstros macabros e luzes fracas piscando. Ctrl+Z também desfaz.'),

        ...(() => {
          const I = S.img;
          const prev = h('canvas.gen-preview');
          const stat = h('span.gen-stat');
          // V7: arquivo novo volta para o automático (escala, chão de imagem, mobília)
          const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: e => { I.file = e.target.files?.[0] || null; I.ppmAuto = true; I.asFloorSet = false; I.furnishSet = false; analyzePlan(prev, stat); } });
          const reanalyze = () => { clearTimeout(I._t); I._t = setTimeout(() => analyzePlan(prev, stat), 250); };
          const ppmIn = numberEl(I.ppm, 2, 400, 1, v => { I.ppm = Math.max(2, v || 20); I.ppmAuto = false; reanalyze(); });
          I.onPpm = v => { ppmIn.value = String(v); };
          const createBtn = h('button.primary', { onclick: () => createPlan(createBtn, stat) }, '🧱 Criar mapa da planta');
          const furnishChk = check('Mobiliar cômodos', I.furnish, v => { I.furnish = v; I.furnishSet = true; reanalyze(); });
          const floorChk = check('Usar a imagem como chão', I.asFloor, v => { I.asFloor = v; I.asFloorSet = true; reanalyze(); });
          I.setFurnish = v => { I.furnish = v; furnishChk.querySelector('input').checked = v; };
          I.setAsFloor = v => { I.asFloor = v; floorChk.querySelector('input').checked = v; };
          return [
            h('div.lp-section', h('span', '🖼️ Planta de imagem (PNG)')),
            file,
            h('div.gen-grid',
              h('span', 'Tipo'), selectEl([['auto', 'Automático'], ['lines', 'Planta (traços no papel)'], ['map', 'Battlemap (colorida)']], I.mode, v => { I.mode = v; reanalyze(); }),
              h('span', 'Fora do desenho'), selectEl([['auto', 'Automático'], ['wall', 'Rocha / vazio (parede)'], ['floor', 'Chão (terreno)']], I.outside, v => { I.outside = v; reanalyze(); }),
              h('span', 'Escala (px/m)'), h('div.gen-row', ppmIn, h('button.mini', { title: 'Escala automática (grade da imagem = 1,5 m por quadrado; senão o tamanho do desenho)', onclick: () => { I.ppmAuto = true; reanalyze(); } }, '✨')),
              h('span', 'Escuro (limiar)'), h('input', { type: 'range', min: 0, max: 200, step: 5, value: I.threshold, title: '0 = automático', onchange: e => { I.threshold = +e.target.value; reanalyze(); } }),
              h('span', 'Estilo'), selectEl([['modern', 'Moderno'], ['medieval', 'Medieval']], I.style, v => { I.style = v; reanalyze(); }),
              h('span', 'Destino'), selectEl([['new', 'Nova cena'], ['here', 'Cena atual (no centro da vista)']], I.dest, v => { I.dest = v; }),
            ),
            h('div.gen-checks',
              check('Portas nos vãos', I.doors, v => { I.doors = v; reanalyze(); }),
              check('Água/grama pela cor', I.colors, v => { I.colors = v; reanalyze(); }),
              furnishChk,
              floorChk,
            ),
            prev, stat,
            h('div.gen-actions', createBtn),
            h('div.hint', 'Planta (traços no papel): paredes cheias, hachuradas ou contornadas viram paredes (texto, cotas e arcos de porta são ignorados), vãos viram portas, regiões fechadas viram cômodos com piso e mobília. Battlemap (mapa colorido visto de cima): o fundo preto/pergaminho vira rocha, a grama em volta é chão, paredes desenhadas escuras viram paredes, azul vira água; a imagem vira o chão e a grade dela (1 quadrado = 1,5 m) é alinhada com a da mesa. Escala: quantos pixels da imagem valem 1 metro (✨ = automático).'),
          ];
        })(),

        h('div.lp-section', h('span', '🏚️ Telhados')),
        h('div.gen-actions',
          h('button', { onclick: () => { setRoofs(countRoofs().filter(r => !r.roofHidden), true); setTimeout(countRoofs, 300); } }, '🙈 Ocultar todos'),
          h('button', { onclick: () => { setRoofs(countRoofs().filter(r => r.roofHidden), false); setTimeout(countRoofs, 300); } }, '👁 Mostrar todos'),
        ),
        roofStat,
        h('div.hint', 'Clique direito numa parede/objeto de uma construção: selecionar tudo, telhado, excluir.'),
      );
      countRoofs();
      st.on('view.scene', countRoofs);
      st.on('view.scene', () => grassUi.draw());
      st.on('entity.created', (sid, e) => { if (e?.kind === 'terrain') grassUi.draw(); });
      st.on('entity.deleted', () => grassUi.draw());
      st.on('entity.created', (sid, e) => { if (e?.roof) countRoofs(); });
      st.on('entity.updated', (sid, e) => { if (e?.roof) countRoofs(); });
      st.on('entity.deleted', () => countRoofs());
      refreshMap(); refresh();
    },
  });
}
