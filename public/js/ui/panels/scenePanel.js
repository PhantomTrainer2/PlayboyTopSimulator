// Cenas (mestre): lista, ativação para jogadores e configurações (grade, mapa, ambiente,
// ciclo dia/noite, névoa volumétrica, clima, visão/névoa de guerra).
import { h, clear, buildForm, contextMenu, prompt, confirm } from '../dom.js';
import { debounce } from '../../core/util.js';
import { createScene } from '../../shared/entities.js';
import { SKY_PRESETS } from '../../engine/sky.js';
import { VISTA_KINDS, VISTA_LABELS } from '../../engine/vistaRing.js';

/** Mudanças que um preset de céu aplica (hora e clima). */
export function skyPresetChanges(id, scene) {
  const pr = SKY_PRESETS.find(x => x.id === id);
  if (!pr) return {};
  const ch = { 'environment.skyPreset': id };
  if (pr.time !== undefined) ch['environment.timeOfDay'] = pr.time;
  if (pr.weather) { ch['weather.type'] = pr.weather.type; ch['weather.intensity'] = pr.weather.intensity; ch['weather.wind'] = pr.weather.wind; }
  else if (scene?.weather?.type === 'rain' || scene?.environment?.skyPreset === 'storm') { ch['weather.type'] = 'none'; ch['weather.wind'] = [0.5, 0.2]; } // saiu da chuva
  return ch;
}

const FIELDS = [
  { section: 'Geral' },
  { path: 'name', label: 'Nome' },
  { section: 'Grade' },
  { path: 'grid.type', label: 'Tipo', type: 'select', options: [['square', 'Quadrada'], ['none', 'Sem grade']] },
  { path: 'grid.show', label: 'Mostrar grade', type: 'checkbox' },
  { path: 'grid.size', label: 'Tamanho da célula', type: 'number', step: 0.1 },
  { path: 'grid.unit', label: 'Unidade', type: 'select', options: [['m', 'Metros'], ['ft', 'Pés'], ['in', 'Polegadas']] },
  { path: 'grid.diagonal', label: 'Diagonais', type: 'select', options: [['euclid', 'Distância real'], ['alt', 'Alternada (5-10-5)'], ['chebyshev', 'Igual (1 célula)']] },
  { path: 'grid.color', label: 'Cor', type: 'color' },
  { path: 'grid.opacity', label: 'Opacidade', type: 'range', min: 0, max: 1 },
  { path: 'grid.offsetX', label: 'Deslocamento X', type: 'number', step: 0.05 },
  { path: 'grid.offsetZ', label: 'Deslocamento Z', type: 'number', step: 0.05 },
  { section: 'Mapa de fundo' },
  { path: 'background.image', label: 'Imagem', type: 'asset', assetType: 'image' },
  { path: 'background.width', label: 'Largura (m)', type: 'number' },
  { path: 'background.height', label: 'Altura (m)', type: 'number' },
  { path: 'background.offsetX', label: 'Posição X', type: 'number', step: 0.1 },
  { path: 'background.offsetZ', label: 'Posição Z', type: 'number', step: 0.1 },
  { path: 'background.color', label: 'Cor do chão', type: 'color' },
  { path: 'environment.groundSurface', label: 'Chão (som dos passos)', type: 'select', options: [['', 'Pedra (padrão)'], ['grass', 'Grama / mato'], ['dirt', 'Terra'], ['gravel', 'Cascalho / estrada'], ['sand', 'Areia'], ['snow', 'Neve'], ['wood', 'Madeira'], ['tile', 'Piso / azulejo'], ['metal', 'Metal'], ['carpet', 'Carpete'], ['water', 'Água rasa']] },
  { section: 'Céu e clima' },
  { path: 'environment.skyPreset', label: 'Céu', type: 'select', options: SKY_PRESETS.map(p => [p.id, p.label]) },
  // V8 (S, 3.1a): anel de cenário distante em volta do mapa
  { path: 'environment.vista', label: 'Horizonte (cenário distante)', type: 'select', options: VISTA_KINDS.map(k => [k, VISTA_LABELS[k]]) },
  { section: 'Iluminação e ciclo dia/noite' },
  { path: 'environment.timeOfDay', label: 'Hora do dia', type: 'range', min: 0, max: 24, step: 0.05 },
  { path: 'environment.timeSpeed', label: 'Avanço automático (h/min real)', type: 'range', min: 0, max: 2, step: 0.05 },
  { path: 'environment.sky', label: 'Céu aberto (ambiente externo)', type: 'checkbox' },
  { path: 'environment.ambient', label: 'Luz ambiente', type: 'range', min: 0, max: 3 },
  { path: 'environment.sunIntensity', label: 'Intensidade do sol', type: 'range', min: 0, max: 10 },
  { path: 'environment.sunElevationMax', label: 'Altura máxima do sol (°)', type: 'range', min: 15, max: 85, step: 1 },
  { path: 'environment.moonIntensity', label: 'Intensidade da lua', type: 'range', min: 0, max: 3 },
  { section: 'Névoa volumétrica' },
  { path: 'environment.fog.enabled', label: 'Ativar névoa', type: 'checkbox' },
  { path: 'environment.fog.color', label: 'Cor', type: 'color', show: s => s.environment?.fog?.enabled },
  { path: 'environment.fog.density', label: 'Densidade', type: 'range', min: 0, max: 0.3, step: 0.002, show: s => s.environment?.fog?.enabled },
  { path: 'environment.fog.height', label: 'Altura da camada (m)', type: 'range', min: -2, max: 20, step: 0.1, show: s => s.environment?.fog?.enabled },
  { path: 'environment.fog.falloff', label: 'Queda com a altura', type: 'range', min: 0.02, max: 3, show: s => s.environment?.fog?.enabled },
  { path: 'environment.fog.noise', label: 'Turbulência', type: 'range', min: 0, max: 1, show: s => s.environment?.fog?.enabled },
  { section: 'Clima' },
  { type: 'custom', render: (view, onChange) => weatherMixer(view, onChange) },
  { path: 'weather.wind', label: 'Vento (x, z)', type: 'vec2' },
  { path: 'weather.snowCover.enabled', label: '❄️ Neve acumula no chão (com rastros dos tokens)', type: 'checkbox' },
  { path: 'weather.snowCover.maxHeight', label: 'Altura máxima dos montes (m)', type: 'range', min: 0.05, max: 0.6, step: 0.01, show: s => s.weather?.snowCover?.enabled },
  { path: 'weather.snowCover.accumulateMinutes', label: 'Minutos até cobrir tudo', type: 'range', min: 0.5, max: 30, step: 0.5, show: s => s.weather?.snowCover?.enabled },
  { path: 'weather.wetGround.enabled', label: '💧 Chão molhado com poças (pingos de chuva)', type: 'checkbox' },
  { section: 'Visão e névoa de guerra' },
  // V8 (3.2): os campos de névoa/área moram no editor unificado (ui/panels/fowPanel.js); os caminhos abaixo só marcam o que ele cobre
  { type: 'custom', path: 'vision.fogOfWar', render: () => h('div.panel-toolbar', h('button.primary', { onclick: () => window.vtt?.openFowPanel?.() }, '🌫️ Abrir editor de névoa'), h('span.hint', 'estilo, cor, densidade, raio, área…')) },
  ...['vision.globalLight', 'vision.style', 'vision.color', 'vision.density', 'vision.exploredBrightness', 'vision.globalRange', 'vision.edge', 'bounds.minX', 'bounds.minZ', 'bounds.size'].map(path => ({ type: 'custom', path, render: () => null })),
  { section: 'Física' },
  { path: 'physics.tokenCollision', label: 'Tokens colidem com paredes', type: 'checkbox' },
];

