// Utilidades do pacote "Ações do personagem": estado compartilhado, token ativo do usuário,
// pedidos ao servidor e sons sintetizados (gole, mordida, soco, tapa, queda do corpo…).
import * as THREE from 'three';

export const SEATED = new Set(['sit', 'sit_floor']);
export const LYING = new Set(['lie', 'sleep']);
/** Poses de "descanso": andar faz o personagem levantar/sair. */
export const RESTING = new Set(['sit', 'sit_floor', 'lie', 'sleep', 'hidden']);

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const r3 = n => Math.round(n * 1000) / 1000;
export const tokenH = e => e?.size?.[1] ?? 1.6;
export const flatDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Estado do pacote (um por aplicação). */
export const B = {
  app: null,
  jumps: new Map(),        // tokenId → pulo em 3ª pessoa (só no cliente que controla)
  carriers: new Map(),     // tokenId/propId carregado → view de quem carrega (recalculado por quadro)
  busy: new Set(),         // tokens com ação em andamento (evita cliques duplos)
  suppressStand: new Set(),// mudanças de posição feitas pelas próprias ações (não levantam o token)
  scripts: new Map(),      // tokenId → movimento roteirizado local (pular janela, subir no topo, tropeçar…)
  climbs: new Map(),       // tokenId → escalada em andamento (só no cliente que controla)
  trips: new Map(),        // tokenId → instante (ms) em que o tombo de bêbado acaba (bloqueio local)
  tripView: new Map(),     // tokenId → { t, dur } tombo visível (todos os clientes)
  hooks: {},               // ganchos entre arquivos do pacote (escalada, janela, modo de andar, embriaguez)
};

/** Escrita de automação (fôlego, estado de escalada…): vai direto ao servidor, fora do desfazer (Ctrl+Z). */
export function rawUpdate(app, id, changes) {
  return app.socket.request('entity.update', { sceneId: app.store.viewSceneId, id, changes }).catch(err => { console.warn('[ações]', err.message); });
}

/**
 * V9 (2.1h): a 3ª pessoa só grava a posição 250 ms depois de parar (temporizador do núcleo). Antes de sentar/encostar/deitar/dançar, grava JÁ
 * e cancela o temporizador: senão cliente e servidor partem de onde o token parou da ÚLTIMA vez (pode ser do outro lado de uma esquina:
 * "tem uma parede no caminho") e a gravação atrasada ainda desfaz a postura recém-aplicada.
 */
export async function flushMove(app, id) {
  const v = app.scenes.view(id);
  if (!v?.dragging || app.cameras.mode !== 'follow' || app.cameras.followTarget !== v || B.jumps.has(id) || B.climbs.has(id) || B.scripts.has(id)) return;
  clearTimeout(app.interaction._followCommit); clearTimeout(v._actCommit);
  v.dragging = false;
  await app.store.moveToken(id, v.displayPos.toArray().map(r3), v.e.facing).catch(() => { });
}

/** Em veículo ou montaria (o pacote C cuida da pose e da animação). */
export const inVehicle = e => !!(e?.vehicleId || e?.mountId);

/** Posição exibida (ou salva) de uma entidade como array. */
export function posOf(app, id) {
  const v = app.scenes.view(id);
  if (v?.displayPos) return v.displayPos.toArray();
  if (v?.root && v.e?.kind !== 'token') return v.root.position.toArray();
  return app.store.entity(id)?.position?.slice() || null;
}

/**
 * Token que age pelo usuário: o da 3ª pessoa → o selecionado que ele controla → (jogador) o seu token
 * mais perto de `near`. Mestre sem seleção: null.
 */
export function actingToken(app, { exclude = null, near = null } = {}) {
  const it = app.interaction, st = app.store;
  const f = app.cameras.mode === 'follow' ? app.cameras.followTarget?.e : null;
  if (f && f.id !== exclude && it.canControl(f)) return f;
  const sel = it.selectedEntities().filter(e => e.kind === 'token' && e.id !== exclude && it.canControl(e));
  if (sel.length) return sel[0];
  if (st.isGM || st.isSpectator) return null;
  const mine = st.myTokens().filter(e => e.id !== exclude && !e.locked);
  if (!mine.length) return null;
  if (near) mine.sort((a, b) => flatDist(a.position, near) - flatDist(b.position, near));
  return mine[0];
}

