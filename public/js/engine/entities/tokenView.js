// Token: billboard 2.5D (imagem, vídeo com alfa, spritesheet, sequência) ou modelo 3D animado,
// com base colorida, placa de nome/barras/condições, alvo, aura de turno e luz própria.
import * as THREE from 'three';
import { createThreeLight, configureLight, animateLight } from './lightUtil.js';

/**
 * Billboard iluminado de verdade: recebe sombra amostrada ~0,28 m à frente do plano (para o lado da câmera).
 * Assim ele não faz sombra em si mesmo quando a luz vem da frente, mas fica escuro se a luz vem de trás
 * dele ou se um objeto entre ele e a luz o encobre (sombras direcionais às fontes de luz).
 */
const TOKEN_SHADOW_CHUNK = THREE.ShaderChunk.shadowmap_vertex
  .split('shadowWorldPosition = worldPosition +').join('shadowWorldPosition = tokShadowPos +')
  .replace('shadowWorldPosition = worldPosition;', 'shadowWorldPosition = tokShadowPos;')
  .replace('vSunShadowWorldPosition = vec4( worldPosition.xyz', 'vSunShadowWorldPosition = vec4( tokShadowPos.xyz')
  .replace('vec4 shadowWorldPosition;', 'vec4 shadowWorldPosition;\n\tvec4 tokShadowPos = worldPosition + vec4( normalize( shadowWorldNormal + vec3( 1e-5 ) ) * 0.28, 0.0 );');