// V5 (modo criativo): o editor da cena sabe o que este formulário já cobre (o resto vai para "Outros dados da cena")
export const SCENE_FIELDS = FIELDS;

/**
 * Vários climas ao mesmo tempo: o primeiro de chuva/neve vira o clima principal (molha o chão, acumula
 * neve, som de chuva); os demais entram como camadas (weather.layers), todos no mapa inteiro.
 */
const MIX = [['rain', '🌧️ Chuva'], ['snow', '❄️ Neve'], ['groundfog', '🌫️ Neblina rasteira'], ['dust', '💨 Poeira'], ['embers', '🔥 Brasas'], ['ash', '🌋 Cinzas'],
  ['fireflies', '✨ Vaga-lumes'], ['leaves', '🍂 Folhas caindo'], ['petals', '🌸 Pétalas'], ['spores', '🍄 Esporos brilhantes'], ['sparkles', '🧚 Pó de fada'], ['magic', '🔮 Partículas arcanas']];
function weatherMixer(view, onChange) {
  const w = view.weather || {};
  const cur = new Map();
  if (w.type && w.type !== 'none') cur.set(w.type, w.intensity ?? 0.5);
  for (const l of w.layers || []) if (!cur.has(l.type)) cur.set(l.type, l.intensity ?? 0.5);
  const commit = () => {
    const list = [...cur.entries()].filter(([, v]) => v > 0);
    const main = list.find(([t]) => t === 'rain' || t === 'snow') || list.find(([t]) => ['groundfog', 'dust', 'embers'].includes(t));
    onChange('weather.type', main ? main[0] : 'none');
    onChange('weather.intensity', main ? main[1] : 0.5);
    onChange('weather.layers', list.filter(([t]) => !main || t !== main[0]).map(([type, intensity]) => ({ type, intensity })));
  };
  return h('div.weather-mix', h('div.hint', 'Marque quantos efeitos quiser — todos ao mesmo tempo, no mapa inteiro.'),
    ...MIX.map(([id, label]) => {
      const on = cur.has(id);
      const out = h('span.range-val', on ? (+cur.get(id)).toFixed(2) : '');
      const range = h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: cur.get(id) ?? 0.6, disabled: !on,
        oninput: e => { cur.set(id, Number(e.target.value)); out.textContent = Number(e.target.value).toFixed(2); }, onchange: commit });
      const chk = h('input', { type: 'checkbox', checked: on, onchange: e => {
        if (e.target.checked) { cur.set(id, Number(range.value) || 0.6); range.disabled = false; out.textContent = (+range.value).toFixed(2); }
        else { cur.delete(id); range.disabled = true; out.textContent = ''; }
        commit();
      } });
      return h('label.form-row.wmix-row', h('span.wmix-label', chk, label), h('div.range-wrap', range, out));
    }));
}

