// Atalho de iluminação global (mestre): hora do dia fácil, céus animados, filtros cinematográficos e
// ajustes de cor (exposição, contraste, saturação, temperatura…). Abre ao clicar no relógio da barra.
import * as THREE from 'three';
import { h, clear } from '../dom.js';
import { debounce, throttle } from '../../core/util.js';
import { SKY_PRESETS } from '../../engine/sky.js';
import { FILTERS, TONE_MAPPERS, DEFAULT_GRADE, TOON_STYLES, isHorrorScene } from '../../engine/grading.js';
import { seasonLabel, BLOSSOM_COLORS } from '../../engine/nature.js';
import { skyPresetChanges } from './scenePanel.js';
import { skyControls } from './skyPanel.js';

const QUICK_TIMES = [['🌑', 'Madrugada', 3], ['🌅', 'Amanhecer', 6.2], ['🌤️', 'Manhã', 9], ['☀️', 'Meio-dia', 12], ['🌇', 'Tarde', 16.5], ['🌆', 'Pôr do sol', 18], ['🌙', 'Noite', 21.5]];
const SLIDERS = [
  ['exposure', 'Exposição', 0.3, 2.5, 0.01],
  ['contrast', 'Contraste', 0.5, 1.8, 0.01],
  ['saturation', 'Saturação', 0, 2, 0.01],
  ['temperature', 'Temperatura (frio ↔ quente)', -1, 1, 0.01],
  ['tint', 'Matiz (magenta ↔ verde)', -1, 1, 0.01],
  ['brightness', 'Brilho', -0.3, 0.3, 0.005],
  ['vignette', 'Vinheta', 0, 2, 0.01],
  ['grain', 'Granulação de filme', 0, 0.4, 0.005],
  ['bloom', 'Brilho das luzes (bloom)', 0, 3, 0.01],
];

const fmtHour = hr => { const hh = Math.floor(hr) % 24, mm = Math.floor((hr - Math.floor(hr)) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };

const FILTER_GROUPS = [['base', ''], ['style', 'Estilos desenhados'], ['color', 'Cor'], ['film', 'Película e clima']];
const DARK_PRESETS = [
  ['☀️', 'Normal', 0, 'Luz normal do céu'],
  ['🌘', 'Escuro', 0.5, 'Ambiente fraco: as luzes da cena fazem diferença'],
  ['🌑', 'Muito escuro', 0.8, 'Quase nada do céu: acenda luzes para enxergar'],
  ['⬛', 'Breu total', 1, 'Preto total: só lanternas, postes, luzes das casas, fogo e faróis iluminam'],
];
const darkLabel = v => (v <= 0.02 ? 'Normal' : v < 0.45 ? 'Penumbra' : v < 0.75 ? 'Escuro' : v < 0.97 ? 'Muito escuro' : 'Breu total');
/** Preset "Terror": noite fechada, neblina baixa, escuridão forte e filtro de terror (calibrado para ler). */
function horrorPreset(sc) {
  return {
    'environment.timeOfDay': 1.5, 'environment.skyPreset': 'night', 'environment.darkness': 0.6, 'environment.ambient': 0.7,
    'environment.fog': { ...(sc.environment?.fog || {}), enabled: true, color: '#2b2f36', density: 0.03, height: 2.5, falloff: 0.5, noise: 0.8 },
    'grade.filter': 'horror',
  };
}

export function openLightingPopover(app, anchor) {
  const st = app.store;
  if (document.querySelector('.light-pop')) { document.querySelector('.light-pop').remove(); return; }
  const pop = h('div.light-pop');
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - 420, r.left - 120)) + 'px';
  pop.style.top = (r.bottom + 8) + 'px';
  const close = e => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { pop.remove(); window.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => window.addEventListener('pointerdown', close, true), 0);
  renderLighting(app, pop);
}

