// Inspetor de entidades: formulários por tipo com atualização ao vivo.
import { h, openWindow, closeWindow, buildForm, confirm } from './dom.js';
import { KIND_LABELS } from '../shared/entities.js';
import { MATERIAL_PRESETS } from '../engine/materials.js';
import { debounce, deepClone, getPath, setPath } from '../core/util.js';
import { REVERB_PRESETS, SYNTH_SOUNDS } from '../engine/audio.js';
import { VFX_TYPES } from '../engine/vfx.js';
import { WALL_MATERIALS } from '../engine/entities/structureViews.js';
import { TRAP_PRESETS } from '../shared/traps.js';
import { DOOR_TYPES } from '../build/doorTypes.js';

export { TRAP_PRESETS };

const yes = () => true;
const EMITTERS = [['fire', 'Fogo'], ['smoke', 'Fumaça'], ['sparks', 'Faíscas'], ['magic', 'Magia'], ['fireflies', 'Vaga-lumes'], ['rain', 'Chuva'], ['snow', 'Neve'], ['embers', 'Brasas'], ['dust', 'Poeira'], ['groundfog', 'Neblina rasteira']];
const PRIMS = [['box', 'Caixa'], ['cylinder', 'Cilindro'], ['sphere', 'Esfera'], ['plane', 'Plano'], ['pillar', 'Pilar'], ['barrel', 'Barril'], ['table', 'Mesa'], ['chest', 'Baú'], ['lever', 'Alavanca'], ['button', 'Botão']];

/**
 * Campos do inspetor de uma entidade. Módulos acrescentam campos (V5, modo criativo):
 * app.inspectorFieldProviders.push((e, app) => [campos…] | null) — ex.: parâmetros das primitivas, terreno, veículos.
 */
export function inspectorFields(e, app) {
  const base = baseInspectorFields(e, app);
  const extra = [];
  for (const fn of app.inspectorFieldProviders || []) {
    try { const r = fn(e, app); if (r?.length) extra.push(...r); } catch (err) { console.warn('[inspetor]', err); }
  }
  return extra.length ? [...base, ...extra] : base;
}

// tipos de interação do núcleo (os de módulos — veículo, fogo, loja… — aparecem como "(módulo)")
const INTERACT_TYPES = [['none', 'Nenhuma'], ['chest', 'Baú (abre tampa)'], ['lever', 'Alavanca'], ['button', 'Botão'], ['destructible', 'Destrutível'], ['custom', 'Personalizada (script)']];

