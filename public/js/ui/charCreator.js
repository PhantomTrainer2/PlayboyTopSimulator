// Criador de personagem 2.5D: prévia grande (gira nos 8 lados, toca animações e expressões),
// abas Corpo/Rosto/Cabelo/Roupas/Acessórios/Arma/Expressões/Presets, aleatório, presets na
// biblioteca 'characters' da mesa e aplicação no token (mídia 'doll') e na ficha (retrato).
import { h, clear, openWindow, closeWindow, isWindowOpen, tabs, confirm } from './dom.js';
import { createEntity } from '../shared/entities.js';
import {
  OPTIONS, PALETTES, OUTFITS, OUTFIT_SLOTS, OUTFIT_SETS, HAIRSTYLES, ACCESSORIES, ACC_SLOTS, MARKS, WEAPONS, WEAPON_INFO,
  EXPRESSIONS, ANIM_LIST, BASE_PRESETS, BODY_TYPES, applyBodyType, ERAS, normalize, randomRecipe, applyOutfit, outfitById, isLegacyRecipe, CLOTH_PATTERNS,
  FACE_PRESETS, FACE_PRESETS_V3, facePresetList, faceWithPreset, faceAuto, faceThumbRef, upgradeFace,
} from '../characters/catalog.js';
import { paintFrame, paintPortrait, prepare, FRAME } from '../characters/painter.js';
import { ANIMS, resolveAnim } from '../characters/anims.js';
import { DIR_THETA } from '../characters/frames.js';

// V7 (C2b): categorias das peças no criador e materiais sem estampa
const CLOTH_ERAS = { medieval: 'Medieval', fantasia: 'Fantasia', feudal: 'Japão feudal', cyberpunk: 'Cyberpunk' };
const PAT_OFF = new Set(['metal', 'latex', 'chain', 'lacquer', 'holo', 'leather', 'leather_shiny', 'leather_hard', 'fur', 'wood']);
function clothCat(o) {
  if (o.id === 'none' || o.id === 'barefoot') return 'Sem peça';
  if (CLOTH_ERAS[o.era]) return CLOTH_ERAS[o.era];
  if (o.g?.pat) return 'Estampadas';
  if (/terno|social|paletó|blazer|colete|gala|smoking|gravata|linho/i.test(o.label)) return 'Sociais e ternos';
  return 'Casuais e esportivas';
}
import { dollTokenSize } from '../characters/dollMedia.js';
import { makeCanvas } from '../characters/paint/util.js';
import { createDnd } from '../dnd/creatorTabs.js';
import { WAR_FACTIONS, VG_ORDERS, warFactionById, warFactionSetId } from '../characters/warFactions.js'; // V8 P-WAR (4.2): facções de guerra
import { applyFaction } from '../characters/warFactionRecipe.js';
import { FACTION_CREATURE_PRESETS, factionCreatureRecipe } from '../build/warCreatures.js';
const HAIR_GREYS = ['#6e655c', '#8a8078', '#a8a29a', '#dcd8d0']; // V7 (46): grisalhos (sal e pimenta) e branco

const WIN = 'char-creator';
const DIR_LABELS = ['Frente', 'Frente ¾ (esq.)', 'Lado esquerdo', 'Costas ¾ (esq.)', 'Costas', 'Costas ¾ (dir.)', 'Lado direito', 'Frente ¾ (dir.)'];

const CSS = `
.cc2 { display: flex; gap: 12px; height: 100%; min-height: 0; padding: 10px; box-sizing: border-box; }
.cc2-left { width: 420px; flex: none; display: flex; flex-direction: column; gap: 6px; min-height: 0; }
.cc2-stage { position: relative; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; flex: 1; min-height: 360px;
  background: radial-gradient(ellipse at 50% 30%, #4a4458 0%, #1e1b26 62%, #0f0e14 100%); display: flex; align-items: flex-end; justify-content: center; cursor: grab; user-select: none; }
.cc2-stage.paranormal { background: radial-gradient(ellipse at 50% 32%, #6a1216 0%, #250608 60%, #0d0304 100%); }
.cc2-stage canvas { display: block; max-width: 100%; max-height: 100%; }
.cc2-stage .cc2-hint { position: absolute; top: 8px; left: 10px; font-size: 11px; opacity: .65; pointer-events: none; }
.cc2-stage .cc2-dir { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); font-size: 11px; background: rgba(0,0,0,.45); padding: 2px 8px; border-radius: 99px; pointer-events: none; }
.cc2-row { display: flex; gap: 5px; align-items: center; flex-wrap: wrap; }
.cc2-row > select, .cc2-row > input[type=text] { flex: 1; min-width: 0; }
.cc2-right { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.cc2-right .tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.cc2-right .tabs-body { flex: 1; min-height: 0; overflow-y: auto; }
.cc2 .tab-pane { padding: 8px 12px; }
.cc2-field { margin-bottom: 9px; }
.cc2-label { font-size: 12px; opacity: .72; margin-bottom: 4px; display: flex; justify-content: space-between; gap: 8px; }
.cc2-h { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; opacity: .55; margin: 12px 0 6px; border-bottom: 1px solid var(--border); padding-bottom: 3px; }
.cc2 .chip { flex: none; }
.cc2 .chip.active, .cc2 .chip.active:hover { background: var(--accent); border-color: var(--accent); color: #fff; }
.cc2-sw { width: 22px; height: 22px; min-width: 22px; border-radius: 50%; padding: 0; border: 2px solid rgba(255,255,255,.15); flex: none; }
.cc2-sw.active { border-color: #fff; box-shadow: 0 0 0 2px var(--accent); }
.cc2-sw.none { background: repeating-linear-gradient(45deg, #444 0 4px, #222 4px 8px) !important; }
.cc2-color { width: 30px; height: 24px; padding: 0; border: none; background: none; cursor: pointer; flex: none; }
.cc2-range { display: flex; gap: 8px; align-items: center; }
.cc2-range input { flex: 1; }
.cc2-range span { width: 56px; text-align: right; font-size: 12px; opacity: .8; }
.cc2-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.cc2-slot { border: 1px solid var(--border); border-radius: 10px; padding: 8px; margin-bottom: 8px; }
.cc2-preset { display: flex; align-items: center; gap: 8px; padding: 4px; border: 1px solid var(--border); border-radius: 8px; margin-bottom: 6px; }
.cc2-preset canvas { width: 52px; height: 52px; border-radius: 8px; flex: none; }
.cc2-preset .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc2-actions { display: flex; gap: 6px; }
.cc2-actions button { flex: 1; }
.cc2-actions .primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.cc2-faces { display: grid; grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); gap: 6px; margin-bottom: 8px; }
.cc2-face { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--border); border-radius: 8px; background: none; color: inherit; font-size: 11px; cursor: pointer; min-width: 0; }
.cc2-face canvas { width: 64px; height: 64px; border-radius: 6px; display: block; }
.cc2-face span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc2-face.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.cc2-note { font-size: 12px; background: rgba(255,200,80,.12); border: 1px solid rgba(255,200,80,.35); border-radius: 8px; padding: 6px 8px; }
`;
function ensureCss() { if (!document.getElementById('cc2-style')) document.head.appendChild(h('style#cc2-style', CSS)); }