export function renderLighting(app, el) {
  const st = app.store;
  const pending = {};
  const flush = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) st.updateScene(st.viewSceneId, ch).catch(e => app.toast(e.message, 'error'));
  }, 140);
  const set = (path, v) => { pending[path] = v; flush(); };

  const draw = () => {
    clear(el);
    const sc = st.scene;
    if (!sc) return;
    if (!st.isGM) { el.append(h('div.hint', 'Apenas o mestre ajusta a iluminação.')); return; }
    const env = sc.environment || {};
    const grade = { ...DEFAULT_GRADE, ...(sc.grade || {}) };

    // ---- hora do dia
    const hourLabel = h('b.hour-label', fmtHour(env.timeOfDay ?? 12));
    const sendTime = throttle(v => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': v }).catch(() => { }), 150);
    const slider = h('input.time-slider', {
      type: 'range', min: 0, max: 24, step: 0.05, value: env.timeOfDay ?? 12,
      oninput: e => { const v = Number(e.target.value); hourLabel.textContent = fmtHour(v); if (app.environment.settings) app.environment.settings.timeOfDay = v; sendTime(v); },
    });
    el.append(
      h('div.lp-section', h('span', '🕒 Hora do dia'), hourLabel),
      h('div.time-track', slider, h('div.time-ticks', ['0h', '6h', '12h', '18h', '24h'].map(t => h('span', t)))),
      h('div.chip-row', QUICK_TIMES.map(([ic, label, v]) => h('button.chip', { title: label, onclick: () => { slider.value = v; hourLabel.textContent = fmtHour(v); st.updateScene(st.viewSceneId, { 'environment.timeOfDay': v }); } }, ic + ' ' + label))),
      h('label.form-row', h('span.form-label', 'Avanço automático'), h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: env.timeSpeed || 0, title: 'horas de jogo por minuto real', oninput: e => set('environment.timeSpeed', Number(e.target.value)) })),
    );

    // ---- céu
    el.append(h('div.lp-section', h('span', '🌌 Céu e clima')));
    el.append(h('div.sky-grid', SKY_PRESETS.map(p => h('button.sky-btn' + ((env.skyPreset || 'auto') === p.id ? '.active' : ''), {
      title: p.label,
      onclick: () => st.updateScene(st.viewSceneId, skyPresetChanges(p.id, sc)).then(draw).catch(e => app.toast(e.message, 'error')),
    }, h('span', p.label.split(' ')[0]), h('small', p.label.replace(/^\S+\s/, ''))))));
    el.append(h('label.check-row', h('input', { type: 'checkbox', checked: env.sky !== false, onchange: e => set('environment.sky', e.target.checked) }), 'Céu aberto (desmarque para interiores e masmorras)'));
    // V8 (S, 3.1b): cobertura de nuvens, cor do céu e clima em 1 clique (a hora já está acima)
    skyControls(app, el, { hours: false, redraw: draw });

    // ---- escuridão (apaga céu, sol, lua e luz ambiente; só as luzes da cena continuam acendendo)
    const dkNow = typeof env.darkness === 'number' ? env.darkness : (isHorrorScene(sc) ? 0.12 : 0);
    const dkLab = h('b', darkLabel(dkNow));
    el.append(h('div.lp-section', h('span', '🌑 Escuridão'), dkLab));
    el.append(h('div.time-track',
      h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: dkNow, title: 'Escurece céu, sol, lua e luz ambiente até o preto total. Casas, postes, tochas, lanternas e faróis continuam iluminando.',
        oninput: e => { const v = Number(e.target.value); dkLab.textContent = darkLabel(v); if (st.scene.environment) st.scene.environment.darkness = v; set('environment.darkness', v); } }),
      h('div.time-ticks', ['Normal', 'Escuro', 'Muito escuro', 'Breu'].map(t => h('span', t)))));
    el.append(h('div.chip-row', DARK_PRESETS.map(([ic, label, v, tip]) => h('button.chip' + (Math.abs(dkNow - v) < 0.03 ? '.active' : ''), { title: tip, onclick: () => st.updateScene(st.viewSceneId, { 'environment.darkness': v }).then(draw) }, ic + ' ' + label)),
      h('button.chip', { title: 'Noite fechada, neblina, escuridão forte e filtro de terror (vinheta intensa). Acenda lanternas, postes e luzes das casas.', onclick: () => st.updateScene(st.viewSceneId, horrorPreset(sc)).then(draw) }, '🩸 Preset Terror')));

    // ---- filtros (por cena)
    el.append(h('div.lp-section', h('span', '🎨 Filtro da cena')));
    for (const [gid, gl] of FILTER_GROUPS) {
      const list = FILTERS.filter(f => (f.group || 'base') === gid);
      if (!list.length) continue;
      el.append(h('div.chip-row', gl ? h('small', { style: { width: '100%', opacity: 0.7 } }, gl) : null,
        list.map(f => h('button.chip' + ((grade.filter || 'none') === f.id ? '.active' : ''), { onclick: () => { st.updateScene(st.viewSceneId, { 'grade.filter': f.id }).then(draw); } }, f.label))));
    }

    // ---- estilo visual (cel-shading) — ajuste fino; os filtros "desenhados" já ligam um estilo
    el.append(h('div.lp-section', h('span', '🖌️ Estilo do cel-shading (ajuste fino)')));
    const toonId = grade.toon || 'off';
    el.append(h('div.chip-row', TOON_STYLES.map(t => h('button.chip' + (toonId === t.id ? '.active' : ''), { title: t.id === 'off' ? 'Iluminação realista' : 'Luz em faixas suaves, sombras coloridas, contornos e céu pintado', onclick: () => st.updateScene(st.viewSceneId, { 'grade.toon': t.id === 'off' ? null : t.id }).then(draw) }, t.label))));
    if (toonId !== 'off') {
      for (const [key, label, min, max, step, def] of [['toonStrength', 'Intensidade do toon', 0, 1, 0.01, 1], ['outline', 'Contornos', 0, 2, 0.01, 1]]) {
        const out = h('span.range-val', Number(grade[key] ?? def).toFixed(2));
        el.append(h('label.form-row', h('span.form-label', label), h('div.range-wrap',
          h('input', { type: 'range', min, max, step, value: grade[key] ?? def, oninput: e => { out.textContent = Number(e.target.value).toFixed(2); app.engine.postfx.setGrade({ ...(st.scene.grade || {}), ...pendingGrade(), [key]: Number(e.target.value) }); set('grade.' + key, Number(e.target.value)); } }), out)));
      }
    }

    // ---- natureza (estação, vento)
    renderNatureControls(app, el, { compact: true });

    // ---- ajustes
    el.append(h('div.lp-section', h('span', '⚙️ Ajustes de cor'), h('button.mini', { onclick: () => st.updateScene(st.viewSceneId, { grade: { ...DEFAULT_GRADE } }).then(draw) }, '↺ Restaurar')));
    el.append(h('label.form-row', h('span.form-label', 'Resposta de cor'), h('select', { onchange: e => set('grade.toneMapper', e.target.value) }, TONE_MAPPERS.map(t => h('option', { value: t.id, selected: grade.toneMapper === t.id }, t.label)))));
    for (const [key, label, min, max, step] of SLIDERS) {
      const out = h('span.range-val', Number(grade[key]).toFixed(2));
      el.append(h('label.form-row', h('span.form-label', label), h('div.range-wrap',
        h('input', { type: 'range', min, max, step, value: grade[key], oninput: e => { out.textContent = Number(e.target.value).toFixed(2); app.engine.postfx.setGrade({ ...(st.scene.grade || {}), ...pendingGrade(), [key]: Number(e.target.value) }); set('grade.' + key, Number(e.target.value)); } }), out)));
    }
    el.append(h('label.form-row', h('span.form-label', 'Luz ambiente'), h('input', { type: 'range', min: 0, max: 3, step: 0.01, value: env.ambient ?? 1, oninput: e => set('environment.ambient', Number(e.target.value)) })));
    el.append(h('label.form-row', h('span.form-label', 'Intensidade do sol'), h('input', { type: 'range', min: 0, max: 6, step: 0.05, value: env.sunIntensity ?? 2.2, oninput: e => set('environment.sunIntensity', Number(e.target.value)) })));
    // V8 (S, 3.3a): altura máxima do sol ao meio-dia (45° = luz oblíqua; 85° = sol a pino)
    const elOut = h('span.range-val', Math.round(env.sunElevationMax ?? 45) + '°');
    el.append(h('label.form-row', h('span.form-label', 'Altura máxima do sol'), h('div.range-wrap', h('input', { type: 'range', min: 15, max: 85, step: 1, value: env.sunElevationMax ?? 45, title: 'Elevação do sol ao meio-dia. Menor = sombras mais compridas e luz oblíqua (cinematográfica)', dataset: { sky: 'sunElev' },
      oninput: e => { const v = Number(e.target.value); elOut.textContent = v + '°'; if (st.scene.environment) st.scene.environment.sunElevationMax = v; set('environment.sunElevationMax', v); } }), elOut)));
  };
  // valores ainda não enviados (pré-visualização imediata)
  const pendingGrade = () => {
    const g = {};
    for (const [k, v] of Object.entries(pending)) if (k.startsWith('grade.')) g[k.slice(6)] = v;
    return g;
  };
  draw();
  const off = st.on('view.scene', draw);
  return () => off();
}

