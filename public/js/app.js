// Aplicação principal: cria o motor 3D, os sistemas e a interface, e implementa as ações de
// alto nível (rolagens, dano, condições, cartões, spawn de assets, convites...).
import * as THREE from 'three';
import { Engine, DEFAULT_GRAPHICS, QUALITY_PRESETS } from './engine/renderer.js';
import { AssetLoader } from './engine/assets.js';
import { Environment } from './engine/environment.js';
import { SceneManager } from './engine/sceneManager.js';
import { CameraController, CAMERA_MODES } from './engine/cameras.js';
import { TokenPhysics } from './engine/physics.js';
import { Interaction, TOOLS, makeLabel } from './engine/interaction.js';
import { VisionSystem } from './engine/vision.js';
import { WeatherSystem } from './engine/particles.js';
import { VFXSystem } from './engine/vfx.js';
import { AudioEngine } from './engine/audio.js';
import { Dice3D } from './engine/dice/dice3d.js';
import { RTCMesh } from './net/rtc.js';
import { VoiceRelay } from './net/voiceRelay.js';
import { ScriptHost } from './scripting/sandbox.js';
import { rollFormula as evalRoll } from './shared/formula.js';
import { rangeGate as _rangeGate, rangeOfLine, losGate as _losGate } from './engine/combatRules.js'; // V8 (2.1a) / V9 (2.1g)
import { countCrossings } from './shared/geometry.js';
import { SegGrid } from './shared/segGrid.js';
import { createEntity, cellMeters } from './shared/entities.js';
import { uid, randomDie, deepClone, getPath, debounce, escapeHtml, logLimited } from './core/util.js';
import { h, clear, toast, openWindow, closeWindow, isWindowOpen, contextMenu, modal, tabs, confirm } from './ui/dom.js';
import { groupMenu } from './ui/menuGroups.js'; // V7 (43): menu do botão direito em grupos
import { ChatPanel, fmtText } from './ui/chat.js';
import { openInspector } from './ui/inspector.js';
import { renderSheet, renderHud, getResource } from './ui/sheet.js';
import { CombatTracker } from './ui/combat.js';
import { renderActorsPanel } from './ui/panels/actorsPanel.js';
import { renderLibraryPanel, pickAssetDialog, uploadMany } from './ui/panels/libraryPanel.js';
import { renderScenePanel, skyPresetChanges } from './ui/panels/scenePanel.js';
import { SKY_PRESETS } from './engine/sky.js';
import { importScene, markerEntities } from './engine/sceneImporter.js';
import { installModules } from './modules.js';
import { AudioPanel } from './ui/panels/audioPanel.js';
import { renderPlayersPanel } from './ui/panels/playersPanel.js';
import { renderMacrosPanel } from './ui/panels/macrosPanel.js';
import { renderSystemsPanel } from './ui/panels/systemsPanel.js';
import { renderDirectorPanel, Director } from './ui/panels/directorPanel.js';
import { renderSettingsPanel } from './ui/panels/settingsPanel.js';
import { renderTokensPanel } from './ui/panels/tokensPanel.js';
import { openLightingPopover } from './ui/panels/lightingPanel.js';
import { openSkyPopover } from './ui/panels/skyPanel.js'; // V8 (S): painel "Céu" de 1 clique
import { ownersDialog } from './ui/owners.js';
import { openChest } from './ui/chest.js';
import { WALL_MATERIALS } from './engine/entities/structureViews.js';
import { openLinksEditor } from './ui/links.js';
import { bindCompanions, primitiveEntities } from './ui/objectCatalog.js';
import { getPrimitive } from './engine/primitives.js';
import { pushLinkDialog, onPushed } from './ui/pushLink.js';
import { TRAP_PRESETS } from './shared/traps.js';
import { KeyBindings, registerDefaultKeys } from './engine/keys.js';
import { Emitter } from './core/events.js';
import { PLAYER_TOOLS, playerCan, panelPermId, toolPermId } from './shared/playerTools.js';

const SETTINGS_KEY = 'vtt:settings';
const ELEMENT_COLORS = { sangue: '#c0392b', morte: '#6c6c6c', conhecimento: '#d4ac0d', energia: '#8e44ad', medo: '#dfe6e9', fogo: '#e67e22', gelo: '#5dade2', arcano: '#a569bd', divino: '#f7dc6f', necrotico: '#4a235a' };

export class App {
  constructor({ socket, store, session }) {
    this.socket = socket;
    this.store = store;
    this.session = session;
    this.settings = loadSettings();
    this.isStream = false;
    this.toast = (m, t, ms) => toast(m, t, ms);
    // pontos de extensão para módulos (armas, gerador, criador de personagem...)
    this.fxHandlers = new Map();            // tipo de fx → fn(fx)
    this.contextMenuProviders = [];         // fn({ entity, point }) → itens extras do menu
    this.frameHooks = [];                   // fn(dt, t) a cada quadro
    this.extraPanels = [];                  // { icon, label, gm, render(el) }
    this.defaultActions = [];               // fn(entity, { ev, mode }) → função da ação padrão (duplo clique) ou null
    this.settingsSections = [];             // { title, render(el) } — seções extras em ⚙️ Ajustes
    this.sheetToolbar = [];                 // fn(actor, { gm, owner }) → botão (elemento) ou null — barra da janela da ficha
    // permissões do jogador sobre entidades (o servidor confere de novo)
    this.perms = {
      canControl: e => !!e && this.interaction.canControl(e),
      canCustomize: e => this.store.isGM || (!!e && this.interaction.canControl(e) && this.store.state.settings?.playerCustomize !== false && !e.customLock),
      canDelete: e => this.store.isGM || (e?.kind === 'template' && this.store.ownsEntity(e)),
    };
    this.actorCreatedHooks = [];            // fn(actorId, { fromDialog }) — depois de criar uma ficha pela interface (ex.: escolher classe)
    this.keys = new KeyBindings();          // atalhos configuráveis (app.keys.register/on/isDown)
    registerDefaultKeys(this.keys);
    this.events = new Emitter();            // V8 (1.4): eventos de jogo entre módulos ('animal.attack', 'move.flip' — a Fase 2 implementa os efeitos)
  }

