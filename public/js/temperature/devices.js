// V5 (pacote O, item 107) — aparelhos de climatização (categoria "Climatização" do catálogo):
//   ar-condicionado split (parede, só com controle remoto), ar-condicionado portátil (botões no aparelho),
//   aquecedor a óleo e aquecedor de resistência (barras que acendem).
// interact = { type: 'climate', device: 'ac'|'heater', state: 'on'|'off', set (°C), mode ('cool'|'heat'|'fan'),
//              remote (só com controle), radius?, power? } → server/mods/temperature.js.
// Ligado/desligado só por visibilidade/rotação e UVs do visor (nenhum material troca de variante; nada por aparelho).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { PI, std, glow, M, grp, CM, part, liveEntity, box, cyl } from '../build/kit3d.js';

export const isOn = e => e?.interact?.state === 'on' && e?.powered !== false;

// Visor de LED: UM atlas e UM material para todos os aparelhos (16°…30° + apagado, numa grade 4×4); cada visor é um
// plano de 4 vértices e o número muda trocando as UVs da geometria (sem material/textura por aparelho).
const DIG = { min: 16, max: 30 };
const _mats = new Map();
function displayMat(color) {
  let m = _mats.get(color);
  if (m) return m;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0f12'; g.fillRect(0, 0, 256, 128);
  g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0; k <= DIG.max - DIG.min; k++) {
    const cx = (k % 4) * 64 + 32, cy = Math.floor(k / 4) * 32 + 17;
    g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 6;
    g.fillText(`${DIG.min + k}°`, cx, cy);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  m.userData.shared = true;
  _mats.set(color, m);
  return m;
}
/** Visor: { draw(on, °C), mesh, dispose } — draw só mexe nas UVs quando o valor muda. */
function display(parent, w, h, x, y, z, color = '#7fd8ff') {
  const geo = new THREE.PlaneGeometry(w, h);
  const m = M(parent, geo, displayMat(color), x, y, z);
  m.castShadow = false; m.receiveShadow = false;
  const uv = geo.attributes.uv;
  let key = null;
  const draw = (on, val) => {
    const k = on ? Math.max(DIG.min, Math.min(DIG.max, Math.round(Number(val) || 20))) : -1;
    if (k === key) return;
    key = k;
    const cell = k < 0 ? 15 : k - DIG.min; // célula 15 = apagado (vazia)
    const u0 = (cell % 4) / 4, u1 = u0 + 0.25, v1 = 1 - Math.floor(cell / 4) / 4, v0 = v1 - 0.25;
    // PlaneGeometry: vértices (−,+) (+,+) (−,−) (+,−)
    uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  };
  draw(false, 0);
  return { draw, mesh: m, dispose: () => geo.dispose() };
}
/** Cilindro deitado (centro em x,y,z) dentro de um fill de colored(): eixo 'x' ou 'z'. */
const hc = (add, r, len, color, x, y, z, ax = 'x', s = 12) => { const g = new THREE.CylinderGeometry(r, r, len, s); g.userData.temp = true; add(g, color, x, y, z, ax === 'z' ? PI / 2 : 0, 0, ax === 'x' ? PI / 2 : 0); };
const setTxt = e => Number(e?.interact?.set ?? 20);

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
/** Peças pequenas não projetam sombra (menos passadas nos mapas de sombra). */
const noShadow = (...gs) => { for (const g of gs) g.traverse(o => { o.castShadow = false; }); };