function baseInspectorFields(e, app) {
  const isGM = app.store.isGM;
  const common = [
    { path: 'name', label: 'Nome' },
    ...(isGM ? [{ path: 'hidden', label: 'Oculto (camada do mestre)', type: 'checkbox' }, { path: 'locked', label: 'Travado', type: 'checkbox' }] : []),
  ];
  const transform = [
    { section: 'Transformação' },
    { path: 'position', label: 'Posição', type: 'vec3' },
    { path: 'rotation', label: 'Rotação (rad)', type: 'vec3', step: 0.05 },
    { path: 'scale', label: 'Escala', type: 'vec3', step: 0.05 },
  ];
  switch (e.kind) {
    case 'token': return [
      ...common,
      { path: 'actorId', label: 'Ficha vinculada', type: 'select', options: () => [['', '— nenhuma —'], ...Object.values(app.store.state.actors).map(a => [a.id, a.name])] },
      ...(isGM ? [{ type: 'button', text: '👤 Definir donos do token…', action: () => import('./owners.js').then(m => m.ownersDialog(app, e.id)) }] : []),
      { path: 'disposition', label: 'Disposição', type: 'select', options: [['friendly', 'Aliado'], ['neutral', 'Neutro'], ['hostile', 'Hostil']] },
      { path: 'showName', label: 'Mostrar nome', type: 'checkbox' },
      { path: 'bars', label: 'Mostrar barras', type: 'checkbox' },
      { path: 'supernatural', label: 'Sobrenatural (detectável)', type: 'checkbox' },
      { section: 'Mídia' },
      { path: 'media.type', label: 'Tipo', type: 'select', options: [['image', 'Imagem (PNG/WebP)'], ['video', 'Vídeo com alfa (WebM)'], ['spritesheet', 'Spritesheet'], ['sequence', 'Sequência de imagens'], ['model', 'Modelo 3D (GLB/FBX)']] },
      { path: 'media.url', label: 'Arquivo (frente)', type: 'asset' },
      { type: 'button', text: '🧑‍🎨 Criar/editar personagem 2D…', action: () => app.openCharacterCreator?.({ tokenId: e.id }) },
      { path: 'media.sides', label: 'Lados do billboard', type: 'select', numeric: true, options: [[1, '1 lado (sempre a mesma imagem)'], [2, '2 lados (frente e costas)'], [4, '4 lados (frente, costas e laterais)']], show: o => o.media?.type !== 'model' },
      { path: 'media.backUrl', label: 'Costas', type: 'asset', show: o => (o.media?.sides || 1) >= 2 && o.media?.type !== 'model' },
      { path: 'media.sideUrl', label: 'Lateral (a outra é espelhada)', type: 'asset', show: o => (o.media?.sides || 1) >= 4 && o.media?.type !== 'model' },
      { path: 'media.leftUrl', label: 'Lateral esquerda própria (opcional)', type: 'asset', show: o => (o.media?.sides || 1) >= 4 && o.media?.type !== 'model' },
      { path: 'media.frontArc', label: 'Ângulo da frente (°)', type: 'range', min: 20, max: 340, step: 5, show: o => (o.media?.sides || 1) >= 2 && o.media?.type !== 'model', hint: 'Padrão: 180° (2 lados) ou 90° (4 lados)' },
      { path: 'media.backArc', label: 'Ângulo das costas (°)', type: 'range', min: 20, max: 340, step: 5, show: o => (o.media?.sides || 1) >= 2 && o.media?.type !== 'model' },
      { path: 'media.mirror', label: 'Espelhar automaticamente (lateral esquerda / vira para onde anda)', type: 'checkbox', show: o => o.media?.type !== 'model' },
      { path: 'media.sideFacesLeft', label: 'A imagem lateral olha para a esquerda', type: 'checkbox', show: o => (o.media?.sides || 1) >= 4 || o.media?.mirror },
      { path: 'media.cols', label: 'Colunas', type: 'number', show: o => o.media?.type === 'spritesheet' },
      { path: 'media.rows', label: 'Linhas', type: 'number', show: o => o.media?.type === 'spritesheet' },
      { path: 'media.fps', label: 'Quadros/s', type: 'number', show: o => ['spritesheet', 'sequence'].includes(o.media?.type) },
      { path: 'media.animations', label: 'Animações (JSON)', type: 'textarea', rows: 5, show: o => ['spritesheet', 'sequence'].includes(o.media?.type), hint: 'Ex.: {"idle":{"from":0,"to":3},"walk":{"from":4,"to":11},"attack":{"from":12,"to":17,"loop":false},"death":{"from":18,"to":23,"loop":false}}', json: true },
      { path: 'media.modelScale', label: 'Escala do modelo (vazio = auto)', type: 'number', show: o => o.media?.type === 'model' },
      { path: 'billboard', label: 'Billboard', type: 'select', options: [['y', 'Eixo Y (tático)'], ['spherical', 'Esférico (sempre encara)'], ['plane', 'Plano fixo (tapete/marcador)']] },
      { path: 'glow', label: 'Brilho próprio (0 = só a luz do cenário)', type: 'range', min: 0, max: 1, step: 0.02, hint: 'Fantasmas, criaturas mágicas ou um token que precisa aparecer no escuro' },
      { path: 'size', label: 'Tamanho (L × A, m)', type: 'vec2' },
      { path: 'alphaMode', label: 'Transparência', type: 'select', options: [['clip', 'Recorte (alpha clip)'], ['blend', 'Mistura (ordenada)']] },
      { path: 'alphaTest', label: 'Limiar de recorte', type: 'range', min: 0, max: 1, show: o => o.alphaMode !== 'blend' },
      { path: 'depthWrite', label: 'Escrever profundidade', type: 'checkbox', show: o => o.alphaMode === 'blend' },
      { path: 'renderOrder', label: 'Ordem de desenho', type: 'number' },
      { section: 'Física' },
      { path: 'collider.radius', label: 'Raio da cápsula (m)', type: 'number', step: 0.05 },
      { path: 'collider.height', label: 'Altura da cápsula (m)', type: 'number', step: 0.1 },
      { path: 'physics', label: 'Corpo', type: 'select', options: [['kinematic', 'Cinemático'], ['dynamic', 'Dinâmico']] },
      { path: 'gravity', label: 'Gravidade ao soltar', type: 'checkbox' },
      { section: 'Visão' },
      { path: 'vision.enabled', label: 'Possui visão', type: 'checkbox' },
      { path: 'vision.mode', label: 'Modo', type: 'select', options: [['normal', 'Comum'], ['darkvision', 'Visão no escuro'], ['thermal', 'Térmica'], ['supernatural', 'Detecção sobrenatural']] },
      // V5 (26): sliders com efeito na hora (a névoa recalcula enquanto arrasta)
      { path: 'vision.range', label: 'Alcance (m)', type: 'range', min: 0.5, max: 120, step: 0.5 },
      { path: 'vision.darkRange', label: 'Visão no escuro (m)', type: 'range', min: 0, max: 60, step: 0.5, show: o => o.vision?.mode === 'darkvision' || o.vision?.darkRange > 0 },
      { path: 'vision.thermalRange', label: 'Alcance térmico (m)', type: 'range', min: 0, max: 60, step: 0.5, show: o => o.vision?.mode === 'thermal' || o.vision?.thermalRange > 0 },
      { path: 'vision.detectRange', label: 'Detecção (m)', type: 'range', min: 0, max: 60, step: 0.5, show: o => o.vision?.mode === 'supernatural' || o.vision?.detectRange > 0 },
      { section: 'Luz própria (tocha/lanterna)' },
      { path: 'light.intensity', label: 'Intensidade (cd)', type: 'number', hint: '0 desliga · tocha ≈ 4–6' },
      { path: 'light.distance', label: 'Raio (m)', type: 'number' },
      { path: 'light.color', label: 'Cor', type: 'color' },
      { path: 'light.animation', label: 'Animação', type: 'select', options: [['none', 'Nenhuma'], ['flicker', 'Tocha'], ['pulse', 'Pulso mágico'], ['strobe', 'Falha elétrica']] },
      ...(isGM ? [
        { section: 'Mestre' },
        { path: 'lift', label: 'Levitação ao arrastar (1 = preso ao chão · 10 = passa por cima de tudo)', type: 'range', min: 1, max: 10, step: 1, hint: 'Com 10 fica fácil colocar o token no 2º andar ou no telhado' },
        { path: 'customLock', label: 'Travar aparência (o dono não muda imagem/personagem/tamanho)', type: 'checkbox' },
      ] : []),
      ...(isGM ? transform.slice(0, 2) : []),
    ].filter(f => app.perms?.canCustomize?.(e) !== false || !(f.path === 'size' || f.path?.startsWith('media.') || f.section === 'Mídia'));
    case 'prop': return [
      ...common,
      { path: 'primitive', label: 'Forma', type: 'select', options: o => (o.primitive && !PRIMS.some(p => p[0] === o.primitive) ? [[o.primitive, `📦 ${o.primitive} (peça do catálogo)`], ...PRIMS] : PRIMS), show: o => !o.model },
      { path: 'model', label: 'Modelo 3D', type: 'asset', assetType: 'model' },
      { section: 'Material' },
      { path: 'material.preset', label: 'Preset', type: 'select', options: MATERIAL_PRESETS.map(p => [p.id, p.label]) },
      { path: 'material.color', label: 'Cor', type: 'color' },
      { path: 'material.roughness', label: 'Rugosidade', type: 'range', min: 0, max: 1 },
      { path: 'material.metalness', label: 'Metalicidade', type: 'range', min: 0, max: 1 },
      { path: 'material.ior', label: 'Índice de refração', type: 'range', min: 1, max: 2.4, show: o => o.material?.preset === 'glass' },
      { path: 'material.dispersion', label: 'Aberração cromática', type: 'range', min: 0, max: 2, show: o => o.material?.preset === 'glass' },
      { path: 'material.thickness', label: 'Espessura', type: 'range', min: 0, max: 3, show: o => o.material?.preset === 'glass' },
      { path: 'material.opacity', label: 'Opacidade', type: 'range', min: 0, max: 1 },
      { path: 'material.emissiveIntensity', label: 'Brilho', type: 'range', min: 0, max: 20, show: o => o.material?.preset === 'emissive' },
      { section: 'Física e interação' },
      { path: 'collider', label: 'Colisão', type: 'select', options: [['box', 'Caixa'], ['markers', 'Do arquivo (WALL_/COL_)'], ['none', 'Nenhuma']] },
      { path: 'blocksVision', label: 'Bloqueia visão', type: 'checkbox' },
      { path: 'castShadow', label: 'Projeta sombra', type: 'checkbox' },
      { path: 'interact.type', label: 'Interação', type: 'select', options: o => (o.interact?.type && !INTERACT_TYPES.some(t => t[0] === o.interact.type) ? [...INTERACT_TYPES, [o.interact.type, `(módulo) ${o.interact.type}`]] : INTERACT_TYPES) },
      { path: 'interact.state', label: 'Estado', type: 'text', show: o => o.interact?.type && o.interact.type !== 'none' },
      { path: 'interact.hp', label: 'PV do objeto', type: 'number', show: o => o.interact?.type === 'destructible' },
      { path: 'interact.maxHp', label: 'PV máximo', type: 'number', show: o => o.interact?.type === 'destructible' },
      { path: 'interact.sound', label: 'Som', type: 'select', options: [['', 'Padrão'], ...SYNTH_SOUNDS.map(s => [s.id, s.label])], show: o => o.interact?.type && o.interact.type !== 'none' },
      { path: 'interact.vfx', label: 'Efeito visual', type: 'select', options: [['', 'Nenhum'], ...VFX_TYPES.map(s => [s.id, s.label])], show: o => o.interact?.type && o.interact.type !== 'none' },
      { path: 'interact.locked', label: '🔒 Trancado (só o mestre abre)', type: 'checkbox', show: o => o.interact?.type === 'chest' },
      { type: 'button', text: '🧰 Itens dentro do baú…', show: o => o.interact?.type === 'chest', action: () => import('./chest.js').then(m => m.openChest(app, e.id)) },
      { type: 'button', text: '🔗 Vínculos (o que este objeto aciona)…', show: o => ['button', 'lever', 'chest'].includes(o.interact?.type), action: () => import('./links.js').then(m => m.openLinksEditor(app, e.id)) },
      { path: 'surface', label: 'Superfície (passos)', type: 'select', options: [['', 'Automática'], ['wood', 'Madeira'], ['stone', 'Pedra'], ['metal', 'Metal'], ['grass', 'Grama'], ['dirt', 'Terra'], ['gravel', 'Cascalho'], ['sand', 'Areia'], ['snow', 'Neve'], ['water', 'Água'], ['carpet', 'Carpete'], ['tile', 'Piso/azulejo']] },
      ...transform,
    ];
    case 'model': return [
      ...common,
      { path: 'url', label: 'Arquivo', type: 'asset', assetType: 'model' },
      { path: 'collision', label: 'Usar colisores do arquivo', type: 'checkbox' },
      { path: 'castShadow', label: 'Projeta sombra', type: 'checkbox' },
      { path: 'receiveShadow', label: 'Recebe sombra', type: 'checkbox' },
      { type: 'button', text: '⤵ Importar marcadores (portas, luzes, notas...)', action: () => app.importModelMarkers(e.id) },
      ...transform,
    ];
    case 'wall': return [
      ...common,
      { path: 'a', label: 'Ponto A (x,z)', type: 'vec2' },
      { path: 'b', label: 'Ponto B (x,z)', type: 'vec2' },
      { path: 'height', label: 'Altura (m)', type: 'number', step: 0.1 },
      { path: 'bottom', label: 'Base (m)', type: 'number', step: 0.1 },
      { path: 'thickness', label: 'Espessura (m)', type: 'number', step: 0.05 },
      { path: 'material', label: 'Material', type: 'select', options: WALL_MATERIALS.map(m => [m.id, m.label]) },
      { path: 'textureScale', label: 'Escala da textura', type: 'range', min: 0.25, max: 4, step: 0.05, show: o => !!o.material },
      { path: 'color', label: 'Cor (tinge a textura)', type: 'color' },
      { path: 'texture', label: 'Textura própria (imagem)', type: 'asset', assetType: 'image' },
      { path: 'render', label: 'Visível (3D)', type: 'checkbox' },
      { section: 'Estado e resistência' },
      { path: 'state', label: 'Estado', type: 'select', options: [['intact', 'Inteira'], ['damaged', 'Danificada (rachada/amassada)'], ['open', 'Aberta (passagem secreta, desce no chão)'], ['destroyed', 'Destruída']] },
      { path: 'hp', label: 'PV atuais', type: 'number', hint: 'Vazio = cheio. Armas e "Causar dano" reduzem os PV.' },
      { path: 'maxHp', label: 'PV máximos', type: 'number', hint: 'Vazio = padrão do material (madeira 30, tijolo 60, pedra 90, metal 120...)' },
      { path: 'indestructible', label: 'Indestrutível', type: 'checkbox' },
      { type: 'button', text: '〰️ Tremer agora', action: () => app.interaction.interactWith(app.store.entity(e.id), 'shake') },
      { path: 'blocksMove', label: 'Bloqueia movimento', type: 'checkbox' },
      { path: 'blocksVision', label: 'Bloqueia visão', type: 'checkbox' },
      { path: 'blocksLight', label: 'Bloqueia luz', type: 'checkbox' },
      { path: 'blocksSound', label: 'Abafa som', type: 'checkbox' },
    ];
    case 'door': return [
      ...common,
      { path: 'state', label: 'Estado', type: 'select', options: [['closed', 'Fechada'], ['open', 'Aberta'], ['locked', 'Trancada'], ['destroyed', 'Destruída']] },
      { path: 'doorType', label: 'Modelo', type: 'select', options: DOOR_TYPES.map(t => [t.id, `${t.icon} ${t.label}`]) },
      { path: 'swing', label: 'Abre para', type: 'select', numeric: true, options: [[1, 'Lado A'], [-1, 'Lado B']] },
      { path: 'slide', label: 'Corre para (de correr)', type: 'select', options: [['left', 'Esquerda'], ['right', 'Direita']] },
      { path: 'auto', label: 'Sensor automático', type: 'checkbox' },
      // V5 (116): porta do mestre, arrombamento e PV (chaves: botão direito → "Criar chave")
      { path: 'gmOnly', label: 'Porta do mestre (jogadores não controlam)', type: 'checkbox' },
      { path: 'indestructible', label: 'Indestrutível (não arromba)', type: 'checkbox' },
      { path: 'maxHp', label: 'PV máximos', type: 'number', hint: 'Vazio = padrão do material (madeira 25, metal 70)' },
      { path: 'hp', label: 'PV atuais', type: 'number', hint: 'Vazio = cheio. Chutes ("Arrombar") e armas reduzem.' },
      { path: 'height', label: 'Altura (m)', type: 'number', step: 0.1 },
      { path: 'color', label: 'Cor', type: 'color' },
      { path: 'a', label: 'Dobradiça (x,z)', type: 'vec2' },
      { path: 'b', label: 'Ponta (x,z)', type: 'vec2' },
    ];
    case 'window': return [
      ...common,
      { path: 'open', label: 'Janela aberta', type: 'checkbox' },
      { path: 'curtains', label: 'Cortinas fechadas (bloqueia visão/luz)', type: 'checkbox' },
      { path: 'sill', label: 'Altura do peitoril', type: 'number', step: 0.1 },
      { path: 'height', label: 'Altura do vão', type: 'number', step: 0.1 },
      { path: 'color', label: 'Cor da moldura', type: 'color' },
      { path: 'a', label: 'Ponto A', type: 'vec2' },
      { path: 'b', label: 'Ponto B', type: 'vec2' },
    ];
    case 'light': return [
      ...common,
      { path: 'off', label: 'Desligada', type: 'checkbox', hint: 'Botões e alavancas podem ligar/desligar (Vínculos)' },
      { path: 'type', label: 'Tipo', type: 'select', options: [['point', 'Pontual (tocha, lâmpada, orbe)'], ['spot', 'Holofote (lanterna, farol)'], ['directional', 'Direcional (sol/lua)']] },
      { path: 'useKelvin', label: 'Usar temperatura de cor (K)', type: 'checkbox' },
      { path: 'kelvin', label: 'Temperatura (K)', type: 'range', min: 1000, max: 12000, step: 50, show: o => o.useKelvin },
      { path: 'color', label: 'Cor (RGB/HEX)', type: 'color', show: o => !o.useKelvin },
      { path: 'unit', label: 'Unidade', type: 'select', options: [['cd', 'Candelas'], ['lm', 'Lúmens']], show: o => o.type !== 'directional' },
      { path: 'intensity', label: 'Intensidade', type: 'number', step: 0.5, hint: 'Escala da mesa: sol ≈ 2 lux · tocha ≈ 5 cd · lâmpada ≈ 8 cd' },
      { path: 'distance', label: 'Raio de atenuação (m)', type: 'number', step: 0.5, show: o => o.type !== 'directional' },
      { path: 'decay', label: 'Decaimento', type: 'range', min: 0, max: 3, show: o => o.type !== 'directional' },
      { path: 'angle', label: 'Abertura (rad)', type: 'range', min: 0.1, max: 3, show: o => o.type === 'spot' },
      { path: 'penumbra', label: 'Penumbra', type: 'range', min: 0, max: 1, show: o => o.type === 'spot' },
      { path: 'target', label: 'Alvo (x,y,z)', type: 'vec3', show: o => o.type !== 'point' },
      { section: 'Sombras' },
      { path: 'castShadow', label: 'Sombras dinâmicas suaves', type: 'checkbox' },
      { path: 'shadowRes', label: 'Resolução', type: 'select', numeric: true, options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096']], show: o => o.castShadow },
      { path: 'shadowRadius', label: 'Suavidade', type: 'range', min: 0, max: 12, show: o => o.castShadow },
      { section: 'Animação procedural' },
      { path: 'animation', label: 'Perfil', type: 'select', options: [['none', 'Nenhum'], ['flicker', 'Tremulação de tocha'], ['pulse', 'Pulso mágico'], ['strobe', 'Falha elétrica']] },
      { path: 'animSpeed', label: 'Velocidade', type: 'range', min: 0.1, max: 4, show: o => o.animation !== 'none' },
      { path: 'animStrength', label: 'Intensidade', type: 'range', min: 0, max: 1, show: o => o.animation !== 'none' },
      { path: 'attachTo', label: 'Preso ao token', type: 'select', options: () => [['', '— nenhum —'], ...Object.values(app.store.scene?.entities || {}).filter(x => x.kind === 'token').map(t => [t.id, t.name])] },
      { path: 'position', label: 'Posição', type: 'vec3' },
    ];
    case 'sound': return [
      ...common,
      { path: 'url', label: 'Áudio', type: 'asset', assetType: 'audio' },
      { path: 'playing', label: 'Tocando', type: 'checkbox' },
      { path: 'loop', label: 'Repetir', type: 'checkbox' },
      { path: 'volume', label: 'Volume', type: 'range', min: 0, max: 1 },
      // música de área (V5): sem direção, volume pela distância; pode abaixar a música geral de quem está dentro
      { path: 'area', label: '🎵 Música de área (sem direção; volume cai com a distância)', type: 'checkbox' },
      { path: 'radius', label: 'Raio da área (m)', type: 'range', min: 2, max: 80, step: 0.5, show: o => o.area },
      { path: 'inner', label: 'Volume cheio até (m)', type: 'range', min: 0, max: 40, step: 0.5, show: o => o.area },
      { path: 'duck', label: 'Música geral dentro da área', type: 'select', numeric: true, show: o => o.area, options: [[0, 'Continua tocando junto (sobrepõe)'], [0.5, 'Abaixa pela metade'], [0.8, 'Abaixa bastante'], [1, 'Silencia (só esta música)']] },
      { path: 'bus', label: 'Volume controlado por', type: 'select', options: [['', 'Automático (área → Música; pontual → Efeitos)'], ['music', 'Mixer: Música'], ['effects', 'Mixer: Efeitos/3D']], default: '', hint: 'Qual slider do mixer pessoal de cada um controla este som' },
      { path: 'refDistance', label: 'Distância de referência (m)', type: 'number', show: o => !o.area },
      { path: 'maxDistance', label: 'Distância máxima (m)', type: 'number', show: o => !o.area },
      { path: 'rolloff', label: 'Atenuação', type: 'range', min: 0, max: 4, show: o => !o.area },
      { path: 'distanceModel', label: 'Modelo', type: 'select', options: [['inverse', 'Logarítmico (inverso)'], ['exponential', 'Exponencial'], ['linear', 'Linear']], show: o => !o.area },
      { path: 'position', label: 'Posição', type: 'vec3' },
    ];
    case 'reverb': return [
      ...common,
      { path: 'preset', label: 'Ambiente', type: 'select', options: REVERB_PRESETS.map(p => [p.id, p.label]) },
      { path: 'wet', label: 'Quantidade', type: 'range', min: 0, max: 1 },
      { path: 'size', label: 'Tamanho (x,y,z)', type: 'vec3' },
      { path: 'position', label: 'Posição', type: 'vec3' },
    ];
    case 'note': return [
      ...common,
      { path: 'title', label: 'Título' },
      { path: 'icon', label: 'Ícone (emoji)' },
      { path: 'text', label: 'Descrição / pista', type: 'textarea', rows: 8 },
      { path: 'position', label: 'Posição', type: 'vec3' },
    ];
    case 'zone': return [
      ...common,
      { path: 'shape', label: 'Forma', type: 'select', options: [['box', 'Caixa'], ['cylinder', 'Cilindro']] },
      { path: 'size', label: 'Tamanho (x,y,z)', type: 'vec3' },
      { section: 'Armadilha' },
      { type: 'button', text: '❓ Como funciona a armadilha', action: () => app.toast('Armadilha = uma zona invisível no chão. Quando um token ENTRA nela (estando armada), ela dispara: rola o teste de resistência do personagem contra a CD, aplica o dano (metade se passar), a condição, o som e o efeito, e avisa no chat. Para os jogadores ela é invisível. "Dispara uma vez" desarma após o primeiro uso. Botões/alavancas podem armar/desarmar (Vínculos).', 'info', 16000) },
      { path: 'trap.preset', label: 'Preset rápido', type: 'select', options: [['', '— escolher —'], ...TRAP_PRESETS.map(p => [p.id, p.label])] },
      { path: 'trap.enabled', label: 'É uma armadilha', type: 'checkbox' },
      { path: 'trap.save', label: 'Resistência do sistema', type: 'select', options: [['', '— nenhuma / fórmula abaixo —'], ['reflex', 'Reflexos / Destreza / Esquiva'], ['fort', 'Fortitude / Constituição'], ['will', 'Vontade / Sabedoria / POD']], show: o => o.trap?.enabled },
      { path: 'trap.armed', label: 'Armada', type: 'checkbox', show: o => o.trap?.enabled },
      { path: 'trap.once', label: 'Dispara uma vez', type: 'checkbox', show: o => o.trap?.enabled },
      { path: 'trap.damage', label: 'Dano (fórmula)', placeholder: '2d6', show: o => o.trap?.enabled },
      { path: 'trap.saveFormula', label: 'Teste de resistência', placeholder: '1d20 + @attr.AGI', show: o => o.trap?.enabled },
      { path: 'trap.dc', label: 'CD', type: 'number', show: o => o.trap?.enabled },
      { path: 'trap.condition', label: 'Condição aplicada (id)', show: o => o.trap?.enabled },
      { path: 'trap.sound', label: 'Som', type: 'select', options: [['', 'Nenhum'], ...SYNTH_SOUNDS.map(s => [s.id, s.label])], show: o => o.trap?.enabled },
      { path: 'trap.vfx', label: 'Efeito visual', type: 'select', options: [['', 'Nenhum'], ...VFX_TYPES.map(s => [s.id, s.label])], show: o => o.trap?.enabled },
      { path: 'trap.message', label: 'Mensagem', show: o => o.trap?.enabled },
      { path: 'position', label: 'Posição', type: 'vec3' },
      { path: 'rotation', label: 'Rotação', type: 'vec3', step: 0.05 },
    ];
    case 'emitter': return [
      ...common,
      { path: 'off', label: 'Desligado', type: 'checkbox' },
      { path: 'effect', label: 'Efeito', type: 'select', options: EMITTERS },
      { path: 'intensity', label: 'Intensidade', type: 'range', min: 0, max: 1 },
      { path: 'color', label: 'Cor', type: 'color' },
      { path: 'size', label: 'Volume (x,y,z)', type: 'vec3' },
      { path: 'position', label: 'Posição', type: 'vec3' },
    ];
    case 'template': return [
      { path: 'name', label: 'Nome' },
      { path: 'shape', label: 'Forma', type: 'select', options: [['sphere', 'Esfera'], ['cone', 'Cone'], ['cylinder', 'Cilindro'], ['line', 'Linha'], ['cube', 'Cubo']] },
      { path: 'length', label: 'Tamanho/raio (m)', type: 'number', step: 0.5 },
      { path: 'angle', label: 'Ângulo do cone (°)', type: 'number', show: o => o.shape === 'cone' },
      { path: 'width', label: 'Largura (m)', type: 'number', show: o => o.shape === 'line' },
      { path: 'height', label: 'Altura (m)', type: 'number', show: o => o.shape === 'cylinder' },
      { path: 'color', label: 'Cor', type: 'color' },
      { type: 'button', text: '🎲 Teste de resistência coletivo', action: () => app.openAoE(e.id) },
    ];
    case 'water': return [
      ...common,
      { type: 'button', text: '🌊 Água avançada (profundidade, correnteza, oceano, ilha)…', action: () => app.water?.openDialog?.(e.id) },
      { path: 'size', label: 'Tamanho (L × P)', type: 'vec2' },
      { path: 'shallowColor', label: 'Cor rasa', type: 'color' },
      { path: 'deepColor', label: 'Cor profunda', type: 'color' },
      { path: 'waveHeight', label: 'Altura das ondas', type: 'range', min: 0, max: 0.6 },
      { path: 'waveSpeed', label: 'Velocidade', type: 'range', min: 0, max: 4 },
      { path: 'opacity', label: 'Opacidade', type: 'range', min: 0, max: 1 },
      { path: 'foam', label: 'Espuma', type: 'checkbox' },
      { path: 'position', label: 'Posição', type: 'vec3' },
      { path: 'rotation', label: 'Rotação', type: 'vec3', step: 0.05 },
    ];
    case 'mirror': return [...common, { path: 'size', label: 'Tamanho (L × A)', type: 'vec2' }, { path: 'position', label: 'Posição', type: 'vec3' }, { path: 'rotation', label: 'Rotação', type: 'vec3', step: 0.05 }];
    case 'probe': return [...common, { path: 'radius', label: 'Raio de influência (m)', type: 'number' }, { type: 'button', text: '🔄 Recapturar reflexo', action: () => app.scenes.captureProbes(true) }, { path: 'position', label: 'Posição', type: 'vec3' }];
    default: return common;
  }
}

/** Abre o inspetor de uma entidade numa janela. */
export function openInspector(app, id) {
  const e0 = app.store.entity(id);
  if (!e0) return;
  const winId = 'insp-' + id;
  const body = buildInspector(app, id, {
    onDeleted: () => closeWindow(winId),
    // preset de armadilha: reconstrói o formulário com os valores novos
    rebuild: () => { closeWindow(winId); openInspector(app, id); },
  });
  openWindow(winId, { title: `${KIND_LABELS[e0.kind] || e0.kind}: ${e0.name || ''}`, content: body.el, width: 360, className: 'inspector-win' });
  const off = app.store.on('entity.deleted', (sid, ids) => { if (ids.includes(id)) { closeWindow(winId); off(); } });
}

/**
 * Corpo do inspetor (formulário com envio ao vivo + botões) de uma entidade. Usado pela janela do inspetor e pelo
 * editor do modo criativo (V5, mods/creative.js). opts: onDeleted(), rebuild() (refazer o formulário), actions:false.
 */
export function buildInspector(app, id, { onDeleted = null, rebuild = null, actions: withActions = true } = {}) {
  const e0 = app.store.entity(id);
  if (!e0) return null;
  const draft = deepClone(e0);
  const pending = {};
  const flush = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) app.store.updateEntity(id, ch).catch(err => app.toast(err.message, 'error'));
  }, 180);
  const fields = inspectorFields(e0, app);
  const onChange = (path, value) => {
    const f = fields.find(x => x.path === path);
    if (f?.json && typeof value === 'string') {
      try { value = value.trim() ? JSON.parse(value) : {}; } catch { app.toast('JSON inválido', 'error'); return; }
    }
    if (path === 'trap.preset' && value) {
      const p = TRAP_PRESETS.find(x => x.id === value);
      if (p) {
        const trap = { ...(draft.trap || {}), ...p.trap, enabled: true, armed: true, preset: value };
        draft.trap = trap; pending.trap = trap;
        for (const [k, v] of Object.entries(trap)) setPath(view, 'trap.' + k, v);
        flush();
        app.toast(`Armadilha "${p.label}" configurada e armada. Ajuste dano/CD se quiser.`, 'ok');
        // reconstrói o formulário com os valores novos
        if (rebuild) setTimeout(rebuild, 250);
        return;
      }
    }
    if (path === 'ownerIds') value = value ? [value] : [];
    if (path === 'actorId' && !value) value = null;
    if (path === 'attachTo' && !value) value = null;
    if (path.startsWith('light.') && !draft.light) {
      // primeira vez: envia a luz completa (com defaults)
      draft.light = deepClone(view.light);
      pending.light = draft.light;
    } else {
      setPath(draft, path, value);
      pending[path] = value;
    }
    // V5 (26): visão do token muda na hora (pré-visualização local enquanto arrasta; o servidor recebe logo depois)
    if (path.startsWith('vision.')) { const live = app.store.entity(id); if (live?.vision) { setPath(live, path, value); if (app.vision) app.vision.dirty = true; } }
    form.refresh();
    flush();
  };
  // valores especiais de exibição
  const view = deepClone(draft);
  if (Array.isArray(view.ownerIds)) view.ownerIds = view.ownerIds[0] || '';
  if (view.media?.animations && typeof view.media.animations === 'object') view.media.animations = JSON.stringify(view.media.animations);
  if (!view.light) view.light = { intensity: 0, distance: 8, color: '#ffb46b', animation: 'flicker' };
  if (!draft.light) view.light.intensity = 0;
  // V5: campos de módulos — valor padrão quando a entidade não tem (parâmetros da primitiva) e JSON como texto
  for (const f of fields) {
    if (!f.path) continue;
    if (f.default !== undefined && getPath(view, f.path) === undefined) setPath(view, f.path, deepClone(f.default));
    if (f.json && f.path !== 'media.animations') { const v = getPath(view, f.path); if (v && typeof v === 'object') setPath(view, f.path, JSON.stringify(v)); }
  }
  const form = buildForm(view, fields, (p, v) => { setPath(view, p, v); onChange(p, v); }, { pickAsset: type => app.pickAsset(type) });
  const actions = !withActions ? null : h('div.form-actions',
    e0.kind === 'token' && e0.actorId ? h('button', { onclick: () => app.openSheet(e0.actorId) }, '📄 Ficha') : null,
    e0.kind === 'token' && app.store.isGM ? h('button', { onclick: () => app.combat.addTokens([id]) }, '⚔️ Combate') : null,
    e0.kind === 'token' ? h('button', { onclick: () => app.cameras.setMode('follow', { view: app.scenes.view(id) }) }, '🎥 Seguir') : null,
    // botões de módulos (V5: app.inspectorActions.push(e => elemento | null) — ex.: texto do letreiro)
    ...(app.inspectorActions || []).map(fn => { try { return fn(e0) || null; } catch (err) { console.warn('[inspetor]', err); return null; } }),
    app.store.isGM ? h('button.danger', { onclick: async () => { if (await confirm('Excluir objeto?', e0.name || KIND_LABELS[e0.kind])) { app.store.deleteEntities([id]); onDeleted?.(); } } }, '🗑 Excluir') : null,
  );
  return { el: h('div.inspector', form, actions), form, entity: e0, flush };
}

export { getPath };
