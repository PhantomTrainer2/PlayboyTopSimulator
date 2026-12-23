// Configurações: gráficos (qualidade, pós-processamento), usuário (nome, cor, dados 3D) e mesa.
import { h, clear, buildForm } from '../dom.js';
import { QUALITY_PRESETS } from '../../engine/renderer.js';
import { listDiceThemes } from '../../engine/dice/dice3d.js';
import { download } from './systemsPanel.js';
import { renderVoiceSettings } from './playersPanel.js';

const GFX_FIELDS = [
  { path: 'preset', label: 'Qualidade', type: 'select', options: [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta'], ['ultra', 'Ultra'], ['custom', 'Personalizada']] },
  { path: 'preWarm', label: 'Pré-compilar gráficos ao entrar', type: 'checkbox', hint: 'Mostra "Preparando gráficos…" ao carregar a cena ou trocar a qualidade, para o jogo não travar depois. Desligado: os shaders são compilados na hora do uso (pode travar o 1º token, andar ou golpe)' },
  { path: 'floraDensity', label: 'Densidade da vegetação', type: 'select', options: [['auto', 'Automática (segue a Qualidade)'], ['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta'], ['ultra', 'Ultra']], hint: 'Grama, flores, trevo, musgo e folhas caídas. Independente da Qualidade gráfica; muda na hora, sem recompilar' },
  { path: 'pixelRatio', label: 'Escala de resolução', type: 'range', min: 0.5, max: 2, step: 0.05 },
  { path: 'shadows', label: 'Sombras dinâmicas', type: 'checkbox' },
  { path: 'shadowType', label: 'Tipo de sombra', type: 'select', options: [['pcfsoft', 'PCF suave'], ['vsm', 'VSM (mais suave)']] },
  { path: 'ssao', label: 'Oclusão ambiente (GTAO)', type: 'checkbox' },
  { path: 'ssaoIntensity', label: 'Intensidade da oclusão', type: 'range', min: 0, max: 2, show: g => g.ssao },
  { path: 'ssr', label: 'Reflexos em espaço de tela (SSR)', type: 'checkbox', hint: 'Afeta pisos polidos, metais e água' },
  // V7 (P5): props idênticos (cercas, árvores, veículos parados...) viram um desenho por grupo (engine/instancing.js)
  { path: 'instancing', label: 'Agrupar objetos repetidos', type: 'checkbox', hint: 'Junta objetos iguais (cercas, árvores, postes, caixotes...) num desenho só. Não muda a aparência; quem está selecionado ou sendo editado sai do grupo' },
  { path: 'staticLots', label: 'Agrupar construções (experimental)', type: 'checkbox', hint:'Junta paredes de cada quadra num desenho só (~10% menos desenhos em cidade). Experimental: pode pesar ao acender a lanterna pela 1ª vez' },
  { path: 'occlusion', label: 'Não desenhar o que está atrás de paredes', type: 'checkbox', hint: 'Objetos tapados por paredes, pisos e telhados não são desenhados. Não muda a imagem; desligue só se notar algo errado' },
  { path: 'bloom', label: 'Bloom cinematográfico', type: 'checkbox' },
  { path: 'bloomStrength', label: 'Força do bloom', type: 'range', min: 0, max: 2, show: g => g.bloom },
  { path: 'bloomThreshold', label: 'Limiar do bloom', type: 'range', min: 0.5, max: 4, show: g => g.bloom },
  { path: 'vignette', label: 'Vinheta', type: 'checkbox' },
  { path: 'vignetteDarkness', label: 'Escuridão da vinheta', type: 'range', min: 0, max: 2, show: g => g.vignette },
  // V5 (1, 41): efeitos por jogador/mestre (cada um no seu computador)
  { path: 'dof', label: 'Profundidade de campo (DoF)', type: 'checkbox', hint: 'Foco no token seguido (3ª pessoa) ou no centro da tela' },
  { path: 'dofStrength', label: 'Intensidade do desfoque', type: 'range', min: 0, max: 1, step: 0.05, show: g => g.dof },
  { path: 'dofRange', label: 'Faixa em foco', type: 'range', min: 0, max: 1, step: 0.05, show: g => g.dof },
  { path: 'volumetric', label: 'Luz volumétrica (sol nas janelas, tochas, postes)', type: 'checkbox' },
  { path: 'volumetricStrength', label: 'Intensidade da luz volumétrica', type: 'range', min: 0, max: 2, step: 0.05, show: g => g.volumetric },
  { path: 'lightBeams', label: 'Fachos de lanterna e faróis', type: 'checkbox' },
  { path: 'lightBeamsStrength', label: 'Intensidade dos fachos', type: 'range', min: 0, max: 2, step: 0.05, show: g => g.lightBeams },
  { path: 'inkTrails', label: 'Rastro de tinta nas armas japonesas', type: 'checkbox' },
  { path: 'msaa', label: 'Antisserrilhado (MSAA)', type: 'select', numeric: true, options: [[0, 'Desligado'], [2, '2×'], [4, '4×'], [8, '8×']] },
  { path: 'exposure', label: 'Exposição (ACES)', type: 'range', min: 0.2, max: 2.5 },
  { path: 'fov', label: 'Campo de visão', type: 'range', min: 25, max: 90, step: 1 },
  { path: 'fowRes', label: 'Resolução da névoa de guerra', type: 'select', numeric: true, options: [[512, '512'], [1024, '1024'], [2048, '2048']] },
  { path: 'particles', label: 'Densidade de partículas', type: 'range', min: 0, max: 1 },
];

export function renderSettingsPanel(app, el) {
  const st = app.store;
  function draw() {
    clear(el);
    const g = { ...(app.engine.pending || app.engine.settings) }; // V9 (F3P-4): durante a preparação o painel mostra a qualidade pedida
    const gform = buildForm(g, GFX_FIELDS, (path, value) => {
      if (path === 'preset' && QUALITY_PRESETS[value]) Object.assign(g, QUALITY_PRESETS[value], { preset: value });
      else if (path === 'preWarm' || path === 'floraDensity' || path === 'occlusion') g[path] = value; // Pacote K / P2 / V9: preferência própria, não muda a Qualidade
      else { g[path] = value; g.preset = 'custom'; }
      app.applyGraphics(g);
      if (path === 'preset') draw(); else gform.refresh();
    });
    const user = { name: st.user.name, color: st.user.color, diceTheme: st.user.diceTheme || 'classic', dice3d: app.settings.dice3d !== false, showHelpers: app.scenes.showHelpers, showFps: !!app.settings.showFps, camWallStop: !!app.settings.camWallStop };
    const uform = buildForm(user, [
      { path: 'name', label: 'Seu nome' },
      { path: 'color', label: 'Sua cor', type: 'color' },
      { path: 'diceTheme', label: 'Tema dos dados', type: 'select', options: listDiceThemes().map(t => [t.id, t.label]) },
      { path: 'dice3d', label: 'Dados 3D com física', type: 'checkbox' },
      ...(st.isGM ? [{ path: 'showHelpers', label: 'Mostrar ícones do mestre (luzes, sons, zonas)', type: 'checkbox' }] : []),
      { path: 'showFps', label: 'Mostrar FPS', type: 'checkbox' },
      { path: 'camWallStop', label: 'Câmera para nas paredes (3ª pessoa)', type: 'checkbox' }, // V9 (1.1a)
    ], (path, value) => {
      if (['name', 'color', 'diceTheme'].includes(path)) app.socket.request('user.update', { changes: { [path]: value } });
      if (path === 'diceTheme') app.dice?.play && app.previewDice(value);
      if (path === 'dice3d') { app.settings.dice3d = value; app.saveSettings(); }
      if (path === 'showHelpers') app.scenes.setHelpersVisible(value);
      if (path === 'showFps') { app.settings.showFps = value; app.saveSettings(); document.body.classList.toggle('show-fps', value); }
      if (path === 'camWallStop') { app.settings.camWallStop = value; app.saveSettings(); app.cameras.wallStop = !!value; } // V9 (1.1a)
    });
    el.append(h('div.form-section', '👤 Você'), uform, h('div.form-section', '🖥️ Gráficos'), gform);
    // atalhos configuráveis (pular, agachar, interagir, veículos...) e seções de módulos
    if (app.keys) el.append(h('details.keys-box', h('summary', '⌨️ Atalhos de teclado'), app.keys.renderSettings(h)));
    // voz: o jogador com a interface enxuta não tem a aba Jogadores
    { const box = h('details.mod-settings', h('summary', '🎙️ Voz e microfone')); const inner = h('div'); box.append(inner); renderVoiceSettings(app, inner); el.append(box); }
    for (const s of app.settingsSections || []) { if (s.gm && !st.isGM) continue; const box = h('details.mod-settings', h('summary', s.title)); try { s.render(box); } catch (err) { console.warn(err); } el.append(box); }
    if (st.isGM) {
      const s = st.state.settings;
      const room = { name: st.state.name, allowPlayerUploads: s.allowPlayerUploads !== false, allowPlayerActors: s.allowPlayerActors !== false, allowPlayerTokens: s.allowPlayerTokens !== false, playersApplyDamage: s.playersApplyDamage !== false, playersApplyEffects: s.playersApplyEffects !== false, playerCustomize: s.playerCustomize !== false, playersFullUI: s.playersFullUI === true, faceV3Npc2: s.faceV3Npc2 === true, playerPassword: '' };
      const rform = buildForm(room, [
        { path: 'name', label: 'Nome da mesa' },
        { path: 'allowPlayerUploads', label: 'Jogadores podem enviar arquivos', type: 'checkbox' },
        { path: 'allowPlayerActors', label: 'Jogadores podem criar fichas', type: 'checkbox' },
        { path: 'allowPlayerTokens', label: 'Jogadores podem colocar seus tokens', type: 'checkbox' },
        { path: 'playersApplyDamage', label: 'Jogadores aplicam dano/cura em alvos', type: 'checkbox' },
        // V8 (1.1c): condições são só do mestre e das regras — a opção "Jogadores aplicam condições" foi removida
        { path: 'playerCustomize', label: 'Jogadores podem personalizar seus tokens (imagem, personagem, tamanho)', type: 'checkbox' },
        { path: 'faceV3Npc2', label: 'Rostos novos (anime) nos NPCs gerados', type: 'checkbox', hint: 'Desligado (padrão): NPCs gerados novos usam o rosto clássico (fv 2). Ligue para rostos anime nos NPCs novos. Fichas e mapas salvos não mudam' },
        { path: 'playerPassword', label: 'Nova senha da mesa (vazio = sem senha)' },
      ], (path, value) => {
        if (path === 'name') app.socket.request('room.settings', { name: value });
        else if (path === 'playerPassword') app.socket.request('room.settings', { playerPassword: value });
        else app.socket.request('room.settings', { changes: { [path]: value } });
      });
      el.append(h('div.form-section', '🎲 Mesa'), rform, h('div.panel-toolbar',
        h('button', { onclick: () => window.open(`/api/rooms/${st.state.id}/export?session=${encodeURIComponent(app.session)}`, '_blank') }, '💾 Exportar mesa (backup JSON)'),
      ));
    }
    el.append(h('div.form-section', '⌨️ Atalhos'), h('div.shortcuts', shortcuts(app).map(([k, d]) => h('div', h('kbd', k), ' ', d))));
  }
  draw();
}

// V8 (1.4): as teclas vêm do registro único (engine/keys.js) — seguem o que o jogador trocar em Atalhos.
const shortcuts = app => {
  const L = id => app.keys?.label(id) || '—';
  return [
    ['Botão direito + arrastar', 'girar câmera'], ['Botão do meio', 'mover câmera'], ['Roda', 'zoom'], ['W A S D / setas', 'mover câmera (ou token em 3ª pessoa)'], [`${L('camera.rotL')} / ${L('camera.rotR')}`, 'girar câmera tática/isométrica'],
    [`${L('camera.orbit')} ${L('camera.iso')} ${L('camera.follow')} ${L('camera.free')}`, 'modos de câmera (tática, isométrica, 3ª pessoa, livre)'], [L('tool.select'), 'selecionar'], [L('tool.measure'), 'régua'], [L('tool.template'), 'área de efeito'], [`${L('tool.ping')} / Alt+clique`, 'ping (Shift = centralizar todos)'],
    [`${L('target.toggle')} (sobre um token)`, 'marcar/desmarcar alvo'], [`${L('gizmo.move')} / ${L('gizmo.rotate')} / ${L('gizmo.scale')}`, 'gizmo mover / girar / escalar'], [L('edit.hide'), 'ocultar/mostrar (mestre)'], ['Del', 'excluir seleção'], [L('edit.duplicate'), 'duplicar'],
    [L('interact'), 'interagir (portas, escadas, veículos)'], [`${L('act.mode')} / ${L('act.draw')} / ${L('act.reload')}`, 'modo ação / sacar-guardar / recarregar'],
    ['Alt ao arrastar', 'atravessar paredes (mestre)'], ['Shift ao soltar', 'sem encaixe na grade'], ['Duplo clique', 'abrir ficha / interagir'], ['Esc', 'cancelar ferramenta'],
  ];
};

export { download };