// ======================== AR-CONDICIONADO SPLIT (parede, ~2,2 m de altura)
def('ac-split', {
  label: 'Ar-condicionado split (parede)', category: 'Climatização', icon: '❄️', collider: 'none', surface: 'metal',
  interact: { type: 'climate', device: 'ac', state: 'off', mode: 'cool', set: 20, remote: true },
  build: (p, ctx) => {
    const root = grp();
    const Y = p.y ?? 2.2;
    const body = p.color || '#f2f3f1';
    CM(root, 'acs-body', (add, k) => {
      k.box(0.92, 0.3, 0.2, body, 0, Y, -0.02);                    // corpo (z −0,12..0,08)
      hc(add, 0.05, 0.92, body, 0, Y + 0.25, 0.04, 'x', 16);        // quina de cima arredondada
      k.box(0.9, 0.24, 0.02, '#fafbf9', 0, Y + 0.05, 0.09);         // painel da frente
      k.box(0.9, 0.012, 0.16, '#d9dbd8', 0, Y + 0.3, -0.04);        // tampa de cima (grade)
      for (let i = 0; i < 14; i++) k.box(0.008, 0.008, 0.14, '#b9bcb8', -0.42 + i * 0.065, Y + 0.312, -0.04);
      k.box(0.94, 0.02, 0.04, '#e3e5e2', 0, Y - 0.01, -0.11);       // suporte na parede
      k.box(0.06, 0.012, 0.004, '#9fa3a0', 0.38, Y + 0.08, 0.101);  // logotipo
    }, 0.35, 0.05);
    // aleta (abre ligado)
    const flap = part(grp());
    flap.position.set(0, Y + 0.03, 0.085);
    M(flap, box(0.78, 0.008, 0.07), std('#e9ebe8', 0.4), 0, 0, 0.035);
    root.add(flap);
    // LEDs
    const ledOn = part(grp()), ledOff = part(grp());
    M(ledOn, cyl(0.006, 0.006, 0.004, 8), glow('#5ff0a0', 3), -0.3, Y + 0.12, 0.102, PI / 2);
    M(ledOff, cyl(0.006, 0.006, 0.004, 8), std('#2a3a30', 0.5), -0.3, Y + 0.12, 0.102, PI / 2);
    root.add(ledOn, ledOff);
    noShadow(flap, ledOn, ledOff);
    const disp = display(root, 0.09, 0.045, 0.25, Y + 0.13, 0.1015);
    let a = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const on = isOn(e);
      ledOn.visible = on; ledOff.visible = !on;
      disp.draw(on, setTxt(e));
      const target = on ? (e.interact?.mode === 'fan' ? 0.5 : 0.85) : 0;
      if (a === null) a = target;
      a += (target - a) * Math.min(1, (dt || 0.016) * 2.5);
      // aleta balança devagar quando ligado (vai e vem)
      const sw = on ? Math.sin(performance.now() / 1000 * 0.6) * 0.12 : 0;
      flap.rotation.x = a + sw * a;
    };
    root.userData.animated = true;
    return { object: root, tick, dispose: disp.dispose };
  },
});

// ======================== AR-CONDICIONADO PORTÁTIL (chão, botões no próprio aparelho)
def('ac-portable', {
  label: 'Ar-condicionado portátil', category: 'Climatização', icon: '❄️', collider: 'box', surface: 'metal',
  interact: { type: 'climate', device: 'ac', state: 'off', mode: 'cool', set: 22, remote: false, radius: 5, power: 9 },
  build: (p, ctx) => {
    const root = grp();
    const body = p.color || '#eceeeb';
    CM(root, 'acp-body', (add, k) => {
      k.box(0.44, 0.74, 0.36, body, 0, 0.05, 0);
      k.box(0.42, 0.02, 0.34, '#d0d3cf', 0, 0.79, 0);
      k.box(0.36, 0.32, 0.012, '#c9ccc8', 0, 0.36, 0.182);         // grade da frente
      for (let i = 0; i < 9; i++) k.box(0.34, 0.01, 0.014, '#a9aca8', 0, 0.38 + i * 0.033, 0.19);
      k.box(0.3, 0.06, 0.012, '#d9dcd8', 0, 0.12, 0.182);
      for (const x of [-0.17, 0.17]) for (const z of [-0.13, 0.13]) hc(add, 0.025, 0.03, '#2a2c2e', x, 0.025, z, 'x', 10);
      hc(add, 0.07, 0.06, '#d4d6d2', 0, 0.58, -0.2, 'z', 16);         // saída da mangueira
    }, 0.4, 0.05);
    CM(root, 'acp-hose', add => { for (let i = 0; i < 10; i++) hc(add, 0.068, 0.05, i % 2 ? '#bfc2be' : '#d6d8d4', 0, 0.58, -0.26 - i * 0.055, 'z', 12); }, 0.6);
    const ledOn = part(grp()), ledOff = part(grp());
    M(ledOn, box(0.03, 0.008, 0.01), glow('#7fd8ff', 3), -0.14, 0.775, 0.17);
    M(ledOff, box(0.03, 0.008, 0.01), std('#2a3038', 0.5), -0.14, 0.775, 0.17);
    root.add(ledOn, ledOff);
    noShadow(ledOn, ledOff);
    const disp = display(root, 0.1, 0.05, 0.08, 0.805, 0.06, '#7fd8ff');
    disp.mesh.rotation.x = -PI / 2 + 0.25; // visor em cima, inclinado
    const tick = () => { const e = liveEntity(ctx); const on = isOn(e); ledOn.visible = on; ledOff.visible = !on; disp.draw(on, setTxt(e)); };
    root.userData.animated = true;
    return { object: root, tick, dispose: disp.dispose };
  },
});

