// V8 (S, 3.1b): painel "Céu" de 1 clique (só o mestre): hora (chips), cobertura de nuvens, cor do céu e clima (limpo, neblina,
// chuva, neve). Tudo grava em campos que já existem (environment.timeOfDay/fog, weather.*) ou nos dois overrides novos
// (environment.cloudCover, environment.skyColor; ausentes = automático), então o outro cliente vê pela mesma sincronia da cena.
import { h, clear } from '../dom.js';
import { throttle } from '../../core/util.js';
import { SKY_PARAMS } from '../../engine/sky.js';

export const HOUR_CHIPS = [['🌅', 'Alvorada', 6.2], ['☀️', 'Dia', 12], ['🌇', 'Golden Hour', 17.4], ['🌆', 'Crepúsculo', 18.6], ['🌙', 'Noite', 22]];
export const WEATHER_CHIPS = [['clear', '☀️', 'Limpo'], ['fog', '🌫️', 'Neblina'], ['rain', '🌧️', 'Chuva'], ['snow', '❄️', 'Neve']];
const FOG_CHIP = { enabled: true, color: '#c9d2dc', density: 0.045, height: 7, falloff: 0.22, noise: 0.6 };
const CLOUDS_FOR = { clear: 0.1, fog: 0.6, rain: 0.9, snow: 0.85 };

/** Chip de clima ativo na cena. */
export function activeWeatherChip(sc) {
  const env = sc?.environment || {}, w = sc?.weather || {};
  if (env.fogChip) return 'fog';
  if (w.type === 'rain') return 'rain';
  if (w.type === 'snow') return 'snow';
  return 'clear';
}

/**
 * Mudanças de cena de um chip de clima. Usa o clima/névoa que já existem: a névoa anterior da cena é guardada em
 * environment.fogSaved ao ligar a Neblina e volta ao trocar de chip; presets de céu, camadas extras de clima (folhas,
 * brasas…) e o resto continuam como estavam.
 */
export function weatherChipChanges(id, sc) {
  const env = sc?.environment || {}, w = sc?.weather || {};
  const ch = {};
  const noPrecip = (w.layers || []).filter(l => l.type !== 'rain' && l.type !== 'snow');
  const restoreFog = () => {
    if (!env.fogChip) return;
    ch['environment.fog'] = env.fogSaved ? { ...env.fogSaved } : { ...(env.fog || {}), enabled: false };
    ch['environment.fogChip'] = null; ch['environment.fogSaved'] = null;
  };
  if (id === 'fog') {
    if (!env.fogChip) ch['environment.fogSaved'] = { ...(env.fog || { enabled: false }) };
    ch['environment.fog'] = { ...(env.fog || {}), ...FOG_CHIP };
    ch['environment.fogChip'] = true;
    if (w.type === 'rain' || w.type === 'snow') { ch['weather.type'] = 'none'; ch['weather.layers'] = noPrecip; }
  } else if (id === 'rain' || id === 'snow') {
    restoreFog();
    ch['weather.type'] = id; ch['weather.intensity'] = 0.6; ch['weather.layers'] = noPrecip;
  } else { // clear
    restoreFog();
    if (w.type === 'rain' || w.type === 'snow') { ch['weather.type'] = 'none'; ch['weather.layers'] = noPrecip; }
  }
  ch['environment.cloudCover'] = CLOUDS_FOR[id] ?? null;
  return ch;
}

const nearestHour = (t, list) => { let best = null, bd = 0.6; for (const c of list) { const d = Math.abs((((t - c[2] + 12) % 24) + 24) % 24 - 12); if (d < bd) { bd = d; best = c[2]; } } return best; };

/**
 * Desenha os controles do céu dentro de `el`. `hours` mostra os chips de hora; `redraw` é chamado depois de cada clique
 * (a janela refaz o desenho com a cena já atualizada). Devolve uma função para cancelar os ouvintes.
 */
