// Zonas da comunicação (pacote H):
//  - `signal` (pedido 77): entidade nova — zona que BLOQUEIA, dá INTERFERÊNCIA ou GARANTE sinal de
//    rádio e/ou celular. A cena tem um padrão (scene.comms.radio / scene.comms.phone: true = tem sinal).
//  - Ambiente de voz (pedido 75): zonas `reverb` ganham `voice: { preset, wet }` (eco da voz próprio,
//    ex.: caverna, masmorra, cânion); a cena tem `scene.comms.voicePreset/voiceWet` como padrão.
// Ferramentas do mestre: 📶 desenhar zona de sinal · 🗣️ desenhar zona de voz.
import * as THREE from 'three';
import { registerEntityKind, createEntity } from '../shared/entities.js';
import { registerViewClass } from '../engine/sceneManager.js';
import { iconSprite } from '../engine/entities/miscViews.js';
import { h, openWindow, closeWindow, buildForm, confirm } from '../ui/dom.js';
import { debounce, setPath } from '../core/util.js';
import { VOICE_ENVS, VOICE_ENV, ENGINE_TO_VOICE } from './voiceFx.js';

export const SIGNAL_MODES = [
  ['none', '— não afeta'],
  ['block', '📵 Sem sinal (bloqueia)'],
  ['interference', '⚡ Interferência (chiado, falhas)'],
  ['signal', '📶 Com sinal (antena, mesmo se a cena não tiver)'],
];
const MODE_COLOR = { block: 0xff4d6d, interference: 0xffa630, signal: 0x3ddc84, none: 0x8890a0 };
const MODE_ICON = { block: '📵', interference: '⚡', signal: '📶', none: '📡' };

export const signalDefaults = () => ({
  name: 'Zona de sinal', shape: 'box', size: [10, 4, 10],
  radio: 'block', phone: 'block', strength: 0.6, color: '#ff5a7a',
});
registerEntityKind('signal', signalDefaults, 'Zona de sinal');

// ------------------------------------------------------------------ view (só o mestre vê o volume)
const geoCache = new Map();
function zoneGeo(shape) {
  let g = geoCache.get(shape);
  if (!g) {
    const geo = shape === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 40) : new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    g = { geo, edges: new THREE.EdgesGeometry(geo, 30) };
    geo.userData.shared = true; g.edges.userData.shared = true;
    geoCache.set(shape, g);
  }
  return g;
}
const matCache = new Map();
function zoneMats(color) {
  let m = matCache.get(color);
  if (!m) {
    m = {
      fill: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      line: new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, toneMapped: false }),
    };
    m.fill.userData.shared = true; m.line.userData.shared = true;
    matCache.set(color, m);
  }
  return m;
}

export class SignalView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.helper = new THREE.Group();
    this.helper.userData.helper = true;
    this.helper.userData.noAO = true;
    this.root.add(this.helper);
    this.e = e;
    this.update(e);
  }
  get pickables() { return this.helper.visible && this.fill ? [this.fill] : []; }
  update(e) {
    this.e = e;
    this.root.position.set(...(e.position || [0, 0, 0]));
    this.root.rotation.set(0, e.rotation?.[1] || 0, 0);
    const [sx, sy, sz] = e.size || [10, 4, 10];
    const mode = e.radio !== 'none' ? e.radio : e.phone;
    const color = MODE_COLOR[mode] ?? MODE_COLOR.none;
    const g = zoneGeo(e.shape === 'cylinder' ? 'cylinder' : 'box');
    const mats = zoneMats(color);
    if (!this.fill) {
      this.fill = new THREE.Mesh(g.geo, mats.fill);
      this.lines = new THREE.LineSegments(g.edges, mats.line);
      this.helper.add(this.fill, this.lines);
    }
    this.fill.geometry = g.geo; this.lines.geometry = g.edges;
    this.fill.material = mats.fill; this.lines.material = mats.line;
    const sxz = e.shape === 'cylinder' ? [sx, sx] : [sx, sz];
    this.fill.scale.set(sxz[0], sy, sxz[1]);
    this.lines.scale.copy(this.fill.scale);
    const icon = `${MODE_ICON[e.radio] || '📡'}${e.radio === e.phone ? '' : MODE_ICON[e.phone] || ''}`;
    if (this.iconKey !== icon) {
      if (this.icon) { this.helper.remove(this.icon); this.icon.material.dispose(); }
      this.icon = iconSprite(MODE_ICON[mode] || '📡', 0.55, { bg: 'rgba(30,20,40,0.75)' });
      this.helper.add(this.icon);
      this.iconKey = icon;
    }
    this.icon.position.set(0, sy + 0.35, 0);
    this.fill.userData.entityId = e.id; this.lines.userData.entityId = e.id; this.icon.userData.entityId = e.id;
  }
  dispose() {
    if (this.icon) this.icon.material.dispose();
    this.root.removeFromParent();
  }
}
registerViewClass('signal', SignalView);