// ================================================================ NATUREZA (estação, vento, zonas) — mestre
const SEASON_CHIPS = [['🌸', 'Primavera', 0.3], ['☀️', 'Verão', 1.2], ['🍂', 'Outono', 2.1], ['❄️', 'Inverno', 3.2]];

/** Controles de natureza: estação global (slider), vento global e zonas de vento. Usado no popover e na aba 🌿. */
export function renderNatureControls(app, el, { compact = false } = {}) {
  const st = app.store;
  const wrap = h('div.nature-controls');
  el.append(wrap);
  const pending = {};
  const flush = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) st.updateScene(st.viewSceneId, ch).catch(e => app.toast(e.message, 'error'));
  }, 160);
  const set = (path, v) => { pending[path] = v; flush(); };
  const row = (label, input, out) => h('label.form-row', h('span.form-label', label), h('div.range-wrap', input, out || null));

  const draw = () => {
    clear(wrap);
    const sc = st.scene;
    if (!sc) return;
    if (!st.isGM) { wrap.append(h('div.hint', 'Apenas o mestre ajusta a natureza.')); return; }
    const nat = sc.nature || {};
    const global = typeof nat.season === 'number';
    const sv = global ? nat.season : 1.2;

    // estação
    const lab = h('b', global ? seasonLabel(sv) : 'Cada árvore com a sua');
    wrap.append(h('div.lp-section', h('span', '🍂 Estação da vegetação'), lab));
    const slider = h('input', { type: 'range', min: 0, max: 3.99, step: 0.01, value: sv, title: 'Primavera → Verão → Outono → Inverno (árvores, folhas, flores e grama)',
      oninput: e => { const v = Number(e.target.value); lab.textContent = seasonLabel(v); if (st.scene.nature) st.scene.nature.season = v; else st.scene.nature = { season: v }; set('nature.season', v); } });
    wrap.append(h('div.time-track', slider, h('div.time-ticks', ['Prim.', 'Verão', 'Outono', 'Inverno'].map(t => h('span', t)))));
    wrap.append(h('div.chip-row', SEASON_CHIPS.map(([ic, l, v]) => h('button.chip' + (global && Math.abs(sv - v) < 0.2 ? '.active' : ''), { onclick: () => st.updateScene(st.viewSceneId, { 'nature.season': v }).then(draw) }, ic + ' ' + l)),
      h('button.chip' + (!global ? '.active' : ''), { title: 'Cada árvore usa a estação/ciclo definidos nela', onclick: () => st.updateScene(st.viewSceneId, { 'nature.season': null }).then(draw) }, '🌳 Por árvore')));

    // florada (primavera): cores das flores das árvores
    const bm = nat.blossom || 'auto';
    wrap.append(h('div.lp-section', h('span', '🌸 Flores das árvores (primavera)')));
    wrap.append(h('div.chip-row',
      h('button.chip' + (bm === 'auto' ? '.active' : ''), { title: 'Cada espécie com a sua paleta (cerejeira rosa, macieira branca/rosa, bétula amarela…), variando por árvore', onclick: () => st.updateScene(st.viewSceneId, { 'nature.blossom': 'auto' }).then(draw) }, '🔄 Por espécie'),
      h('button.chip' + (bm === 'mixed' ? '.active' : ''), { title: 'Todas as cores misturadas', onclick: () => st.updateScene(st.viewSceneId, { 'nature.blossom': 'mixed' }).then(draw) }, '🌈 Variadas'),
      ...BLOSSOM_COLORS.map(b => h('button.chip' + (bm === b.id ? '.active' : ''), { title: b.label + ' (todas as árvores sem cor própria)', style: { borderLeft: `10px solid ${b.color}` }, onclick: () => st.updateScene(st.viewSceneId, { 'nature.blossom': b.id }).then(draw) }, b.label.replace(/ \(.*\)$/, ''))),
      h('input', { type: 'color', value: /^#/.test(bm) ? bm : '#f49ac2', title: 'Cor personalizada para todas', oninput: e => set('nature.blossom', e.target.value) })));
    // frutas e mudas
    const reg = nat.fruitRegrow ?? 5, grow = nat.growMinutes ?? 20;
    const oR = h('span.range-val', reg + ' min'), oGr = h('span.range-val', grow >= 60 ? (grow / 60).toFixed(1) + ' h' : grow + ' min');
    wrap.append(h('div.lp-section', h('span', '🍎 Frutas e mudas')),
      row('Fruta volta em', h('input', { type: 'range', min: 0, max: 60, step: 1, value: reg, title: 'Minutos para cada fruta colhida reaparecer no pé (0 = não volta)', oninput: e => { oR.textContent = e.target.value + ' min'; set('nature.fruitRegrow', Number(e.target.value)); } }), oR),
      row('Muda cresce em', h('input', { type: 'range', min: 1, max: 720, step: 1, value: grow, title: 'Tempo (relógio do servidor) para uma semente plantada virar árvore adulta', oninput: e => { const v = Number(e.target.value); oGr.textContent = v >= 60 ? (v / 60).toFixed(1) + ' h' : v + ' min'; set('nature.growMinutes', v); } }), oGr));

    // vento
    const w = sc.weather?.wind || [0.5, 0.2];
    const str = Math.hypot(w[0] || 0, w[1] || 0), ang = Math.round((Math.atan2(w[1] || 0, w[0] || 0) * 180 / Math.PI + 360) % 360);
    const state = { str, ang, gust: sc.weather?.gust ?? 0.5, rnd: sc.weather?.windRandom ?? 0 };
    const sendWind = () => { const a = state.ang * Math.PI / 180; const v = [Math.round(Math.cos(a) * state.str * 1000) / 1000, Math.round(Math.sin(a) * state.str * 1000) / 1000]; if (st.scene.weather) st.scene.weather.wind = v; set('weather.wind', v); };
    wrap.append(h('div.lp-section', h('span', '🌬️ Vento global')));
    const oS = h('span.range-val', str.toFixed(2)), oA = h('span.range-val', ang + '°'), oG = h('span.range-val', state.gust.toFixed(2)), oR2 = h('span.range-val', state.rnd.toFixed(2));
    wrap.append(
      row('Força', h('input', { type: 'range', min: 0, max: 3, step: 0.01, value: str, oninput: e => { state.str = Number(e.target.value); oS.textContent = state.str.toFixed(2); sendWind(); } }), oS),
      row('Direção', h('input', { type: 'range', min: 0, max: 359, step: 1, value: ang, oninput: e => { state.ang = Number(e.target.value); oA.textContent = state.ang + '°'; sendWind(); } }), oA),
      row('Rajadas', h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: state.gust, oninput: e => { state.gust = Number(e.target.value); oG.textContent = state.gust.toFixed(2); set('weather.gust', state.gust); } }), oG),
      row('Vento aleatório', h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: state.rnd, title: 'Árvores, grama, flores e plantas: rajadas irregulares que passam em manchas, mudando força e direção (0 = vento uniforme)', oninput: e => { state.rnd = Number(e.target.value); oR2.textContent = state.rnd.toFixed(2); set('weather.windRandom', state.rnd); } }), oR2),
    );

    // zonas
    const zones = app.scenes.viewsOf('prop').filter(v => v.e.primitive === 'wind-zone');
    wrap.append(h('div.lp-section', h('span', `🌀 Zonas de vento (${zones.length})`), h('button.mini', {
      title: 'Cria uma zona de vento no centro da câmera (mova com o gizmo)',
      onclick: () => { const t = app.cameras.target; st.createEntity({ kind: 'prop', name: 'Zona de vento', primitive: 'wind-zone', params: { radius: 8, strength: 1.5, angle: 0, mode: 'add', gust: 0.6 }, position: [Math.round(t.x * 10) / 10, 0, Math.round(t.z * 10) / 10], collider: 'none' }).then(() => setTimeout(draw, 300)); },
    }, '➕ Zona')));
    if (!compact || zones.length <= 4) for (const v of zones) {
      const p = { radius: 8, strength: 1.5, angle: 0, mode: 'add', gust: 0.6, ...(v.e.params || {}) };
      const upd = debounce((k, val) => st.updateEntity(v.e.id, { ['params.' + k]: val }).catch(() => { }), 200);
      const mk = (k, label, min, max, step, fmt) => { const o = h('span.range-val', fmt(p[k])); return row(label, h('input', { type: 'range', min, max, step, value: p[k], oninput: e => { const x = Number(e.target.value); o.textContent = fmt(x); upd(k, x); } }), o); };
      wrap.append(h('div.zone-card', { style: { borderLeft: '3px solid #9ff0c0', paddingLeft: '6px', margin: '4px 0' } },
        h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
          h('select', { onchange: e => upd('mode', e.target.value) }, [['add', '💨 Sopra'], ['calm', '🛡️ Calmaria (abrigo)']].map(([id, l]) => h('option', { value: id, selected: p.mode === id }, l))),
          h('button.mini', { title: 'Ir até a zona', onclick: () => app.cameras.focusOn?.(new THREE.Vector3(...v.e.position)) }, '🎯'),
          h('button.mini.danger', { onclick: () => st.deleteEntities([v.e.id]).then(() => setTimeout(draw, 200)) }, '🗑')),
        mk('strength', 'Força', 0, 4, 0.05, x => Number(x).toFixed(2)),
        mk('radius', 'Raio', 1, 60, 0.5, x => Number(x).toFixed(1) + 'm'),
        p.mode === 'calm' ? null : mk('angle', 'Direção', 0, 359, 1, x => Math.round(x) + '°'),
        p.mode === 'calm' ? null : mk('gust', 'Rajadas', 0, 1, 0.01, x => Number(x).toFixed(2)),
      ));
    }
    if (!compact) {
      const s = app.nature?.forest?.stats?.();
      if (s) wrap.append(h('div.hint', `🌲 ${s.trees} árvores em ${s.drawCalls} chamadas de desenho (instanciadas) · 🍎 ${s.fruits} frutas · 🍂 ${app.nature?.forest?.litter?.stats?.().cards || 0} folhas no chão`));
      wrap.append(h('div.hint', 'Clique direito numa árvore: sacudir (derruba neve e folhas), colher/comer frutas, pegar semente, ciclo de vida, cor das flores, derrubar/varrer folhas. Clique direito no chão: plantar semente (jogador) ou muda (mestre). Grama e flores do chão: ferramenta 🖌️ (Y).'));
    }
  };
  draw();
  const off = st.on('view.scene', draw);
  // outras mudanças da cena (outro mestre, desfazer…) redesenham — mas nunca no meio de um arrasto
  const later = debounce(() => { if (wrap.isConnected && !wrap.contains(document.activeElement)) draw(); }, 400);
  const off2 = st.on('scene.updated', later);
  return () => { off(); off2?.(); };
}