const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setP(o, p, v) { const ks = p.split('.'); const last = ks.pop(); let t = o; for (const k of ks) t = t[k] ||= {}; t[last] = v; }
const clone = o => JSON.parse(JSON.stringify(o));
const toBlob = canvas => new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Falha ao gerar PNG'))), 'image/png'));
const slug = s => (s || 'personagem').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'personagem';

/** Abre o criador. opts: { tokenId?, actorId?, position?, recipe? } */
export function openCharacterCreator(app, opts = {}) {
  ensureCss();
  const st = app.store;
  const token = opts.tokenId ? st.entity(opts.tokenId) : null;
  const actorId = opts.actorId || token?.actorId || (!st.isGM ? st.myActor?.()?.id : null) || null;
  const actor = actorId ? st.actor(actorId) : null;
  const startRaw = opts.recipe || token?.media?.recipe || actor?.tokenMedia?.recipe || null;
  const legacy = !!startRaw && (isLegacyRecipe(startRaw) || token?.media?.type === 'spritesheet');
  const S = {
    recipe: normalize(startRaw ? clone(startRaw) : { ...randomRecipe(Date.now() % 1e6, { face: 3 }), name: token?.name || actor?.name || 'Personagem' }),
    dir: 0, auto: false, anim: 'idle', expr: '', mode: 'full', tab: 0, t0: performance.now(), ver: 0, drawn: '', busy: false, era: '',
  };
  if (!startRaw && (token?.name || actor?.name)) S.recipe.name = token?.name || actor?.name;
  // o mestre pode travar a aparência do token (app.perms.canCustomize): o jogador só olha
  const readOnly = !!token && !st.isGM && app.perms?.canCustomize?.(token) === false;
  const changed = () => { S.ver++; };

  // ------------------------------------------------ prévia
  const stage = h('div.cc2-stage');
  const canvas = h('canvas');
  const dirTag = h('div.cc2-dir', DIR_LABELS[0]);
  stage.append(canvas, h('div.cc2-hint', 'Arraste para girar'), dirTag);
  const ctx = canvas.getContext('2d');
  let raf = 0;
  function sizeCanvas() {
    const r = stage.getBoundingClientRect();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const Hc = Math.max(300, Math.min(r.height - 4, (r.width - 4) / FRAME.aspect));
    const Wc = S.mode === 'portrait' ? Math.min(r.width - 4, Hc) : Hc * FRAME.aspect;
    const W = Math.round(Wc * dpr), H = Math.round((S.mode === 'portrait' ? Wc : Hc) * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; canvas.style.width = Math.round(W / dpr) + 'px'; canvas.style.height = Math.round(H / dpr) + 'px'; S.drawn = ''; }
  }
  function draw(frame, dir) {
    const W = canvas.width, H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    try {
      if (S.mode === 'portrait') { paintPortrait(canvas, S.recipe, Math.min(W, H), { expr: S.expr || undefined, theta: DIR_THETA[dir] === 0 ? -0.42 : DIR_THETA[dir] }); return; }
      // sombra no chão
      const k = H / FRAME.units, gy = H - FRAME.ground * k;
      const g = ctx.createRadialGradient(W / 2, gy, 0, W / 2, gy, W * 0.32);
      g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(W / 2, gy); ctx.scale(1, 0.22); ctx.translate(-W / 2, -gy); ctx.fillStyle = g; ctx.fillRect(0, gy - W * 0.35, W, W * 0.7); ctx.restore();
      const layer = makeCanvas(W, H);
      paintFrame(layer.getContext('2d'), prepare(S.recipe), { theta: DIR_THETA[dir], anim: S.anim, frame, expr: S.expr || undefined, W, H });
      ctx.drawImage(layer, 0, 0);
    } catch (err) { console.warn('[criador] prévia', err); }
  }
  function loop(now) {
    if (!isWindowOpen(WIN)) return;
    sizeCanvas();
    const def = ANIMS[resolveAnim(S.anim)];
    const t = (now - S.t0) / 1000;
    let frame;
    if (def.loop) frame = Math.floor(t * def.fps) % def.frames;
    else { const cyc = def.frames + Math.round(def.fps * 0.8); frame = Math.min(def.frames - 1, Math.floor(t * def.fps) % cyc); }
    const dir = S.auto ? Math.floor(t / 1.1) % 8 : S.dir;
    const key = `${S.ver}|${dir}|${S.anim}|${frame}|${S.expr}|${S.mode}|${canvas.width}`;
    if (key !== S.drawn) { draw(frame, dir); S.drawn = key; dirTag.textContent = DIR_LABELS[dir]; }
    raf = requestAnimationFrame(loop);
  }
  // girar arrastando
  let drag = null;
  stage.addEventListener('pointerdown', e => { drag = { x: e.clientX, dir: S.dir }; S.auto = false; autoBtn.classList.remove('active'); stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing'; });
  stage.addEventListener('pointermove', e => { if (!drag) return; const steps = Math.round((e.clientX - drag.x) / 45); S.dir = ((drag.dir - steps) % 8 + 8) % 8; });
  stage.addEventListener('pointerup', () => { drag = null; stage.style.cursor = ''; });
  const rot = d => { S.dir = ((S.dir + d) % 8 + 8) % 8; S.auto = false; autoBtn.classList.remove('active'); };
  const autoBtn = h('button.chip', { title: 'Girar sozinho', onclick: () => { S.auto = !S.auto; autoBtn.classList.toggle('active', S.auto); S.t0 = performance.now(); } }, '🔄');
  const animSel = h('select', { title: 'Animação da prévia', onchange: e => { S.anim = e.target.value; S.t0 = performance.now(); } }, ANIM_LIST.map(([v, l]) => h('option', { value: v }, l)));
  const exprSel = h('select', { title: 'Expressão da prévia', onchange: e => { S.expr = e.target.value; } }, h('option', { value: '' }, 'Expressão padrão'), EXPRESSIONS.map(([v, l, i]) => h('option', { value: v }, `${i} ${l}`)));
  const portraitBtn = h('button.chip', { title: 'Ver retrato', onclick: () => { S.mode = S.mode === 'portrait' ? 'full' : 'portrait'; portraitBtn.classList.toggle('active', S.mode === 'portrait'); S.drawn = ''; } }, '🖼️ Retrato');
  const nameInput = h('input', { type: 'text', value: S.recipe.name, placeholder: 'Nome', oninput: e => { S.recipe.name = e.target.value; } });

  // ------------------------------------------------ construtores de controles
  const field = (label, ...ch) => h('div.cc2-field', h('div.cc2-label', label), ...ch);
  function chips(label, list, get, set, { after } = {}) {
    const row = h('div.cc2-row');
    const paint = () => { clear(row); const cur = get(); for (const [v, l] of list) row.append(h('button.chip' + (cur === v ? '.active' : ''), { onclick: () => { set(v); changed(); paint(); after?.(); } }, l)); };
    paint();
    return label ? field(label, row) : row;
  }
  function multiChips(label, list, get, set) {
    const row = h('div.cc2-row');
    const paint = () => { clear(row); const cur = get(); for (const [v, l] of list) row.append(h('button.chip' + (cur.includes(v) ? '.active' : ''), { onclick: () => { const s = new Set(get()); s.has(v) ? s.delete(v) : s.add(v); set([...s]); changed(); paint(); } }, l)); };
    paint();
    return field(label, row);
  }
  function colors(label, palette, get, set, { none = false } = {}) {
    const row = h('div.cc2-row');
    const paint = () => {
      clear(row);
      const cur = (get() || '').toLowerCase();
      if (none) row.append(h('button.cc2-sw.none' + (!cur ? '.active' : ''), { title: 'Nenhuma / automática', onclick: () => { set(''); changed(); paint(); } }));
      for (const c of palette) if (c) row.append(h('button.cc2-sw' + (cur === c.toLowerCase() ? '.active' : ''), { title: c, style: { background: c }, onclick: () => { set(c); changed(); paint(); } }));
      row.append(h('input.cc2-color', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#888888', title: 'Cor personalizada', oninput: e => { set(e.target.value); changed(); }, onchange: () => paint() }));
    };
    paint();
    return label ? field(label, row) : row;
  }
  function slider(label, path, min, max, step, fmt = v => Math.round(v * 100) + '%') {
    const out = h('span', fmt(getP(S.recipe, path)));
    const inp = h('input', { type: 'range', min, max, step, value: getP(S.recipe, path), oninput: e => { setP(S.recipe, path, +e.target.value); out.textContent = fmt(+e.target.value); changed(); } });
    return field(label, h('div.cc2-range', inp, out));
  }
  const R = () => S.recipe;
  // V5 (pacote U, pedidos 63–65): abas de D&D — raça, equipamento e (mestre) monstros
  let dnd = null;
  try { dnd = createDnd({ app, S, R, setRecipe: r => { S.recipe = r; }, changed, rerender: () => rerender(), field, chips, colors, actorId, token, opts }); }
  catch (err) { console.warn('[criador] D&D', err); }

  // ------------------------------------------------ rosto (V7 face6): presets em miniatura, contorno, sortear, limpar, atualizar
  const faceFilter = { sex: '', age: '', race: '' }; // filtros só do criador (não vão para a receita)
  let faceGridEl = null;
  const THUMB = 96;
  const FACE_REF = {}; // receita de referência por sexo (sem chapéu/capuz): as miniaturas mostram só o rosto
  function faceRef(sex) {
    if (!FACE_REF[sex]) FACE_REF[sex] = faceThumbRef(sex);
    return FACE_REF[sex];
  }
  const sexOfBase = () => (R().base === 'fem' ? 'fem' : 'masc');
  function faceControls() {
    const fvNow = R().face.fv, fv2 = fvNow >= 2, fv3 = fvNow === 3, FV = fv3 ? 3 : 2; // V8 fv 3: anime (novo) ou clássico (fv 2)
    const out = [];
    // V8 fv 3: estilo do rosto escolhido pelo jogador (troca pela mesma semente e preset parecido; só vale depois de Aplicar)
    out.push(chips('Estilo do rosto', [[3, 'Anime (novo)'], [2, 'Clássico']], () => R().face.fv, v => { S.recipe = faceWithPreset(R(), R().face.preset || null, null, v); }, { after: () => rerender() }));
    if (!fv2) {
      out.push(h('div.cc2-note', h('b', 'Rosto clássico. '), 'Esta ficha usa o rosto de antes; ele não muda sozinho. Presets, contorno e "Limpar" ficam disponíveis depois de atualizar. A semente é a mesma e as marcas (cicatrizes, pintas, tatuagens) são mantidas.'),
        h('div.cc2-row', { style: { margin: '6px 0 8px' } }, h('button.chip', { title: 'Converte para o rosto novo (fv 2) pela mesma semente. Só vale depois de Aplicar.', onclick: () => { S.recipe = upgradeFace(R()); changed(); rerender(); app.toast?.('🔄 Rosto atualizado (fv 2). Clique em Aplicar para salvar.', 'ok'); } }, '🔄 Atualizar rosto')));
    }
    out.push(h('div.cc2-row', { style: { marginBottom: '8px' } },
      h('button.chip', { title: 'Novo rosto aleatório (preset e variação) — corpo, roupa, cabelo e cor ficam como estão', onclick: () => {
        const all = facePresetList({ ...faceFilter, fv: FV }), pool = all.length ? all : facePresetList({ fv: FV });
        const P = pool[Math.floor(Math.random() * pool.length)];
        S.recipe = faceWithPreset(R(), P.id, Math.floor(Math.random() * 1e9), FV); changed(); rerender();
      } }, '🎲 Sortear rosto'),
      h('button.chip', { title: 'Volta ao rosto automático desta semente (sem preset escolhido, contorno 100%)', disabled: !fv2 || undefined, onclick: () => { S.recipe = faceAuto(R()); changed(); rerender(); } }, '↺ Limpar')));
    if (!fv2) return out;
    const cur = (fv3 ? FACE_PRESETS_V3 : FACE_PRESETS).find(p => p.id === R().face.preset);
    out.push(
      chips('Sexo', [['', 'Todos'], ['fem', 'Feminino'], ['masc', 'Masculino']], () => faceFilter.sex, v => { faceFilter.sex = v; }, { after: paintFaceGrid }),
      chips('Idade', [['', 'Todas'], ['jovem', 'Sem idosos'], ['velho', 'Idosos']], () => faceFilter.age, v => { faceFilter.age = v; }, { after: paintFaceGrid }),
      chips('Raça (rosto mais provável)', [['', 'Todas'], ['elfo', 'Elfo'], ['anao', 'Anão'], ['halfling', 'Halfling'], ['draconato', 'Draconato'], ['tiferino', 'Tiferino']], () => faceFilter.race, v => { faceFilter.race = v; }, { after: paintFaceGrid }),
      h('div.cc2-label', 'Preset: ', cur ? cur.label : 'automático (da semente)'));
    faceGridEl = h('div.cc2-faces');
    out.push(faceGridEl, h('div.cc2-two', slider('Largura da cabeça', 'face.hw', 0.93, 1.07, 0.01), slider('Altura do rosto', 'face.fh', 0.93, 1.07, 0.01)));
    paintFaceGrid();
    return out;
  }
  const THUMBS = (globalThis.__ccFaceThumbs ||= new Map()); // miniaturas por preset/sexo: sobrevivem a reaberturas do criador
  function faceThumb(id, sex, fv = 2) {
    const key = fv + '|' + id + '|' + sex; // V8 fv 3: miniaturas de cada estilo (anime e clássico) ficam em cache separado
    if (!THUMBS.has(key)) {
      const c = makeCanvas(THUMB, THUMB);
      try { paintPortrait(c, faceWithPreset(faceRef(sex), id, 4242, fv), THUMB, { theta: -0.15 }); } catch (err) { console.warn('[criador] miniatura', err); }
      THUMBS.set(key, c);
    }
    return THUMBS.get(key);
  }
  let faceRun = 0;
  function paintFaceGrid() {
    const grid = faceGridEl;
    if (!grid) return;
    clear(grid);
    const run = ++faceRun, sex = sexOfBase(), cur = R().face.preset, fvG = R().face.fv === 3 ? 3 : 2;
    const cells = facePresetList({ ...faceFilter, fv: fvG }).map(P => {
      const cv = h('canvas', { width: THUMB, height: THUMB });
      grid.append(h('button.cc2-face' + (cur === P.id ? '.active' : ''), { title: P.label, onclick: () => { S.recipe = faceWithPreset(R(), P.id, null, fvG); changed(); rerender(); } }, cv, h('span', P.label)));
      return { cv, id: P.id };
    });
    // desenha em fatias: a primeira vez gera a miniatura (cache), as seguintes são cópias rápidas
    // adiado: a aba ainda não está no documento quando a grade é montada (isConnected seria falso)
    setTimeout(async () => {
      let gen = 0;
      for (const c of cells) {
        if (run !== faceRun || !c.cv.isConnected) return;
        const had = THUMBS.has(fvG + '|' + c.id + '|' + sex);
        c.cv.getContext('2d').drawImage(faceThumb(c.id, sex, fvG), 0, 0, THUMB, THUMB);
        if (!had && ++gen % 3 === 0) await new Promise(r => setTimeout(r, 0));
      }
    }, 0);
  }

  // ------------------------------------------------ abas
  let tabsEl = null;
  const rerender = () => { const i = S.tab; renderControls(); tabsEl.select(i); };
  const TABS = [
    { icon: '🧍', label: 'Corpo', render: p => p.append(
      // V7 (46): estilo do desenho — Anime/Toon (padrão: cabeça maior, olhos grandes, sombra em 2 tons) ou o Clássico pintado
      chips('Estilo do desenho', OPTIONS.art, () => R().style.art || 'toon', v => { R().style.art = v; }),
      chips('Base', OPTIONS.base, () => R().base, v => { R().base = v; Object.assign(R().body, BASE_PRESETS[v].body); Object.assign(R().face, BASE_PRESETS[v].face); }, { after: rerender }),
      // V7 (46, C3c): tipo de corpo — aplica os valores do tipo (os controles abaixo continuam livres para ajuste fino)
      chips('Tipo de corpo', Object.entries(BODY_TYPES).map(([k, t]) => [k, t.label]), () => null, v => applyBodyType(R(), v), { after: rerender }),
      colors('Pele', PALETTES.skin, () => R().body.skin, v => { R().body.skin = v; }),
      h('div.cc2-two',
        slider('Altura', 'body.height', 0.7, 2.6, 0.01, v => v.toFixed(2) + ' m'),
        slider('Músculos (fraco ↔ forte)', 'body.muscle', 0, 1, 0.01),
        slider('Peso (magro ↔ gordo)', 'body.weight', 0, 1, 0.01),
        slider('Ombros', 'body.shoulders', 0, 1, 0.01),
        slider('Cintura', 'body.waist', 0, 1, 0.01),
        slider('Quadril', 'body.hips', 0, 1, 0.01),
        slider('Seios', 'body.breasts', 0, 1, 0.01),
        slider('Bunda', 'body.butt', 0, 1, 0.01),
        slider('Comprimento das pernas', 'body.legs', 0, 1, 0.01),
        slider('Pescoço', 'body.neck', 0, 1, 0.01),
        slider('Idade (jovem ↔ idoso)', 'body.age', 0, 1, 0.01))) },
    { icon: '🙂', label: 'Rosto', render: p => p.append(
      // V7 face6: presets, contorno (largura/altura), sortear e limpar; fichas antigas (fv 1) pedem "Atualizar rosto"
      ...faceControls(),
      chips('Formato do rosto', OPTIONS.faceShape, () => R().face.shape, v => { R().face.shape = v; }),
      h('div.cc2-two', slider('Mandíbula', 'face.jaw', 0, 1, 0.01), slider('Queixo', 'face.chin', 0, 1, 0.01), slider('Maçãs do rosto', 'face.cheekbones', 0, 1, 0.01), slider('Sardas', 'face.freckles', 0, 1, 0.01)),
      h('div.cc2-h', 'Olhos'),
      chips(null, OPTIONS.eyes, () => R().face.eyes, v => { R().face.eyes = v; }),
      colors('Cor dos olhos', PALETTES.eyes, () => R().face.eyeColor, v => { R().face.eyeColor = v; }),
      h('div.cc2-two', slider('Tamanho dos olhos', 'face.eyeSize', 0, 1, 0.01), slider('Distância entre os olhos', 'face.eyeSpacing', 0, 1, 0.01)),
      h('div.cc2-h', 'Sobrancelhas'),
      chips(null, OPTIONS.brows, () => R().face.brows, v => { R().face.brows = v; }),
      slider('Espessura', 'face.browThick', 0, 1, 0.01),
      h('div.cc2-h', 'Nariz'),
      chips(null, OPTIONS.nose, () => R().face.nose, v => { R().face.nose = v; }),
      h('div.cc2-two', slider('Tamanho', 'face.noseSize', 0, 1, 0.01), slider('Largura', 'face.noseWidth', 0, 1, 0.01)),
      h('div.cc2-h', 'Boca'),
      chips(null, OPTIONS.mouth, () => R().face.mouth, v => { R().face.mouth = v; }),
      h('div.cc2-two', slider('Lábios (finos ↔ cheios)', 'face.lips', 0, 1, 0.01), slider('Largura da boca', 'face.mouthWidth', 0, 1, 0.01)),
      colors('Cor dos lábios', PALETTES.lips.filter(Boolean), () => R().face.lipColor, v => { R().face.lipColor = v; }, { none: true }),
      h('div.cc2-h', 'Orelhas e maquiagem'),
      chips('Orelhas', OPTIONS.ears, () => R().face.ears, v => { R().face.ears = v; }),
      h('div.cc2-two', slider('Delineado', 'face.makeup.eyeliner', 0, 1, 0.01), slider('Blush', 'face.makeup.blush', 0, 1, 0.01)),
      colors('Batom', PALETTES.lips.filter(Boolean), () => R().face.makeup.lipstick, v => { R().face.makeup.lipstick = v; }, { none: true }),
      colors('Sombra nos olhos', ['#5a3a7a', '#8e1d22', '#2d5f8e', '#3a5a2a', '#14161c', '#c0a060', '#a8508e'], () => R().face.makeup.shadow, v => { R().face.makeup.shadow = v; }, { none: true }),
      h('div.cc2-h', 'Cicatrizes, tatuagens e marcas'),
      multiChips(null, MARKS, () => R().marks, v => { R().marks = v; }),
      colors('Cor das tatuagens', PALETTES.ink, () => R().markColor, v => { R().markColor = v; })) },
    { icon: '💇', label: 'Cabelo', render: p => {
      const groups = [[0, 'Raspado / curto'], [1, 'Curto'], [2, 'Médio'], [3, 'Longo'], [4, 'Muito longo']];
      p.append(h('div.cc2-h', 'Estilo'));
      for (const [len, title] of groups) {
        const list = HAIRSTYLES.filter(x => (x.len ?? 1) === len).map(x => [x.id, x.label]);
        if (list.length) p.append(field(title, chips(null, list, () => R().hair.style, v => { R().hair.style = v; })));
      }
      p.append(
        colors('Cor do cabelo', PALETTES.hair.concat(HAIR_GREYS), () => R().hair.color, v => { R().hair.color = v; }),
        chips('Brilho neon (cyberpunk)', [[false, 'Não'], [true, 'Sim']], () => !!R().hair.neon, v => { R().hair.neon = v; }),
        colors('Pontas / mechas coloridas', PALETTES.hair.slice(9), () => R().hair.highlight, v => { R().hair.highlight = v; }, { none: true }),
        slider('Grisalho (fios brancos misturados)', 'hair.salt', 0, 1, 0.01), // V7 (C1)
        h('div.cc2-h', 'Barba e pelos'),
        chips('Barba / bigode', OPTIONS.facialHair, () => R().hair.facial, v => { R().hair.facial = v; }),
        colors('Cor da barba (vazio = igual ao cabelo)', PALETTES.hair.concat(HAIR_GREYS), () => R().hair.facialColor, v => { R().hair.facialColor = v; }, { none: true }),
        colors('Cor das sobrancelhas (vazio = automática)', PALETTES.hair, () => R().hair.browColor, v => { R().hair.browColor = v; }, { none: true }));
    } },
    { icon: '👕', label: 'Roupas', render: p => {
      p.append(field('Época', chips(null, ERAS, () => S.era, v => { S.era = v; }, { after: rerender })));
      // V8 P-WAR (4.2): facções da guerra futurista (Vanguarda com as 5 Ordens, Sucata, Renegados; Enxame e Sepulcro são criaturas)
      if (S.era === 'guerra') {
        const W = S.war || (S.war = { f: '', order: VG_ORDERS[0].id, role: '' });
        const apply = () => {
          const F = warFactionById(W.f); if (!F) return;
          const keep = S.recipe.name;
          if (F.kind === 'creature') { const pr = FACTION_CREATURE_PRESETS.find(x => x.id === W.role) || FACTION_CREATURE_PRESETS.find(x => x.faction === F.id); S.recipe = normalize(factionCreatureRecipe(pr.design)); }
          else S.recipe = applyFaction(S.recipe, W.f, W.role || F.roles[0], { order: W.order });
          S.recipe.name = keep; nameInput.value = keep || ''; changed(); rerender();
        };
        const F = warFactionById(W.f);
        p.append(field('Facção de guerra (conjunto completo: corpo, armadura, armas e cores)', chips(null, [['', 'Nenhuma'], ...WAR_FACTIONS.map(f => [f.id, f.icon + ' ' + f.label])], () => W.f, v => { W.f = v; W.role = ''; }, { after: () => { if (W.f) apply(); else rerender(); } })));
        if (F) p.append(h('div.cc2-label', F.desc));
        if (F?.id === 'vanguarda') p.append(field('Ordem (cores da armadura)', chips(null, VG_ORDERS.map(o => [o.id, o.label]), () => W.order, v => { W.order = v; }, { after: apply })));
        if (F?.kind === 'humanoid') p.append(field('Papel', chips(null, F.roles.map(r => [r, (OUTFIT_SETS.find(s => s.id === warFactionSetId(F.id, r, W.order))?.label || r).replace(/ \(.*\)$/, '')]), () => W.role || F.roles[0], v => { W.role = v; }, { after: apply })));
        if (F?.kind === 'creature') p.append(field('Criatura', chips(null, FACTION_CREATURE_PRESETS.filter(x => x.faction === F.id).map(x => [x.id, x.name]), () => W.role, v => { W.role = v; }, { after: apply })));
      }
      const sets = OUTFIT_SETS.filter(s => !s.faction && (!S.era || s.era === S.era || s.era === 'todos'));
      p.append(field('Conjuntos prontos (roupa, acessórios, armas e cabelo do tema)', h('div.cc2-row', sets.map(s => h('button.chip', { title: ERAS.find(e => e[0] === s.era)?.[1] || '', onclick: () => { S.recipe = applyOutfit(S.recipe, s.id, { extras: true }); changed(); rerender(); } }, s.label)))));
      for (const [slot, title] of OUTFIT_SLOTS) {
        const items = OUTFITS.filter(o => o.slot === slot && (!S.era || o.era === S.era || o.era === 'todos' || o.id === 'none' || o.id === 'barefoot'));
        const box = h('div.cc2-slot');
        const paint = () => {
          clear(box);
          const cur = R().clothes[slot] || { id: 'none' };
          const def = outfitById(slot, cur.id);
          box.append(h('div.cc2-label', h('b', title), def && def.id !== 'none' && def.id !== 'barefoot' ? h('span', def.label) : null));
          const pick = v => {
            const prev = R().clothes[slot];
            const d = outfitById(slot, v);
            const keep = prev && prev.id !== 'none' && prev.id !== 'barefoot' && prev.color;
            R().clothes[slot] = { id: v, color: keep ? prev.color : (d?.color || '#888888') };
            if (d?.color2) R().clothes[slot].color2 = prev?.color2 || d.color2;
            if (d?.g?.dress && slot === 'top') R().clothes.bottom = { id: 'none' };
          };
          // V7 (C2b): peças agrupadas por categoria (casuais, estampadas, ternos, eras) em vez de uma lista só
          const groups = new Map();
          for (const o of items) { const k = clothCat(o); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
          for (const [gname, list] of groups) {
            box.append(h('div', { style: { margin: '6px 0 2px', fontSize: '12px', opacity: '0.75' } }, gname));
            box.append(chips(null, list.map(o => [o.id, o.label]), () => R().clothes[slot]?.id, pick, { after: paint }));
          }
          if (def && def.g) {
            box.append(colors('Cor', PALETTES.cloth.concat(PALETTES.metal.slice(0, 4)), () => R().clothes[slot]?.color, v => { R().clothes[slot].color = v; }));
            // V7 (C2b): estampa escolhida pelo usuário (vale para a peça inteira); a da peça aparece marcada
            const canPat = ['top', 'outer', 'armor', 'bottom'].includes(slot) && !PAT_OFF.has(def.g.mat);
            const effPat = () => R().clothes[slot]?.pat ?? def.g.pat ?? 'none';
            if (canPat) box.append(chips('Estampa', CLOTH_PATTERNS, effPat, v => { R().clothes[slot].pat = v; }, { after: paint }));
            if (def.color2 || (canPat && effPat() !== 'none')) box.append(colors('Cor secundária (cor do desenho)', PALETTES.cloth, () => R().clothes[slot]?.color2, v => { R().clothes[slot].color2 = v; }));
          }
        };
        paint();
        p.append(box);
      }
    } },
    { icon: '🎩', label: 'Acessórios', render: p => {
      for (const [slot, title] of ACC_SLOTS) {
        const box = h('div.cc2-slot');
        const items = ACCESSORIES.filter(a => a.slot === slot);
        const paint = () => {
          clear(box);
          box.append(h('div.cc2-label', h('b', title)));
          box.append(chips(null, items.map(a => [a.id, a.label]), () => R().acc[slot]?.id, v => { const d = items.find(a => a.id === v); R().acc[slot] = { id: v, color: R().acc[slot]?.id !== 'none' && R().acc[slot]?.color ? R().acc[slot].color : (d?.color || '#1e1f24') }; }, { after: paint }));
          if (R().acc[slot]?.id && R().acc[slot].id !== 'none') box.append(colors('Cor', PALETTES.cloth.concat(PALETTES.metal), () => R().acc[slot]?.color, v => { R().acc[slot].color = v; }));
        };
        paint();
        p.append(box);
      }
    } },
    { icon: '⚔️', label: 'Arma', render: p => {
      const list = h('div');
      const paint = () => {
        clear(list);
        R().weapons.forEach((w, i) => {
          const box = h('div.cc2-slot');
          box.append(h('div.cc2-label', h('b', `Arma ${i + 1}`), h('button.mini', { onclick: () => { R().weapons.splice(i, 1); changed(); paint(); } }, '🗑 Remover')));
          box.append(chips('Tipo', WEAPONS.filter(x => x[0] !== 'none'), () => w.type, v => { w.type = v; w.mount = WEAPON_INFO[v]?.mount || w.mount; }, { after: paint }));
          box.append(chips('Onde carrega', OPTIONS.mount, () => w.mount, v => { w.mount = v; }));
          box.append(colors('Metal / cor', PALETTES.metal, () => w.color, v => { w.color = v; }));
          list.append(box);
        });
        if (R().weapons.length < 3) list.append(h('button', { onclick: () => { R().weapons.push({ type: 'sword', mount: 'hip', color: '#c9ced6' }); changed(); paint(); } }, '➕ Adicionar arma'));
      };
      paint();
      p.append(h('div.cc2-note', 'Armas desenhadas no personagem: na mão, na cintura/bainha, no coldre ou nas costas (acompanham o giro do corpo). Se o token equipar uma arma do 🗡️ Arsenal, a arma 3D toma o lugar destas.'), h('div', { style: { height: '8px' } }), list);
    } },
    { icon: '🎭', label: 'Expressões', render: p => p.append(
      field('Expressão padrão do personagem (auras e ações podem trocar durante o jogo)', h('div.cc2-row', EXPRESSIONS.map(([v, l, i]) => h('button.chip' + (R().face.expression === v ? '.active' : ''), { onclick: e => { R().face.expression = v; S.expr = ''; exprSel.value = ''; changed(); for (const b of e.target.parentElement.children) b.classList.toggle('active', b === e.target); } }, `${i} ${l}`)))),
      field('Testar expressão na prévia', h('div.cc2-row', EXPRESSIONS.map(([v, l, i]) => h('button.chip', { onclick: () => { S.expr = v; exprSel.value = v; } }, i)))),
      h('div.cc2-h', 'Estilo da pintura'),
      chips('Desenho', OPTIONS.art, () => R().style.art || 'toon', v => { R().style.art = v; }),
      chips('Luz', OPTIONS.light, () => R().style.light, v => { R().style.light = v; stage.classList.toggle('paranormal', v === 'paranormal'); }),
      slider('Contorno', 'style.outline', 0, 1, 0.01),
      h('div.cc2-h', 'Animações'),
      field('Toque qualquer animação na prévia', h('div.cc2-row', ANIM_LIST.map(([v, l]) => h('button.chip', { onclick: () => { S.anim = v; animSel.value = v; S.t0 = performance.now(); } }, l))))) },
    { icon: '📚', label: 'Presets', render: p => renderPresets(p), onShow: p => renderPresets(p) },
  ];
  if (dnd) {
    TABS.unshift(dnd.tabs.race);
    // V8 (1.3b): a aba Equipamento (escolher armas/armaduras/pacotes com preço) é do mestre — o jogador recebe equipamento
    // de lojas, baús e do mestre, não da criação de personagem. (Não há kit inicial gratuito de classe/antecedente aqui.)
    if (st.isGM) TABS.splice(TABS.findIndex(t => t.label === 'Arma') + 1, 0, dnd.tabs.equip);
    if (st.isGM) TABS.push(dnd.tabs.monsters);
    const want = { raca: 'Raça', equipamento: 'Equipamento', monstros: 'Monstros' }[opts.tab];
    if (want && TABS.some(t => t.label === want)) S.tab = TABS.findIndex(t => t.label === want);
  }
  const right = h('div.cc2-right');
  function renderControls() { clear(right); tabsEl = tabs(TABS, S.tab, i => { S.tab = i; }); right.append(tabsEl); }
  function reload(recipe) {
    S.recipe = normalize(clone(recipe));
    nameInput.value = S.recipe.name;
    stage.classList.toggle('paranormal', S.recipe.style.light === 'paranormal');
    changed();
    renderControls();
  }

  // ------------------------------------------------ presets
  function renderPresets(p) {
    clear(p);
    p.append(h('div.cc2-actions', { style: { marginBottom: '8px' } },
      h('button', { onclick: async () => {
        try { await st.saveLibrary('characters', { name: nameInput.value.trim() || S.recipe.name || 'Personagem', recipe: normalize({ ...S.recipe, name: nameInput.value.trim() || S.recipe.name }) }); app.toast('📚 Preset salvo na biblioteca da mesa.', 'ok'); }
        catch (e) { app.toast(e.message, 'error'); }
      } }, '💾 Salvar como preset')));
    const items = Object.values(st.library?.('characters') || {}).filter(x => x?.recipe).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (!items.length) p.append(h('div.cc2-label', 'Nenhum preset ainda. Salve o personagem atual para reutilizá-lo em outros tokens.'));
    for (const it of items) {
      const thumb = h('canvas', { width: 104, height: 104 });
      try { paintPortrait(thumb, it.recipe, 104); } catch { }
      p.append(h('div.cc2-preset', thumb, h('div.grow', it.name || 'Personagem', isLegacyRecipe(it.recipe) ? h('span', { style: { opacity: 0.6, fontSize: '11px' } }, ' (antigo — será convertido)') : null),
        h('button.mini', { onclick: () => reload({ ...it.recipe, name: it.recipe.name || it.name }) }, 'Usar'),
        h('button.mini', { title: 'Excluir preset', onclick: async () => {
          if (!await confirm(`Excluir o preset "${it.name}"?`)) return;
          st.deleteLibrary('characters', it.id).catch(e => app.toast(e.message, 'error'));
        } }, '🗑')));
    }
  }
  const offLib = st.on?.('library', col => { if (col === 'characters' && TABS[S.tab]?.label === 'Presets' && tabsEl) renderPresets(tabsEl.panes[S.tab]); });

  // ------------------------------------------------ aleatório
  const randBase = h('select', { title: 'Base do aleatório' }, h('option', { value: '' }, 'Qualquer'), OPTIONS.base.map(([v, l]) => h('option', { value: v }, l)));
  const randEra = h('select', { title: 'Época do aleatório (Japão feudal e Cyberpunk usam os conjuntos temáticos)', onchange: e => { S.era = e.target.value; } }, ERAS.map(([v, l]) => h('option', { value: v }, v ? l : 'Qualquer época')));
  const randBtn = h('button', { title: 'Personagem aleatório', onclick: () => reload({ ...randomRecipe(Math.floor(Math.random() * 1e9), { face: 3, base: randBase.value || undefined, era: randEra.value || S.era || undefined }), name: nameInput.value || undefined }) }, '🎲 Aleatório');
  // botões de outros pacotes (ex.: "Importar PNG" do pacote P): app.characters.creatorExtensions
  const extCtx = () => ({ app, get recipe() { return clone(S.recipe); }, reload: r => reload(r), setRecipe: r => reload(r), close: () => closeWindow(WIN), tokenId: token?.id || null, actorId, readOnly });
  const extRow = h('div.cc2-row');
  for (const ext of app.characters?.creatorExtensions || []) {
    // V7 (Z): controle próprio (ex.: "Aparência: Procedural | Modelo 3D pronto") no lugar de um botão
    if (ext && typeof ext.render === 'function') { try { const el = ext.render(extCtx()); if (el) extRow.append(el); } catch (e) { app.toast?.(e.message, 'error'); } continue; }
    if (!ext || typeof ext.onClick !== 'function') continue;
    extRow.append(h('button', { title: ext.title || ext.label || '', onclick: () => { try { ext.onClick(extCtx()); } catch (e) { app.toast?.(e.message, 'error'); } } }, `${ext.icon || '🧩'} ${ext.label || ''}`.trim()));
  }

  // ------------------------------------------------ aplicar
  const saveBtn = h('button.primary', { onclick: () => save() }, token ? '✅ Aplicar ao token' : '✅ Criar token');
  async function save() {
    if (S.busy) return;
    if (readOnly) { app.toast('🔒 Aparência travada pelo mestre.', 'error'); return; }
    S.busy = true; saveBtn.disabled = true;
    const label = saveBtn.textContent;
    saveBtn.textContent = '⏳ Aplicando…';
    try {
      const recipe = normalize({ ...S.recipe, name: nameInput.value.trim() || S.recipe.name });
      const out = await buildCharacterMedia(app, recipe, { portrait: true });
      const media = out.media;
      const size = dollTokenSize(recipe);
      const aId = actorId && (st.ownsActor ? st.ownsActor(st.actor(actorId)) : st.isGM) ? actorId : null;
      // V8 (1.1c): ficha travada pelo mestre → não grava na ficha (o servidor recusaria e o token nem seria atualizado); o visual do TOKEN segue valendo
      const sheetOpen = !!aId && !(st.actor(aId)?.sheetLocked && !st.isGM);
      if (aId && sheetOpen) await st.updateActor(aId, { ...(out.portraitUrl ? { img: out.portraitUrl } : {}), tokenMedia: media, tokenSize: size });
      // V5: raça e equipamento na ficha D&D (atributos, CA, ataques, inventário, traços…)
      if (aId && sheetOpen && dnd) { try { const notes = await dnd.applySheet(aId); if (notes?.length) app.toast('📜 ' + notes.join(' '), 'info', 6000); } catch (e) { app.toast('Ficha D&D: ' + e.message, 'error'); } }
      if (token) {
        const changes = { media, size };
        changes.collider = { ...(token.collider || {}), radius: 0.25, height: +recipe.body.height.toFixed(2) }; // o servidor limita o do jogador
        const rv = dnd?.tokenFields?.().vision;
        if (rv && st.isGM) changes.vision = { ...(token.vision || {}), darkRange: rv.darkRange };
        if (st.isGM && !token.actorId) changes.name = recipe.name;
        try { await st.updateEntity(token.id, changes); }
        catch (e) {
          if (!aId) throw e;
          app.toast('O visual foi salvo na sua ficha; peça ao mestre para liberar a troca de aparência do token (' + e.message + ').', 'error', 7000);
        }
      } else {
        if (!st.isGM && !aId) throw new Error('Crie sua ficha primeiro (aba Fichas) para colocar seu personagem.');
        const position = opts.position || app.cameras?.target?.toArray?.() || [0, 0, 0];
        const ent = createEntity('token', {
          name: aId ? st.actor(aId).name : recipe.name, actorId: aId, media, size, position,
          collider: { radius: 0.25, height: +recipe.body.height.toFixed(2) },
          disposition: st.isGM && !aId ? 'hostile' : 'friendly', vision: { enabled: true, range: 40, mode: 'normal' },
          ...(dnd ? dnd.tokenFields({ forGMNoActor: st.isGM && !aId }) : {}),
        });
        const r = await st.createEntity(ent);
        if (r?.ids) app.interaction?.select?.(r.ids);
      }
      app.toast('🧑‍🎨 Personagem aplicado!', 'ok');
      closeWindow(WIN);
    } catch (e) {
      app.toast(e.message, 'error');
    } finally {
      S.busy = false; saveBtn.disabled = false; saveBtn.textContent = label;
    }
  }

  if (readOnly) { saveBtn.disabled = true; saveBtn.textContent = '🔒 Aparência travada'; }
  const left = h('div.cc2-left',
    legacy ? h('div.cc2-note', '♻️ Este token usa o boneco antigo (folhas de sprite com 4 lados). A receita foi convertida para o novo personagem 2.5D — revise e clique em “Aplicar” para trocar (8 lados, animações e expressões).') : null,
    readOnly ? h('div.cc2-note', '🔒 Aparência travada pelo mestre — você pode olhar, mas não aplicar mudanças neste token.') : null,
    stage,
    h('div.cc2-row', h('button', { title: 'Girar para a esquerda', onclick: () => rot(-1) }, '⟲'), h('button', { title: 'Girar para a direita', onclick: () => rot(1) }, '⟳'), autoBtn, portraitBtn, animSel),
    h('div.cc2-row', exprSel, randBase, randEra, randBtn),
    extRow.children.length ? extRow : null,
    nameInput,
    h('div.cc2-actions', saveBtn, h('button', { onclick: () => closeWindow(WIN) }, 'Cancelar')));
  const body = h('div.cc2', left, right);
  stage.classList.toggle('paranormal', S.recipe.style.light === 'paranormal');
  renderControls();
  openWindow(WIN, {
    title: token ? `🧑‍🎨 Personagem 2.5D — ${token.name || 'token'}` : '🧑‍🎨 Novo personagem 2.5D',
    content: body, width: 1040, height: 760,
    onClose: () => { cancelAnimationFrame(raf); offLib?.(); },
  });
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
  return { get recipe() { return S.recipe; }, reload, save, setDir: d => { S.dir = d; }, setAnim: a => { S.anim = a; animSel.value = a; S.t0 = performance.now(); }, setExpr: e => { S.expr = e; exprSel.value = e; } };
}

/**
 * Mídia do token para a receita ({ type:'doll', recipe }) + retrato enviado como asset (opcional).
 * Exportado para macros/outros módulos.
 */
export async function buildCharacterMedia(app, recipe, { portrait = true } = {}) {
  const r = normalize(recipe);
  const media = { type: 'doll', recipe: r };
  let portraitUrl = null;
  if (portrait && app.uploadFile) {
    try {
      const c = makeCanvas(256, 256);
      paintPortrait(c, r, 256);
      const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await toBlob(c);
      const up = await app.uploadFile(new File([blob], `${slug(r.name)}-${Date.now().toString(36)}-retrato.png`, { type: 'image/png' }));
      portraitUrl = up?.url || null;
    } catch (err) { console.warn('[criador] retrato não enviado', err); }
  }
  if (portraitUrl) { media.url = portraitUrl; media.portraitUrl = portraitUrl; }
  return { media, portraitUrl, size: dollTokenSize(r) };
}

export function install(app) {
  app.openCharacterCreator = opts => openCharacterCreator(app, opts);
  app.contextMenuProviders.push(({ entity, point }) => {
    const st = app.store;
    if (!st?.state || st.isSpectator) return [];
    if (entity) {
      if (entity.kind !== 'token' || !st.ownsEntity(entity)) return [];
      return [{ icon: '🧑‍🎨', label: 'Criar/editar personagem 2D', action: () => openCharacterCreator(app, { tokenId: entity.id }) }];
    }
    if (!point) return [];
    if (!st.isGM) return []; // V8 (1.3a): jogador não cria personagens 2D novos (o servidor também recusa); só edita a aparência do próprio token
    return [{ icon: '🧑‍🎨', label: 'Novo personagem 2D aqui', action: () => openCharacterCreator(app, { position: point.toArray() }) }];
  });
}