/** O ponto está dentro da zona (caixa/cilindro, com giro em Y)? */
export function zoneContains(e, p) {
  const [sx, sy, sz] = e.size || [10, 4, 10];
  const lx = p[0] - e.position[0], ly = p[1] - e.position[1], lz = p[2] - e.position[2];
  if (ly < -0.5 || ly > sy + 0.5) return false;
  const ry = -(e.rotation?.[1] || 0);
  const c = Math.cos(ry), s = Math.sin(ry);
  const x = lx * c + lz * s, z = -lx * s + lz * c;
  if (e.shape === 'cylinder') return x * x + z * z <= (sx / 2) ** 2;
  return Math.abs(x) <= sx / 2 && Math.abs(z) <= sz / 2;
}

// ------------------------------------------------------------------ consultas
/**
 * Qualidade do sinal (0..1) de 'radio' | 'phone' num ponto da cena vista. 0 = sem sinal,
 * 0..1 = interferência, 1 = limpo. Vale a menor zona que contém o ponto e afeta esse aparelho.
 */
export function signalAt(app, type, pos, scene = app.store.scene) {
  const base = scene?.comms?.[type] === false ? 0 : 1;
  if (!pos || !scene) return base;
  let best = null, bestVol = Infinity;
  for (const e of zonesOf(app, scene)) {
    const mode = e[type];
    if (!mode || mode === 'none' || !zoneContains(e, pos)) continue;
    const s = e.size || [10, 4, 10];
    const vol = (e.shape === 'cylinder' ? Math.PI * (s[0] / 2) ** 2 : s[0] * s[2]) * s[1];
    if (vol < bestVol) { bestVol = vol; best = e; }
  }
  if (!best) return base;
  const mode = best[type];
  if (mode === 'block') return 0;
  if (mode === 'signal') return 1;
  if (mode === 'interference') return Math.max(0.08, Math.min(0.95, 1 - (Number(best.strength) || 0.6)));
  return base;
}

// cache das zonas de sinal por cena (refeito quando muda alguma)
let _zCache = { scene: null, list: [], dirty: true };
export function zonesOf(app, scene = app.store.scene) {
  if (_zCache.dirty || _zCache.scene !== scene) {
    _zCache = { scene, list: Object.values(scene?.entities || {}).filter(e => e.kind === 'signal'), dirty: false };
  }
  return _zCache.list;
}
export function invalidateZones() { _zCache.dirty = true; }

/** Ambiente de voz num ponto: zona `reverb` com voz configurada (ou o preset comum) → { preset, wet, eq } | null. */
export function voiceEnvAt(app, pos, scene = app.store.scene) {
  if (!scene) return null;
  let best = null, bestVol = Infinity;
  if (pos) {
    for (const e of reverbZonesOf(app, scene)) {
      const s = e.size || [8, 4, 8];
      const p = e.position || [0, 0, 0];
      if (Math.abs(pos[0] - p[0]) > s[0] / 2 || Math.abs(pos[2] - p[2]) > s[2] / 2 || pos[1] < p[1] - 0.5 || pos[1] > p[1] + s[1] + 0.5) continue;
      const vol = s[0] * s[1] * s[2];
      if (vol < bestVol) { bestVol = vol; best = e; }
    }
  }
  if (best) {
    if (best.voice?.enabled === false) return null;
    const id = best.voice?.preset || ENGINE_TO_VOICE[best.preset] || 'hall';
    const env = VOICE_ENV[id];
    return env ? { preset: id, wet: best.voice?.wet ?? Math.max(env.wet, best.wet ?? 0), eq: env.eq || null, zoneId: best.id } : null;
  }
  const sp = scene.comms?.voicePreset;
  if (sp && sp !== 'none' && VOICE_ENV[sp]) return { preset: sp, wet: scene.comms.voiceWet ?? VOICE_ENV[sp].wet, eq: VOICE_ENV[sp].eq || null, zoneId: null };
  return null;
}
let _rCache = { scene: null, list: [], dirty: true };
function reverbZonesOf(app, scene) {
  if (_rCache.dirty || _rCache.scene !== scene) _rCache = { scene, list: Object.values(scene?.entities || {}).filter(e => e.kind === 'reverb'), dirty: false };
  return _rCache.list;
}
export function invalidateReverb() { _rCache.dirty = true; }

