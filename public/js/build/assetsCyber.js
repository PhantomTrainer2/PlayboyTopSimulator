// Objetos cyberpunk (pacote G, pedido 8): arranha-céus de fundo com janelas acesas, letreiros neon animados
// (piscando, rolando, trocando de cor), hologramas giratórios, poças que refletem o neon, grade de vapor,
// drone, fliperama, cápsula de dormir (guarda itens), cadeira de ripperdoc, prateleira de próteses,
// jukebox holográfica e barraca de comida de rua. Tudo por emissivo + bloom (sem luzes dentro dos objetos);
// os poucos pontos de luz colorida são entidades 'light' do gerador, dentro do orçamento.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { noPointShadow } from '../engine/optimize.js';
import { PI, geo, mat, std, glow, M, grp, CM, ctex, rng, part, plane, box, cyl, sph, openAnimator } from './kit3d.js';
import './themeFootprints.js';
import { signFont } from '../engine/signFonts.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const NEON = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const FONT = '"Segoe UI", "Yu Gothic", "Meiryo", sans-serif';
const SCROLL_TEX = new Map();

/** Fachada com janelas acesas aleatórias (cyan/âmbar/magenta) — textura grande em cache por variação. */
function towerTex(v) {
  return ctex('ctower' + v, 256, 1024, (c, w, h) => {
    c.fillStyle = '#07080c'; c.fillRect(0, 0, w, h);
    const r = rng(700 + v * 31);
    const cols = 8, rows = 64;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const lit = r() < 0.38;
      c.fillStyle = lit ? ['#7fe8ff', '#ffd38a', '#ff8ad8', '#c9f7ff', '#fff3c4'][Math.floor(r() * 5)] : '#11141c';
      c.globalAlpha = lit ? 0.55 + r() * 0.45 : 1;
      c.fillRect(i * (w / cols) + 4, j * (h / rows) + 3, w / cols - 8, h / rows - 6);
    }
    c.globalAlpha = 1;
  });
}
def('megatower', {
  label: 'Arranha-céu (fundo)', category: 'Cyberpunk', icon: '🏙️', collider: 'box', defaults: { w: 14, d: 14, h: 60, v: 0, neon: '#00e5ff' },
  build: p => {
    const g = grp();
    const w = +p.w || 14, d = +p.d || 14, h = +p.h || 60, v = (p.v | 0) % 4, neon = p.neon || '#00e5ff';
    // textura e material compartilhados por variação; a repetição das janelas vai nas UVs da geometria
    const sideM = mat('ctowm' + v, () => { const t = towerTex(v); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ color: '#202533', map: t, emissiveMap: t, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughness: 0.35, metalness: 0.5 }); });
    const body = M(g, geo(`ctowg${w}|${d}|${h}`, () => {
      const b = new THREE.BoxGeometry(w, h, d); b.translate(0, h / 2, 0);
      const uv = b.attributes.uv, n = b.attributes.normal;
      for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getY(i)) < 0.5; const ru = side ? Math.max(1, Math.round((Math.abs(n.getX(i)) > 0.5 ? d : w) / 6)) : 1, rv = side ? Math.max(1, h / 30) : 1; uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv); }
      return b;
    }), sideM);
    body.castShadow = false; noPointShadow(body);
    // faixas de neon nas quinas e no topo
    const strip = glow(neon, 1.6, '#050505');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const s = M(g, box(0.12, h, 0.12), strip, sx * (w / 2 + 0.05), h / 2, sz * (d / 2 + 0.05)); s.castShadow = false; }
    const crown = M(g, box(w + 0.3, 0.25, d + 0.3), strip, 0, h, 0); crown.castShadow = false;
    CM(g, 'ctowtop', (add, k) => { k.box(w * 0.4, 3, d * 0.4, '#151821', 0, h, 0); k.cyl(0.15, 0.25, 9, '#3a3d42', w * 0.1, h + 3, 0, 6); }, 0.5, 0.6);
    const beacon = M(g, sph(0.35, 10, 8), glow('#ff2030', 4, '#200000'), w * 0.1, h + 12.2, 0);
    beacon.userData.part = true;
    g.userData.animated = true;
    let t = Math.random() * 3;
    return { object: g, tick: dt => { t += dt; beacon.visible = (t % 1.6) < 0.25; } };
  },
});
/** Letreiro neon animado: piscando (falha), rolando (marquise) ou trocando de cor. Material próprio por objeto. */
def('neon-anim', {
  label: 'Letreiro neon animado', category: 'Cyberpunk', icon: '🌈', collider: 'none', defaults: { text: 'NEON', color: '#ff2fb0', mode: 'flicker', w: 2.4, y: 3 },
  build: p => {
    const g = grp();
    const text = String(p.text || 'NEON').slice(0, 18), color = p.color || '#ff2fb0', mode = p.mode || 'flicker', w = +p.w || 2.4, y = +p.y || 3, font = p.font || '';
    const tex = ctex(`cneon:${text}:${color}:${mode}${font ? ':' + font : ''}`, 1024, 192, (c, W, H) => {
      c.clearRect(0, 0, W, H); c.font = `bold ${text.length > 9 ? 96 : 128}px ${signFont(font, FONT)}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const draw = x => { c.shadowColor = color; c.shadowBlur = 30; c.strokeStyle = color; c.lineWidth = 9; c.strokeText(text, x, H / 2); c.shadowBlur = 10; c.fillStyle = '#ffffff'; c.fillText(text, x, H / 2); };
      if (mode === 'scroll') { draw(W * 0.25); draw(W * 0.75); } else draw(W / 2);
      c.shadowBlur = 0; c.strokeStyle = color; c.lineWidth = 5; c.strokeRect(8, 8, W - 16, H - 16);
    });
    // material e textura COMPARTILHADOS por texto/cor/modo (letreiros iguais animam juntos) — nada de material por objeto
    const key = `${text}:${color}:${mode}${font ? ':' + font : ''}`;
    const t2 = mode === 'scroll' ? (SCROLL_TEX.get(key) || SCROLL_TEX.set(key, (() => { const c = tex.clone(); c.wrapS = THREE.RepeatWrapping; c.needsUpdate = true; c.userData.shared = true; return c; })()).get(key)) : tex;
    const m = mat('cneonm:' + key, () => new THREE.MeshStandardMaterial({ map: t2, emissiveMap: t2, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 2.4, transparent: true, depthWrite: false, roughness: 0.4 }));
    CM(g, 'cneonbox' + w, (add, k) => { k.box(w + 0.1, w * 0.2, 0.08, '#0b0c10', 0, y - w * 0.1, -0.05); k.box(0.05, 0.05, 0.4, '#3a3d42', -w / 3, y + w * 0.08, -0.25); k.box(0.05, 0.05, 0.4, '#3a3d42', w / 3, y + w * 0.08, -0.25); }, 0.5, 0.5);
    const sign = M(g, plane(w, w * 0.1875), m, 0, y, 0.0); sign.castShadow = false;
    g.userData.animated = true;
    const ph = (text.length * 13 + color.length) % 7;
    const hsl = {}; new THREE.Color(color).getHSL(hsl);
    return {
      object: g,
      // animação pelo relógio global: várias cópias atualizam o mesmo material com o mesmo valor
      tick: () => {
        const t = performance.now() / 1000 + ph;
        if (mode === 'scroll') t2.offset.x = (t * 0.12) % 1;
        else if (mode === 'cycle') m.emissive.setHSL((hsl.h + t * 0.08) % 1, 1, 0.6);
        else { const fail = Math.sin(t * 0.7) > 0.93; m.emissiveIntensity = fail ? (Math.sin(t * 60) > 0 ? 2.4 : 0.15) : 2.4; }
      },
    };
  },
});
/** Holograma: figura/propaganda translúcida aditiva que gira e treme. */
function holoTex(kind) {
  return ctex('choloT' + kind, 256, 512, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(120,240,255,.95)'); gr.addColorStop(1, 'rgba(120,180,255,.4)');
    c.fillStyle = gr; c.strokeStyle = 'rgba(200,250,255,.9)'; c.lineWidth = 4;
    if (kind === 0) { // dançarina
      c.beginPath(); c.arc(w / 2, 70, 34, 0, PI * 2); c.fill();
      c.beginPath(); c.moveTo(w / 2 - 40, 120); c.lineTo(w / 2 + 40, 120); c.lineTo(w / 2 + 70, 300); c.lineTo(w / 2 - 70, 300); c.closePath(); c.fill();
      c.lineWidth = 16; c.lineCap = 'round'; c.beginPath(); c.moveTo(w / 2 - 35, 130); c.lineTo(w / 2 - 100, 40); c.moveTo(w / 2 + 35, 130); c.lineTo(w / 2 + 90, 220); c.moveTo(w / 2 - 25, 300); c.lineTo(w / 2 - 50, 480); c.moveTo(w / 2 + 25, 300); c.lineTo(w / 2 + 70, 470); c.stroke();
    } else if (kind === 1) { // carpa
      c.beginPath(); c.ellipse(w / 2, h / 2, 60, 150, 0, 0, PI * 2); c.fill(); c.beginPath(); c.moveTo(w / 2, h / 2 + 140); c.lineTo(w / 2 - 70, h - 20); c.lineTo(w / 2 + 70, h - 20); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,90,160,.9)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(w / 2 + (i % 2 ? 20 : -20), 160 + i * 50, 18, 0, PI * 2); c.fill(); }
    } else { // propaganda
      c.font = `bold 64px ${FONT}`; c.textAlign = 'center'; c.fillText('NEO', w / 2, 120); c.fillText('COLA', w / 2, 190); c.beginPath(); c.arc(w / 2, 330, 90, 0, PI * 2); c.stroke(); c.font = `bold 40px ${FONT}`; c.fillText('¥99', w / 2, 345);
    }
    c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2); // linhas de varredura
  });
}
def('hologram', {
  label: 'Holograma', category: 'Cyberpunk', icon: '💠', collider: 'none', defaults: { kind: 0, h: 2.2 },
  build: p => {
    const g = grp(); const kind = (p.kind | 0) % 3, hh = +p.h || 2.2;
    CM(g, 'cholobase', (add, k) => { k.cyl(0.32, 0.38, 0.14, '#1d2129', 0, 0, 0, 16); k.cyl(0.2, 0.2, 0.03, '#2b3240', 0, 0.14, 0, 16); }, 0.4, 0.7);
    M(g, cyl(0.18, 0.18, 0.02, 16), glow('#7fe8ff', 3.5), 0, 0.165, 0);
    const m = mat('cholom' + kind, () => new THREE.MeshBasicMaterial({ map: holoTex(kind), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    const spin = part(grp()); spin.position.y = 0.2; g.add(spin);
    for (const a of [0, PI / 2]) { const q = new THREE.Mesh(plane(hh * 0.5, hh), m); q.position.y = hh / 2; q.rotation.y = a; q.castShadow = false; q.receiveShadow = false; spin.add(q); }
    const cone = new THREE.Mesh(geo('cholocone', () => new THREE.CylinderGeometry(0.55, 0.18, 1, 16, 1, true).translate(0, 0.5, 0)), mat('cholocm', () => new THREE.MeshBasicMaterial({ color: '#3fd8ff', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
    cone.scale.y = hh; cone.position.y = 0.17; cone.castShadow = false; g.add(cone);
    g.userData.animated = true;
    let t = Math.random() * 4;
    return { object: g, tick: dt => { t += dt; spin.rotation.y += dt * 0.6; const T = performance.now() / 1000 + kind; m.opacity = 0.6 + Math.sin(T * 23) * 0.06 + (Math.sin(T * 1.3) > 0.97 ? -0.4 : 0); spin.position.x = Math.sin(t * 31) > 0.98 ? 0.03 : 0; } };
  },
});
def('puddle', {
  label: 'Poça (reflexo)', category: 'Cyberpunk', icon: '💧', collider: 'none', surface: 'water', defaults: { s: 2 },
  build: p => {
    const g = grp(); const s = +p.s || 2;
    const m = mat('cpuddle', () => new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
    const pg = geo('cpuddleg', () => { const sh = new THREE.Shape(); const r = rng(3); for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI * 2, rr = 0.5 * (0.7 + r() * 0.35); i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } const sg = new THREE.ShapeGeometry(sh); sg.rotateX(-PI / 2); return sg; });
    const mm = M(g, pg, m, 0, 0.014, 0, 0, 0, 0, s, 1, s * 0.7); mm.castShadow = false;
    return g;
  },
});
def('steam-vent', { label: 'Grade de vapor', category: 'Cyberpunk', icon: '♨️', collider: 'none', build: () => { const g = grp(); CM(g, 'cvent', (add, k) => { k.box(0.9, 0.04, 0.9, '#2b2d31', 0, 0, 0); for (let i = 0; i < 7; i++) k.box(0.06, 0.05, 0.8, '#151619', -0.36 + i * 0.12, 0.01, 0); }, 0.5, 0.7); return g; } });
def('drone', {
  label: 'Drone', category: 'Cyberpunk', icon: '🛸', collider: 'none', defaults: { y: 4 },
  build: p => {
    const g = grp(); const fly = part(grp()); fly.position.y = +p.y || 4; g.add(fly);
    CM(fly, 'cdrone', (add, k) => { k.box(0.4, 0.1, 0.4, '#1d2129', 0, 0, 0); for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { k.rod([0, 0.05, 0], [x, 0.05, z], 0.02, '#2b3240'); k.cyl(0.14, 0.14, 0.01, '#3a3d42', x, 0.09, z, 12); } k.sph(0.06, '#0b0c10', 0, -0.05, 0.15); }, 0.4, 0.6);
    const led = M(fly, sph(0.03, 6, 4), glow('#ff2030', 4), 0, 0.02, -0.21); led.userData.part = true;
    const cam = M(fly, sph(0.025, 6, 4), glow('#00e5ff', 3), 0, -0.05, 0.21); void cam;
    g.userData.animated = true;
    let t = Math.random() * 6;
    const y0 = +p.y || 4;
    return { object: g, tick: dt => { t += dt; fly.position.set(Math.sin(t * 0.4) * 1.5, y0 + Math.sin(t * 1.7) * 0.15, Math.cos(t * 0.3) * 1.2); fly.rotation.y = Math.sin(t * 0.2) * 1.5; led.visible = (t % 1) < 0.15; } };
  },
});
def('arcade-cabinet', {
  label: 'Fliperama', category: 'Cyberpunk', icon: '🕹️', collider: 'box', defaults: { color: '#9b5cff' },
  build: p => {
    const g = grp(); const c = p.color || '#9b5cff';
    CM(g, 'carc' + c, (add, k) => { k.box(0.7, 1.75, 0.75, '#15161c', 0, 0, 0); k.box(0.72, 0.22, 0.78, c, 0, 1.6, 0.02); k.box(0.66, 0.08, 0.3, '#22242c', 0, 0.95, 0.38); k.cyl(0.02, 0.02, 0.1, '#c9ced6', -0.15, 1.0, 0.42, 6); k.sph(0.035, '#ff2030', -0.15, 1.1, 0.42); for (let i = 0; i < 4; i++) k.cyl(0.03, 0.03, 0.02, NEON[i], 0.04 + i * 0.07, 1.0, 0.45, 10); for (const s of [-1, 1]) k.box(0.02, 1.7, 0.7, c, s * 0.36, 0.02, 0); }, 0.4, 0.3);
    const scr = ctex('carcscr', 256, 192, (cc, w, h) => { cc.fillStyle = '#05060a'; cc.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { cc.fillStyle = NEON[i % NEON.length]; cc.fillRect(Math.random() * w, Math.random() * h, 6, 6); } cc.fillStyle = '#fff'; cc.font = 'bold 28px monospace'; cc.fillText('INSERT COIN', 30, h - 20); });
    const sm = mat('carcscrm', () => new THREE.MeshBasicMaterial({ map: scr, toneMapped: false }));
    const screen = M(g, plane(0.55, 0.42), sm, 0, 1.3, 0.38, -0.25); screen.castShadow = false;
    g.userData.animated = true;
    return { object: g, tick: () => { const T = performance.now() / 1000; sm.color.setScalar(0.75 + Math.sin(T * 9) * 0.1 + (Math.sin(T * 2.3) > 0.9 ? 0.25 : 0)); } };
  },
});
def('capsule-pod', {
  label: 'Cápsula de dormir', category: 'Cyberpunk', icon: '🛏️', collider: 'box', interact: { type: 'storage', state: 'closed', furniture: 'locker', hideSpot: true },
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'cpod', (add, k) => { k.box(1.25, 1.15, 2.1, '#d9dcdf', 0, 0, 0); k.box(1.05, 0.95, 2.0, '#22262e', 0, 0.1, 0.05); k.box(0.95, 0.12, 1.9, '#3a86ff', 0, 0.12, 0.0); k.box(0.5, 0.1, 0.35, '#e8e4dc', 0, 0.24, -0.7); }, 0.4, 0.2);
    M(g, box(0.9, 0.03, 0.03), glow('#00e5ff', 3), 0, 1.0, 1.03);
    const shutter = part(grp()); shutter.position.set(0, 1.05, 1.06); g.add(shutter);
    M(shutter, box(1.0, 0.95, 0.03), std('#8d959e', 0.4, 0.6), 0, -0.475, 0);
    g.userData.animated = true;
    return { object: g, tick: openAnimator(ctx, k => { shutter.scale.y = Math.max(0.05, 1 - k * 0.95); }) };
  },
});
def('ripper-chair', {
  label: 'Cadeira de ripperdoc', category: 'Cyberpunk', icon: '🦾', collider: 'box',
  build: () => { const g = grp(); CM(g, 'crip', (add, k) => { k.cyl(0.25, 0.3, 0.5, '#2b2d31', 0, 0, 0, 12); k.box(0.7, 0.12, 1.9, '#4a4d55', 0, 0.55, 0, 0.0, 0.18); k.box(0.65, 0.08, 1.7, '#7a1f24', 0, 0.68, 0.02, 0, 0.18); for (const s of [-1, 1]) { k.rod([s * 0.5, 0.9, -0.6], [s * 0.6, 1.9, -0.3], 0.03, '#c9ced6'); k.rod([s * 0.6, 1.9, -0.3], [s * 0.3, 2.0, 0.2], 0.025, '#c9ced6'); k.cone(0.04, 0.12, '#c9ced6', s * 0.3, 1.88, 0.2, 6, PI); } }, 0.35, 0.5); M(g, sph(0.05, 8, 6), glow('#ff2fb0', 3), 0, 2.02, -0.3); return g; },
});
def('cyber-limbs', {
  label: 'Prateleira de próteses', category: 'Cyberpunk', icon: '🦿', collider: 'box',
  build: () => { const g = grp(); CM(g, 'climbs', (add, k) => { k.box(1.6, 1.9, 0.4, '#15161c', 0, 0, 0); for (const y of [0.5, 1.0, 1.5]) k.box(1.5, 0.03, 0.35, '#3a3d42', 0, y, 0.02); for (let i = 0; i < 3; i++) { k.box(0.1, 0.42, 0.1, '#c9ced6', -0.5 + i * 0.5, 1.05, 0.05, 0, 0, 0.1); k.sph(0.06, '#9aa1a8', -0.5 + i * 0.5, 1.48, 0.05); k.box(0.12, 0.38, 0.12, '#8a8f96', -0.45 + i * 0.45, 0.55, 0.05, 0, 0, -0.1); } k.sph(0.12, '#c9ced6', 0.55, 1.65, 0.05); }, 0.3, 0.8); for (let i = 0; i < 3; i++) M(g, box(1.4, 0.02, 0.02), glow(NEON[i + 1], 2.5), 0, 0.53 + i * 0.5, 0.21); return g; },
});
def('holo-jukebox', {
  label: 'Jukebox holográfica', category: 'Cyberpunk', icon: '🎵', collider: 'box',
  build: () => { const g = grp(); CM(g, 'cjuke', (add, k) => { k.box(0.9, 1.4, 0.55, '#15161c', 0, 0, 0); k.cyl(0.45, 0.45, 0.55, '#15161c', 0, 1.4, 0, 20, PI / 2); }, 0.4, 0.4); for (let i = 0; i < 5; i++) M(g, box(0.06, 1.2, 0.02), glow(NEON[i], 3), -0.3 + i * 0.15, 0.75, 0.28); M(g, cyl(0.38, 0.38, 0.02, 20), glow('#ff2fb0', 2.5), 0, 1.4, 0.28, PI / 2); return g; },
});
def('street-stall', {
  label: 'Barraca de comida de rua', category: 'Cyberpunk', icon: '🍢', collider: 'box', defaults: { color: '#00e5ff' },
  build: p => { const g = grp(); const c = p.color || '#00e5ff'; CM(g, 'cstall', (add, k) => { k.box(2.2, 1.0, 0.9, '#1d2129', 0, 0, 0); k.box(2.3, 0.05, 1.0, '#3a3d42', 0, 1.0, 0); for (const x of [-1.05, 1.05]) k.box(0.06, 1.3, 0.06, '#3a3d42', x, 1.0, -0.4); k.box(2.4, 0.1, 1.3, '#15161c', 0, 2.3, -0.1); k.cyl(0.18, 0.16, 0.25, '#c9ced6', -0.5, 1.05, -0.1, 12); k.box(0.6, 0.06, 0.35, '#2b2d31', 0.4, 1.05, -0.1); }, 0.4, 0.5); M(g, box(2.3, 0.05, 0.05), glow(c, 3), 0, 2.24, 0.55); M(g, box(2.1, 0.04, 0.04), glow(c, 2.5), 0, 0.98, 0.46); return g; },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const CYBER_IDS = Object.keys(DEFS);