export function litBillboard(mat) {
  // "fantasma" (token escondido, visto pelo dono/mestre) por uniform: pontilhado na tela, sem trocar
  // `transparent` — trocar a variante do material no meio do jogo compilava shader e travava ~1,4 s
  const ghost = (mat.userData.tokGhost ||= { value: 0 });
  mat.onBeforeCompile = (sh, r) => {
    THREE.Material.prototype.onBeforeCompile.call(mat, sh, r); // patches globais (chuva/neve, cel-shading)
    sh.uniforms.uTokGhost = ghost;
    sh.vertexShader = sh.vertexShader.replace('#include <shadowmap_vertex>', TOKEN_SHADOW_CHUNK);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTokGhost;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uTokGhost > 0.0) {
        vec2 tgG = mod(floor(gl_FragCoord.xy), 4.0);
        if (mod(tgG.x * 2.0 + tgG.y * 3.0 + floor(tgG.x * 0.5) * 5.0, 8.0) / 8.0 < uTokGhost) discard;
      }`);
  };
  mat.customProgramCacheKey = () => THREE.Material.prototype.customProgramCacheKey.call(mat) + '|tokshadow2';
  return mat;
}

// V8 (A2c): anel de seleção discreto + sombra de contato suave
const RING_IDLE = 0.22, RING_HOVER = 0.55, RING_SELECTED = 0.85, CONTACT_OPACITY = 0.55;
let _hoverTokenId = null;
/** Token sob o mouse (mods/tokenHover.js liga ao evento 'hover' da interação). */
export function setHoveredToken(id) { _hoverTokenId = id || null; }
let _contactTex = null;
function contactShadowTex() {
  if (_contactTex) return _contactTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _contactTex = new THREE.CanvasTexture(c); // alfa no canal de cor × cor preta do material = sombra
  return _contactTex;
}
const DISPOSITION_COLORS = { friendly: 0x3ddc84, neutral: 0xf2c94c, hostile: 0xeb5757, player: 0x56a8ff };
// lista do contrato (docs/CONTRACTS_V3.md); modelos 3D ligam os clipes pelo nome
const ANIM_NAMES = ['idle', 'walk', 'run', 'attack', 'death', 'crouch', 'crouch_walk', 'jump', 'fall', 'land', 'sit', 'sit_floor', 'lie', 'sleep', 'dead',
  'attack_slash', 'attack_thrust', 'attack_overhead', 'shoot', 'punch', 'slap', 'grab', 'throw', 'hold', 'carry', 'carry_shoulder', 'carry_back',
  'drink', 'eat', 'swim', 'ride', 'drive', 'hurt', 'dodge', 'cheer', 'talk', 'wave', 'cast'];
// nomes alternativos dos clipes (Mixamo/Blender/pt-BR)
const CLIP_HINTS = { walk: /walk|andar|move/i, run: /run|correr|sprint/i, crouch: /crouch|agach/i, crouch_walk: /crouch.?walk|sneak|furtiv/i, jump: /jump|pul/i, sit: /sit|sent/i, lie: /lie|deit|lay/i, sleep: /sleep|dorm/i, death: /death|die|morr/i, dead: /dead|morto/i, punch: /punch|soco/i, swim: /swim|nad/i, ride: /ride|cavalg|mont/i, drive: /drive|dirig/i, hurt: /hurt|hit|dano|reac/i, dodge: /dodge|esquiv/i, cheer: /cheer|comemor|celebr/i, wave: /wave|acen/i, talk: /talk|fal/i, cast: /cast|spell|magi/i, throw: /throw|arremess/i, drink: /drink|beb/i, eat: /eat|com[ei]/i, shoot: /shoot|fire|atir/i };
// quando falta uma animação, a mais próxima (antes de cair para "idle")
const ANIM_FALLBACK = {
  run: ['walk'], crouch_walk: ['crouch', 'walk'], crouch: ['idle'], fall: ['jump'], land: ['idle'], sit_floor: ['sit'], sleep: ['lie'], dead: ['death', 'lie'],
  attack_slash: ['attack'], attack_thrust: ['attack'], attack_overhead: ['attack'], shoot: ['attack'], punch: ['attack'], slap: ['punch', 'attack'],
  grab: ['attack'], throw: ['attack'], carry_shoulder: ['carry', 'walk'], carry_back: ['carry', 'walk'], carry: ['walk'], cast: ['attack'], ride: ['sit'], drive: ['sit'],
};
// V7 (Z): ordem em que os clipes de um modelo 3D são ligados aos estados (morte antes de tudo: 'Death' não pode virar
// 'eat' nem 'idle')
const MODEL_STATE_ORDER = ['death', 'dead', 'idle', 'walk', 'run', 'crouch', 'crouch_walk', 'jump', 'fall', 'land', 'sit', 'sit_floor', 'lie', 'sleep',
  'attack', 'attack_slash', 'attack_thrust', 'attack_overhead', 'shoot', 'punch', 'slap', 'grab', 'throw', 'hold', 'carry', 'carry_shoulder', 'carry_back',
  'drink', 'eat', 'swim', 'ride', 'drive', 'hurt', 'dodge', 'cheer', 'talk', 'wave', 'cast'];
const DEATH_CLIP = /death|die|dead|morr|morto/i;
/**
 * V7 (Z): liga os clipes do modelo aos estados do token. Cada clipe serve a um estado só; passadas: nome exato,
 * nome que começa uma palavra ('Walk_01', 'Armature|Walk'), pistas em inglês/português. Sem clipe de parado, o
 * primeiro clipe livre que não é de morte. Sem clipes, devolve {} (o token usa o balanço procedural).
 */
export function mapModelClips(animations) {
  const out = {}, used = new Set();
  const low = c => String(c.name || '').toLowerCase();
  const take = (state, test) => {
    if (out[state]) return;
    const c = animations.find(x => !used.has(x) && test(low(x)));
    if (c) { out[state] = c; used.add(c); }
  };
  // nomes mais longos primeiro ('crouch_walk' antes de 'walk', para 'Crouch_Walk' não virar 'walk')
  const byLen = [...MODEL_STATE_ORDER].sort((a, b) => b.length - a.length);
  for (const s of MODEL_STATE_ORDER) take(s, n => n === s);
  for (const s of byLen) { const re = new RegExp('(^|[^a-z])' + s.replace(/_/g, '[ _-]?'), 'i'); take(s, n => re.test(n)); }
  // pistas também só no começo de uma palavra ('Position' não é 'sit'; 'Death' não é 'eat')
  for (const s of byLen) if (CLIP_HINTS[s]) { const re = new RegExp('(^|[^a-z])(?:' + CLIP_HINTS[s].source + ')', 'i'); take(s, n => re.test(n)); }
  take('idle', n => !DEATH_CLIP.test(n));
  return out;
}

const _v = new THREE.Vector3();
/**
 * V7 (4): token LONGE (> 25 m da câmera) e FORA da tela anima a mídia (boneco de papel, folha de animação) a 1/8 dos
 * quadros — numa cidade/vila grande são dezenas de NPCs pintando e subindo textura todo quadro sem ninguém ver. O
 * tempo pulado entra no quadro seguinte (ciclos e velocidade seguem certos). `TOKEN_LOD.on = false` desliga.
 */
export const TOKEN_LOD = { on: true, dist: 25 };
const _frus = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
let _frusT = -1;

/**
 * Complementos de token (módulos): cada um pode ter
 *   create(view) · update(view, e, changes) · tick(view, dt, t, camera) · dispose(view)
 *   anim(view, want, { moving, dead }) → nome de animação para substituir a escolhida (ou null)
 * O view expõe: root (posição) → anim (efeitos) → body (giro/mídia), mesh/model, e, displayPos.
 */
export const TOKEN_ADDONS = [];
/**
 * Tipos de mídia extras (ex.: personagem desenhado na hora a partir de uma "receita"):
 *   registerMediaType('doll', { async build(view, media) → { texture, aspect?, tick?(view, dt, t, camera), dispose?() } })
 * O núcleo cria o plano (billboard) com a textura; o tipo cuida de quadros, lados e expressões.
 * view.animState / view.animTime / view.oneShot dizem qual animação tocar (o tipo zera view.oneShot ao terminar).
 */
export const MEDIA_TYPES = {};
export function registerMediaType(type, handler) { MEDIA_TYPES[type] = handler; }
export function registerTokenAddon(addon) { TOKEN_ADDONS.push(addon); }
const runAddons = (fn, view, ...args) => { for (const a of TOKEN_ADDONS) if (a[fn]) { try { a[fn](view, ...args); } catch (err) { console.warn('[token addon]', fn, err); } } };

export class TokenView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.e = e;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.root.userData.kind = 'token';
    // anim: camada livre para animações procedurais (ataques, impactos, morte…) — o tick não mexe nela
    this.anim = new THREE.Group();
    this.anim.name = 'token-anim';
    this.root.add(this.anim);
    this.body = new THREE.Group(); // gira (facing) e contém a mídia
    this.anim.add(this.body);
    this.mediaKey = null;
    this.mesh = null;
    this.model = null;
    this.mixer = null;
    this.actions = {};
    this.animState = 'idle';
    this.animTime = 0;
    this.lastMoveTime = -10;
    this.selected = false;
    this.targetedBy = [];
    this.activeTurn = false;
    this.dragging = false;
    this.displayPos = new THREE.Vector3(...e.position);
    this.targetPos = this.displayPos.clone();
    this.fall = null;
    this._buildBase();
    this._buildPlate();
    this.update(e, null);
    this.root.position.copy(this.displayPos);
    runAddons('create', this);
    this._addonsReady = true;
  }

  get pickables() { return [this.mesh, this.baseRing, this.model].filter(Boolean); }

  _buildBase() {
    // V8 (A2c): anel bem mais fino e discreto (2,5 cm, semitransparente); só fica nítido ao passar o mouse ou selecionar
    const ringGeo = new THREE.RingGeometry(0.455, 0.48, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.baseMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: RING_IDLE, depthWrite: false, toneMapped: false });
    this.baseRing = new THREE.Mesh(ringGeo, this.baseMat);
    this.baseRing.position.y = 0.02;
    this.baseRing.renderOrder = 2;
    this.baseRing.userData.noAO = true;
    this.baseRing.userData.entityId = this.e.id;
    this.root.add(this.baseRing);

    // V8 (A2c): sombra de contato suave (gradiente radial) sob os pés no lugar do disco chapado
    const discGeo = new THREE.CircleGeometry(0.5, 32);
    discGeo.rotateX(-Math.PI / 2);
    this.discMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: contactShadowTex(), transparent: true, opacity: CONTACT_OPACITY, depthWrite: false });
    this.disc = new THREE.Mesh(discGeo, this.discMat);
    this.disc.position.y = 0.015;
    this.disc.userData.noAO = true;
    this.root.add(this.disc);

    // marcador de alvo
    const tg = new THREE.RingGeometry(0.55, 0.62, 4, 1);
    tg.rotateX(-Math.PI / 2);
    this.targetMarker = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xff3344, transparent: true, depthWrite: false, toneMapped: false }));
    this.targetMarker.position.y = 0.03;
    this.targetMarker.visible = false;
    this.targetMarker.userData.noAO = true;
    this.root.add(this.targetMarker);

    // aura do turno ativo (anel brilhante + feixe)
    const auraGeo = new THREE.RingGeometry(0.5, 0.75, 64);
    auraGeo.rotateX(-Math.PI / 2);
    this.aura = new THREE.Mesh(auraGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.5), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    this.aura.position.y = 0.025;
    const beamGeo = new THREE.CylinderGeometry(0.45, 0.6, 6, 32, 1, true);
    beamGeo.translate(0, 3, 0);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1.2, 0.95, 0.4) }, time: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; uniform float time; varying vec2 vUv; void main(){ float a=(1.0-vUv.y)*(1.0-vUv.y)*0.35*(0.8+0.2*sin(time*3.0+vUv.x*20.0)); gl_FragColor=vec4(color*a,a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.aura.add(this.beam);
    this.aura.visible = false;
    this.aura.userData.noAO = true;
    this.beam.userData.noAO = true;
    this.root.add(this.aura);

    // auréola sobrenatural (detecção)
    const sg = new THREE.SphereGeometry(0.9, 24, 16);
    this.superAura = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.3, 2.0), transparent: true, opacity: 0.18, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.superAura.position.y = 0.9;
    this.superAura.visible = false;
    this.superAura.renderOrder = 20;
    this.superAura.userData.noAO = true;
    this.root.add(this.superAura);
  }

  _buildPlate() {
    this.plateCanvas = document.createElement('canvas');
    this.plateCanvas.width = 512;
    this.plateCanvas.height = 192;
    this.plateTex = new THREE.CanvasTexture(this.plateCanvas);
    this.plateTex.colorSpace = THREE.SRGBColorSpace;
    this.plateTex.anisotropy = 4;
    this.plate = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.plateTex, transparent: true, depthWrite: false, toneMapped: false }));
    this.plate.scale.set(2, 0.75, 1);
    this.plate.center.set(0.5, 0);
    this.plate.renderOrder = 10;
    this.root.add(this.plate);
    this._plateKey = '';
  }

  /** Redesenha nome, barras e condições. */
  drawPlate() {
    const e = this.e;
    const ctx = this.ctx;
    const showName = e.showName !== false && (ctx.isGM() || !e.hidden);
    const bars = ctx.getBars(e) || [];
    const effects = ctx.getEffects(e) || [];
    const key = JSON.stringify([e.name, showName, bars, effects.map(f => f.icon + (f.rounds ?? '')), this.selected]);
    if (key === this._plateKey) return;
    this._plateKey = key;
    const c = this.plateCanvas.getContext('2d');
    c.clearRect(0, 0, 512, 192);
    let y = 188;
    // barras (de baixo para cima)
    for (const b of bars.slice(0, 3).reverse()) {
      const w = 300, h = 18, x = 106;
      y -= h + 6;
      c.fillStyle = 'rgba(0,0,0,0.65)';
      roundRect(c, x - 2, y - 2, w + 4, h + 4, 6); c.fill();
      const pct = b.max > 0 ? Math.max(0, Math.min(1, b.value / b.max)) : 0;
      c.fillStyle = b.color || '#c0392b';
      roundRect(c, x, y, w * pct, h, 5); c.fill();
      c.font = 'bold 15px Inter, system-ui, sans-serif';
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`${b.label ? b.label + ' ' : ''}${b.value}/${b.max}`, x + w / 2, y + h / 2 + 1);
    }
    if (showName && e.name) {
      y -= 40;
      c.font = '600 30px Inter, system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const tw = Math.min(480, c.measureText(e.name).width + 28);
      c.fillStyle = this.selected ? 'rgba(40,90,160,0.85)' : 'rgba(10,10,14,0.7)';
      roundRect(c, 256 - tw / 2, y - 18, tw, 38, 12); c.fill();
      c.fillStyle = '#fff';
      c.fillText(e.name, 256, y + 1, 470);
    }
    if (effects.length) {
      y -= 42;
      c.font = '30px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const n = Math.min(effects.length, 8);
      for (let i = 0; i < n; i++) {
        const x = 256 + (i - (n - 1) / 2) * 40;
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#fff';
        c.fillText(effects[i].icon || '•', x, y + 2);
        if (effects[i].rounds != null) {
          c.font = 'bold 14px Inter, sans-serif';
          c.fillStyle = '#ffd36b';
          c.fillText(String(effects[i].rounds), x + 14, y + 14);
          c.font = '30px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        }
      }
    }
    this.plateTex.needsUpdate = true;
    this.plate.visible = y < 188;
  }

  update(e, changes) {
    this.e = e;
    const mediaKey = JSON.stringify([e.media, e.size, e.alphaMode, e.alphaTest, e.depthWrite, e.billboard]);
    if (mediaKey !== this.mediaKey) {
      this.mediaKey = mediaKey;
      this._buildMedia();
    }
    if (this.mesh?.material?.emissive && (!changes || 'glow' in changes)) this.mesh.material.emissiveIntensity = e.glow ?? 0;
    if (!changes || 'position' in changes) {
      this.hovering = false;
      this.targetPos.set(...e.position);
      if (!changes) this.displayPos.copy(this.targetPos);
      else if (!this.dragging) this.lastMoveTime = this.ctx.engine.elapsed;
    }
    if (changes && 'anim' in changes && e.anim?.name) {
      this.playOnce(e.anim.name);
    }
    // cor da base conforme disposição
    const disp = e.disposition === 'neutral' && this.ctx.isPlayerOwned(e) ? 'player' : e.disposition;
    // anel na cor do jogador dono (fica claro de quem é cada token)
    const ownerColor = this.ctx.ownerColor?.(e);
    this.baseColor = ownerColor ? new THREE.Color(ownerColor).getHex() : (DISPOSITION_COLORS[disp] ?? DISPOSITION_COLORS.neutral);
    this.baseMat.color.setHex(this.baseColor);
    const r = Math.max(0.2, (e.collider?.radius ?? 0.35) * 1.25);
    this.baseRing.scale.setScalar(r / 0.46);
    this.disc.scale.setScalar(r / 0.46);
    this.targetMarker.scale.setScalar(r / 0.46);
    this.aura.scale.setScalar(r / 0.46);
    this.superAura.scale.setScalar(Math.max(0.6, e.size?.[1] ?? 1.6) / 1.6);
    this.root.renderOrder = e.renderOrder || 0;
    this.plate.position.y = (e.size?.[1] ?? 1.6) + 0.12;
    this.plate.scale.set(2 * Math.max(0.8, e.size?.[0] ?? 1), 0.75 * Math.max(0.8, e.size?.[0] ?? 1), 1);
    this._applyGhost();
    this._updateLight();
    this._plateKey = '';
    this.drawPlate();
    if (this._addonsReady) runAddons('update', this, e, changes);
  }

  _applyGhost() {
    const ghost = !!this.e.hidden;
    const apply = m => {
      if (!m) return;
      if (ghost) {
        if (m.userData._ghost) return;
        m.userData._ghost = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite };
        m.transparent = true; m.opacity = 0.42; m.depthWrite = false; m.needsUpdate = true;
      } else if (m.userData._ghost) {
        Object.assign(m, m.userData._ghost);
        delete m.userData._ghost;
        m.needsUpdate = true;
      }
    };
    if (this.mesh) apply(this.mesh.material);
    if (this.model) this.model.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(apply); });
    this.discMat.opacity = ghost ? 0.15 : CONTACT_OPACITY;
  }

  _updateLight() {
    const spec = this.e.light;
    if (spec && spec.intensity > 0) {
      const full = { type: 'point', castShadow: false, decay: 2, ...spec };
      if (!this.light) {
        this.light = createThreeLight(full);
        this.light.position.y = Math.min(1.6, (this.e.size?.[1] ?? 1.6) * 0.8);
        this.root.add(this.light);
      } else configureLight(this.light, full);
      this.ctx.registerLight?.(this.light);
    } else if (this.light) {
      this.ctx.unregisterLight?.(this.light);
      this.root.remove(this.light);
      this.light.dispose?.();
      this.light = null;
    }
  }

  _disposeMedia() {
    if (this.mesh) {
      this.body.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh.customDepthMaterial?.dispose();
      this.mesh.customDistanceMaterial?.dispose();
      this.mesh = null;
    }
    if (this.custom) { try { this.custom.dispose?.(); } catch { } this.custom = null; }
    if (this.tex && this.ownTex) this.tex.dispose();
    this.tex = null;
    if (this.sideTex) { for (const [k, t] of Object.entries(this.sideTex)) if (k !== 'front' && t?.userData?.ownClone) t.dispose(); this.sideTex = null; }
    this._view = null;
    if (this.videoUrl) { this.ctx.assets.releaseVideo(this.videoUrl); this.videoUrl = null; }
    if (this.model) {
      this.body.remove(this.model);
      this.model.traverse(o => { if (o.isMesh) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); } });
      this.model = null;
    }
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.actions = {};
    this.seqTextures = null;
  }

  /** `forced`: mídia a montar no lugar da do token (usado pelo retorno ao procedural quando o modelo some). */
  async _buildMedia(forced = null) {
    const token = (this._buildToken = (this._buildToken || 0) + 1);
    this._disposeMedia();
    const e = this.e;
    const media = forced || e.media || {};
    const [w, h] = e.size || [1, 1.6];
    if (media.type === 'model' && media.url) {
      const placeholder = this._makePlane(null, w, h);
      placeholder.material.color.set(0x666666);
      try {
        const { scene, animations } = await this.ctx.assets.loadModel(media.url, media.name);
        if (token !== this._buildToken) return;
        // V7 (Z): sombras ligadas ANTES do aquecimento (warmObject só compila as variantes de sombra das malhas
        // com castShadow); depois pré-compila os materiais, para o 1º quadro não compilar nada
        scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.entityId = e.id; } });
        try { await this.ctx.warmObject?.(scene); } catch { /* segue sem aquecer */ }
        if (token !== this._buildToken) return;
        this.body.remove(placeholder);
        placeholder.geometry.dispose(); placeholder.material.dispose();
        this.mesh = null;
        // escala automática para a altura do token
        const box = new THREE.Box3().setFromObject(scene);
        const mh = box.max.y - box.min.y || 1;
        const s = (media.modelScale || (h / mh));
        scene.scale.multiplyScalar(s);
        scene.position.y = -box.min.y * s;
        this.model = scene;
        this._modelY0 = scene.position.y; this._modelBob = h * 0.03; // V7 (Z): balanço procedural sem clipes
        // V7 (Z): tombar (sem clipe de morte): quanto o modelo deitado precisa subir para não afundar no chão
        this._tiltLift = Math.max(0, -box.min.z * s);
        this.body.add(scene);
        if (animations.length) {
          this.mixer = new THREE.AnimationMixer(scene);
          for (const [state, clip] of Object.entries(mapModelClips(animations))) this.actions[state] = this.mixer.clipAction(clip);
          this.actions.idle?.play();
          this.mixer.addEventListener('finished', () => this._onAnimFinished());
        }
        this._applyGhost();
        this.ctx.onMediaReady?.(this);
      } catch (err) {
        console.warn('[token] modelo falhou', err);
        // V7 (Z): modelo que não carrega (removido da mesa ou arquivo sumido) volta ao procedural, sem bloco cinza
        this.body.remove(placeholder); placeholder.geometry.dispose(); placeholder.material.dispose();
        if (this.model) { this.body.remove(this.model); this.model = null; }
        if (token !== this._buildToken) return;
        const fb = media.fallback?.type === 'doll' ? media.fallback : { type: 'doll', recipe: {} };
        return this._buildMedia(fb);
      }
      return;
    }
    let tex = null;
    const custom = MEDIA_TYPES[media.type];
    if (custom) {
      let r = null;
      try { r = await custom.build(this, media); } catch (err) { console.warn('[token] mídia', media.type, err); }
      if (token !== this._buildToken) { try { r?.dispose?.(); } catch { } return; }
      if (r?.texture) {
        this.custom = r;
        this.tex = r.texture; this.ownTex = false;
        this.mesh = this._makePlane(r.texture, w, h);
        this._applyGhost();
        this.animTime = 0;
        this.ctx.onMediaReady?.(this);
        return;
      }
    }
    if (media.type === 'video' && media.url) {
      const v = await this.ctx.assets.loadVideo(media.url);
      if (token !== this._buildToken) { if (v) this.ctx.assets.releaseVideo(media.url); return; }
      if (v) { tex = v.texture; this.videoUrl = media.url; this.ownTex = false; }
    } else if (media.type === 'sequence') {
      const anims = media.animations || {};
      this.seqTextures = {};
      for (const name of ANIM_NAMES) {
        const urls = anims[name]?.urls || (name === 'idle' ? media.frames : null);
        if (urls?.length) this.seqTextures[name] = await Promise.all(urls.map(u => this.ctx.assets.loadTexture(u)));
      }
      if (token !== this._buildToken) return;
      tex = this.seqTextures.idle?.[0] || Object.values(this.seqTextures)[0]?.[0] || null;
      this.ownTex = false;
    } else if (media.url) {
      const base = await this.ctx.assets.loadTexture(media.url);
      if (token !== this._buildToken) return;
      if (base && media.type === 'spritesheet') {
        tex = base.clone();
        tex.needsUpdate = true;
        tex.repeat.set(1 / (media.cols || 1), 1 / (media.rows || 1));
        this.ownTex = true;
      } else { tex = base; this.ownTex = false; }
      // billboard com 2 ou 4 lados: costas / lateral (a outra lateral é espelhada automaticamente)
      if (tex && (media.sides || 1) > 1) {
        const load = async url => {
          if (!url) return null;
          const b = await this.ctx.assets.loadTexture(url);
          if (!b) return null;
          if (media.type !== 'spritesheet') return b;
          const c = b.clone(); c.needsUpdate = true; c.repeat.copy(tex.repeat); c.userData = { ...c.userData, ownClone: true };
          return c;
        };
        const [back, side, left, right] = await Promise.all([load(media.backUrl), media.sides >= 4 ? load(media.sideUrl) : null, media.sides >= 4 ? load(media.leftUrl) : null, media.sides >= 4 ? load(media.rightUrl) : null]);
        if (token !== this._buildToken) { for (const t of [back, side, left, right]) if (t?.userData?.ownClone) t.dispose(); return; }
        this.sideTex = { front: tex, back, side, left, right };
      }
    }
    this.tex = tex;
    this.mesh = this._makePlane(tex, w, h);
    this._applyGhost();
    this.animTime = 0;
    this._setFrame(0);
    this.ctx.onMediaReady?.(this);
  }

  _makePlane(tex, w, h) {
    const e = this.e;
    const geo = new THREE.PlaneGeometry(w, h);
    if (e.billboard === 'plane') geo.translate(0, 0, 0);
    else geo.translate(0, h / 2, 0);
    // V6 (22): monstro de terror translúcido (fantasma) nasce já com mistura de verdade (opacidade por uniform no mod
    // de terror). O pontilhado (tokGhost) abria buracos na profundidade e o contorno/GTAO do pós-processamento desenhava
    // uma grade de linhas pretas atravessando o corpo.
    const hxGhost = (e.media?.recipe?.horror?.ghost || 0) > 0.02;
    const blend = e.alphaMode === 'blend' || hxGhost;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: tex ? 0xffffff : (e.color || 0x5aa0ff),
      roughness: 0.95,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: blend,
      alphaTest: blend ? 0.02 : (e.alphaTest ?? 0.5),
      depthWrite: hxGhost ? false : blend ? !!e.depthWrite : true,
      emissive: 0xffffff,
      emissiveIntensity: e.glow ?? 0, // sem brilho próprio: o token escurece no escuro e na sombra (só "brilho" do mestre)
    });
    mat.emissiveMap = tex;
    // V6 (22): plano com mistura em uma passada só (o three desenha DoubleSide transparente em 2 passadas, costas e
    // frente, e compilava 2 programas extras no meio do jogo — o pré-aquecimento só vê a variante dos dois lados)
    if (blend) mat.forceSinglePass = true;
    litBillboard(mat);
    if (!tex) {
      // token sem imagem: disco colorido com inicial
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = e.color || '#5aa0ff';
      g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fill();
      g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 120px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((e.name || '?').trim().charAt(0).toUpperCase(), 128, 136);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      mat.map = t; mat.emissiveMap = t; mat.color.set(0xffffff); mat.alphaTest = 0.5; mat.transparent = false;
      this.tex = t; this.ownTex = true;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true; // sombras do cenário (prédios, árvores, portas) caem sobre o personagem
    mesh.userData.entityId = e.id;
    mesh.userData.billboard = true; // clique só conta onde a imagem não é transparente
    // pés do sprite encostados no chão (folga transparente embaixo da imagem)
    if (e.billboard !== 'plane' && e.media?.footOffset) mesh.position.y = -e.media.footOffset * h;
    mesh.userData.noAO = true;
    mesh.renderOrder = e.renderOrder || 0;
    // sombra com o recorte do sprite
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.5 });
    mesh.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: mat.map, alphaTest: 0.5 });
    if (e.billboard === 'plane') {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.03;
    }
    this.body.add(mesh);
    return mesh;
  }

  /** Passos: a cada passada percorrida no chão (não quando erguido pelo mouse ou caindo). */
  _tickSteps() {
    const p = this.displayPos;
    if (this._lastX !== undefined && !this.hovering && !this.fall && this.root.visible) {
      const d = Math.hypot(p.x - this._lastX, p.z - this._lastZ);
      if (d < 4) {
        this._stepDist = (this._stepDist || 0) + d;
        const stride = 0.8 * Math.max(0.6, Math.min(2.5, (this.e.size?.[1] ?? 1.6) / 1.6));
        if (this._stepDist > stride) { this._stepDist = 0; this.ctx.onStep?.(this); }
      }
    }
    this._lastX = p.x; this._lastZ = p.z;
  }

  /**
   * Escolhe o lado do billboard conforme o ângulo entre a câmera e para onde o token olha (facing):
   * frente, costas, lateral direita/esquerda (espelhada se não houver imagem própria).
   * Com 1 lado + "espelhar", vira o sprite para o lado em que o token anda.
   */
  _updateSide(camera) {
    const m = this.e.media || {};
    const sides = m.sides || 1;
    if (sides <= 1 && !m.mirror) { if (this.mesh.scale.x < 0) this.mesh.scale.x = 1; return; }
    camera.getWorldPosition(_v);
    const f = this.e.facing || 0;
    let a = Math.atan2(_v.z - this.displayPos.z, _v.x - this.displayPos.x) - f;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    const deg = Math.abs(a) * 180 / Math.PI;
    const right = a > 0; // câmera do lado direito do personagem → perfil olhando para a direita da tela
    let view, flip = false;
    if (sides <= 1) {
      view = 'front';
      flip = m.mirror && (m.sideFacesLeft ? right : !right) && deg > 20 && deg < 160;
    } else {
      const frontArc = m.frontArc ?? (sides >= 4 ? 90 : 180);
      const backArc = m.backArc ?? (sides >= 4 ? 90 : 180);
      if (deg <= frontArc / 2) view = 'front';
      else if (deg >= 180 - backArc / 2) view = 'back';
      else if (sides >= 4) view = right ? 'right' : 'left';
      else view = deg < 90 ? 'front' : 'back';
    }
    const T = this.sideTex;
    let tex = this.tex;
    if (T) {
      if (view === 'back') tex = T.back || T.front;
      else if (view === 'right') { tex = T.right || T.side || T.front; flip = !T.right && !!T.side && (m.sideFacesLeft ? true : false); }
      else if (view === 'left') { tex = T.left || T.side || T.front; flip = !T.left && !!T.side && (m.mirror !== false) && !m.sideFacesLeft; }
      else tex = T.front;
    }
    const key = view + (flip ? '-f' : '');
    if (key === this._view) return;
    this._view = key;
    const mat = this.mesh.material;
    if (tex && mat.map !== tex) {
      mat.map = tex; mat.emissiveMap = tex;
      if (this.mesh.customDepthMaterial) this.mesh.customDepthMaterial.map = tex;
      if (this.mesh.customDistanceMaterial) this.mesh.customDistanceMaterial.map = tex;
    }
    this.mesh.scale.x = flip ? -1 : 1;
  }

  // ---------------------------------------------------------------- animação
  _animDef(name) {
    const m = this.e.media || {};
    const a = m.animations?.[name];
    if (a) return a;
    if (name === 'idle') {
      const total = (m.cols || 1) * (m.rows || 1);
      return { from: 0, to: total - 1, fps: m.fps || 12, loop: true };
    }
    return null;
  }

  /** Tem esta animação (clipe, quadros ou mídia própria)? */
  _hasAnim(name) {
    if (this.custom) return true;
    if (this.mixer) return !!this.actions[name];
    const m = this.e.media || {};
    if (m.type === 'sequence') return !!this.seqTextures?.[name];
    if (m.type === 'spritesheet') return !!this._animDef(name);
    return false;
  }

  /** Troca por uma animação parecida quando a pedida não existe (run→walk, punch→attack...). */
  _resolveAnim(name) {
    if (!name || this._hasAnim(name)) return name;
    for (const alt of ANIM_FALLBACK[name] || []) {
      if (this._hasAnim(alt)) return alt;
      for (const alt2 of ANIM_FALLBACK[alt] || []) if (this._hasAnim(alt2)) return alt2;
    }
    return name;
  }

  playOnce(name) {
    name = this._resolveAnim(name);
    if (this.model && this.actions[name]) {
      const a = this.actions[name];
      a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = name === 'death';
      this._crossTo(name);
      return;
    }
    if (this._animDef(name) || this.seqTextures?.[name]) {
      this.animState = name;
      this.animTime = 0;
      this.oneShot = true;
    }
  }

  _onAnimFinished() {
    if (this.animState !== 'death') this._crossTo('idle');
  }

  _crossTo(name) {
    if (!this.mixer) return;
    const next = this.actions[name];
    if (!next) return;
    const prev = this.actions[this.animState];
    if (prev === next && next.isRunning()) return;
    next.reset().play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.25, false);
    this.animState = name;
  }

  _setFrame(frameIndex) {
    const m = this.e.media || {};
    if (m.type === 'spritesheet' && this.tex) {
      const cols = m.cols || 1, rows = m.rows || 1;
      const col = frameIndex % cols, row = Math.floor(frameIndex / cols) % rows;
      this.tex.offset.set(col / cols, 1 - (row + 1) / rows);
      if (this.sideTex) for (const t of Object.values(this.sideTex)) if (t && t !== this.tex) t.offset.copy(this.tex.offset);
    } else if (m.type === 'sequence' && this.seqTextures) {
      const list = this.seqTextures[this.animState] || this.seqTextures.idle;
      if (list?.length && this.mesh) {
        const t = list[frameIndex % list.length];
        if (t && this.mesh.material.map !== t) {
          this.mesh.material.map = t;
          this.mesh.material.emissiveMap = t;
          this.mesh.customDepthMaterial.map = t;
          this.mesh.customDistanceMaterial.map = t;
          this.mesh.material.needsUpdate = true;
        }
      }
    }
  }

  /**
   * V7 (Z): pose do modelo 3D. Morto sem clipe de morte: tomba para trás por rotação suave (com clipe de morte, o
   * próprio clipe deita o modelo). Andando sem clipe de andar: balanço leve. Parado: fica no chão.
   */
  _tickModelPose(dt, t, want, dead) {
    const m = this.model;
    const lying = dead && !this.actions.death;
    const target = lying ? -Math.PI / 2 : 0;
    m.rotation.x += (target - m.rotation.x) * Math.min(1, dt * 5);
    if (Math.abs(target - m.rotation.x) < 1e-3) m.rotation.x = target;
    const tilt = Math.min(1, Math.abs(m.rotation.x) / (Math.PI / 2));
    const walking = !lying && (want === 'walk' || want === 'run');
    const hasLoco = !!(this.actions.walk || this.actions.run);
    const bob = walking && !hasLoco ? Math.abs(Math.sin(t * (want === 'run' ? 14 : 9))) * (this._modelBob || 0) : 0;
    m.position.y = (this._modelY0 || 0) + (this._tiltLift || 0) * tilt + bob;
  }

  _tickAnimation(dt, t) {
    const moving = this.dragging || t - this.lastMoveTime < 0.35 || this.fall;
    const dead = this.ctx.isDead(this.e);
    let want = dead ? 'death' : (this.oneShot ? this.animState : (moving ? (this.dragRun && this.dragging !== false && t - this.lastMoveTime < 0.35 ? 'run' : 'walk') : 'idle'));
    if (!this.oneShot) for (const a of TOKEN_ADDONS) {
      if (!a.anim) continue;
      let w = null;
      try { w = a.anim(this, want, { moving, dead }); } catch { w = null; }
      if (w) { want = w; break; }
    }
    want = this._resolveAnim(want);
    if (this.mixer) {
      if (want !== this.animState && this.actions[want]) {
        if (want === 'death') { const a = this.actions.death; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        this._crossTo(want);
      }
      this.mixer.update(dt);
      if (this.model) this._tickModelPose(dt, t, want, dead); // depois do mixer: a pose de tombar/balanço vence o clipe
      return;
    }
    if (this.custom) {
      if (want !== this.animState) { this.animState = want; this.animTime = 0; }
      this.animTime += dt;
      return;
    }
    if (this.model) { this._tickModelPose(dt, t, want, dead); return; }
    const m = this.e.media || {};
    if (m.type !== 'spritesheet' && m.type !== 'sequence') return;
    if (want !== this.animState) {
      const has = m.type === 'sequence' ? !!this.seqTextures?.[want] : !!this._animDef(want);
      if (has) { this.animState = want; this.animTime = 0; }
      else if (this.animState !== 'idle' && !this.oneShot) { this.animState = 'idle'; this.animTime = 0; }
    }
    this.animTime += dt;
    let from, to, fps, loop;
    if (m.type === 'sequence') {
      const list = this.seqTextures?.[this.animState] || this.seqTextures?.idle || [];
      const def = m.animations?.[this.animState] || {};
      from = 0; to = Math.max(0, list.length - 1); fps = def.fps || m.fps || 12; loop = def.loop ?? (this.animState === 'idle' || this.animState === 'walk');
    } else {
      const def = this._animDef(this.animState) || this._animDef('idle');
      from = def.from ?? 0; to = def.to ?? from; fps = def.fps || m.fps || 12; loop = def.loop ?? (this.animState === 'idle' || this.animState === 'walk');
    }
    const count = to - from + 1;
    let f = Math.floor(this.animTime * fps);
    if (f >= count) {
      if (loop) f %= count;
      else {
        f = count - 1;
        if (this.oneShot && this.animState !== 'death') { this.oneShot = false; this.animState = 'idle'; this.animTime = 0; }
      }
    }
    this._setFrame(from + f);
  }

  // ---------------------------------------------------------------- quadro a quadro
  tick(dt, t, camera) {
    // interpolação suave da posição (movimento remoto e queda por gravidade)
    if (this.fall) {
      this.fall.v -= 9.81 * dt;
      this.displayPos.x += (this.targetPos.x - this.displayPos.x) * Math.min(1, dt * 12);
      this.displayPos.z += (this.targetPos.z - this.displayPos.z) * Math.min(1, dt * 12);
      this.displayPos.y += this.fall.v * dt;
      if (this.displayPos.y <= this.targetPos.y) {
        this.displayPos.y = this.targetPos.y;
        if (Math.abs(this.fall.v) > 2.5) { this.fall.v = -this.fall.v * 0.25; this.ctx.onLand?.(this); }
        else this.fall = null;
      }
    } else if (!this.dragging) {
      const k = Math.min(1, dt * 10);
      const d = this.displayPos.distanceTo(this.targetPos);
      if (d > 0.001) {
        if (d > 0.01) this.lastMoveTime = t;
        this.displayPos.lerp(this.targetPos, d > 30 ? 1 : k);
      }
    }
    this.root.position.copy(this.displayPos);
    this._tickSteps();

    // orientação do billboard
    const mode = this.e.billboard || 'y';
    if (this.mesh) {
      if (mode === 'spherical') {
        this.body.rotation.set(0, 0, 0);
        this.mesh.quaternion.copy(camera.quaternion);
      } else if (mode === 'y') {
        camera.getWorldPosition(_v);
        this.mesh.rotation.set(0, Math.atan2(_v.x - this.displayPos.x, _v.z - this.displayPos.z), 0);
        this.body.rotation.set(0, 0, 0);
      } else {
        this.body.rotation.set(0, -(this.e.facing || 0), 0);
      }
    } else if (this.model) {
      const target = -(this.e.facing || 0) + Math.PI / 2;
      let cur = this.body.rotation.y;
      let diff = target - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.body.rotation.y = cur + diff * Math.min(1, dt * 10);
    }
    // V7 (4): longe e fora da tela, a mídia anima 1 quadro a cada 8 (com o tempo acumulado: velocidade, ciclo e pose
    // continuam certos quando ele volta à tela); perto ou na tela, todo quadro
    let adt = dt;
    if (TOKEN_LOD.on && this._offscreen(camera, t)) {
      this._skipDt = Math.min(0.5, (this._skipDt || 0) + dt);
      if (this._skipN === undefined) { const id = String(this.e.id || ''); this._skipN = (id.charCodeAt(0) + id.charCodeAt(id.length - 1)) % 8 || 0; } // espalha os NPCs pelos 8 quadros
      if (++this._skipN < 8) adt = -1;
      else { adt = this._skipDt; this._skipDt = 0; this._skipN = 0; }
    } else { if (this._skipDt) { adt = dt + this._skipDt; this._skipDt = 0; } this._skipN = undefined; }
    if (adt >= 0) {
      if (this.custom) { try { this.custom.tick?.(this, adt, t, camera); } catch (err) { console.warn('[token] mídia tick', err); } }
      else if (this.mesh && mode !== 'plane') this._updateSide(camera);
    }
    // nome/barras somem quando a câmera está colada no token (3ª pessoa, câmera cinematográfica)
    if (this.plate) {
      const d = camera.position.distanceTo(this.root.position);
      this.plate.material.opacity = Math.min(1, Math.max(0, (d - 2.6) / 2.4));
    }
    if (adt >= 0) this._tickAnimation(adt, t);

    // efeitos visuais de estado
    this.targetMarker.visible = this.targetedBy.length > 0;
    if (this.targetMarker.visible) this.targetMarker.rotation.y = t * 1.5;
    this.aura.visible = this.activeTurn;
    if (this.activeTurn) {
      this.aura.material.opacity = 0.6 + Math.sin(t * 4) * 0.25;
      this.beam.material.uniforms.time.value = t;
    }
    const hov = _hoverTokenId === this.e.id;
    this.baseMat.opacity = this.selected ? RING_SELECTED : hov ? RING_HOVER : RING_IDLE;
    if (this.selected) this.baseMat.color.setHex(this.baseColor).multiplyScalar(1.3 + Math.sin(t * 6) * 0.2);
    else this.baseMat.color.setHex(this.baseColor);
    if (this.superAura.visible) this.superAura.material.opacity = 0.12 + Math.sin(t * 3) * 0.08;
    if (this.light) animateLight(this.light, t);
    if (TOKEN_ADDONS.length) runAddons('tick', this, dt, t, camera);
  }

  /** V7 (4): longe da câmera e fora do campo de visão (frustum do quadro, calculado 1× por quadro)? */
  _offscreen(camera, t) {
    const p = this.displayPos, c = camera.position;
    const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, far = TOKEN_LOD.dist;
    if (dx * dx + dy * dy + dz * dz < far * far) return false;
    if (_frusT !== t) { _frusT = t; _frus.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    const h = this.e.size?.[1] ?? 1.7;
    _sph.center.set(p.x, p.y + h / 2, p.z);
    _sph.radius = Math.max(2, h) * 1.5;
    return !_frus.intersectsSphere(_sph);
  }

  /** Inicia queda com gravidade até a altura alvo. */
  startFall(fromY) {
    this.displayPos.y = fromY;
    this.fall = { v: 0 };
  }

  dispose() {
    runAddons('dispose', this);
    this._buildToken++;
    this._disposeMedia();
    if (this.light) this.ctx.unregisterLight?.(this.light);
    this.plateTex.dispose();
    this.plate.material.dispose();
    for (const m of [this.baseRing, this.disc, this.targetMarker, this.aura, this.beam, this.superAura]) { m.geometry.dispose(); m.material.dispose(); }
    this.root.removeFromParent();
  }
}

function roundRect(c, x, y, w, h, r) {
  w = Math.max(0, w);
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