  // ======================================================================= inicialização
  init(welcome) {
    this.isStream = !!welcome.user.stream;
    document.body.classList.toggle('stream', this.isStream);
    this._buildShell();
    const saved = this.settings.graphics || {};
    const g = { ...DEFAULT_GRAPHICS, ...saved };
    this.engine = new Engine(this.viewport, g);
    this.assets = new AssetLoader(this.engine.renderer);
    this.audio = new AudioEngine();
    if (this.isStream && new URLSearchParams(location.search).get('voice') !== '1') this.settings.volumes = { ...this.settings.volumes, voice: 0 };
    this.audio.setVolumes(this.settings.volumes);
    this.audio.setServerTimeOffset(this.socket.serverOffset);
    this.environment = new Environment(this.engine);
    this.environment.serverNow = () => this.socket.serverNow();
    this.weather = new WeatherSystem(this.engine.scene);
    this.weather.root.userData.noAO = true;
    this.weather.root.userData.noDepth = true;
    this.vfx = new VFXSystem(this.engine.scene);
    if (this.vfx.root) { this.vfx.root.userData.noAO = true; this.vfx.root.userData.noDepth = true; }
    this.scenes = new SceneManager({ engine: this.engine, store: this.store, assets: this.assets, audio: this.audio, weather: this.weather, vfx: this.vfx, environment: this.environment, notify: this.toast });
    this.occlusion = this.scenes.occlusion; // V9: QA e console (app.occlusion.off = true desliga na sessão)
    // V9 (1.2a): o anel das magias (vfx._ring: transparente + DoubleSide) é material novo por disparo e o programa dele nascia no 1º uso (~26 ms);
    // uma malha que nunca é descartada mantém o programa vivo, aquecido a cada carga de cena e troca de qualidade
    const ringWarm = new THREE.Mesh(this.vfx._ringGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.scenes.addWarmer('vfx-anel', () => this.scenes.warmObject(ringWarm));
    this.cameras = new CameraController(this.engine, this.engine.canvas);
    this.scenes.focus = this.cameras.target;
    this.physics = new TokenPhysics(this.scenes, this.store);
    this.rtc = new RTCMesh(this.socket, this.store);
    this.interaction = new Interaction({ engine: this.engine, scenes: this.scenes, store: this.store, socket: this.socket, rtc: this.rtc, physics: this.physics, cameras: this.cameras, audio: this.audio, vfx: this.vfx, dom: this.engine.canvas });
    this.interaction.toolAllowed = id => this.toolAllowed(id); // jogador: só o que o mestre liberou (V5)
    this.vision = new VisionSystem({ engine: this.engine, scenes: this.scenes, store: this.store });
    this.vision.cameras = this.cameras; // V9 (1.4a): a névoa de guerra não aparece na 3ª pessoa do jogador
    this.dice = new Dice3D(document.body);
    this.scripts = new ScriptHost(this);
    this.combat = new CombatTracker(this);
    this.audioPanel = new AudioPanel(this);
    this.director = new Director(this);

    // V7: oclusão do som pela grade de segmentos (só os perto da linha; antes, todos os da cena por som)
    const sndGrids = new WeakMap();
    // V8 (1.5c): oclusão fracionária (porta/janela abertas vazam parte do som; portas abertas ficam em scenes.soundPortals)
    this.audio.setOcclusionFn((a, b, info) => {
      const segs = this.scenes.segments;
      let g = sndGrids.get(segs);
      if (!g) sndGrids.set(segs, g = new SegGrid(segs, { cell: 4, filter: s => s.sound }));
      return this.audio.occlusionAcross(g, this.scenes.soundPortals, a, b, info);
    });
    this.interaction.moveGate = e => this.combatGate(e.id);
    this.interaction.defaultActionFor = (e, ev) => { for (const fn of this.defaultActions) { try { const a = fn(e, { ev, mode: this.cameras.mode }); if (a) return a; } catch (err) { console.warn('[ação padrão]', err); } } return null; };
    this.cameras.bindings = this.keys;
    this.cameras.groundProbe = (x, z, fromY, id) => this.scenes.surfaceHeightAt(x, z, fromY, id); // V8 (1.6b)
    const camGrids = new WeakMap(); // V9 (1.1a): só paredes (têm espessura); porta, janela e objeto não seguram a câmera de 3ª pessoa
    this.cameras.wallFix = (ox, oy, oz, dx, dy, dz, len, stop) => {
      const segs = this.scenes.segments;
      let g = camGrids.get(segs);
      if (!g) {
        const all = segs.slice(); for (const v of this.scenes.views.values()) if (v.camSegments && v.e) all.push(...v.camSegments()); // V9 (F3P-2): verga e peitoril também seguram a câmera
        camGrids.set(segs, g = new SegGrid(all, { cell: 4, filter: s => s.thickness > 0 && this.store.entity(s.id)?.render !== false }));
      }
      return g.camFix(ox, oy, oz, dx, dy, dz, len, 0.15, 0.9, stop);
    };
    this.cameras.wallStop = !!this.settings.camWallStop; // V9 (1.1a): Ajustes "Câmera para nas paredes (3ª pessoa)"
    this.interaction.bindKeys(this.keys); // V8 (1.4): ferramentas, alvo, gizmo, desfazer, copiar/colar pelo registro único de teclas
    this.keys.setReserved(this.settings.pttKey && this.settings.pttKey !== 'Backquote' ? this.settings.pttKey : null, 'Falar no microfone (push-to-talk)');
    // botão direito: só o menu do jogo (o do navegador fica para campos de texto)
    document.addEventListener('contextmenu', ev => { if (!ev.target.closest?.('input, textarea, [contenteditable="true"], .allow-context')) ev.preventDefault(); });
    this.interaction.onSpawnPrimitive = (id, pos) => this.spawnPrimitive(id, pos);
    bindCompanions(this);
    this._bindEvents();
    this.engine.onUpdate((dt, t) => this._frame(dt, t), 30);
    installModules(this);
    this.store.load(welcome);
    this._buildToolbar();
    this._buildSidebar();
    this._permSig = this._playerPermSig();
    this.rtc?.on?.('mic', () => this._refreshMicBtn());
    this._refreshMicBtn();
    // o mestre mudou as ferramentas/abas liberadas: aplica na hora (sem recarregar)
    this.store.on('room', () => {
      const sig = this._playerPermSig();
      if (sig === this._permSig) return;
      const n = s => s.split(',').filter(Boolean).length;
      const more = n(sig) > n(this._permSig);
      this._permSig = sig;
      if (!this.toolAllowed(this.interaction.tool)) this.interaction.setTool('select');
      this._refreshToolbar();
      this._applyTabPerms();
      this.toast(more ? '🔓 O mestre liberou mais ferramentas/abas para você.' : '🔒 O mestre mudou as ferramentas e abas liberadas para os jogadores.', 'info', 5000);
    });
    this._buildHotbar();
    this._buildHud();
    this._buildTopbar();
    this._refreshMicBtn();
    this._drawHotbar();
    this._updateHud();
    this._initialCamera();
    document.body.classList.toggle('show-fps', !!this.settings.showFps);
    this.applyPushToTalk();
    // desbloqueia áudio no primeiro gesto
    const unlock = () => { this.audio.unlock(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    this.audio.unlock();
  }

  saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { }
  }

  /**
   * V9 (F3P-4): se a qualidade nova muda a contagem de luzes/sombras (todos os programas seriam outros e o 1º quadro travava dezenas de
   * segundos), prepara-os com o jogo rodando na atual e só então troca. As outras mudanças valem na hora, como antes.
   */
  async applyGraphics(g) {
    const E = this.engine, S = this.scenes, next = { ...(E.pending || E.settings), ...g }; // com outra qualidade em preparação, a mudança soma-se a ela
    const equal = o => ['shadows', 'maxLights', 'maxShadowLights'].every(k => next[k] === o[k]);
    const ratioOf = o => Math.max(1, (Math.min(window.devicePixelRatio || 1, 2) * (o.pixelRatio ?? 1)) / E.renderer.getPixelRatio());
    this.settings.graphics = { ...next };
    this.saveSettings();
    if (E.pending && equal(E.pending)) { // ajuste que não muda a contagem de luzes: vale já na tela e entra na qualidade em preparação, sem recomeçar a espera
      const now = Object.fromEntries(Object.entries(g).filter(([k, v]) => k !== 'preset' && v !== E.pending[k]));
      Object.assign(E.pending, g);
      if (Object.keys(now).length) E.applyGraphics(now);
      E.nextRatio = ratioOf(E.pending);
      return;
    }
    const same = equal(E.settings);
    S.cancelPrewarm();
    clearTimeout(this._gfxNoteT);
    if (!E.pending) this._gfxNoted = false; // espera nova (a anterior terminou ou foi cortada pela troca de cena)
    E.pending = null; E.nextRatio = 1;
    let ready = false;
    if (!same) {
      E.pending = next;
      E.nextRatio = ratioOf(next);
      // um aviso por espera (os controles deslizantes dos Ajustes pedem várias trocas seguidas)
      if (!this._gfxNoted) this._gfxNoteT = setTimeout(() => { if (!E.pending) return; this._gfxNoted = true; this.toast('⚙️ Preparando a nova qualidade… o jogo continua enquanto isso.', 'info', 6000); }, 700);
      let capT = 0;
      try {
        ready = await Promise.race([S.prewarmGraphics(next), new Promise(res => { capT = setTimeout(() => res(false), 300000); })]); // teto (já se mediu mais de 180 s): aplica assim mesmo
      } catch (err) { logLimited('warn', '[gráficos] preparação', err); }
      clearTimeout(capT);
      if (E.pending !== next) return; // outro pedido (ou a troca de cena) assumiu
      clearTimeout(this._gfxNoteT);
      if (ready) S._nextGfx = null; else S.cancelPrewarm();
      E.pending = null; E.nextRatio = 1;
    }
    S._gfxReady = ready;
    try { E.applyGraphics(next); } finally { S._gfxReady = false; }
    this.settings.graphics = { ...E.settings };
    this.saveSettings();
    this.weather?.setWeather({ ...(this.store.scene?.weather || { type: 'none' }), intensity: (this.store.scene?.weather?.intensity ?? 0.5) * (next.particles ?? 1) });
  }

  _initialCamera() {
    const sc = this.store.scene;
    const c = sc?.background?.image ? [sc.background.offsetX || 0, 0, sc.background.offsetZ || 0] : [0, 0, 0];
    const mine = this.store.myTokens()[0];
    const t = mine ? mine.position : c;
    this.engine.camera.position.set(t[0] + 10, 13, t[2] + 12);
    this.cameras.target.set(t[0], t[1] || 0, t[2]);
    this.cameras.controls.update();
  }

  // ======================================================================= laço por quadro
  _frame(dt, t) {
    const cam = this.engine.camera;
    for (const fn of this.frameHooks) { try { fn(dt, t); } catch (err) { logLimited('warn', '[frame]', err); } }
    this.environment.setFocus(this.cameras.target, Math.max(20, cam.position.distanceTo(this.cameras.target) * 1.3));
    this.environment.update(dt);
    this.weather.setLightLevel?.(0.25 + 0.75 * this.environment.daylight);
    this.weather.update(dt, cam, t, this.cameras.target);
    this.vfx.update(dt, cam);
    // ouvinte de áudio
    let lp = cam.position, fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    if (this.settings.listener === 'token') {
      const v = this.store.myTokens().map(e => this.scenes.view(e.id)).find(Boolean);
      if (v) lp = v.displayPos.clone().add(new THREE.Vector3(0, 1.6, 0));
    }
    const up = cam.up.clone().applyQuaternion(cam.quaternion);
    this.audio.setListener(lp.toArray(), fwd.toArray(), up.toArray());
    this.audio.update(dt);
    // água recebe sol/ambiente do ciclo dia/noite
    if ((this._waterT = (this._waterT || 0) + 1) % 10 === 0) {
      const sunDir = this.environment.sun.position.clone().sub(this.environment.sun.target.position).normalize();
      for (const v of this.scenes.viewsOf('water')) {
        v.water?.setSunDirection?.(sunDir, this.environment.sun.color.clone().multiplyScalar(this.environment.daylight + 0.05));
        v.water?.setAmbient?.(this.environment.hemi.color.clone().multiplyScalar(this.environment.hemi.intensity));
        if (this.engine.scene.environment && v._env !== this.engine.scene.environment) { v._env = this.engine.scene.environment; v.water?.setEnvMap?.(this.engine.scene.environment, 0.8); }
      }
    }
    // voz espacial
    if ((this._voiceT = (this._voiceT || 0) + dt) > 0.2) {
      this._voiceT = 0;
      for (const u of Object.values(this.store.state?.users || {})) {
        if (u.id === this.store.user.id) continue;
        let pos = null;
        if (this.settings.spatialVoice) {
          const tok = Object.values(this.store.scene?.entities || {}).find(e => e.kind === 'token' && ((e.ownerIds || []).includes(u.id) || (this.store.actor(e.actorId)?.ownerIds || []).includes(u.id)));
          const v = tok && this.scenes.view(tok.id);
          if (v) pos = v.displayPos.clone().add(new THREE.Vector3(0, 1.6, 0)).toArray();
        }
        this.audio.setVoicePosition(u.id, pos);
      }
      this._updatePortraits();
    }
    // avanço automático da hora (apenas o host de automação grava)
    const env = this.store.scene?.environment;
    if (env?.timeSpeed > 0 && this.store.isAutomationHost) {
      this._timeAcc = (this._timeAcc || 0) + dt;
      if (this._timeAcc > 5) {
        const next = ((env.timeOfDay ?? 12) + env.timeSpeed * (this._timeAcc / 60)) % 24;
        this._timeAcc = 0;
        this.store.updateScene(this.store.viewSceneId, { 'environment.timeOfDay': Math.round(next * 1000) / 1000 }).catch(() => { });
      }
    }
  }

  // ======================================================================= eventos
  _bindEvents() {
    const st = this.store;
    const it = this.interaction;
    st.on('fx', m => { if (m.sceneId === st.viewSceneId) this._playFxLocal(m.fx, { local: false, by: m.by }); });
    // trovões sincronizados com os relâmpagos do céu de tempestade
    // V9 (1.2b): o trovão é pré-renderizado (AudioBuffer) em tempo ocioso ao entrar na cena de tempestade; o 1º raio também garante isso
    this.engine.on('lightning', ({ near, delay }) => { this.audio.prewarmThunder?.(); setTimeout(() => this.audio.playOneShot(near ? 'thunder' : 'thunder-far', { volume: near ? 0.9 : 0.6 }), delay * 1000); });
    // som procedural de chuva/vento acompanha o clima da cena
    this.scenes.on('scene.settings', sc => {
      const w = sc.weather || {};
      const preset = sc.environment?.skyPreset;
      if (preset === 'storm') this.audio.prewarmThunder?.(); // V9 (1.2b)
      const windAmt = Math.min(1, Math.hypot(...(w.wind || [0, 0])) * 0.45) + (preset === 'storm' ? 0.35 : 0);
      const rainAmt = Math.max(w.type === 'rain' ? (w.intensity ?? 0.5) : 0, ...(w.layers || []).filter(l => l.type === 'rain').map(l => l.intensity ?? 0.5));
      this.audio.setWeatherSound({ rain: rainAmt, wind: w.type === 'none' && preset !== 'storm' ? windAmt * 0.3 : windAmt });
    });
    st.on('vision.notoken', () => { if (!this.store.myTokens().length) this.toast('🌫️ Você ainda não tem um token nesta cena — a névoa de guerra esconde o mapa até o mestre posicionar seu personagem (ou arraste sua ficha para a cena).', 'info', 9000); });
    st.on('view.scene', () => { this.vision._warnedNoToken = false; this._resetSidebarState(); this.resetInputState('scene', { keepLook: true }); }); // V8 (1.2a/1.6a)
    st.on('chat.message', m => this.director.onChat(m));
    st.on('interact', m => {
      if (m.result === 'press') this.scenes.view(m.entityId)?.press?.();
      // abri um baú com itens → mostra o conteúdo
      const e = st.entity(m.entityId, m.sceneId);
      if (m.by === st.user.id && !m.linked && e?.kind === 'prop' && e.interact?.type === 'chest' && e.interact.state === 'open' && (e.interact.items?.length || st.isGM)) this.openChest(e.id);
      if (m.result === 'indestructible' && m.by === st.user.id) this.toast('🛡️ Isso não pode ser destruído.', 'info');
    });
    st.on('asset.pushed', m => { if (st.isGM) onPushed(this, m); });
    st.on('user.updated', (id, ch) => { if (id === st.user.id && ch.role) this.toast('Seu papel mudou: ' + ch.role, 'info'); });
    // mudança de papel (ex.: promovido a mestre) → recarrega a interface com as novas permissões
    st.on('load', () => { if (this._role && this._role !== st.user.role) { this.leaving = true; location.reload(); } this._role = st.user.role; });
    this.socket.on('disconnected', () => this._setConn(false));
    this.socket.on('reconnecting', d => this.connEl && (this.connEl.textContent = `🔄 Reconectando em ${Math.round(d / 1000)}s…`));
    this.socket.on('connected', () => this._setConn(true));
    this.socket.on('kicked', reason => { try { sessionStorage.removeItem('vtt:resume:' + this.store.state.id); } catch { } }); this.socket.on('kicked', reason => modal({ title: 'Desconectado', content: h('p', reason || 'Você foi removido da mesa.'), buttons: [{ label: 'Entrar novamente', primary: true, value: true }] }).then(() => { this.leaving = true; location.href = '/?room=' + this.store.state.id; }));
    this.socket.on('error', m => this.toast(m.error, 'error'));
    this.socket.on('welcome', w => { this.audio.setServerTimeOffset(this.socket.serverOffset); this.rtc.syncPeers(); });

    it.on('error', msg => this.toast(msg, 'error'));
    it.on('toast', msg => this.toast(msg, 'info'));
    it.on('open', e => this.openEntity(e));
    it.on('zone.created', z => {
      this.toast(z.trap ? '⚠️ Armadilha criada e ARMADA: quando um token entrar na área, ela rola a resistência, aplica o dano e avisa no chat. Ajuste nas propriedades.' : '📍 Zona criada: use em scripts (Macros → Scripts → "Token entrou numa zona") ou transforme em armadilha nas propriedades.', 'info', 9000);
      openInspector(this, z.id);
    });
    it.on('contextmenu', info => this._contextMenu(info));
    it.on('selection', () => { this._updateHud(); this.vision.selectedIds = this.interaction.selectedEntities().filter(e => e.kind === 'token').map(e => e.id); });
    it.on('template.created', id => setTimeout(() => this.openAoE(id), 100));
    it.on('template.preview', list => { for (const v of this.scenes.tokens()) v._inTpl = list.some(e => e.id === v.e.id); });
    it.on('boxselect', r => this._boxRect(r));
    it.on('tool', id => this._refreshToolbar());

    this.rtc.on('voice', ({ userId, stream }) => { this.audio.attachVoice(userId, stream); this.audio.setVoiceVolume(userId, this.settings.userVolumes?.[userId] ?? 1); });
    this.rtc.on('voice.ended', ({ userId }) => this.audio.removeVoice(userId));
    // plano B da voz: relé pelo servidor quando a conexão P2P não fecha
    this.voiceRelay = new VoiceRelay(this);

    // V8 (1.4): atalhos de câmera pelo registro único (engine/keys.js) — a tecla 1 só troca de câmera; as habilidades são Q E Z X C V
    for (const [id, mode] of [['camera.orbit', 'orbit'], ['camera.iso', 'iso'], ['camera.follow', 'follow'], ['camera.free', 'free']]) {
      this.keys.on(id, () => { this.setCameraMode(mode); return true; });
    }
    this.keys.on('animal.attack', () => this.animalAttack()); // V8 (1.4a): R — gancho para a Fase 2 (app.events 'animal.attack')
    // teclas FIXAS da mesa (FIXED em keys.js): F1 esconde a interface, F2 a barra lateral, Esc solta a câmera presa
    window.addEventListener('keydown', e => {
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'F1') { e.preventDefault(); this.toggleUI(); }
      if (e.key === 'F2') { e.preventDefault(); this.toggleSidebar(); }
      if (e.key === 'Escape' && this.cameras.locked) { this.director.release(); this.cameras.setMode('orbit'); }
    });

    // V8 (1.6a): perdeu o foco / aba oculta / ponteiro cancelado → nada de câmera girando ou arrasto preso até o Alt+Tab
    window.addEventListener('blur', () => this.resetInputState('blur'));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetInputState('hidden'); });
    // (pointercancel/lostpointercapture também ocorrem em soltar normal de botão: aqui não desligam a câmera pelo mouse)
    window.addEventListener('pointercancel', () => this.resetInputState('pointercancel', { keepLook: true }), true);
    this.engine.canvas.addEventListener('lostpointercapture', () => this.resetInputState('lostpointercapture', { keepLook: true }));