/** Pedido ao servidor (handlers de server/mods/actions.js) com aviso de erro. */
export async function req(app, type, payload = {}) {
  try { return await app.socket.request(type, { sceneId: app.store.viewSceneId, ...payload }); }
  catch (err) { app.toast(err.message, 'error'); throw err; }
}

/** Atualiza o token marcando que a mudança de posição veio de uma ação (não faz levantar). */
export function updateToken(app, id, changes) {
  if ('position' in changes) { B.suppressStand.add(id); setTimeout(() => B.suppressStand.delete(id), 1500); }
  return app.store.updateEntity(id, changes);
}

/** Usuários jogadores donos do token (direto ou pela ficha). */
export function playerOwners(app, e) {
  const st = app.store, users = st.state?.users || {};
  const ids = [...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])];
  return [...new Set(ids)].filter(id => users[id]?.role === 'player');
}

/** Sou dono "de verdade" (não pelo papel de mestre)? */
export const ownsStrict = (app, e) => !!e && !!app.store.user && app.store.ownsEntityStrict(e);

// ---------------------------------------------------------------- texturas de emoji (cache)
const _emoji = new Map();
export function emojiTexture(ch) {
  let t = _emoji.get(ch);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(ch, 64, 70);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _emoji.set(ch, t);
  return t;
}

/** Balão de emoji (sprite) com fundo arredondado — para reações e emotes. */
const _bubble = new Map();
export function bubbleTexture(ch) {
  let t = _bubble.get(ch);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 144;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath(); g.roundRect(8, 8, 112, 104, 30); g.fill();
  g.beginPath(); g.moveTo(50, 110); g.lineTo(64, 136); g.lineTo(78, 110); g.closePath(); g.fill();
  g.font = '72px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(ch, 64, 64);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _bubble.set(ch, t);
  return t;
}

// ---------------------------------------------------------------- sons sintetizados
let _noise = null;
function noiseBuffer(ctx) {
  if (_noise && _noise.sampleRate === ctx.sampleRate) return _noise;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (_noise = b);
}