export function renderScenePanel(app, el) {
  const st = app.store;
  const list = h('div.scene-list');
  const formBox = h('div.scene-form');
  const importInput = h('input', { type: 'file', multiple: true, accept: '.vttmap,.glb,.gltf,.fbx,.obj', style: { display: 'none' }, onchange: e => { app.importSceneDialog([...e.target.files]); e.target.value = ''; } });
  el.append(
    h('div.panel-toolbar',
      h('button.primary', { onclick: async () => { const n = await prompt('Nome da nova cena', 'Nova cena'); if (n) { const r = await app.socket.request('scene.create', { scene: createScene({ name: n }) }); st.viewScene(r.id); } } }, '➕ Nova cena'),
      h('button', { title: 'Importa a cena inteira exportada do Blender (.vttmap) ou Unity (.glb): cada objeto vira um item editável', onclick: () => importInput.click() }, '📥 Importar cena 3D'),
      importInput,
    ),
    list, formBox,
  );

  function drawList() {
    clear(list);
    for (const sc of Object.values(st.state.scenes)) {
      const active = sc.id === st.state.activeSceneId;
      const viewing = sc.id === st.viewSceneId;
      const row = h('div.scene-row' + (viewing ? '.viewing' : ''),
        h('span.scene-name', (active ? '⭐ ' : '') + sc.name),
        h('div.scene-actions',
          !viewing ? h('button.mini', { title: 'Ver (só você)', onclick: () => st.viewScene(sc.id) }, '👁') : null,
          !active ? h('button.mini.primary', { title: 'Ativar para todos os jogadores', onclick: () => app.socket.request('scene.activate', { id: sc.id }) }, '▶ Ativar') : h('span.badge', 'ativa'),
        ),
      );
      row.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        contextMenu(ev.clientX, ev.clientY, [
          { icon: '📑', label: 'Duplicar', action: () => app.socket.request('scene.duplicate', { id: sc.id }) },
          { icon: '🌫️', label: 'Resetar névoa explorada', action: () => app.socket.request('fog.reset', { sceneId: sc.id }) },
          '-',
          { icon: '🗑', label: 'Excluir cena', danger: true, action: async () => { if (await confirm('Excluir cena?', sc.name)) app.socket.request('scene.delete', { id: sc.id }).catch(e => app.toast(e.message, 'error')); } },
        ]);
      });
      list.append(row);
    }
  }

  let currentId = null;
  const pending = {};
  const flush = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (currentId && Object.keys(ch).length) st.updateScene(currentId, ch).catch(e => app.toast(e.message, 'error'));
  }, 200);

  function drawForm() {
    clear(formBox);
    const sc = st.scene;
    if (!sc) return;
    currentId = sc.id;
    const view = JSON.parse(JSON.stringify(sc));
    delete view.entities;
    view.physics ||= { tokenCollision: true };
    if (view.physics.tokenCollision === undefined) view.physics.tokenCollision = true;
    view.environment.skyPreset ||= 'auto';
    view.environment.vista ||= 'auto'; // V8 (S)
    const form = buildForm(view, FIELDS, (path, value) => {
      // acúmulo de neve / chão molhado: marca o início (relógio do servidor) para todos verem igual
      if ((path === 'weather.snowCover.enabled' || path === 'weather.wetGround.enabled') && value) {
        const key = path.split('.').slice(0, 2).join('.');
        pending[key + '.startedAt'] = app.socket?.serverNow?.() ?? Date.now();
      }
      if (path === 'environment.skyPreset') {
        // preset de céu: aplica hora/clima juntos e redesenha o formulário
        st.updateScene(sc.id, skyPresetChanges(value, sc)).then(() => drawForm()).catch(e => app.toast(e.message, 'error'));
        return;
      }
      const parts = path.split('.');
      let o = view;
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] ||= {};
      o[parts.at(-1)] = value;
      pending[path] = value;
      form.refresh();
      flush();
    }, { pickAsset: t => app.pickAsset(t) });
    formBox.append(
      h('div.form-section', `Configurações — ${sc.name}`),
      h('div.panel-toolbar',
        h('button', { onclick: () => app.socket.request('fog.reset', { sceneId: sc.id }) }, '🌫️ Resetar exploração'),
        h('button', { onclick: () => app.fitBoundsToContent() }, '📐 Ajustar área ao conteúdo'),
      ),
      form,
    );
  }

  drawList();
  drawForm();
  st.on('scenes', () => { drawList(); });
  st.on('view.scene', () => { drawList(); drawForm(); });
  st.on('load', () => { drawList(); drawForm(); });
}