export function skyControls(app, el, { hours = true, redraw = null } = {}) {
  const st = app.store;
  const sc = st.scene;
  if (!sc) return () => { };
  const env = sc.environment || {};
  const send = ch => st.updateScene(st.viewSceneId, ch).then(() => redraw?.()).catch(e => app.toast(e.message, 'error'));
  const sendLive = throttle(ch => st.updateScene(st.viewSceneId, ch).catch(() => { }), 140);

  if (hours) {
    const cur = nearestHour(env.timeOfDay ?? 12, HOUR_CHIPS);
    el.append(h('div.lp-section', h('span', '🕒 Hora')),
      h('div.chip-row.sky-hours', HOUR_CHIPS.map(([ic, label, v]) => h('button.chip' + (cur === v ? '.active' : ''), { title: label + ' (' + v + ' h)', dataset: { sky: 'hour' }, onclick: () => send({ 'environment.timeOfDay': v }) }, ic + ' ' + label))));
  }

  // cobertura de nuvens (null = a do preset de céu)
  const presetCov = (SKY_PARAMS[env.skyPreset || 'auto'] || SKY_PARAMS.auto).coverage ?? 0.2;
  const covNow = typeof env.cloudCover === 'number' ? env.cloudCover : presetCov;
  const covOut = h('span.range-val', Math.round(covNow * 100) + '%' + (typeof env.cloudCover === 'number' ? '' : ' (preset)'));
  el.append(h('div.lp-section', h('span', '☁️ Cobertura de nuvens'), h('button.mini', { title: 'Volta a cobertura do preset de céu', onclick: () => send({ 'environment.cloudCover': null }) }, 'automático')),
    h('label.form-row', h('div.range-wrap',
      h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: covNow, dataset: { sky: 'cover' }, oninput: e => {
        const v = Number(e.target.value); covOut.textContent = Math.round(v * 100) + '%';
        if (st.scene.environment) st.scene.environment.cloudCover = v; // pré-visualização imediata (o objeto é o mesmo que o céu lê)
        sendLive({ 'environment.cloudCover': v });
      } }), covOut)));

  // cor do céu (null = automática)
  const hasCol = typeof env.skyColor === 'string' && env.skyColor;
  el.append(h('div.lp-section', h('span', '🎨 Cor do céu'), h('button.mini' + (hasCol ? '' : '.active'), { title: 'Cor automática pela hora e pelo clima', dataset: { sky: 'colorAuto' }, onclick: () => send({ 'environment.skyColor': null }) }, 'automático')),
    h('label.form-row', h('span.form-label', hasCol ? env.skyColor : 'automática'), h('input', { type: 'color', value: hasCol ? env.skyColor : '#6fa8e6', dataset: { sky: 'color' }, oninput: e => {
      const v = e.target.value;
      if (st.scene.environment) st.scene.environment.skyColor = v;
      sendLive({ 'environment.skyColor': v });
    }, onchange: e => send({ 'environment.skyColor': e.target.value }) })));

  // clima em 1 clique
  const act = activeWeatherChip(sc);
  el.append(h('div.lp-section', h('span', '🌦️ Clima')),
    h('div.chip-row.sky-weather', WEATHER_CHIPS.map(([id, ic, label]) => h('button.chip' + (act === id ? '.active' : ''), { dataset: { sky: 'weather', id }, title: label, onclick: () => send(weatherChipChanges(id, st.scene)) }, ic + ' ' + label))));
  return () => { };
}

/** Janela rápida (botão ☁️ da barra do mestre). */
export function openSkyPopover(app, anchor) {
  const st = app.store;
  const old = document.querySelector('.sky-pop');
  if (old) { old.remove(); return; }
  const pop = h('div.light-pop.sky-pop');
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - 420, r.left - 120)) + 'px';
  pop.style.top = (r.bottom + 8) + 'px';
  const close = e => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { pop.remove(); off(); window.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => window.addEventListener('pointerdown', close, true), 0);
  const draw = () => {
    clear(pop);
    if (!st.isGM) { pop.append(h('div.hint', 'Apenas o mestre ajusta o céu.')); return; }
    pop.append(h('div.lp-section', h('b', '🌤️ Céu e clima')));
    skyControls(app, pop, { hours: true, redraw: draw });
  };
  draw();
  const off = st.on('view.scene', draw);
}