    // arrastar e soltar na cena
    const c = this.engine.canvas;
    c.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    c.addEventListener('drop', e => this._onDrop(e));
    // V6 (9): 'pagehide' (saiu de fato) — no 'beforeunload' a pessoa ainda pode cancelar o "Sair do site?" da proteção da aba
    window.addEventListener('pagehide', () => this.rtc.closeAll());
  }

  _setConn(ok) {
    if (!this.connEl) return;
    this.connEl.textContent = ok ? '🟢 Conectado' : '🔴 Sem conexão';
    this.connEl.classList.toggle('bad', !ok);
  }

  setCameraMode(mode) {
    if (mode === 'follow') {
      // V8 (1.3c): jogador só prende a câmera num token que ele controla (nunca NPC/token alheio → não vaza a visão)
      const sel = this.interaction.selectedEntities().find(e => e.kind === 'token' && (this.store.isGM || this.interaction.canControl(e)));
      const tok = sel || this.store.myTokens().find(e => this.interaction.canControl(e)) || this.store.myTokens()[0];
      const v = tok && this.scenes.view(tok.id);
      if (!v) return this.toast('Selecione um token seu para a câmera em 3ª pessoa.', 'error');
      this.cameras.setMode('follow', { view: v });
      this.toast(`3ª pessoa: WASD move o token, botão direito gira, roda aproxima. Tecla ${this.keys?.label('camera.orbit') || '1'} volta.`, 'info', 5000);
    } else this.cameras.setMode(mode);
    this._refreshCamButtons();
  }

  /** V8 (1.4): " (tecla)" da ferramenta, vinda do registro único (engine/keys.js). */
  _toolKeyLabel(t) {
    const k = t.key || (this.keys?.actions.has('tool.' + t.id) ? this.keys.label('tool.' + t.id) : '');
    return k && k !== '—' ? ` (${k})` : '';
  }

  toggleUI() { document.body.classList.toggle('ui-hidden'); }

  /**
   * V8 (1.4a): ataque de animal (tecla R, dedicada). Emite `app.events 'animal.attack'`; mods/animalAttack.js (V8 2.1g) implementa
   * coice/garra/mordida/tromba (montarias) e a mordida/patada dos monstros 2D. Vale para o token controlado que é animal OU montado numa montaria. Devolve true se havia animal.
   */
  animalAttack(tokenId = null, { mountId = null } = {}) {
    const st = this.store;
    const t = (tokenId && st.entity(tokenId)) || (this.cameras.mode === 'follow' && this.cameras.followTarget?.e && this.interaction.canControl(this.cameras.followTarget.e) ? this.cameras.followTarget.e : null)
      || this.interaction.selectedEntities().find(e => e.kind === 'token' && this.interaction.canControl(e)) || st.myTokens()[0];
    if (!t || !this.interaction.canControl(t)) return false;
    const mount = mountId || t.vehicleId || null;
    const me = mount ? st.entity(mount) : t;
    const isAnimal = !!(t.animal || t.monster?.id || t.creature?.type === 'beast' || /^mount:/.test(me?.primitive || '') || me?.vehicle?.animal || (mount && /^mount:/.test(st.entity(mount)?.primitive || '')));
    if (!isAnimal) return false;
    this.events.emit('animal.attack', { tokenId: t.id, mountId: mount, animalId: me?.id || t.id });
    return true;
  }

  /**
   * V8 (1.6a): reset ÚNICO de entrada — arrasto da câmera/OrbitControls, mira do mouse, arrasto de token, gatilho/mira do
   * modo ação. Chamado em blur, visibilitychange (oculta), pointercancel, lostpointercapture e ao entrar/sair de veículo.
   * keepLook: não desliga a câmera pelo mouse nem esquece as teclas (transição de veículo).
   */
  resetInputState(reason = '', { keepLook = false } = {}) {
    try { this.cameras?.resetInput?.({ keepLook }); } catch (e) { logLimited('warn', '[reset de entrada] câmera', e); }
    try { this.interaction?.resetPointer?.(); } catch (e) { logLimited('warn', '[reset de entrada] ponteiro', e); }
    try { this.arms?.action?.resetInput?.(); } catch (e) { logLimited('warn', '[reset de entrada] modo ação', e); }
    this._lastInputReset = { reason, t: performance.now() };
  }

  // ======================================================================= shell da interface
  _buildShell() {
    const app = document.getElementById('app');
    clear(app);
    this.viewport = h('div.viewport');
    this.topbar = h('div.topbar');
    this.toolbar = h('div.toolbar');
    this.sidebar = h('div.sidebar');
    this.hotbar = h('div.hotbar');
    this.hudBox = h('div.hud-box');
    this.boxSel = h('div.box-select');
    this.fpsEl = h('div.fps');
    app.append(this.viewport, this.topbar, this.toolbar, this.sidebar, this.hotbar, this.hudBox, this.boxSel, this.fpsEl);
  }

  _buildTopbar() {
    const st = this.store;
    const camBtns = h('div.cam-modes', CAMERA_MODES.map(m => h('button.cam-btn', { title: `${m.label} (${m.key})`, dataset: { mode: m.id }, onclick: () => this.setCameraMode(m.id) }, { orbit: '🧭', iso: '📐', follow: '🎥', free: '🕊️' }[m.id])));
    this.camBtns = camBtns;
    this.connEl = h('span.conn', '🟢 Conectado');
    const sceneName = h('span.scene-title');
    const fowSel = st.isGM ? h('select.fow-mode', { title: 'Pré-visualizar névoa de guerra', onchange: e => { this.vision.mode = e.target.value; this.vision.dirty = true; this.vision._loadExplored(); } },
      h('option', { value: 'off' }, '👁 Mestre (tudo)'), h('option', { value: 'party' }, '🌫️ Visão do grupo'), h('option', { value: 'selected' }, '🎯 Visão do selecionado')) : null;
    if (fowSel) { fowSel.value = 'off'; this.vision.mode = 'off'; }
    // V8 (3.2): editor unificado de névoa de guerra (import dinâmico: o painel só carrega ao abrir)
    this.openFowPanel = () => import('./ui/panels/fowPanel.js').then(m => m.openFowPanel(this)).catch(err => this.toast(err?.message || String(err), 'error'));
    const fowBtn = st.isGM ? h('button.top-btn.fow-edit-btn', { title: 'Editor de névoa de guerra: estilo, cor, densidade, alcance…', onclick: () => this.openFowPanel() }, '🌫️⚙') : null;
    const clock = h('button.clock.top-btn', { title: 'Iluminação global: hora do dia, céu, filtros e cores', onclick: e => openLightingPopover(this, e.currentTarget) });
    const skySel = st.isGM ? h('select.fow-mode', { title: 'Céu e clima da cena', onchange: e => st.updateScene(st.viewSceneId, skyPresetChanges(e.target.value, st.scene)).catch(err => this.toast(err.message, 'error')) },
      SKY_PRESETS.map(p => h('option', { value: p.id }, p.label))) : null;
    const skyBtn = st.isGM ? h('button.top-btn.sky-btn-top', { title: 'Céu em 1 clique: hora, nuvens, cor do céu e clima', onclick: e => openSkyPopover(this, e.currentTarget) }, '🌤️') : null;
    const syncSky = () => { if (skySel) skySel.value = st.scene?.environment?.skyPreset || 'auto'; };
    st.on('scene.updated', syncSky); st.on('view.scene', syncSky); st.on('load', syncSky); syncSky();
    this.topbar.append(...[
      h('div.brand', '🎲 ', h('b', st.state.name)),
      sceneName,
      camBtns,
      fowSel,
      fowBtn,
      skySel,
      skyBtn,
      clock,
      h('div.grow'),
      this.connEl,
      st.isGM ? (this.saveEl = h('button.top-btn.save-ind', { title: 'A mesa é salva automaticamente a cada alteração. Clique para salvar agora.', onclick: () => this.socket.request('room.save').then(() => this.toast('💾 Mesa salva.', 'ok')).catch(e => this.toast(e.message, 'error')) }, '💾')) : null,
      (this.micBtn = h('button.top-btn', { title: 'Ligar/desligar o microfone (voz com os outros jogadores)', onclick: () => this.toggleMic().catch(err => this.toast(err.message, 'error')) }, '🎙️')),
      h('button.top-btn', { title: 'Convidar amigos', onclick: () => this.showInvite() }, '✉️ Convidar'),
      h('button.top-btn', { title: 'Esconder interface (F1)', onclick: () => this.toggleUI() }, '🙈'),
      h('button.top-btn', { title: 'Sair da mesa', onclick: () => { try { sessionStorage.removeItem('vtt:resume:' + st.state.id); } catch { } this.leaving = true; location.href = '/'; } }, '🚪'),
    ].filter(Boolean));
    // faixa: o mestre está editando uma cena diferente da dos jogadores
    this.previewBanner = h('div.preview-banner');
    document.body.appendChild(this.previewBanner);
    const refresh = () => {
      const preview = st.isGM && st.viewSceneId !== st.state.activeSceneId;
      sceneName.textContent = '🗺️ ' + (st.scene?.name || '') + (preview ? ' (pré-visualização)' : '');
      clear(this.previewBanner);
      this.previewBanner.classList.toggle('show', preview);
      if (preview) {
        this.previewBanner.append(
          h('span', `✏️ Editando “${st.scene?.name}” — os jogadores estão em “${st.activeScene?.name}”. Tudo o que você colocar aqui fica salvo nesta cena.`),
          h('button.mini.primary', { onclick: () => this.socket.request('scene.activate', { id: st.viewSceneId }) }, '▶ Ativar para todos'),
          h('button.mini', { onclick: () => st.viewScene(st.state.activeSceneId) }, '↩ Voltar à cena ativa'),
        );
      }
    };
    st.on('view.scene', refresh); st.on('scenes', refresh); st.on('load', refresh); refresh();
    st.on('saved', at => { if (this.saveEl) { this.saveEl.textContent = '💾 ' + new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); this.saveEl.classList.add('flash'); setTimeout(() => this.saveEl.classList.remove('flash'), 600); } });
    setInterval(() => {
      const hr = this.environment.hour;
      const hh = Math.floor(hr), mm = Math.floor((hr - hh) * 60);
      clock.textContent = `${hr >= 6 && hr < 18 ? '☀️' : '🌙'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }, 1000);
    // proteção: reflexos em tela (SSR, qualidade ultra) redesenham a cena 3 vezes por quadro; numa cena grande o
    // FPS despenca. Abaixo de 20 FPS por 4 s, desliga só o SSR nesta sessão e avisa (dá para religar nos Ajustes).
    // (carregar a cena ou criar muitas entidades derruba o FPS por alguns segundos: não conta)
    let lowFps = 0, busyUntil = 0;
    const busy = () => { busyUntil = performance.now() + 8000; };
    for (const ev of ['load', 'view.scene', 'entity.created']) this.store.on(ev, busy);
    this.engine.on('fps', f => {
      this.fpsEl.textContent = Math.round(f) + ' FPS';
      if (!this.engine.settings.ssr || document.hidden || performance.now() < busyUntil) { lowFps = 0; return; }
      lowFps = f < 20 ? lowFps + 1 : 0;
      if (lowFps < 4) return;
      lowFps = 0;
      if (this.engine.pending) this.engine.pending.ssr = false; // V9 (F3P-4): a qualidade em preparação também entra sem SSR
      this.engine.applyGraphics({ ssr: false });
      this.toast('🪞 Reflexos em tela (SSR) desligados: esta cena está pesada para o computador. Dá para religar em ⚙️ Ajustes → Gráficos.', 'info', 8000);
    });
    this._refreshCamButtons();
    this.cameras.on('mode', () => this._refreshCamButtons());
  }

  _refreshCamButtons() {
    for (const b of this.camBtns?.children || []) b.classList.toggle('active', b.dataset.mode === this.cameras.mode);
  }

  _buildToolbar() {
    this._toolOptions = h('div.tool-options');
    this._refreshToolbar();
    this.store.on('user.updated', () => this._refreshToolbar());
    this.interaction.on('tools', () => this._refreshToolbar());
    this.interaction.on('gizmo.enabled', () => this._renderToolOptions());
  }

  _refreshToolbar() {
    const st = this.store;
    const it = this.interaction;
    clear(this.toolbar);
    // jogador: só as ferramentas que o mestre liberou; sem nenhuma além de "selecionar" (e do ping, que também
    // tem P / Alt+clique / menu), a barra some — a interface enxuta padrão continua sem barra
    const list = st.isSpectator ? [] : [...TOOLS, ...it.customTools.values()].filter(t => this.toolAllowed(t.id));
    this.toolbar.style.display = list.some(t => t.id !== 'select' && t.id !== 'ping') ? '' : 'none';
    for (const t of list) {
      this.toolbar.append(h('button.tool' + (it.tool === t.id ? '.active' : ''), { title: `${t.label}${this._toolKeyLabel(t)}`, onclick: () => it.setTool(t.id) }, t.icon));
    }
    this.toolbar.append(this._toolOptions);
    this._renderToolOptions();
  }

  _renderToolOptions() {
    const it = this.interaction;
    const o = it.options;
    const box = this._toolOptions;
    clear(box);
    const sel = (key, opts, label) => h('label', label ? h('span', label) : null, h('select', { onchange: e => { o[key] = isNaN(e.target.value) ? e.target.value : Number(e.target.value); } }, opts.map(([v, l]) => h('option', { value: v, selected: String(o[key]) === String(v) }, l))));
    const chk = (key, label) => h('label.check-row', h('input', { type: 'checkbox', checked: !!o[key], onchange: e => { o[key] = e.target.checked; it._applySnapSettings(); } }), label);
    const custom = it.customTools.get(it.tool);
    if (custom?.renderOptions) { try { custom.renderOptions(box); } catch (e) { console.warn(e); } }
    switch (it.tool) {
      case 'template': box.append(sel('templateShape', [['sphere', '⚪ Esfera'], ['cone', '🔺 Cone'], ['cylinder', '🛢️ Cilindro'], ['line', '➖ Linha'], ['cube', '⬜ Cubo']]), sel('coneAngle', [[53, '53°'], [60, '60°'], [90, '90°']], 'Cone')); break;
      case 'prop': if (getPrimitive(o.primitive)) box.append(h('span.hint', `📦 ${getPrimitive(o.primitive).label} — clique no mapa para colocar`), h('button.mini', { onclick: () => { o.primitive = 'chest'; this._renderToolOptions?.(); } }, 'Formas básicas'));
        else box.append(sel('primitive', [['chest', 'Baú'], ['lever', 'Alavanca'], ['button', 'Botão'], ['barrel', 'Barril'], ['pillar', 'Pilar'], ['table', 'Mesa'], ['box', 'Caixa'], ['cylinder', 'Cilindro'], ['sphere', 'Esfera'], ['plane', 'Plano']])); break;
      case 'light': box.append(sel('lightType', [['point', 'Pontual'], ['spot', 'Holofote'], ['directional', 'Direcional']])); break;
      case 'wall': box.append(sel('wallHeight', [[1, '1 m'], [2, '2 m'], [3, '3 m'], [4, '4 m'], [6, '6 m']], 'Altura'), sel('wallMaterial', WALL_MATERIALS.map(m => [m.id || 'none', m.label]), 'Material'), h('span.hint', 'Clique para encadear · Esc/duplo-clique encerra')); break;
      case 'door': case 'window': box.append(h('span.hint', 'Clique em 2 pontos sobre uma parede: encaixa nela e abre o vão automaticamente')); break;
      case 'zone': box.append(sel('zoneTrap', [['none', '📍 Zona de evento (sem armadilha)'], ...TRAP_PRESETS.map(p => [p.id, p.label])], 'Tipo'), h('span.hint', 'Arraste no chão para marcar a área. Invisível para os jogadores: dispara quando um token ENTRA.')); break;
      case 'emitter': box.append(sel('emitterEffect', [['fire', 'Fogo'], ['smoke', 'Fumaça'], ['sparks', 'Faíscas'], ['magic', 'Magia'], ['fireflies', 'Vaga-lumes'], ['rain', 'Chuva'], ['snow', 'Neve'], ['embers', 'Brasas'], ['dust', 'Poeira'], ['groundfog', 'Neblina']])); break;
      case 'select':
        if (this.store.isGM) box.append(
          h('button.mini.gizmo-toggle' + (it.options.gizmo ? '.active' : ''), { title: 'Mostrar as setas de mover/girar/escalar ao selecionar (desligado: só arrastar)', onclick: () => { it.setGizmoEnabled(!it.options.gizmo); this._renderToolOptions(); } }, it.options.gizmo ? '🧭 Gizmo ligado' : '🧭 Gizmo'),
          h('div.gizmo-modes', [['translate', '↔', 'Mover', 'gizmo.move'], ['rotate', '⟳', 'Girar', 'gizmo.rotate'], ['scale', '⤢', 'Escalar', 'gizmo.scale']].map(([m, i, l, kid]) => h('button.mini', { title: `${l} (${this.keys?.label(kid) || '—'})`, onclick: () => { it.setGizmoEnabled(true); it.setGizmoMode(m); this._renderToolOptions(); } }, i))),
          chk('snap', 'Grade'), chk('surfaceSnap', 'Superfície'), chk('uniformScale', 'Proporcional'),
        );
        else box.append(chk('snap', 'Grade'));
        break;
      default: break;
    }
    box.style.display = box.childNodes.length ? '' : 'none';
  }

  /** Jogador com a interface enxuta (padrão): só Chat, Fichas, Diário, Inventário e Ajustes; sem ferramentas. */
  get playerRestricted() { return !this.store.isGM && this.store.state.settings?.playersFullUI !== true; }

  /** O jogador pode usar esta ferramenta/aba (shared/playerTools.js)? Mestre: sempre; espectador: nunca. */
  playerCan(id) {
    const st = this.store;
    if (st.isGM) return true;
    if (st.isSpectator) return false;
    return playerCan(st.state.settings, id, st.user.id);
  }

  /** Ferramenta da barra (núcleo ou de módulo) liberada para mim? As marcadas `gm` são só do mestre. */
  toolAllowed(id) {
    if (id === 'select' || this.store.isGM) return true;
    if (this.store.isSpectator) return false;
    const def = TOOLS.find(t => t.id === id) || this.interaction.customTools.get(id);
    if (!def || def.gm) return false;
    return this.playerCan(toolPermId(id));
  }

  _playerPermSig() {
    if (this.store.isGM) return '';
    const ids = [...PLAYER_TOOLS.map(t => t.id), ...this.extraPanels.filter(p => !p.gm && !p.player).map(panelPermId), ...[...this.interaction.customTools.values()].filter(t => !t.gm).map(t => toolPermId(t.id))];
    return ids.filter(id => this.playerCan(id)).join(',');
  }

  /** Mostra só as abas liberadas (as abas dos jogadores existem desde o início, escondidas). */
  _applyTabPerms() {
    const t = this.sideTabs;
    if (!t || !this._tabPerms) return;
    let activeHidden = false;
    t.buttons.forEach((b, i) => {
      const perm = this._tabPerms[i];
      const show = !perm || this.playerCan(perm);
      b.style.display = show ? '' : 'none';
      if (!show && b.classList.contains('active')) activeHidden = true;
    });
    if (activeHidden) t.select(0);
  }

  _buildSidebar() {
    const st = this.store;
    const gm = st.isGM;
    // abas que o mestre pode liberar (perm) existem para todos os jogadores e só aparecem quando liberadas
    const defs = [
      { icon: '💬', label: 'Chat', render: el => { this.chat = new ChatPanel(this, el); } },
      { icon: '📄', label: 'Fichas', render: el => renderActorsPanel(this, el) },
      gm ? { icon: '♟️', label: 'Tokens', render: el => renderTokensPanel(this, el) } : null,
      { icon: '🗂️', label: 'Biblioteca', perm: 'library', render: el => renderLibraryPanel(this, el) },
      gm ? { icon: '🗺️', label: 'Cenas', render: el => renderScenePanel(this, el) } : null,
      { icon: '⚔️', label: 'Combate', perm: 'combat', render: el => this.combat.renderPanel(el) },
      { icon: '🎵', label: 'Áudio', perm: 'audio', render: el => this.audioPanel.render(el) },
      { icon: '⚡', label: 'Macros', perm: 'macros', render: el => renderMacrosPanel(this, el) },
      { icon: '👥', label: 'Jogadores', perm: 'players', render: el => renderPlayersPanel(this, el) },
      gm ? { icon: '🎬', label: 'Diretor', render: el => renderDirectorPanel(this, el) } : null,
      gm ? { icon: '📚', label: 'Sistemas', render: el => renderSystemsPanel(this, el) } : null,
      ...this.extraPanels.filter(p => gm || !p.gm).map(p => ({ icon: p.icon, label: p.label, render: p.render, perm: p.player ? null : panelPermId(p) })),
      { icon: '⚙️', label: 'Ajustes', render: el => renderSettingsPanel(this, el) },
    ].filter(Boolean);
    this._tabPerms = defs.map(d => (gm ? null : d.perm || null));
    this.sideTabs = tabs(defs.map(d => ({ ...d, short: false, title: d.label })), 0, i => {
      if (i === 0) this.sideTabs?.buttons[0].classList.remove('unread');
    });
    this._applyTabPerms();
    const collapse = h('button.side-collapse', { title: 'Esconder/mostrar o painel da direita (F2)', onclick: () => this.toggleSidebar() }, '⇥');
    if (this.settings.sideHidden) document.body.classList.add('side-collapsed');
    this.sidebar.append(collapse, this.sideTabs);
  }

  /** Liga/desliga o microfone (barra superior, aba Jogadores e Ajustes usam o mesmo). */
  async toggleMic() {
    const rtc = this.rtc;
    if (!rtc) return;
    if (!window.isSecureContext) throw new Error('Microfone exige HTTPS ou localhost (use o link do "npm run share").');
    if (rtc.micEnabled) await rtc.stopMic();
    else { await rtc.setMic(true, this.settings.micDevice); this.attachLocalMic(); }
    this._refreshMicBtn();
  }

  _refreshMicBtn() {
    if (!this.micBtn) return;
    const on = !!this.rtc?.micEnabled;
    this.micBtn.textContent = on ? '🎙️' : '🔇';
    this.micBtn.classList.toggle('active', on);
  }

  /** Esconde o painel da direita (fica só uma alça para reabrir); lembrado no navegador. */
  toggleSidebar(force) {
    // V8 (1.2a): cliques/F2 durante a animação são ignorados (trava de transição); o motor redimensiona UMA vez
    // (o ResizeObserver do renderer já observa o .viewport — o setTimeout(resize) antigo era um 2º resize pesado por clique)
    const body = document.body;
    if (this._sideBusy) return;
    const on = force ?? !body.classList.contains('side-collapsed');
    if (on === body.classList.contains('side-collapsed')) { this._persistSidebar(on); return; }
    this._sideBusy = true;
    const sb = this.sidebar;
    const done = () => { clearTimeout(this._sideT); sb?.removeEventListener('transitionend', onEnd); this._sideBusy = false; };
    const onEnd = ev => { if (ev.target === sb && ev.propertyName === 'transform') done(); };
    sb?.addEventListener('transitionend', onEnd);
    this._sideT = setTimeout(done, 450); // segurança: se o transitionend nunca vier, destrava
    body.classList.toggle('side-collapsed', on);
    this._persistSidebar(on);
  }

  _persistSidebar(on) {
    this.settings.sideHidden = on;
    clearTimeout(this._sideSaveT);
    this._sideSaveT = setTimeout(() => this.saveSettings(), 250); // 20 cliques rápidos = 1 gravação
  }

  /** V8 (1.2a): estado seguro da barra lateral (troca de cena, recarga): classe = configuração salva, sem trava presa. */
  _resetSidebarState() {
    clearTimeout(this._sideT);
    this._sideBusy = false;
    document.body.classList.toggle('side-collapsed', !!this.settings.sideHidden);
  }

  unreadChat() {
    if (this.sideTabs && !this.sideTabs.buttons[0].classList.contains('active')) this.sideTabs.buttons[0].classList.add('unread');
  }

  _buildHotbar() {
    const draw = () => {
      clear(this.hotbar);
      const ids = this.settings.hotbar || [];
      const macros = ids.map(id => this.store.state.macros[id]).filter(Boolean);
      for (const m of macros) this.hotbar.append(h('button.hot', { title: m.name, onclick: () => this.scripts.runMacro(m).catch(() => { }) }, h('span', m.icon || '⚡'), h('small', m.name)));
      this.hotbar.style.display = macros.length ? '' : 'none';
    };
    this._drawHotbar = draw;
    this.store.on('macros', draw);
    this.store.on('load', draw);
  }

  toggleHotbar(m) {
    const list = this.settings.hotbar ||= [];
    const i = list.indexOf(m.id);
    if (i >= 0) list.splice(i, 1); else list.push(m.id);
    this.saveSettings();
    this._drawHotbar();
    this.store.emit('macros');
  }

  // ---------------------------------------------------------------- HUD de combate (overlay)
  _buildHud() {
    this.hudToggle = h('button.hud-toggle', { title: 'Mostrar/ocultar HUD', onclick: () => { this.settings.hudHidden = !this.settings.hudHidden; this.saveSettings(); this._updateHud(); } }, '🧾');
    document.body.appendChild(this.hudToggle);
    this.store.on('actor.updated', a => { if (this._hudActorId === a.id) this._hud?.update(a, this.store.system(a.systemId)); });
    this.store.on('load', () => this._updateHud());
    this.store.on('actors', () => this._updateHud());
  }

  _hudActor() {
    const st = this.store;
    const sel = this.interaction.selectedEntities().find(e => e.kind === 'token' && e.actorId);
    const a = sel && st.actor(sel.actorId);
    if (a && !a.stub) return { actor: a, tokenId: sel.id };
    const mine = st.myActor();
    return mine ? { actor: mine, tokenId: null } : null;
  }

  /** force = refaz mesmo com o mesmo ator (V5: trocar HUD compacta/completa). */
  _updateHud(force = false) {
    const pick = this.isStream || this.settings.hudHidden ? null : this._hudActor();
    this.hudToggle.classList.toggle('off', !!this.settings.hudHidden);
    if (!pick) { this._hud?.destroy(); this._hud = null; this._hudActorId = null; clear(this.hudBox); this.hudBox.style.display = 'none'; return; }
    if (!force && pick.actor.id === this._hudActorId && this._hud) return;
    this._hud?.destroy();
    clear(this.hudBox);
    this.hudBox.style.display = '';
    this._hudActorId = pick.actor.id;
    // V5 (43): app.hudRenderer (ui/combatHud.js) escolhe a HUD compacta ou a completa do sistema
    const ctx = this._sheetCtx(pick.actor, true);
    ctx.tokenId = pick.tokenId;
    try { this._hud = (this.hudRenderer || renderHud)(this.hudBox, ctx); }
    catch (err) { console.warn('[HUD]', err); clear(this.hudBox); this._hud = renderHud(this.hudBox, ctx); }
  }

  // ======================================================================= fichas
  _sheetCtx(actor, hud = false) {
    const st = this.store;
    const self = this;
    const portrait = this._portraitFor(actor.id);
    return {
      actor,
      system: st.system(actor.systemId),
      // V8 (1.1c): ao vivo (lê o ator atual) — o mestre trava/libera e a ficha aberta do jogador muda na hora; `gm` esconde as condições
      get editable() { return st.ownsActor(this.actor) && !st.isSpectator && (st.isGM || !this.actor.sheetLocked); }, set editable(v) { }, gm: st.isGM,
      onChange: changes => st.updateActor(actor.id, changes).catch(e => self.toast(e.message, 'error')),
      // V8 (2.1a): recusa ANTES dos dados se a linha tem alcance conhecido e o alvo marcado está longe
      roll: async (formula, opts = {}) => {
        if (self.sheetRangeGate(actor.id, { name: opts.flavor, range: opts.range, description: opts.description })) return null;
        return self.rollFormula(formula, { actorId: actor.id, flavor: opts.flavor, vars: opts.vars, target: opts.target });
      },
      useItem: (item, path) => self.useItem(actor.id, item, path),
      pickImage: () => self.pickAsset('image'),
      portraitCanvas: portrait?.canvas || null,
      conditions: st.system(actor.systemId)?.conditions || [],
      hud,
    };
  }

  openSheet(actorId) {
    const st = this.store;
    const a = st.actor(actorId);
    if (!a) return;
    if (a.stub) return this.toast('Você não tem permissão para ver esta ficha.', 'error');
    const id = 'sheet-' + actorId;
    if (isWindowOpen(id)) return openWindow(id, {});
    const box = h('div.sheet-host');
    const toolbar = h('div.sheet-toolbar',
      st.ownsActor(a) && !st.isSpectator ? h('button.mini', { onclick: () => { const tokens = Object.values(st.scene?.entities || {}).filter(e => e.actorId === actorId); if (tokens[0]) { this.cameras.focusOn(tokens[0].position); this.interaction.select([tokens[0].id]); } else this.spawnActorToken(actorId, this.cameras.target.toArray()); } }, '♟️ Token') : null,
      st.isGM ? h('button.mini', { onclick: () => this.conditionsDialog(actorId) }, '✚ Condições') : null, // V8 (1.1c): condições só do mestre
      st.isGM ? h('button.mini', { onclick: () => import('./ui/panels/actorsPanel.js').then(m => m.permissionsDialog(this, st.actor(actorId))) }, '🔑 Permissões') : null,
      ...this.sheetToolbar.map(fn => { try { return fn(a, { gm: st.isGM, owner: st.ownsActor(a) }) || null; } catch (err) { console.warn('[ficha]', err); return null; } }).filter(Boolean),
    );
    const sheet = renderSheet(box, this._sheetCtx(a));
    const off = st.on('actor.updated', x => { if (x.id === actorId) sheet.update(x, st.system(x.systemId)); });
    const off2 = st.on('actor.deleted', x => { if (x === actorId) closeWindow(id); });
    const off3 = st.on('systems', () => { const x = st.actor(actorId); if (x) sheet.update(x, st.system(x.systemId)); });
    openWindow(id, { title: a.name, content: h('div', toolbar, box), width: Math.min(920, innerWidth - 40), height: Math.min(760, innerHeight - 100), className: 'sheet-win', center: true /* V9 (1.5a): ⌖ Centralizar na barra de título */, onClose: () => { off(); off2(); off3(); sheet.destroy(); } });
  }

  /** Retrato 3D ao vivo da cabeça do modelo do token (se o token for um modelo 3D). */
  _portraitFor(actorId) {
    const tok = Object.values(this.store.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actorId && e.media?.type === 'model');
    if (!tok) return null;
    this._portraits ||= new Map();
    if (!this._portraits.has(tok.id)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      canvas.className = 'portrait-3d';
      this._portraits.set(tok.id, { canvas, tokenId: tok.id, rt: new THREE.WebGLRenderTarget(256, 256), cam: new THREE.PerspectiveCamera(28, 1, 0.02, 60), buf: new Uint8Array(256 * 256 * 4) });
    }
    return this._portraits.get(tok.id);
  }

  _updatePortraits() {
    if (!this._portraits) return;
    const r = this.engine.renderer;
    for (const p of this._portraits.values()) {
      if (!document.body.contains(p.canvas)) continue;
      const v = this.scenes.view(p.tokenId);
      if (!v?.model) continue;
      let head = null;
      v.model.traverse(o => { if (!head && o.isBone && /head|cabe/i.test(o.name)) head = o; });
      const hp = new THREE.Vector3();
      if (head) head.getWorldPosition(hp);
      else { const b = new THREE.Box3().setFromObject(v.model); hp.set((b.min.x + b.max.x) / 2, b.max.y - (b.max.y - b.min.y) * 0.1, (b.min.z + b.max.z) / 2); }
      const f = -(v.e.facing || 0) + Math.PI / 2;
      const dir = new THREE.Vector3(Math.sin(f), 0.12, Math.cos(f)).normalize();
      p.cam.position.copy(hp).addScaledVector(dir, 0.85);
      p.cam.lookAt(hp);
      const prevTarget = r.getRenderTarget();
      r.setRenderTarget(p.rt);
      r.clear();
      r.render(this.engine.scene, p.cam);
      r.readRenderTargetPixels(p.rt, 0, 0, 256, 256, p.buf);
      r.setRenderTarget(prevTarget);
      const ctx = p.canvas.getContext('2d');
      const img = ctx.createImageData(256, 256);
      for (let y = 0; y < 256; y++) img.data.set(p.buf.subarray((255 - y) * 1024, (256 - y) * 1024), y * 1024);
      ctx.putImageData(img, 0, 0);
    }
  }

  // ======================================================================= chat e rolagens
  speaker() { return this.chat ? this.chat.speaker() : { actorId: this.store.myActor()?.id || null, tokenId: null }; }

  speakerFor(actorId, tokenId) {
    const st = this.store;
    const a = st.actor(actorId);
    const t = tokenId ? st.entity(tokenId) : null;
    if (!a && !t) return { name: st.user.name };
    return { name: t?.name || a?.name || st.user.name, actorId: a?.id || null, tokenId: t?.id || (a ? Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === a.id)?.id : null) || null, img: a?.img || null };
  }

  postChat(message) {
    return this.socket.request('chat', { message });
  }

  /** Reproduz animações de dados (uma ou várias em sequência). */
  async playDiceAnim(anim, theme) {
    if (!anim || !this.dice) return;
    const list = Array.isArray(anim) ? anim : [anim];
    for (const a of list) if (a) await this.dice.play(a, { theme: theme || 'classic' }).catch(() => { });
  }

  previewDice(theme) {
    const sim = this.dice.simulate([{ sides: 20 }, { sides: 6 }]);
    if (sim.anim) this.dice.play(sim.anim, { theme });
  }

  /**
   * Rola uma fórmula: dados físicos 3D (resultado lido da face superior), envia ao chat com a
   * animação para todos e resolve quando os dados param.
   */
  async rollFormula(formula, { actorId = null, tokenId = null, flavor = '', rollMode = 'public', vars = {}, silent = false, target = null } = {}) {
    const st = this.store;
    const actor = st.actor(actorId);
    const data = actor && !actor.stub ? this.scenes.getActorData(actor) : {};
    const anims = [];
    const use3D = this.settings.dice3d !== false && !silent;
    const roller = async requests => {
      const flat = [];
      for (const r of requests) for (let i = 0; i < r.count; i++) flat.push({ sides: r.sides });
      let values;
      if (use3D && flat.length) {
        const sim = this.dice.simulate(flat);
        values = sim.values;
        if (sim.anim) anims.push(sim.anim);
      } else values = flat.map(f => randomDie(f.sides));
      const out = [];
      let k = 0;
      for (const r of requests) { out.push(values.slice(k, k + r.count)); k += r.count; }
      return out;
    };
    const result = await evalRoll(String(formula), data, { roller, vars });
    result.id = uid('roll');
    if (flavor) result.flavor = flavor;
    if (target && typeof target.value === 'number') result.outcome = rollOutcome(result.total, target);
    if (result.warnings?.length) console.warn('[rolagem]', result.warnings);
    if (silent) return result;
    const theme = st.user.diceTheme || 'classic';
    const playP = anims.length ? this.playDiceAnim(anims, theme) : null;
    if (playP && this.chat) this.chat.reveal.set(result.id, playP);
    const speaker = this.speakerFor(actorId, tokenId);
    await this.postChat({ type: 'roll', roll: slimRoll(result), flavor, speaker, rollMode, anim: anims.length ? anims : null });
    if (playP) await playP;
    if (playP) this.chat?.reveal.delete(result.id);
    return result;
  }

  onRollRevealed(m) {
    if (m.roll?.isCrit && m.userId === this.store.user.id) this.audio.playOneShot('magic', { volume: 0.4 });
  }

  // ======================================================================= dano, recursos e condições
  _resolveTarget(ref) {
    const st = this.store;
    const e = st.entity(ref);
    if (e) return { token: e, actor: st.actor(e.actorId) };
    const a = st.actor(ref);
    if (a) return { token: Object.values(st.scene?.entities || {}).find(x => x.kind === 'token' && x.actorId === a.id) || null, actor: a };
    return { token: null, actor: null };
  }

  /** amount > 0 = dano; < 0 = cura. */
  async applyDamage(ref, amount, resource = null, src = null) { // V9 (F3P-6b): src = origem do golpe, para o servidor conferir a linha de visão
    const st = this.store;
    const { token, actor } = this._resolveTarget(ref);
    if (!actor && !token) throw new Error('Alvo não encontrado');
    let result = null;
    if (actor) {
      const sys = st.system(actor.systemId);
      const res = resource || sys?.damageResource || 'pv';
      const eff = actor.stub ? null : this.scenes.getActorData(actor);
      const cur = eff ? getResource(actor, sys, res, eff) : null;
      const max = cur?.max;
      result = await this.socket.request('actor.applyDelta', { id: actor.id, path: `data.${res}.value`, delta: -amount, max: amount < 0 && max ? max : undefined, min: sys?.allowNegativeHp ? undefined : (amount > 0 ? -9999 : undefined), ...(src ? { src } : {}) });
    } else if (token && st.isGM) {
      const hp = token.stats?.hp || { value: 10, max: 10 };
      const v = Math.min(hp.max, hp.value - amount);
      await st.updateEntity(token.id, { 'stats.hp': { value: v, max: hp.max } });
      result = { value: v };
    } else throw new Error('Este token não tem ficha');
    if (token) {
      const p = this.scenes.view(token.id)?.displayPos?.toArray() || token.position;
      this.playFx({ type: 'float', position: [p[0], p[1] + (token.size?.[1] ?? 1.6) + 0.4, p[2]], text: amount > 0 ? `-${amount}` : `+${-amount}`, color: amount > 0 ? '#ff4d4d' : '#4dff88' });
      if (amount > 0) this.playFx({ type: 'vfx', vfx: 'blood', position: [p[0], p[1] + 1, p[2]], scale: 0.6 });
      else this.playFx({ type: 'vfx', vfx: 'heal', position: [p[0], p[1] + 0.2, p[2]], scale: 0.7 });
    }
    return result;
  }

  async applyRollToTargets(amount, heal = false, line = null) {
    const ids = this.interaction.myTargets();
    let list = ids.length ? ids : (this.store.isGM ? this.interaction.selectedEntities().filter(e => e.kind === 'token').map(e => e.id) : []);
    if (!list.length) return this.toast('Marque alvos (tecla T sobre o token) ou selecione tokens.', 'error');
    // V8 (2.1a): defesa extra — a linha de origem (item/habilidade) com alcance conhecido não atinge quem está longe
    if (line) list = list.filter(id => !this.sheetRangeGate(line.actorId, line, id));
    if (!list.length) return;
    for (const id of list) {
      try { await this.applyDamage(id, heal ? -amount : amount); }
      catch (e) { this.toast(e.message, 'error'); }
    }
    const names = list.map(id => this.store.entity(id)?.name).join(', ');
    await this.postChat({ type: 'system', text: heal ? `💚 ${names} recuperou ${amount}.` : `⚔️ ${names} sofreu ${amount} de dano.` });
  }

  async spendResource(actorId, resource, amount) {
    const st = this.store;
    const a = st.actor(actorId);
    if (!a || a.stub) throw new Error('Ficha não encontrada');
    const sys = st.system(a.systemId);
    const eff = this.scenes.getActorData(a);
    const cur = getResource(a, sys, resource, eff);
    if (!cur) throw new Error(`Recurso "${resource}" não existe nesta ficha`);
    if (cur.value < amount) return { ok: false, value: cur.value };
    const r = await this.socket.request('actor.applyDelta', { id: a.id, path: `data.${resource}.value`, delta: -amount });
    return { ok: true, value: r.value };
  }

  async applyCondition(ref, conditionId, rounds = null) {
    const st = this.store;
    const { token, actor } = this._resolveTarget(ref);
    const list = deepClone((actor ? actor.effects : token?.effects) || []);
    const sys = st.system(actor?.systemId);
    const c = sys?.conditions?.find(x => x.id === conditionId);
    const ex = list.find(f => f.conditionId === conditionId);
    const r = rounds == null || rounds === '' ? null : Number(rounds);
    if (ex) ex.rounds = r;
    else list.push({ id: uid('fx'), conditionId, label: c?.label || conditionId, icon: c?.icon || '❗', rounds: r });
    if (actor) await st.updateActor(actor.id, { effects: list });
    else if (token) await st.updateEntity(token.id, { effects: list });
    if (token) {
      const p = token.position;
      this.playFx({ type: 'float', position: [p[0], p[1] + (token.size?.[1] ?? 1.6) + 0.6, p[2]], text: `${c?.icon || '❗'} ${c?.label || conditionId}`, color: '#ffd23f' });
    }
  }

  async removeCondition(ref, conditionId) {
    const st = this.store;
    const { token, actor } = this._resolveTarget(ref);
    const list = ((actor ? actor.effects : token?.effects) || []).filter(f => f.conditionId !== conditionId);
    if (actor) await st.updateActor(actor.id, { effects: list });
    else if (token) await st.updateEntity(token.id, { effects: list });
  }

  async applyConditionToTargets(conditionId, rounds) {
    const ids = this.interaction.myTargets();
    if (!ids.length) return this.toast('Marque alvos com a tecla T.', 'error');
    for (const id of ids) await this.applyCondition(id, conditionId, rounds).catch(e => this.toast(e.message, 'error'));
  }

  conditionsDialog(ref) {
    const st = this.store;
    if (!st.isGM) return this.toast('Só o mestre aplica ou remove condições.', 'info'); // V8 (1.1c)
    const { token, actor } = this._resolveTarget(ref);
    const sys = st.system(actor?.systemId) || st.system(st.state.settings.defaultSystem);
    const id = 'cond-' + ref;
    const draw = () => {
      const { token: t2, actor: a2 } = this._resolveTarget(ref);
      const active = (a2 ? a2.effects : t2?.effects) || [];
      const grid = h('div.cond-grid', (sys?.conditions || []).map(c => {
        const on = active.find(f => f.conditionId === c.id);
        const rounds = h('input.cond-rounds', { type: 'number', min: 0, placeholder: '∞', value: on?.rounds ?? '', title: 'Rodadas (vazio = indefinido)' });
        return h('div.cond-item' + (on ? '.on' : ''), { title: c.description || '' },
          h('button.cond-btn', { style: { '--c': c.color || '#888' }, onclick: async () => { on ? await this.removeCondition(ref, c.id) : await this.applyCondition(ref, c.id, rounds.value); openWindow(id, { content: draw() }); } }, h('span', c.icon), h('small', c.label)),
          rounds);
      }));
      // V5 (112): módulos acrescentam seções (estados com animação do mestre, fome/sede/cansaço…)
      const extras = (this.conditionsExtras || []).map(fn => { try { return fn(ref, { token: t2 || Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && a2 && e.actorId === a2.id) || null, actor: a2 || null }); } catch (err) { console.warn('[condições]', err); return null; } }).filter(Boolean);
      return extras.length ? h('div', grid, ...extras) : grid;
    };
    openWindow(id, { title: `Condições — ${actor?.name || token?.name}`, content: draw(), width: 420 });
  }

  // ======================================================================= cartões de habilidade / rituais
  async useItem(actorId, item) {
    const st = this.store;
    const a = st.actor(actorId);
    if (!a) return;
    const sys = st.system(a.systemId);
    // V8 (2.1a): alvo marcado além do alcance da linha → recusa antes de gastar recurso, postar o cartão ou rolar
    if (this.sheetRangeGate(actorId, item)) return;
    try {
      let costLabel = '';
      if (item.cost && item.costResource) {
        const r = await this.spendResource(actorId, item.costResource, Number(item.cost));
        if (!r.ok) return this.toast(`Recurso insuficiente (${item.costResource}: ${r.value}).`, 'error');
        const resLabel = sys?.resources?.find(x => x.path === item.costResource)?.label || item.costResource.toUpperCase();
        costLabel = `${item.cost} ${resLabel}`;
      } else if (item.cost) costLabel = String(item.cost);
      const color = ELEMENT_COLORS[String(item.element || '').toLowerCase()] || null;
      const sp = this.speakerFor(actorId, null);
      await this.postChat({
        type: 'card', speaker: sp,
        card: { title: item.name, icon: item.icon || null, cost: costLabel, subtitle: item.element ? `Elemento: ${item.element}` : '', description: item.description || '', condition: item.condition, area: item.area, save: item.save, color, actionLabel: item.actionLabel },
      });
      if (item.formula) {
        const r = await this.rollFormula(item.formula, { actorId, flavor: item.name + (item.damage ? ' — dano' : item.heal ? ' — cura' : ''), tokenId: sp.tokenId });
        if (item.heal && this.interaction.myTargets().length) await this.applyRollToTargets(r.total, true, { ...item, actorId });
      }
      if (item.vfx || item.element) {
        const tgt = this.interaction.myTargets()[0];
        const from = sp.tokenId && this.scenes.view(sp.tokenId)?.displayPos;
        const to = tgt && this.scenes.view(tgt)?.displayPos;
        const fxType = item.vfx || (item.damage ? 'projectile' : item.heal ? 'heal' : 'sparkles');
        if (from) this.playFx({ type: 'vfx', vfx: fxType, position: [from.x, from.y + 1.2, from.z], target: to ? [to.x, to.y + 1, to.z] : undefined, color: color || undefined });
      }
      if (item.area) this.startTemplate(item.area);
      else if (item.condition?.id && this.interaction.myTargets().length) await this.applyConditionToTargets(item.condition.id, item.condition.rounds);
      if (item.save && this.interaction.myTargets().length && !item.area) await this.collectiveSave({ saveId: item.save.id, dc: item.save.dc, title: item.name });
    } catch (e) {
      this.toast(e.message, 'error');
    }
  }

  // ======================================================================= áreas de efeito
  startTemplate(area) {
    const it = this.interaction;
    if (!this.toolAllowed('template')) return this.toast('🔒 O mestre não liberou as áreas de efeito para os jogadores (peça ao mestre para marcar a área).', 'info', 5000);
    it.options.templateShape = area.shape || 'sphere';
    if (area.angle) it.options.coneAngle = area.angle;
    it.setTool('template');
    this._refreshToolbar();
    this.toast('Clique e arraste na cena para posicionar a área.', 'info');
  }

  openAoE(templateId) {
    const v = this.scenes.view(templateId);
    if (!v) return;
    const st = this.store;
    const tokens = this.interaction.tokensInTemplate(v);
    const sys = st.system(st.state.settings.defaultSystem);
    const saveSel = h('select', (sys?.saves || []).map(s => h('option', { value: s.id }, s.label)), h('option', { value: '__custom' }, 'Fórmula personalizada…'));
    const custom = h('input', { type: 'text', placeholder: '1d20 + @attr.AGI', style: { display: 'none' } });
    saveSel.addEventListener('change', () => { custom.style.display = saveSel.value === '__custom' ? '' : 'none'; });
    const dc = h('input', { type: 'number', value: 15, style: { width: '70px' } });
    const dmg = h('input', { type: 'text', placeholder: 'Dano (ex.: 8d6) — opcional' });
    const half = h('input', { type: 'checkbox', checked: true });
    const list = h('div.aoe-list', tokens.length ? tokens.map(e => h('div.aoe-row', '• ', e.name || 'Token')) : h('div.empty', 'Nenhum token dentro da área.'));
    for (const e of tokens) this.scenes.view(e.id) && (this.scenes.view(e.id).targetedBy = ['aoe']);
    openWindow('aoe-' + templateId, {
      title: '🔺 Área de efeito', width: 380,
      onClose: () => this.scenes.refreshTargets(),
      content: h('div.form',
        h('div.form-section', `${tokens.length} token(s) na área`), list,
        h('div.form-section', 'Teste de resistência coletivo'),
        h('label.form-row', h('span.form-label', 'Teste'), saveSel), custom,
        h('label.form-row', h('span.form-label', 'CD'), dc),
        h('label.form-row', h('span.form-label', 'Dano'), dmg),
        h('label.check-row', half, 'Metade do dano em sucesso'),
        h('div.form-actions',
          h('button.primary', { disabled: !tokens.length, onclick: () => this.collectiveSave({ saveId: saveSel.value === '__custom' ? null : saveSel.value, formula: saveSel.value === '__custom' ? custom.value : null, dc: Number(dc.value), tokens: tokens.map(e => e.id), damage: dmg.value.trim(), halfOnSave: half.checked, title: 'Área de efeito' }) }, '🎲 Rolar testes'),
          h('button', { onclick: () => this.interaction.setTargets(tokens.map(e => e.id)) }, '🎯 Marcar como alvos'),
          h('button.danger', { onclick: () => { st.deleteEntities([templateId]).catch(e => this.toast(e.message, 'error')); closeWindow('aoe-' + templateId); } }, '🗑 Remover área'),
        ),
      ),
    });
  }

  /** Testes de resistência para vários tokens com resumo no chat (+ dano opcional). */
  async collectiveSave({ saveId = null, formula = null, dc = 10, tokens = null, damage = '', halfOnSave = true, title = '' }) {
    const st = this.store;
    const ids = tokens || this.interaction.myTargets();
    if (!ids.length) return this.toast('Sem alvos para o teste.', 'error');
    const rows = [];
    const rolls = [];
    let dmgRoll = null;
    if (damage) dmgRoll = await this.rollFormula(damage, { flavor: `${title} — dano`, actorId: this.speaker().actorId });
    for (const id of ids) {
      const e = st.entity(id);
      if (!e) continue;
      const a = st.actor(e.actorId);
      const sys = st.system(a?.systemId);
      const f = formula || sys?.saves?.find(s => s.id === saveId)?.formula || '1d20';
      const save = sys?.saves?.find(s => s.id === saveId);
      let r;
      try { r = await this.rollFormula(f, { actorId: a && !a.stub ? a.id : null, silent: true }); }
      catch (err) { this.toast(err.message, 'error'); continue; }
      const success = save?.target ? r.total <= getPath(this.scenes.getActorData(a) || {}, save.target) : r.total >= dc;
      rows.push(`${success ? '✅' : '❌'} **${e.name}**: ${r.total}`);
      rolls.push({ ...slimRoll(r), flavor: `${e.name} — ${success ? 'sucesso' : 'falha'}` });
      if (dmgRoll) {
        const amount = success ? (halfOnSave ? Math.floor(dmgRoll.total / 2) : 0) : dmgRoll.total;
        if (amount > 0) await this.applyDamage(id, amount).catch(err => this.toast(err.message, 'error'));
      }
    }
    const label = saveId ? (st.system(st.state.settings.defaultSystem)?.saves?.find(s => s.id === saveId)?.label || saveId) : (formula || 'Teste');
    await this.postChat({ type: 'card', card: { title: `🛡 ${title || 'Teste coletivo'} — ${label} (CD ${dc})`, description: rows.join('\n') }, rolls: rolls.length <= 8 ? rolls : undefined });
  }

  // ======================================================================= efeitos sincronizados
  playFx(fx) {
    this._playFxLocal(fx, { local: true });
    this.socket.send('fx', { sceneId: this.store.viewSceneId, fx });
  }

  openChest(entityId) { return openChest(this, entityId); }
  openPushLink() { return pushLinkDialog(this); }
  openLinks(entityId) { return openLinksEditor(this, entityId); }

  /** Câmera cinematográfica nas costas de um token — só para mim ou para todos (presos até liberar). */
  cinematicOTS(tokenId, everyone = false) {
    if (!tokenId) return;
    if (everyone && this.store.isGM) this.socket.request('director.play', { everyone: true, cmd: { type: 'ots', tokenId, lock: true } }).catch(e => this.toast(e.message, 'error'));
    else this.director.overShoulder(tokenId);
  }

  /** Pode este token agir agora? (restrições de combate por turno) → { ok, reason } */
  combatGate(tokenId) {
    const st = this.store;
    const c = st.state?.combat;
    if (st.isGM || !c?.active || !c.settings?.restrict || c.settings?.freeMove) return { ok: true };
    const cur = c.combatants?.[c.turn];
    if (cur && cur.tokenId === tokenId) return { ok: true };
    return { ok: false, reason: 'Aguarde o seu turno (combate em andamento).' };
  }

  /**
   * V8 (2.1b): gasta a ação (ou a ação bônus) do combatente da vez. Só vale com combate ativo + "restringir" ligado; o mestre é isento.
   * Assíncrono (o servidor é quem conta: rota combat.spend) → { ok } ou { ok:false, reason }. Chamado só nas entradas de ataque
   * (modo ação, "Atacar este alvo", habilidades), depois do portão de distância e antes de qualquer dado.
   */
  async combatSpend(tokenId, kind = 'action', { dry = false } = {}) {
    const st = this.store;
    const c = st.state?.combat;
    if (st.isGM || !c?.active || !c.settings?.restrict) return { ok: true };
    const gate = this.combatGate(tokenId);
    if (!gate.ok) return gate;
    const cb = c.combatants?.[c.turn];
    if (!cb || cb.tokenId !== tokenId) return { ok: true }; // fora da ordem (movimento livre liberado) ou não é combatente: sem contagem
    const lim = Math.max(1, Number(c.settings.attacksPerAction) || 1);
    if (kind === 'bonus' ? (cb.bonus || 0) >= 1 : (cb.acted || 0) >= lim) return { ok: false, reason: kind === 'bonus' ? 'Ação bônus já usada neste turno' : 'Ação já usada neste turno' };
    if (dry) return { ok: true }; // só confere (ataque dirigido: não anda até o alvo se a ação já foi usada)
    try { await this.socket.request('combat.spend', { tokenId, kind }); return { ok: true }; }
    catch (err) { return { ok: false, reason: err.message }; }
  }

  /** V8 (2.1a): "Longe demais para realizar esta ação" se o alvo (id ou ponto) está além do alcance (m); null = pode / alcance desconhecido. */
  rangeGate(attackerId, target, range, opts) { return _rangeGate(this, attackerId, target, range, opts); }
  losGate(attackerId, targetId, opts) { return _losGate(this, attackerId, targetId, opts); } // V9 (2.1g)

  /**
   * V8 (2.1a): portão de distância das rolagens da ficha. Com alvo marcado (T) e token do personagem na cena, deriva o alcance da
   * linha (item.range, "alcance 9 m", "corpo a corpo" = 1,9 m, "toque", arma pelo nome…) e recusa ANTES dos dados. Devolve a mensagem
   * (já mostrada em aviso) ou null. Alcance desconhecido não bloqueia.
   */
  sheetRangeGate(actorId, line, targetId = null) {
    const st = this.store;
    if (!st.state || !line) return null;
    const tid = targetId || this.interaction?.myTargets?.()[0];
    const t = tid && st.entity(tid);
    if (!t || t.kind !== 'token') return null;
    const sel = this.interaction.selectedEntities?.().find(e => e.kind === 'token' && e.actorId === actorId);
    const me = sel?.id || this.speakerFor(actorId, null).tokenId;
    if (!me || me === tid || !this.scenes.view(me)) return null;
    const range = rangeOfLine(this, line);
    if (!range) return null;
    const msg = this.rangeGate(me, tid, range) || this.losGate(me, tid, { ranged: range > 2.4 }); // V9 (2.1g)
    if (msg) this.toast(msg, 'error');
    return msg;
  }

  /** Registra tratador de efeito sincronizado (app.playFx({ type, ... }) chega a todos). */
  registerFx(type, fn) { this.fxHandlers.set(type, fn); }

  /** "Impact frame": quadro de alto contraste + tremor de câmera (golpes, críticos). */
  impactFrame(strength = 1, ms = 90, color = [1, 1, 1]) {
    this.engine.postfx.setImpact(Math.min(1, strength), color);
    clearTimeout(this._impactT);
    this._impactT = setTimeout(() => this.engine.postfx.setImpact(0), ms);
    this.cameras.shake?.(0.12 * strength, 0.25);
  }

  /** meta.local = true quando o efeito saiu DESTE cliente (false = veio de outro jogador). */
  _playFxLocal(fx, meta = { local: true }) {
    if (!fx) return;
    const custom = this.fxHandlers.get(fx.type);
    if (custom) { try { custom(fx, meta); } catch (e) { console.warn('[fx]', fx.type, e); } return; }
    if (fx.type === 'impact') { this.impactFrame(fx.strength ?? 1, fx.ms ?? 90, fx.color || [1, 1, 1]); return; }
    if (fx.type === 'shake') { this.cameras.shake?.(fx.amount ?? 0.3, fx.duration ?? 0.6); return; }
    if (fx.type === 'sound') this.audio.playOneShot(fx.name, { position: fx.position || undefined, volume: fx.volume ?? 1 });
    else if (fx.type === 'vfx' && fx.position) this.vfx.spawn(fx.vfx, { position: fx.position, target: fx.target, color: fx.color, scale: fx.scale, duration: fx.duration });
    else if (fx.type === 'float' && fx.position) this._floatText(fx.position, fx.text, fx.color);
  }

  _floatText(pos, text, color) {
    const s = makeLabel(String(text), color);
    s.position.set(...pos);
    s.scale.multiplyScalar(1.2);
    this.engine.scene.add(s);
    const t0 = this.engine.elapsed;
    const off = this.engine.onUpdate((dt, t) => {
      const k = (t - t0) / 1.8;
      s.position.y += dt * 0.6;
      s.material.opacity = Math.max(0, 1 - k * k);
      if (k >= 1) { off(); s.removeFromParent(); s.material.map.dispose(); s.material.dispose(); }
    });
  }

  // ======================================================================= entidades
  openEntity(e) {
    if (!e) return;
    if (e.kind === 'token') {
      if (e.actorId && this.store.actor(e.actorId) && !this.store.actor(e.actorId).stub) return this.openSheet(e.actorId);
      if (this.store.isGM) return openInspector(this, e.id);
      return;
    }
    if (e.kind === 'note') return this.openNote(e);
    if (e.kind === 'template') return this.openAoE(e.id);
    if (this.store.isGM) openInspector(this, e.id);
  }

  openNote(e) {
    const st = this.store;
    const id = 'note-' + e.id;
    const body = h('div.note-view', h('div.note-title', `${e.icon || '📜'} ${e.title || e.name}`), h('div.note-text', { html: fmtText(e.text || '(sem texto)') }),
      st.isGM ? h('div.form-actions',
        h('button', { onclick: () => { closeWindow(id); openInspector(this, e.id); } }, '✏️ Editar'),
        h('button', { onclick: () => st.updateEntity(e.id, { hidden: !st.entity(e.id)?.hidden }) }, e.hidden ? '👁 Revelar aos jogadores' : '🙈 Ocultar'),
        h('button', { onclick: () => this.postChat({ type: 'card', card: { title: `${e.icon || '📜'} ${e.title || e.name}`, description: e.text } }) }, '💬 Mostrar no chat'),
      ) : null);
    openWindow(id, { title: 'Nota', content: body, width: 380 });
  }

  _contextMenu({ entity: e, x, y, point }) {
    const st = this.store;
    const it = this.interaction;
    const gm = st.isGM;
    const items = [];
    if (!e) {
      if (!point) return;
      const p = point.toArray();
      items.push({ header: 'Cena' });
      if (this.playerCan('ping')) items.push({ icon: '📍', label: 'Ping aqui', action: () => this.socket.send('ping', { sceneId: st.viewSceneId, position: p }) });
      if (gm) {
        items.push({ icon: '🎯', label: 'Levar câmeras de todos para cá', action: () => this.socket.send('ping', { sceneId: st.viewSceneId, position: p, focus: true }) });
        items.push({ icon: '📡', label: 'Cena cinematográfica aqui (prende a câmera de todos)', action: () => this.socket.request('director.play', { everyone: true, cmd: { type: 'look', position: p, lock: true } }) });
        items.push({ icon: '🔓', label: 'Liberar câmeras dos jogadores', action: () => this.socket.request('director.play', { everyone: true, cmd: { type: 'release' } }) });
        items.push({ icon: '♟️', label: 'Criar token aqui', action: () => st.createEntity(createEntity('token', { position: p, name: 'Token', disposition: 'hostile' })) });
        items.push({ icon: '💡', label: 'Criar tocha aqui', action: () => st.createEntity(createEntity('light', { position: [p[0], p[1] + 2.2, p[2]], animation: 'flicker', kelvin: 2000, intensity: 5, distance: 9 })) });
        items.push({ icon: '📜', label: 'Criar nota aqui', action: () => st.createEntity(createEntity('note', { position: p })).then(r => openInspector(this, r.ids[0])) });
        items.push({ icon: '📋', label: `Colar aqui (${this.keys?.label('edit.paste') || 'Ctrl+V'})`, action: () => it.paste(p) });
      }
      this._extraMenuItems(items, { entity: null, point });
      if (!items.some(i => i && i !== '-' && !i.header)) return; // nada liberado para este jogador
      return contextMenu(x, y, groupMenu(items));
    }
    const own = it.canControl(e);
    items.push({ header: e.name || e.kind });
    if (e.kind === 'token') {
      const a = st.actor(e.actorId);
      if (a && !a.stub) items.push({ icon: '📄', label: 'Abrir ficha', action: () => this.openSheet(a.id) });
      if (own) items.push({ icon: '⚙️', label: 'Configurar token', action: () => openInspector(this, e.id) });
      if (gm) {
        const owners = [...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])];
        const sel = it.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
        const targets = sel.includes(e.id) && sel.length > 1 ? sel : [e.id];
        items.push({ icon: '👤', label: `Definir donos${owners.length ? ' (' + [...new Set(owners)].map(id => st.userName(id)).join(', ') + ')' : ''}${targets.length > 1 ? ` — ${targets.length} tokens` : ''}`, action: () => ownersDialog(this, targets) });
      }
      items.push({ icon: '🎯', label: (st.state.users[st.user.id]?.targets || []).includes(e.id) ? 'Desmarcar alvo' : 'Marcar como alvo', action: () => it.toggleTarget(e.id) });
      if (own) items.push({ icon: '🎥', label: 'Câmera em 3ª pessoa', action: () => { it.select([e.id]); this.setCameraMode('follow'); } });
      items.push({ icon: '🎬', label: 'Câmera cinematográfica nas costas', action: () => this.cinematicOTS(e.id, false) });
      if (gm) items.push({ icon: '👥', label: 'Levar a câmera de TODOS para as costas deste token', action: () => this.cinematicOTS(e.id, true) });
      if (gm) items.push({ icon: '✚', label: 'Condições…', action: () => this.conditionsDialog(e.id) }); // V8 (1.1c): condições só do mestre
      if (own && !this.scenes.isDead(e)) items.push({ icon: '⚔️', label: 'Animação: atacar', action: () => st.updateEntity(e.id, { anim: { name: 'attack', t: Date.now() } }) });
      if (own || gm) items.push({ icon: '🗡️', label: 'Adicionar ao combate', action: () => this.combat.addTokens([e.id]) });
    } else if (e.kind === 'door') {
      items.push({ icon: e.state === 'open' ? '🚪' : '🔓', label: e.state === 'open' ? 'Fechar' : 'Abrir', action: () => it.interactWith(e) });
      if (e.state === 'closed' && e.ajar > 0) items.push({ icon: '🚪', label: 'Fechar de vez', action: () => it.interactWith(e, 'close') }); // V8 (P11): porta entreaberta
      if (gm) {
        items.push(e.state === 'locked' ? { icon: '🔓', label: 'Destrancar', action: () => it.interactWith(e, 'unlock') } : { icon: '🔒', label: 'Trancar', action: () => it.interactWith(e, 'lock') });
        items.push(e.state === 'destroyed' ? { icon: '🔧', label: 'Reparar', action: () => it.interactWith(e, 'repair') } : { icon: '💥', label: 'Destruir', action: () => it.interactWith(e, 'destroy') });
      }
    } else if (e.kind === 'window') {
      items.push({ icon: '🪟', label: e.open ? 'Fechar janela' : 'Abrir janela', action: () => it.interactWith(e, 'toggle') });
      items.push({ icon: '🎭', label: e.curtains ? 'Abrir cortinas' : 'Fechar cortinas', action: () => it.interactWith(e, 'curtains') });
    } else if (e.kind === 'wall' && gm) {
      items.push({ icon: e.state === 'open' ? '🧱' : '🚪', label: e.state === 'open' ? 'Fechar passagem' : 'Abrir passagem (desce no chão)', action: () => it.interactWith(e, 'toggle') });
      items.push({ icon: '〰️', label: 'Tremer', action: () => it.interactWith(e, 'shake') });
      items.push({ icon: '💥', label: 'Causar dano…', action: async () => { const v = await import('./ui/dom.js').then(m => m.prompt(`Dano na parede (PV ${e.hp ?? 'cheio'}${e.maxHp ? '/' + e.maxHp : ''})`, '10')); if (v) it.interactWith(e, 'damage', Number(v)); } });
      items.push(e.state === 'destroyed' || e.state === 'damaged' ? { icon: '🔧', label: 'Reconstruir', action: () => it.interactWith(e, 'repair') } : { icon: '🧨', label: 'Destruir (desmorona)', action: () => it.interactWith(e, 'destroy') });
    } else if (e.kind === 'prop' && ['chest', 'lever', 'button', 'destructible', 'custom'].includes(e.interact?.type)) {
      // tipos de módulos (storage, shop, switch, breaker, vehicle...) trazem os próprios itens no menu
      const t = e.interact.type;
      const lbl = t === 'chest' ? (e.interact.state === 'open' ? 'Fechar baú' : 'Abrir baú') : t === 'lever' ? 'Puxar alavanca' : t === 'button' ? 'Apertar botão' : 'Interagir';
      items.push({ icon: '✋', label: lbl, action: () => it.interactWith(e) });
      if (t === 'chest' && (e.interact.state === 'open' || gm)) items.push({ icon: '🧰', label: `Ver itens (${e.interact.items?.length || 0})`, action: () => this.openChest(e.id) });
      if (gm && ['button', 'lever', 'chest'].includes(t)) items.push({ icon: '🔗', label: `Vínculos… (${e.interact.links?.length || 0})`, action: () => this.openLinks(e.id) });
      if (t === 'destructible') items.push({ icon: '💥', label: 'Causar dano…', action: async () => { const v = await import('./ui/dom.js').then(m => m.prompt('Dano no objeto', '5')); if (v) it.interactWith(e, 'damage', Number(v)); } });
    } else if (e.kind === 'note') {
      items.push({ icon: '📖', label: 'Ler', action: () => this.openNote(e) });
      if (gm) items.push({ icon: e.hidden ? '👁' : '🙈', label: e.hidden ? 'Revelar aos jogadores' : 'Ocultar', action: () => st.updateEntity(e.id, { hidden: !e.hidden }) });
    } else if (e.kind === 'template') {
      items.push({ icon: '🛡', label: 'Teste de resistência coletivo', action: () => this.openAoE(e.id) });
    } else if (e.kind === 'zone' && gm) {
      if (e.trap?.enabled) items.push({ icon: e.trap?.armed ? '🧯' : '⚠️', label: e.trap?.armed ? 'Desarmar armadilha' : 'Armar armadilha', action: () => it.interactWith(e, e.trap?.armed ? 'disarm' : 'arm') });
      else items.push({ icon: '⚠️', label: 'Transformar em armadilha…', action: () => openInspector(this, e.id) });
    } else if ((e.kind === 'light' || e.kind === 'emitter') && gm) {
      items.push({ icon: e.off ? '💡' : '🌑', label: e.off ? 'Ligar' : 'Desligar', action: () => it.interactWith(e, e.off ? 'on' : 'off') });
    } else if (e.kind === 'model' && gm) {
      items.push({ icon: '⤵', label: 'Importar marcadores do arquivo', action: () => this.importModelMarkers(e.id) });
    } else if (e.kind === 'probe' && gm) {
      items.push({ icon: '🔄', label: 'Recapturar reflexo', action: () => this.scenes.captureProbes(true) });
    }
    if (gm) {
      items.push('-');
      if (e.kind !== 'token') items.push({ icon: '⚙️', label: 'Propriedades', action: () => openInspector(this, e.id) });
      items.push({ icon: e.hidden ? '👁' : '🙈', label: e.hidden ? 'Mostrar aos jogadores' : 'Ocultar (camada do mestre)', action: () => st.updateEntity(e.id, { hidden: !e.hidden }) });
      items.push({ icon: e.locked ? '🔓' : '🔒', label: e.locked ? 'Destravar' : 'Travar posição', action: () => st.updateEntity(e.id, { locked: !e.locked }) });
      if (e.kind === 'token') items.push({ icon: e.customLock ? '🎨' : '🔐', label: e.customLock ? 'Liberar aparência para o dono' : 'Travar aparência (dono não personaliza)', action: () => st.updateEntity(e.id, { customLock: !e.customLock }) });
      items.push({ icon: '📑', label: 'Duplicar', action: () => { it.select([e.id]); it.duplicateSelected(); } });
      items.push({ icon: '📋', label: `Copiar (${this.keys?.label('edit.copy') || 'Ctrl+C'})`, action: () => { if (!it.selected.has(e.id)) it.select([e.id]); it.copySelected(false); } });
      items.push({ icon: '✂️', label: `Recortar (${this.keys?.label('edit.cut') || 'Ctrl+X'})`, action: () => { if (!it.selected.has(e.id)) it.select([e.id]); it.copySelected(true); } });
      items.push({ icon: '🗑', label: 'Excluir', danger: true, action: () => st.deleteEntities([e.id]) });
    } else if (e.kind === 'template' && own) {
      items.push({ icon: '🗑', label: 'Excluir', danger: true, action: () => st.deleteEntities([e.id]) });
    }
    this._extraMenuItems(items, { entity: e, point });
    contextMenu(x, y, groupMenu(items));
  }

  /** Itens extras dos módulos (cada provedor pode devolver uma lista). */
  _extraMenuItems(items, ctx) {
    for (const fn of this.contextMenuProviders) {
      try {
        const extra = fn(ctx);
        // V7 (43): o provedor pode dizer o grupo dos itens dele (fn.menuGroup); item com `group` próprio vence
        const mg = fn.menuGroup || fn.__orig?.menuGroup; // (rules/hooks.js envolve os provedores)
        if (extra?.length) items.push('-', ...(mg ? extra.map(it => (it && typeof it === 'object' && !it.header && !it.group ? { ...it, group: mg } : it)) : extra));
      } catch (err) { console.warn('[menu]', err); }
    }
  }

  _boxRect(r) {
    const b = this.boxSel;
    if (!r) { b.style.display = 'none'; return; }
    Object.assign(b.style, { display: 'block', left: Math.min(r.x0, r.x1) + 'px', top: Math.min(r.y0, r.y1) + 'px', width: Math.abs(r.x1 - r.x0) + 'px', height: Math.abs(r.y1 - r.y0) + 'px' });
  }

  // ======================================================================= assets e spawn
  pickAsset(type) { return pickAssetDialog(this, type); }

  async uploadFile(file) {
    const res = await fetch(`/api/rooms/${this.store.state.id}/assets?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'x-session': this.session }, body: file });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || res.statusText);
    return j;
  }

  _dropPoint(ev) {
    const ndc = this.interaction.ndc(ev);
    const g = this.scenes.groundPoint(ndc);
    if (!g) return null;
    return this.interaction.snapPoint(g.point.clone()).toArray();
  }

  async _onDrop(ev) {
    ev.preventDefault();
    const st = this.store;
    if (st.isSpectator) return;
    const pos = this._dropPoint(ev);
    if (!pos) return;
    const dt = ev.dataTransfer;
    try {
      const actorId = dt.getData('application/x-vtt-actor');
      if (actorId) return await this.spawnActorToken(actorId, pos);
      const prim = dt.getData('application/x-vtt-prim');
      if (prim) return await this.spawnPrimitive(prim, pos);
      const quick = dt.getData('application/x-vtt-quick');
      if (quick) {
        const q = JSON.parse(quick);
        const data = { ...q.data };
        const off = data.offsetY || 0; delete data.offsetY;
        const r = await st.createEntity(createEntity(q.kind, { ...data, position: [pos[0], pos[1] + off, pos[2]] }));
        return this.interaction.select(r.ids);
      }
      const asset = dt.getData('application/x-vtt-asset');
      if (asset) return await this.spawnAssetDropped(JSON.parse(asset), pos, ev.shiftKey);
      if (dt.files?.length) {
        const ups = await uploadMany(this, [...dt.files]);
        for (const a of ups) await this.spawnAssetDropped(a, pos, ev.shiftKey);
      }
    } catch (e) {
      this.toast(e.message, 'error');
    }
  }

  async spawnAssetDropped(a, pos, alt = false) {
    const gm = this.store.isGM;
    if (a.type === 'image' || a.type === 'video') return this.spawnFromAsset(a, pos);
    if (a.type === 'model') {
      if (!gm) return this.spawnFromAsset(a, pos);
      if (/\.vttmap$/i.test(a.name || a.url) || alt) return this.importSceneDialog([a]);
      return this.spawnModel(a, pos, false);
    }
    if (a.type === 'audio' && gm) return this.spawnSound(a, pos);
    this.toast('Tipo de arquivo não suportado na cena.', 'error');
  }

  async _imageAspect(url) {
    return new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth / Math.max(1, i.naturalHeight)); i.onerror = () => res(1); i.src = url; });
  }

  async spawnFromAsset(a, pos) {
    const st = this.store;
    let size = [1, 1.6];
    if (a.type === 'image') { const ar = await this._imageAspect(a.url); size = [+(1.6 * ar).toFixed(2), 1.6]; }
    if (a.type === 'video') size = [1.6, 1.6];
    const media = { type: a.type === 'model' ? 'model' : a.type, url: a.url, name: a.name, cols: 1, rows: 1, fps: 12, animations: {} };
    const name = (a.name || 'Token').replace(/\.[^.]+$/, '');
    let actorId = null;
    if (!st.isGM) {
      const mine = st.myActor();
      if (!mine) throw new Error('Crie sua ficha primeiro (aba Fichas) para colocar seu token.');
      actorId = mine.id;
    }
    const ent = createEntity('token', { name: actorId ? st.actor(actorId).name : name, actorId, media, size, position: pos, disposition: st.isGM ? 'hostile' : 'friendly', alphaMode: a.type === 'video' ? 'blend' : 'clip', depthWrite: a.type !== 'video' });
    const r = await st.createEntity(ent);
    this.interaction.select(r.ids);
  }

  /** Coloca um objeto do catálogo (com luz/efeito companheiros, se tiver). */
  async spawnPrimitive(id, pos, opts = {}) {
    // V9 (3.3): "Monstro: …" do catálogo vira o token de terror equivalente (props já salvos continuam abrindo como prop)
    const preset = getPrimitive(id)?.horrorPreset;
    if (preset && this.horror) return (await this.horror.spawn(this.horror.PRESETS.find(p => p.id === preset).design, { position: pos, exact: true }))[0];
    const ents = primitiveEntities(id, pos, opts);
    const r = await this.store.createEntities(ents);
    this.interaction.select([r.ids[0]]);
    return r.ids[0];
  }

  async spawnActorToken(actorId, pos) {
    const st = this.store;
    const a = st.actor(actorId);
    if (!a) return;
    let size = Array.isArray(a.tokenSize) ? a.tokenSize.slice(0, 2) : [1, 1.6];
    const media = a.tokenMedia || { type: 'image', url: a.img || null, cols: 1, rows: 1, fps: 12, animations: {} };
    if (media.type === 'image' && media.url && !a.tokenSize) { const ar = await this._imageAspect(media.url); size = [+(1.6 * ar).toFixed(2), 1.6]; }
    const pc = (a.ownerIds || []).some(id => st.state.users[id]?.role === 'player');
    const ent = createEntity('token', { name: a.name, actorId, media, size, position: pos, disposition: pc ? 'friendly' : 'hostile', hidden: false, vision: { enabled: true, range: 40, mode: 'normal' } });
    const r = await st.createEntity(ent);
    this.interaction.select(r.ids);
  }

  async spawnModel(a, pos, asMap) {
    const st = this.store;
    const name = (a.name || 'Modelo').replace(/\.[^.]+$/, '');
    if (asMap) {
      const r = await st.createEntity(createEntity('model', { name, url: a.url, modelName: a.name, position: pos }));
      this.toast('Carregando mapa… os marcadores (portas, luzes, notas) serão importados.', 'info');
      const off = this.scenes.on('model.loaded', v => { if (v.e.id === r.ids[0]) { off(); this.importModelMarkers(v.e.id); } });
      return;
    }
    const r = await st.createEntity(createEntity('prop', { name, model: a.url, modelName: a.name, position: pos, primitive: null }));
    this.interaction.select(r.ids);
  }

  async spawnSound(a, pos) {
    await this.store.createEntity(createEntity('sound', { name: a.name, url: a.url, position: [pos[0], pos[1] + 1, pos[2]], startedAt: this.socket.serverNow() }));
  }

  async setSceneBackground(url) {
    const ar = await this._imageAspect(url);
    const w = 30, hgt = +(30 / ar).toFixed(2);
    await this.store.updateScene(this.store.viewSceneId, { 'background.image': url, 'background.width': w, 'background.height': hgt });
    this.toast('Mapa aplicado. Ajuste o tamanho em Cenas → Mapa de fundo.', 'ok');
  }

  /** Converte marcadores do modelo (Blender/Unity) em entidades editáveis. */
  async importModelMarkers(entityId) {
    const st = this.store;
    const v = this.scenes.view(entityId);
    if (!v?.markers) return this.toast('Modelo ainda carregando.', 'error');
    if (v.e.markersImported && !(await confirm('Importar novamente?', 'Os marcadores deste modelo já foram importados. Isso pode duplicar portas/luzes.'))) return;
    const ents = markerEntities(v.markers, { url: v.e.url, modelName: v.e.modelName, scene: v.content });
    if (!ents.length) return this.toast('Nenhum marcador importável encontrado (paredes/colisores já funcionam direto do arquivo).', 'info');
    await st.createEntities(ents);
    await st.updateEntity(entityId, { markersImported: true });
    this.toast(`${ents.length} marcador(es) importado(s) do mapa.`, 'ok');
  }

  /**
   * Importa cena(s) inteira(s) do Blender/Unity: diálogo de opções → upload → criação dos objetos.
   * `input` = arquivos (File[]) ou assets já enviados.
   */
  async importSceneDialog(input) {
    const st = this.store;
    if (!st.isGM) return this.toast('Apenas o mestre importa cenas.', 'error');
    const list = [...(input || [])];
    if (!list.length) return;
    const first = (list[0].name || 'Cena').replace(/\.[^.]+$/, '');
    const nameIn = h('input', { type: 'text', value: list.length > 1 ? 'Cena importada' : first });
    const mode = h('select', h('option', { value: 'objects', selected: true }, 'Objetos separados (cada objeto editável)'), h('option', { value: 'map' }, 'Mapa único (mais leve)'));
    const target = h('select', h('option', { value: 'new', selected: true }, 'Criar uma nova cena'), h('option', { value: 'current' }, 'Adicionar à cena atual'));
    const activate = h('input', { type: 'checkbox' });
    const ok = await modal({
      title: '📥 Importar cena 3D (Blender / Unity)', width: 520,
      content: h('div.form',
        h('p.hint', `${list.length} arquivo(s): ${list.map(f => f.name).join(', ')}`),
        h('label.form-row', h('span.form-label', 'Nome da cena'), nameIn),
        h('label.form-row', h('span.form-label', 'Modo'), mode),
        h('label.form-row', h('span.form-label', 'Destino'), target),
        h('label.check-row', activate, 'Ativar para os jogadores ao terminar'),
        h('p.hint', 'Portas, luzes, notas, sons, reverb, armadilhas, água e espelhos marcados viram objetos do VTT; COL_/WALL_ viram colisão; câmeras viram shots do Diretor; as configurações da cena (céu, hora, grade, névoa) do addon/Unity são aplicadas.'),
      ),
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Importar', primary: true, value: true }],
    });
    if (!ok) return;
    try {
      const assets = [];
      for (const f of list) {
        if (f instanceof File) { this.toast(`Enviando ${f.name}…`, 'info', 2000); assets.push(await this.uploadFile(f)); }
        else assets.push(f);
      }
      const r = await importScene(this, assets, { mode: mode.value, target: target.value, name: nameIn.value.trim(), activate: activate.checked, onProgress: m => this.toast(m, 'info', 1500) });
      this.toast(`✅ Cena importada: ${r.units} objeto(s), ${r.markers} marcador(es)${r.shots ? `, ${r.shots} câmera(s) → shots` : ''}.`, 'ok', 6000);
    } catch (e) {
      console.error(e);
      this.toast('Falha ao importar: ' + e.message, 'error', 8000);
    }
  }

  /** Ajusta a área da névoa de guerra ao conteúdo da cena. */
  async fitBoundsToContent() {
    const box = new THREE.Box3();
    for (const v of this.scenes.views.values()) if (v.root.visible) box.expandByObject(v.root);
    if (this.scenes.mapPlane.visible) box.expandByObject(this.scenes.mapPlane);
    if (box.isEmpty()) return this.toast('Cena vazia.', 'error');
    const size = Math.ceil(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 10);
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    await this.store.updateScene(this.store.viewSceneId, { bounds: { minX: Math.floor(cx - size / 2), minZ: Math.floor(cz - size / 2), size } });
    this.toast('Área ajustada.', 'ok');
  }

  // ======================================================================= voz
  attachLocalMic() {
    if (this.rtc.localStream) this.audio.attachVoice(this.store.user.id, this.rtc.localStream, { local: true });
    this.applyPushToTalk();
  }

  applyPushToTalk() {
    const key = this.settings.pttKey || 'Backquote';
    this.keys?.setReserved(key !== 'Backquote' ? key : null, 'Falar no microfone (push-to-talk)'); // V8 (1.4b): a tecla do PTT nunca vira atalho de ação
    if (this._pttBound) { window.removeEventListener('keydown', this._pttDown); window.removeEventListener('keyup', this._pttUp); this._pttBound = false; }
    if (!this.settings.pushToTalk) { if (this.rtc?.micEnabled) this.rtc.setTransmitting(true); return; }
    this.rtc?.setTransmitting(false);
    this._pttDown = e => { if (e.code === key && !e.repeat) { this.rtc.setTransmitting(true); document.body.classList.add('ptt'); } };
    this._pttUp = e => { if (e.code === key) { this.rtc.setTransmitting(false); document.body.classList.remove('ptt'); } };
    window.addEventListener('keydown', this._pttDown);
    window.addEventListener('keyup', this._pttUp);
    this._pttBound = true;
  }

  // ======================================================================= convite
  async showInvite() {
    const st = this.store;
    let info = { lan: [] };
    try { info = await (await fetch('/api/info')).json(); } catch { }
    const roomUrl = id => `${location.origin}/?room=${id}`;
    const isLocal = /^(localhost|127\.)/.test(location.hostname);
    const linkRow = (label, url) => h('div.copy-row', h('span.form-label', label), h('input', { type: 'text', readOnly: true, value: url }), h('button.mini', { onclick: () => { navigator.clipboard?.writeText(url); this.toast('Link copiado!', 'ok'); } }, '📋'));
    const content = h('div.invite',
      h('p', 'Envie um destes links para seus amigos. Eles escolhem um nome e entram na mesa.'),
      !isLocal ? linkRow('Este endereço', roomUrl(st.state.id)) : null,
      info.tunnel ? linkRow('🌍 Internet', `${info.tunnel}/?room=${st.state.id}`) : null,
      ...(info.lan || []).map(u => linkRow('Rede local (Wi-Fi)', `${u}/?room=${st.state.id}`)),
      info.tunnel ? null : h('div.form-section', '🌍 Amigos em outras casas (internet)'),
      info.tunnel ? null : h('p.hint', 'Abrindo a mesa pelo "PlayboyTop Simulator.exe" (com o cloudflared instalado), o link de internet aparece aqui sozinho. Ou, à mão:'),
      info.tunnel ? null : h('ol',
        h('li', 'No computador do mestre, abra outro terminal na pasta do projeto.'),
        h('li', 'Rode ', h('code', 'npm run share'), ' (usa o Cloudflare Tunnel gratuito — instale com ', h('code', 'winget install --id Cloudflare.cloudflared'), ').'),
        h('li', 'Copie o endereço ', h('code', 'https://….trycloudflare.com'), ' que aparecer e acrescente ', h('code', `/?room=${st.state.id}`), '.'),
      ),
      h('p.hint', 'Pelo link HTTPS do túnel o chat de voz funciona. Alternativas: abrir a porta ' + (info.port || 3000) + ' no roteador, Tailscale, ZeroTier ou Radmin VPN.'),
      st.state.settings && st.isGM ? h('p.hint', 'Senha da mesa: defina em Ajustes → Mesa (opcional).') : null,
    );
    modal({ title: '✉️ Convidar para a mesa', content, width: 560, buttons: [{ label: 'Fechar', primary: true, value: true }] });
  }
}