/** Toca um som curto sintetizado: gulp, crunch, punch, slap, thud, rustle, splash, grab, throw, land. */
export function synth(app, name, position = null, volume = 1) {
  const audio = app.audio, ctx = audio?.context;
  if (!ctx || ctx.state !== 'running') return;
  // registro de sons do mestre (V5): "acao.<nome>" — arquivo, volume ou mudo
  if (audio.sfxHook) { const k = audio.sfxHook('acao', name, { position: position || undefined, volume: 0.6 * volume, refDistance: 2, maxDistance: 60 }); if (!k) return; volume *= k; }
  const t = ctx.currentTime + 0.005;
  const out = ctx.createGain();
  out.gain.value = 0.6 * volume;
  const dest = audio.buses?.effects || ctx.destination;
  if (position) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.maxDistance = 60; p.rolloffFactor = 1.2;
    if (p.positionX) { p.positionX.value = position[0]; p.positionY.value = position[1]; p.positionZ.value = position[2]; } else p.setPosition(...position);
    out.connect(p); p.connect(dest);
  } else out.connect(dest);
  const nb = noiseBuffer(ctx);
  const noise = (at, len, type, f0, f1, g0, q = 1) => {
    const s = ctx.createBufferSource(); s.buffer = nb;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(g0, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, at + len);
    s.connect(f); f.connect(g); g.connect(out); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.05);
  };
  const tone = (at, len, type, f0, f1, g0) => {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(g0, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, at + len);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.05);
  };
  switch (name) {
    case 'gulp': tone(t, 0.16, 'sine', 420, 140, 0.5); noise(t, 0.08, 'lowpass', 900, 300, 0.12); break;
    case 'crunch': for (let i = 0; i < 4; i++) noise(t + i * 0.035, 0.05, 'bandpass', 2600 - i * 300, 1500, 0.35, 2); break;
    case 'punch': tone(t, 0.18, 'sine', 140, 45, 0.9); noise(t, 0.09, 'lowpass', 1800, 200, 0.6); break;
    case 'slap': noise(t, 0.06, 'highpass', 2200, 1800, 0.9, 0.7); noise(t + 0.004, 0.12, 'bandpass', 1200, 700, 0.4, 1.5); break;
    case 'thud': tone(t, 0.35, 'sine', 90, 35, 1); noise(t, 0.25, 'lowpass', 600, 80, 0.7); break;
    case 'rustle': for (let i = 0; i < 6; i++) noise(t + i * 0.09 + Math.random() * 0.04, 0.12, 'bandpass', 3500, 2500, 0.18, 0.8); break;
    case 'splash': noise(t, 0.4, 'bandpass', 1800, 500, 0.5, 0.6); noise(t + 0.05, 0.25, 'highpass', 4000, 2500, 0.2); break;
    case 'grab': noise(t, 0.1, 'bandpass', 1500, 900, 0.5, 1); tone(t, 0.08, 'triangle', 220, 120, 0.25); break;
    case 'throw': noise(t, 0.28, 'bandpass', 600, 2200, 0.35, 1.2); break;
    case 'land': tone(t, 0.12, 'sine', 120, 60, 0.5); noise(t, 0.1, 'lowpass', 1200, 200, 0.4); break;
    case 'pop': tone(t, 0.08, 'sine', 600, 900, 0.4); break;
    case 'yell': tone(t, 0.42, 'sawtooth', 300, 210, 0.2); noise(t, 0.42, 'bandpass', 900, 700, 0.5, 4); noise(t, 0.42, 'bandpass', 2300, 1700, 0.25, 5); break; // V9 (3.1): grito de quem persegue
    // V8 (2.1g): sons dos ataques de animais (sintetizados, posicionais)
    case 'whinny': // relincho (dois gritos agudos que sobem e caem) + o impacto do coice
      tone(t, 0.34, 'sawtooth', 520, 1250, 0.22); tone(t + 0.3, 0.42, 'sawtooth', 1250, 640, 0.2); noise(t, 0.5, 'bandpass', 1800, 900, 0.07, 1.4);
      tone(t + 0.36, 0.2, 'sine', 110, 40, 0.8); noise(t + 0.36, 0.14, 'lowpass', 900, 160, 0.5); break;
    case 'growl': tone(t, 0.55, 'sawtooth', 95, 62, 0.3); tone(t, 0.55, 'square', 47, 40, 0.14); noise(t, 0.55, 'bandpass', 420, 240, 0.28, 1.8); break;
    case 'roar': tone(t, 0.75, 'sawtooth', 150, 70, 0.36); tone(t + 0.05, 0.7, 'sawtooth', 112, 55, 0.22); noise(t, 0.75, 'bandpass', 700, 260, 0.34, 0.9); noise(t + 0.4, 0.2, 'lowpass', 1000, 180, 0.4); break;
    case 'bite': noise(t, 0.06, 'highpass', 2600, 2000, 0.8, 0.8); noise(t + 0.07, 0.05, 'highpass', 3000, 2200, 0.6, 0.8); tone(t, 0.2, 'sine', 130, 60, 0.5); break;
    case 'trumpet': tone(t, 0.5, 'sawtooth', 320, 560, 0.3); tone(t + 0.4, 0.45, 'sawtooth', 560, 360, 0.28); noise(t, 0.8, 'bandpass', 1500, 900, 0.1, 1.2); tone(t + 0.45, 0.3, 'sine', 80, 32, 0.9); noise(t + 0.45, 0.25, 'lowpass', 600, 80, 0.6); break;
    default: break;
  }
}