// ======================== AQUECEDOR A ÓLEO (radiador com aletas)
def('heater-oil', {
  label: 'Aquecedor a óleo', category: 'Climatização', icon: '♨️', collider: 'box', surface: 'metal',
  interact: { type: 'climate', device: 'heater', state: 'off', set: 24, remote: false, radius: 4, power: 10 },
  build: (p, ctx) => {
    const root = grp();
    const body = p.color || '#e9e7e2';
    CM(root, 'heo-body', (add, k) => {
      for (let i = 0; i < 9; i++) {
        const x = -0.28 + i * 0.07;
        k.box(0.035, 0.52, 0.17, body, x, 0.1, 0);
        hc(add, 0.0175, 0.17, body, x, 0.62, 0, 'z', 10);
      }
      k.box(0.6, 0.03, 0.05, '#cfcdc7', 0, 0.1, 0);                 // tubo de baixo
      k.box(0.12, 0.12, 0.1, '#d8d6d0', 0.36, 0.42, 0);             // caixa de controle
      for (const x of [-0.24, 0.24]) { k.box(0.04, 0.06, 0.3, '#3a3b3d', x, 0.04, 0); for (const z of [-0.13, 0.13]) hc(add, 0.025, 0.02, '#2a2c2e', x, 0.025, z, 'x', 10); }
      hc(add, 0.022, 0.02, '#3a3b3d', 0.36, 0.47, 0.055, 'z', 12);     // botão
    }, 0.35, 0.15);
    const ledOn = part(grp()), ledOff = part(grp());
    M(ledOn, cyl(0.007, 0.007, 0.006, 8), glow('#ff6a2a', 3), 0.36, 0.39, 0.052, PI / 2);
    M(ledOff, cyl(0.007, 0.007, 0.006, 8), std('#3a2a26', 0.5), 0.36, 0.39, 0.052, PI / 2);
    root.add(ledOn, ledOff);
    noShadow(ledOn, ledOff);
    const tick = () => { const on = isOn(liveEntity(ctx)); ledOn.visible = on; ledOff.visible = !on; };
    root.userData.animated = true;
    return { object: root, tick };
  },
});

// ======================== AQUECEDOR DE RESISTÊNCIA (barras incandescentes)
def('heater-panel', {
  label: 'Aquecedor elétrico (resistência)', category: 'Climatização', icon: '♨️', collider: 'box', surface: 'metal',
  interact: { type: 'climate', device: 'heater', state: 'off', set: 26, remote: false, radius: 4, power: 12 },
  build: (p, ctx) => {
    const root = grp();
    CM(root, 'hep-body', (add, k) => {
      k.cyl(0.16, 0.18, 0.03, '#2b2d30', 0, 0, 0, 20);              // base
      k.cyl(0.018, 0.018, 0.42, '#3a3d40', 0, 0.03, 0, 8);          // haste
      k.box(0.44, 0.5, 0.06, '#33363a', 0, 0.42, -0.05);            // refletor (fundo)
      k.box(0.46, 0.03, 0.12, '#3a3d40', 0, 0.92, 0);
      k.box(0.46, 0.03, 0.12, '#3a3d40', 0, 0.42, 0);
      for (const x of [-0.22, 0.22]) k.box(0.02, 0.5, 0.12, '#3a3d40', x, 0.42, 0);
      for (let i = 0; i < 7; i++) k.box(0.008, 0.5, 0.008, '#8a8d90', -0.18 + i * 0.06, 0.42, 0.055); // grade
    }, 0.45, 0.6);
    const hot = part(grp()), cold = part(grp());
    for (let i = 0; i < 3; i++) {
      M(hot, cyl(0.014, 0.014, 0.38, 10), glow('#ff5a1a', 4, '#3a0e04'), 0, 0.53 + i * 0.13, 0.01, 0, 0, PI / 2);
      M(cold, cyl(0.014, 0.014, 0.38, 10), std('#6d6f72', 0.4, 0.6), 0, 0.53 + i * 0.13, 0.01, 0, 0, PI / 2);
    }
    root.add(hot, cold);
    noShadow(hot, cold);
    let k = null;
    const tick = dt => {
      const on = isOn(liveEntity(ctx));
      // as barras esquentam aos poucos (escala de visibilidade, sem trocar material)
      const target = on ? 1 : 0;
      if (k === null) k = target;
      k += (target - k) * Math.min(1, (dt || 0.016) * 1.5);
      hot.visible = k > 0.35; cold.visible = !hot.visible;
    };
    root.userData.animated = true;
    return { object: root, tick };
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const CLIMATE_IDS = Object.keys(DEFS);
/** É um aparelho de climatização? */
export const isClimate = e => e?.kind === 'prop' && e.interact?.type === 'climate';