// ------------------------------------------------------------------ ferramentas (mestre)
function rectTool(app, { id, icon, label, color, key, make, renderOptions }) {
  let drag = null, mesh = null;
  const it = app.interaction;
  const snap = p => (it.snapPoint ? it.snapPoint(p, 'vertex') : p);
  const ground = ndc => app.scenes.groundPoint(ndc)?.point?.clone() || null;
  const clean = () => { if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh = null; } drag = null; };
  return {
    id, icon, label, gm: true, key,
    renderOptions,
    onDeactivate: clean,
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const p = ground(ndc);
      if (!p) return;
      const s = snap(p);
      drag = { start: s.clone(), end: s.clone() };
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
      mesh.userData.noAO = true;
      mesh.position.copy(s).add(new THREE.Vector3(0, 0.05, 0));
      app.engine.scene.add(mesh);
    },
    onPointerMove(ev, ndc) {
      if (!drag) return;
      const p = ground(ndc);
      if (!p) return;
      drag.end.copy(snap(p));
      const s = drag.start, e = drag.end;
      mesh.position.set((s.x + e.x) / 2, s.y + 0.05, (s.z + e.z) / 2);
      mesh.scale.set(Math.max(0.1, Math.abs(e.x - s.x)), 1, Math.max(0.1, Math.abs(e.z - s.z)));
    },
    onPointerUp(ev) {
      if (!drag || ev.button !== 0) return clean();
      const s = drag.start, e = drag.end;
      let w = Math.abs(e.x - s.x), d = Math.abs(e.z - s.z);
      const center = [(s.x + e.x) / 2, s.y, (s.z + e.z) / 2];
      if (w < 0.5 || d < 0.5) { w = Math.max(w, 6); d = Math.max(d, 6); center[0] = s.x; center[2] = s.z; }
      clean();
      const ent = make(center, w, d);
      app.store.createEntity(ent).then(r => app.interaction.select?.(r.ids)).catch(err => app.toast(err.message, 'error'));
    },
  };
}

export function installZoneTools(app) {
  const opts = app.commsZoneOpts = { signalMode: 'block', signalDevices: 'both', voicePreset: 'cave' };
  const sel = (key, list, label) => h('label', h('span', label), h('select', { onchange: e => { opts[key] = e.target.value; } }, list.map(([v, l]) => h('option', { value: v, selected: opts[key] === v }, l))));
  app.interaction.registerTool(rectTool(app, {
    id: 'comms-signal', icon: '📶', label: 'Zona de sinal (rádio/celular)', color: 0xff4d6d,
    renderOptions: el => el.append(
      sel('signalMode', SIGNAL_MODES.slice(1), 'Efeito'),
      sel('signalDevices', [['both', 'Rádio e celular'], ['radio', 'Só rádio'], ['phone', 'Só celular']], 'Aparelhos'),
      h('span.hint', 'Arraste no chão. Só o mestre vê a zona.'),
    ),
    make: (center, w, d) => {
      const mode = opts.signalMode || 'block';
      const dev = opts.signalDevices || 'both';
      const lbl = SIGNAL_MODES.find(m => m[0] === mode)?.[1]?.replace(/^\S+\s/, '') || 'Zona';
      return createEntity('signal', {
        name: `${lbl}${dev === 'both' ? '' : dev === 'radio' ? ' (rádio)' : ' (celular)'}`,
        position: center, size: [w, 4, d],
        radio: dev === 'phone' ? 'none' : mode, phone: dev === 'radio' ? 'none' : mode,
      });
    },
  }));
  app.interaction.registerTool(rectTool(app, {
    id: 'comms-voicezone', icon: '🗣️', label: 'Zona de ambiente de voz (eco)', color: 0x55aaff,
    renderOptions: el => el.append(
      sel('voicePreset', VOICE_ENVS.filter(e => e.id !== 'none').map(e => [e.id, e.label]), 'Ambiente'),
      h('span.hint', 'Arraste no chão: a voz de quem estiver dentro ganha esse eco.'),
    ),
    make: (center, w, d) => {
      const env = VOICE_ENV[opts.voicePreset] || VOICE_ENV.cave;
      return createEntity('reverb', {
        name: 'Voz: ' + env.label.replace(/^\S+\s/, ''), position: center, size: [w, 4, d],
        preset: env.engine || 'hall', wet: Math.min(0.6, env.wet + 0.1), voice: { preset: env.id, wet: env.wet },
      });
    },
  }));
}