// ======================================================================= utilidades
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch { }
  s.volumes = { master: 0.9, music: 0.6, ambience: 0.7, effects: 0.9, voice: 1, ...(s.volumes || {}) };
  s.listener ||= 'camera';
  s.hotbar ||= [];
  if (s.dice3d === undefined) s.dice3d = true;
  if (s.spatialVoice === undefined) s.spatialVoice = false;
  // migração: o bloom antigo deixava brancos e céu "brilhando" demais
  if ((s.settingsVersion || 1) < 2) {
    if (s.graphics) { delete s.graphics.bloomStrength; delete s.graphics.bloomThreshold; delete s.graphics.vignetteDarkness; }
    s.settingsVersion = 2;
  }
  return s;
}

/** Remove campos pesados do resultado antes de enviar ao chat. */
function slimRoll(r) {
  return {
    id: r.id, formula: r.formula, total: r.total, breakdown: r.breakdown, expanded: r.expanded, isCrit: r.isCrit, isFumble: r.isFumble, flavor: r.flavor, outcome: r.outcome,
    terms: (r.terms || []).filter(t => t.results?.length).map(t => ({ notation: t.notation, sides: t.sides, label: t.label, subtotal: t.subtotal, results: t.results.map(d => ({ value: d.value, kept: d.kept, exploded: d.exploded, crit: d.crit, fumble: d.fumble })) })),
  };
}

/** Níveis de sucesso (rolagem sob alvo, ex.: Chamado de Cthulhu). */
function rollOutcome(total, target) {
  const v = target.value;
  if (target.type === 'gte') return total >= v ? { label: 'Sucesso', success: true } : { label: 'Falha', success: false };
  if (total === 1) return { label: 'Sucesso crítico!', success: true, level: 4 };
  if (total >= 100 || (v < 50 && total >= 96)) return { label: 'Desastre', success: false, level: -1 };
  if (total <= Math.floor(v / 5)) return { label: 'Sucesso extremo', success: true, level: 3 };
  if (total <= Math.floor(v / 2)) return { label: 'Sucesso difícil', success: true, level: 2 };
  if (total <= v) return { label: 'Sucesso', success: true, level: 1 };
  return { label: 'Falha', success: false, level: 0 };
}

export { escapeHtml, cellMeters, debounce };