// ------------------------------------------------------------------ editores
function liveEditor(app, id, title, fields) {
  const e0 = app.store.entity(id);
  if (!e0) return;
  const wid = 'comms-zone-' + id;
  const view = JSON.parse(JSON.stringify(e0));
  const pending = {};
  const flush = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) app.store.updateEntity(id, ch).catch(err => app.toast(err.message, 'error'));
  }, 200);
  const form = buildForm(view, fields, (path, v) => { setPath(view, path, v); pending[path] = v; form.refresh(); flush(); });
  openWindow(wid, {
    title, width: 360,
    content: h('div.inspector', form, h('div.form-actions',
      h('button.danger', { onclick: async () => { if (await confirm('Excluir zona?', e0.name || '')) { app.store.deleteEntities([id]); closeWindow(wid); } } }, '🗑 Excluir'))),
  });
}

export function openSignalEditor(app, id) {
  liveEditor(app, id, '📶 Zona de sinal', [
    { path: 'name', label: 'Nome' },
    { path: 'radio', label: '📻 Rádio', type: 'select', options: SIGNAL_MODES },
    { path: 'phone', label: '📱 Celular', type: 'select', options: SIGNAL_MODES },
    { path: 'strength', label: 'Força da interferência', type: 'range', min: 0.05, max: 0.95, step: 0.05, show: o => o.radio === 'interference' || o.phone === 'interference' },
    { path: 'shape', label: 'Forma', type: 'select', options: [['box', 'Caixa'], ['cylinder', 'Cilindro']] },
    { path: 'size', label: 'Tamanho (x, altura, z)', type: 'vec3' },
    { path: 'position', label: 'Posição', type: 'vec3' },
    { path: 'rotation', label: 'Rotação (rad)', type: 'vec3', step: 0.05 },
  ]);
}

export function openVoiceZoneEditor(app, id) {
  const e = app.store.entity(id);
  if (!e) return;
  if (!e.voice) app.store.updateEntity(id, { voice: { preset: ENGINE_TO_VOICE[e.preset] || 'hall', wet: VOICE_ENV[ENGINE_TO_VOICE[e.preset] || 'hall'].wet } }).catch(() => {});
  setTimeout(() => liveEditor(app, id, '🗣️ Ambiente de voz', [
    { path: 'name', label: 'Nome' },
    { path: 'voice.preset', label: 'Ambiente da voz', type: 'select', options: VOICE_ENVS.map(v => [v.id, v.label]) },
    { path: 'voice.wet', label: 'Quantidade de eco', type: 'range', min: 0, max: 1, step: 0.05 },
    { path: 'preset', label: 'Ambiente dos outros sons', type: 'select', options: [['cave', 'Caverna'], ['carpet', 'Sala acarpetada'], ['metal', 'Corredor metálico'], ['hall', 'Salão'], ['bathroom', 'Banheiro'], ['forest', 'Floresta']] },
    { path: 'size', label: 'Tamanho (x, altura, z)', type: 'vec3' },
    { path: 'position', label: 'Posição', type: 'vec3' },
  ]), e.voice ? 0 : 250);
}
