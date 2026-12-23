// V8 (H2, 8.2.2 + 8.2.3) — OBJETOS DOS MAPAS DE TERROR "VILA ASSOMBRADA" E "CIDADE FANTASMA" (estilo Pripyat).
// Tudo é geometria FUNDIDA com cor por vértice (kit3d.colored, em cache pela chave) com o material de cor por vértice que já existe
// (vcol: o programa é o mesmo; rugosidade e cor são uniformes) e o emissivo HDR do glowKit (hdrMat). A única textura nova é UM atlas de
// canvas (manchas de ferrugem, tinta descascando, rachaduras e umidade) num único material de decalque: no máximo 1 programa novo.
//   Vila:    pack:h3-rot (recolore as peças da casa da vila para madeira podre cinza-esverdeada), pack:h3-well (poço lacrado com tábuas),
//            pack:h3-railing (grade de ferro torta, polilinha), pack:h3-tomb (lápide musgosa), pack:h3-lantern (lanterna que balança),
//            pack:h3-gate (portão que range e balança + som), pack:h3-gwin (janela com brilho âmbar/espectral que apaga ao aproximar,
//            ver mods/horrorV8.js), pack:h3-crow (corvo), pack:h3-tuft (mato, arbusto raquítico, muda).
//   Cidade:  pack:h3-ferris (roda-gigante parada), pack:h3-carousel (carrossel inclinado), pack:h3-gas (posto abandonado), pack:h3-car (carro
//            enferrujado de portas abertas), pack:h3-cart (carrinho de compras tombado), pack:h3-wire (fios arrebentados), pack:h3-sign
//            (placa torta), pack:h3-decals (ferrugem escorrida / tinta descascando / rachaduras / manchas de umidade, uma malha por entidade).
// Os que balançam (lanterna, portão) têm tick; os estáticos são fundidos pelo propView. Sem luz real aqui: o gerador põe as poucas luzes.
import * as THREE from 'three';
import { registerPrimitive, buildPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { colored, mat, vcol, rng, grp, M, part, ctex } from './kit3d.js';
import { GM } from './glowKit.js';
import { plantGeometry, leafStrip, stem, curve, heads, ovalLeaf } from './plantKit.js';
import { crowGeometry, crowMaterial } from './crow.js';
import { playG, hasSound } from './sounds.js';

const PI = Math.PI;
const r2 = v => Math.round(v * 100) / 100;
const V = (g, key, fill, rough = 0.9, metal = 0) => M(g, colored(key, fill), vcol(rough, metal));
const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
const RUST = ['#6b3a1f', '#7a4524', '#5a3018', '#8a5230', '#4d2e1c'];
const IRON = '#2c2e30', IRONR = '#4a3426', WOODR = ['#5c5f50', '#4f5546', '#666a58', '#474c3e'], MOSS = ['#4d6b3a', '#3f5a30', '#5c7a40'];
const FADED = ['#8a7f5a', '#6f8a86', '#9a6a52', '#7a7f8a', '#8a8d82'];

/** Segmentos de colisão de uma polilinha (coordenadas locais; ys opcional) — mesma ideia do build/villageProps.js. */
function lineSegs(e, root, pts, ys, hgt) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const out = [];
  for (let i = 1; i < pts.length; i++) { const y = Math.min(ys?.[i - 1] ?? 0, ys?.[i] ?? 0); out.push({ id: e.id, a: W2(pts[i - 1][0], pts[i - 1][1]), b: W2(pts[i][0], pts[i][1]), bottom: m[13] + (y - 0.1) * sy, top: m[13] + (y + hgt) * sy, thickness: 0.12, move: true, vision: false, light: false, sound: false }); }
  return out;
}
function polySegs(e, root, pts, y0, y1) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const out = [];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; out.push({ id: e.id, a: W2(a[0], a[1]), b: W2(b[0], b[1]), bottom: m[13] + y0 * sy, top: m[13] + y1 * sy, thickness: 0.1, move: true, vision: false, light: false, sound: false }); }
  return out;
}

// ================================================================ VILA ASSOMBRADA
// ---------------------------------------------------------------- madeira podre: recolore uma primitiva da casa da vila (pack:vv-shell, pack:vv-roofkit)
// A geometria vem do cache da própria primitiva; só o material muda para o de cor por vértice com cor-base cinza-esverdeada e rugosidade 0,95
// (mesmo programa do vcol 0,9: nenhuma variante de shader nova).
const rotMat = () => mat('h3rot', () => new THREE.MeshStandardMaterial({ vertexColors: true, color: '#8d9a8c', roughness: 0.95, metalness: 0 }));
const _rotMap = new Map();
const ROT_TINT = new THREE.Color('#98a595');
function rotMapMat(src) {
  let m = _rotMap.get(src.uuid);
  if (!m) { m = src.clone(); m.color.multiply(ROT_TINT); m.roughness = 0.95; m.userData = { ...m.userData, h3rot: true }; _rotMap.set(src.uuid, m); }
  return m;
}
registerPrimitive('pack:h3-rot', {
  label: 'Peça de casa apodrecida', category: 'Terror', icon: '🏚️', collider: 'none', hidden: true, defaults: { b: 'pack:vv-shell', p: {} },
  build(p, ctx) {
    const r = buildPrimitive(p.b, p.p || {}, ctx);
    if (!r?.object) return new THREE.Group();
    const rm = rotMat();
    r.object.traverse(o => {
      const m = o.isMesh && o.material;
      if (!m || !m.isMeshStandardMaterial) return;
      if (m.vertexColors && !m.map) o.material = rm;
      else if (m.map) o.material = rotMapMat(m);      // telhas/palha/madeira com textura: cópia cinza-esverdeada (mesmo programa: só cor e rugosidade mudam)
    });
    return r.tick ? { object: r.object, tick: r.tick, dispose: r.dispose } : r.object;
  },
});

// ---------------------------------------------------------------- poço lacrado com tábuas
registerPrimitive('pack:h3-well', {
  label: 'Poço lacrado com tábuas', category: 'Terror', icon: '🕳️', collider: 'box', surface: 'stone', defaults: { v: 0 },
  build(p) {
    const v = (p.v | 0) % 3, g = grp();
    V(g, `h3well:${v}`, (add, k) => {
      const R = rng(71 + v);
      for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; for (let r = 0; r < 3; r++) k.box(0.5, 0.32, 0.34, mixc('#7e8078', MOSS[(i + r) % 3], 0.15 + R() * 0.35), Math.cos(a + r * 0.12) * 0.85, r * 0.31, Math.sin(a + r * 0.12) * 0.85, -a + r * 0.12); }
      k.cyl(0.74, 0.74, 0.04, '#06090a', 0, 0.6, 0, 14);
      // tábuas atravessadas (grosseiras, tortas, com pregos) e duas cruzadas por cima
      for (let i = 0; i < 5; i++) { const off = (i - 2) * 0.3 + (R() - 0.5) * 0.06; k.box(2.0 + R() * 0.2, 0.05, 0.22, WOODR[i % 4], 0, 0.98 + i * 0.012, off, (R() - 0.5) * 0.2); }
      for (const s of [-1, 1]) k.box(2.1, 0.06, 0.2, WOODR[(s + 3) % 4], 0, 1.09, 0, s * 0.8 + (R() - 0.5) * 0.1, 0, (R() - 0.5) * 0.06);
      for (let i = 0; i < 8; i++) { const a = R() * PI * 2, r = R() * 0.7; k.cyl(0.018, 0.018, 0.04, '#2a2018', Math.cos(a) * r, 1.12, Math.sin(a) * r, 5); }
      // corda solta caída, balde tombado, pedras
      k.rod([0.82, 0.95, 0.1], [1.3, 0.2, 0.55], 0.014, '#6d6246', 4); k.rod([1.3, 0.2, 0.55], [1.65, 0.03, 0.7], 0.014, '#6d6246', 4);
      k.cyl(0.14, 0.11, 0.2, '#3a2c20', 1.72, 0.0, 0.62, 8, 0, 1.2);
      for (let i = 0; i < 4; i++) k.box(0.28 + R() * 0.2, 0.1, 0.22, '#6f7068', (R() - 0.5) * 2.8, 0, 1.2 + R() * 0.5, R() * 3);
      // musgo sobre o anel
      for (let i = 0; i < 7; i++) { const a = R() * PI * 2; k.box(0.34, 0.03, 0.28, MOSS[i % 3], Math.cos(a) * 0.85, 0.93, Math.sin(a) * 0.85, -a); }
    }, 0.95, 0);
    return g;
  },
});

// ---------------------------------------------------------------- grade de ferro torta (polilinha)
// p: { pts: [[x,z]…] relativos à entidade, ys: [y…] opcional, hh: altura, v: variante }
registerPrimitive('pack:h3-railing', {
  label: 'Grade de ferro torta', category: 'Terror', icon: '🔱', collider: 'none', surface: 'metal', hidden: true, defaults: { pts: [[0, 0], [3, 0]], ys: [], hh: 1.5, v: 0 },
  build(p) {
    const pts = (p.pts || []).map(q => [+q[0], +q[1]]), ys = p.ys || [], hh = Math.max(0.8, Math.min(2.4, +p.hh || 1.5)), g = grp();
    if (pts.length < 2) return g;
    const key = `h3rail:${hh}:${p.v | 0}:${pts.map(q => q.map(r2).join(',')).join(';')}:${ys.map(r2).join(',')}`;
    V(g, key, (add, k) => {
      const R = rng(hashStr(key));
      const yAt = (i, t) => (ys[i] ?? 0) * (1 - t) + (ys[Math.min(pts.length - 1, i + 1)] ?? 0) * t;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len, yaw = Math.atan2(-uz, ux), n = Math.max(1, Math.round(len / 1.8));
        const sag = [R() * 0.07, R() * 0.07];
        for (let s = 0; s <= n; s++) {                      // postes (alguns inclinados ou faltando)
          if (s > 0 && s < n && R() < 0.1) continue;
          const t = s / n, x = ax + ux * len * t, z = az + uz * len * t, y = yAt(i - 1, t), lean = (R() - 0.5) * 0.22, c = IRON;
          k.box(0.09, hh + 0.28, 0.09, R() < 0.35 ? IRONR : c, x, y - 0.1, z, yaw, (R() - 0.5) * 0.08, lean);
          k.cone(0.07, 0.2, IRONR, x - Math.sin(lean) * (hh + 0.2), y + hh + 0.08, z, 4);
        }
        const nb = Math.round(len / 0.2);                    // grades: algumas faltando ou entortadas
        for (let b = 0; b <= nb; b++) {
          if (R() < 0.12) continue;
          const t = b / nb, x = ax + ux * len * t, z = az + uz * len * t, y = yAt(i - 1, t), bent = R() < 0.09 ? (R() - 0.5) * 0.7 : (R() - 0.5) * 0.04, h2 = hh * (R() < 0.08 ? 0.55 : 1);
          k.box(0.022, h2, 0.022, R() < 0.45 ? IRONR : IRON, x, y, z, yaw, 0, bent);
          if (h2 === hh) k.cone(0.026, 0.11, IRON, x - Math.sin(bent) * hh, y + hh, z, 4);
        }
        for (const [hy, sg] of [[hh * 0.9, sag[0]], [hh * 0.18, sag[1]]]) k.rod([ax, yAt(i - 1, 0) + hy + sg, az], [bx, yAt(i - 1, 1) + hy - sg, bz], 0.022, IRONR, 4);
      }
    }, 0.8, 0.25);
    return g;
  },
  segments: (e, root) => lineSegs(e, root, (e.params?.pts || []).map(q => [+q[0], +q[1]]), e.params?.ys, +e.params?.hh || 1.5),
});

// ---------------------------------------------------------------- lápides musgosas (4 variantes, levemente tortas)
registerPrimitive('pack:h3-tomb', {
  label: 'Lápide musgosa', category: 'Terror', icon: '🪦', collider: 'none', surface: 'stone', hidden: true, defaults: { v: 0 },
  build(p) {
    const v = (p.v | 0) % 6, g = grp(), R0 = rng(97 + v);
    const lean = (R0() - 0.5) * 0.22, tw = (R0() - 0.5) * 0.3;
    const body = M(g, colored(`h3tomb:${v}`, (add, k) => {
      const R = rng(v * 31 + 5), S = ['#7d8079', '#6f726b', '#898c84', '#656962'];
      const sc = S[v % 4];
      if (v % 6 === 0) { k.box(0.62, 0.9, 0.14, sc, 0, 0.02, 0); k.cyl(0.31, 0.31, 0.14, sc, 0, 0.92, 0, 10, PI / 2); k.box(0.78, 0.12, 0.34, '#6a6d66', 0, 0, 0); }
      else if (v % 6 === 1) { k.box(0.16, 1.1, 0.14, sc, 0, 0.02, 0); k.box(0.62, 0.15, 0.14, sc, 0, 0.72, 0); k.box(0.8, 0.12, 0.4, '#6a6d66', 0, 0, 0); }
      else if (v % 6 === 2) { k.box(0.5, 1.7, 0.5, sc, 0, 0.14, 0); k.cone(0.4, 0.5, sc, 0, 1.84, 0, 4); k.box(0.8, 0.18, 0.8, '#6a6d66', 0, 0, 0); }
      else if (v % 6 === 3) { k.box(0.7, 0.55, 0.14, sc, 0, 0.0, 0); k.box(0.7, 0.14, 0.2, sc, 0, 0.5, 0, 0, 0.15); k.box(0.9, 0.1, 0.45, '#6a6d66', 0, 0, 0.05); }
      else if (v % 6 === 4) { k.box(1.0, 0.22, 1.9, sc, 0, 0, 0.9); k.box(0.62, 0.8, 0.12, sc, 0, 0.02, 0); k.box(0.1, 0.4, 0.1, sc, -0.4, 0, 1.8); }                         // laje tombada na frente
      else { k.cyl(0.28, 0.32, 0.9, sc, 0, 0, 0, 8); k.sph(0.34, '#8a8c84', 0, 1.02, 0, 0.9, 1.0, 0.9, 8, 6); k.box(0.7, 0.14, 0.7, '#6a6d66', 0, 0, 0); }   // urna
      // musgo: tufos na base e no topo, manchas nas faces
      for (let i = 0; i < 9; i++) { const x = (R() - 0.5) * 0.7, h = i < 4 ? 0.04 : 0.1 + R() * 0.7; k.box(0.12 + R() * 0.2, 0.05 + R() * 0.12, 0.1 + R() * 0.1, MOSS[i % 3], x, i < 4 ? 0.0 : h, 0.07 + R() * 0.03, R() * 0.8); }
      k.box(0.5, 0.05, 0.3, MOSS[0], 0, v % 6 === 2 ? 0.16 : 0.1, 0.1);
    }), vcol(0.95, 0));
    body.rotation.z = lean; body.rotation.x = (R0() - 0.5) * 0.1; body.rotation.y = tw;
    return g;
  },
});

// ---------------------------------------------------------------- lanterna que balança (poste de madeira ou ferro com braço)
registerPrimitive('pack:h3-lantern', {
  label: 'Lanterna balançando', category: 'Terror', icon: '🏮', collider: 'none', hidden: true, defaults: { v: 0, h: 2.5, lit: 1 },
  build(p) {
    const v = (p.v | 0) % 3, h = Math.max(1.8, Math.min(3.6, +p.h || 2.5)), lit = p.lit !== 0 && p.lit !== false, g = grp();
    V(g, `h3lp:${v}:${h}`, (add, k) => {
      k.box(0.13, h, 0.13, WOODR[v % 4], 0, 0, 0, 0, 0, (v - 1) * 0.03);
      k.rod([0, h - 0.15, 0], [0.7, h - 0.05, 0], 0.045, WOODR[(v + 1) % 4], 5); k.rod([0.05, h - 0.55, 0], [0.5, h - 0.1, 0], 0.03, IRONR, 4);
      k.box(0.34, 0.06, 0.34, '#4a4b44', 0, 0, 0);
    }, 0.95, 0);
    const piv = new THREE.Group(); piv.position.set(0.68, h - 0.1, 0); part(piv); g.add(piv);
    M(piv, colored('h3lant:f', (add, k) => { k.rod([0, 0, 0], [0, -0.22, 0], 0.012, IRON, 4); k.box(0.2, 0.05, 0.2, IRON, 0, -0.27, 0); k.box(0.2, 0.04, 0.2, IRON, 0, -0.55, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.02, 0.3, 0.02, IRON, sx * 0.09, -0.55, sz * 0.09); k.cone(0.15, 0.12, IRON, 0, -0.27, 0, 4, PI, 0); }), vcol(0.7, 0.4)).castShadow = false;
    if (lit) { const gl = GM(piv, 'h3lant:g', (add, k) => { k.box(0.15, 0.22, 0.15, '#ffb25a', 0, -0.54, 0); }, 3.4); part(gl); }
    const ph = ((hashStr(JSON.stringify(p)) % 628) / 100), sp = 0.9 + (hashStr('s' + ph) % 40) / 100;
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { piv.rotation.z = Math.sin(t * sp + ph) * 0.2 + Math.sin(t * 2.3 + ph * 2) * 0.04; piv.rotation.x = Math.sin(t * 0.7 + ph) * 0.08; } };
  },
});

// ---------------------------------------------------------------- portão que range (folha de ferro, balança devagar e range perto da câmera)
const CREAK = 'door-gate-open';
registerPrimitive('pack:h3-gate', {
  label: 'Portão que range', category: 'Terror', icon: '⛩️', collider: 'none', surface: 'metal', defaults: { w: 2.4, h: 1.8, v: 0, mood: 1 },
  build(p, ctx) {
    const w = Math.max(1.2, Math.min(4, +p.w || 2.4)), h = Math.max(1.2, Math.min(2.6, +p.h || 1.8)), v = (p.v | 0) % 3, g = grp();
    V(g, `h3gp:${w}:${h}:${v}`, (add, k) => {
      for (const s of [-1, 1]) { k.box(0.32, h + 0.5, 0.32, v === 1 ? '#6a6d66' : '#4f5546', s * (w / 2 + 0.16), 0, 0); k.cone(0.24, 0.34, '#6a6d66', s * (w / 2 + 0.16), h + 0.5, 0, 4); k.box(0.34, 0.06, 0.34, MOSS[0], s * (w / 2 + 0.16), h + 0.44, 0.05); }
    }, 0.95, 0);
    const leaf = new THREE.Group(); leaf.position.set(-w / 2, 0, 0); part(leaf); g.add(leaf);
    const lm = M(leaf, colored(`h3gl:${w}:${h}:${v}`, (add, k) => {
      const R = rng(v * 13 + 3), lw = w - 0.06;
      k.box(lw, 0.07, 0.05, IRONR, lw / 2, 0.25, 0); k.box(lw, 0.07, 0.05, IRONR, lw / 2, h - 0.18, 0); k.box(0.07, h - 0.3, 0.05, IRONR, 0.03, 0.2, 0); k.box(0.07, h - 0.3, 0.05, IRONR, lw, 0.2, 0);
      for (let x = 0.2; x < lw - 0.05; x += 0.2) { if (R() < 0.08) continue; const hh = h - 0.4 + (R() < 0.1 ? -0.4 : 0); k.box(0.022, hh, 0.022, IRON, x, 0.22, 0, 0, 0, (R() - 0.5) * 0.04); k.cone(0.03, 0.12, IRON, x, 0.22 + hh, 0, 4); }
      k.sph(0.2, IRONR, lw / 2, h * 0.58, 0, 1, 1, 0.2, 8, 6);                       // medalhão enferrujado
    }), vcol(0.85, 0.3));
    lm.castShadow = true;
    // balanço lento + range quando a folha inverte de sentido (só se a câmera estiver perto; no máximo a cada ~7 s por portão)
    const e0 = ctx?.entity, ph = (hashStr(String(e0?.id || JSON.stringify(p))) % 628) / 100, sp = 0.5 + (hashStr('g' + ph) % 25) / 100, mood = p.mood === 0 ? 0 : 1;
    let last = 0, cool = 3 + (hashStr('c' + ph) % 5);
    g.userData.animated = true;
    return {
      object: g,
      tick: (dt, t) => {
        const s = Math.sin(t * sp + ph);
        leaf.rotation.y = -0.35 - s * 0.32;
        cool -= dt;
        if (mood && cool < 0 && (s > 0.96 || s < -0.96) && last !== (s > 0 ? 1 : -1)) {
          last = s > 0 ? 1 : -1; cool = 7;
          const app = globalThis.vtt, cam = app?.engine?.camera?.position, e = e0 && app?.store?.entity?.(e0.id) || e0;
          if (cam && e?.position && Math.hypot(cam.x - e.position[0], cam.z - e.position[2]) < 26 && hasSound(CREAK)) playG(app, CREAK, { position: [e.position[0], (e.position[1] || 0) + 1, e.position[2]], volume: 0.45 });
        }
      },
    };
  },
});

// ---------------------------------------------------------------- janela distante com brilho (âmbar ou espectral); o mod mods/horrorV8.js apaga ao aproximar
// Só o painel brilhante (emissivo HDR do glowKit, sem luz real): o mod liga/desliga `root.visible`, o que nunca troca de programa.
registerPrimitive('pack:h3-gwin', {
  label: 'Janela com brilho', category: 'Terror', icon: '🪟', collider: 'none', hidden: true, defaults: { w: 0.9, h: 1.0, c: '#ffb25a', i: 3.2 },
  build(p) {
    const w = Math.max(0.4, Math.min(2, +p.w || 0.9)), hgt = Math.max(0.4, Math.min(2, +p.h || 1)), c = String(p.c || '#ffb25a'), g = grp();
    const m = GM(g, `h3gw:${r2(w)}:${r2(hgt)}:${c}`, (add, k) => {
      k.box(w, hgt, 0.02, c, 0, 0, 0);
      k.box(0.05, hgt, 0.025, '#241a12', 0, 0, 0); k.box(w, 0.05, 0.025, '#241a12', 0, hgt / 2 - 0.025, 0);    // caixilho: vira a cruz da janela
    }, Math.max(1.2, Math.min(5, +p.i || 3.2)));
    m.userData.hzGlow = true;
    return g;
  },
});

// ---------------------------------------------------------------- corvo
// V9 (4.3): corvo modelado (build/crow.js). Solto (tem entidade): material dos espantalhos, vira a cabeça, bica e sacode a cauda no
// shader. Na decoração fundida (pack:tower-decor, sem entidade): cor por vértice com faces duplas, parado, sem desenho a mais.
registerPrimitive('pack:h3-crow', {
  label: 'Corvo', category: 'Terror', icon: '🐦‍⬛', collider: 'none', hidden: true, defaults: { v: 0, fly: 0 },
  build(p, ctx) {
    const v = (p.v | 0) % 3, g = grp(), live = !!ctx?.entity;
    M(g, crowGeometry({ pose: p.fly ? 'fly' : 'perched', v, double: !live }), live ? crowMaterial() : vcol(0.55, 0.1));
    return g;
  },
});

// ---------------------------------------------------------------- mato, cardo, muda e arbusto seco (para rachaduras, quintais e prédios abandonados)
// V9 (4.3): nada de cone nem esfera — lâminas curvas, cardo de folhas dentadas com capítulo, muda com galhos e folhas em faixa,
// arbusto de galhos tortos com folhas soltas (build/plantKit.js).
const DRY = ['#6a7a3a', '#7d8a44', '#566a30', '#8a8a4a', '#9a9050', '#4f6030'];
const serrated = s => s <= 0 || s >= 1 ? 0 : Math.sin(Math.min(1, s * 1.15 + 0.08) * PI) * (Math.round(s * 5) % 2 ? 1.25 : 0.5);
function weedPlant(out, kind, v) {
  const R = rng(v * 17 + kind.length * 5), col = i => DRY[(i + v) % 6];
  if (kind === 'tuft') {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * PI * 2 + R() * 0.7, r = R() * 0.07;
      leafStrip(out, { base: [Math.cos(a) * r, -0.01, Math.sin(a) * r], yaw: a, el: 1.15 + R() * 0.38, len: 0.32 + R() * 0.36, width: 0.028 + R() * 0.018, droop: 0.3 + R() * 0.9, fold: 0.4, segs: 3, color: col(i), tip: i % 3 === 0 ? '#b0a060' : DRY[(i + v + 1) % 6], twist: (R() - 0.5) * 1.6, profile: s => s >= 1 ? 0 : s <= 0 ? 0.55 : 1 - s * s * 0.55 });
    }
    return;
  }
  if (kind === 'weed') {
    const H = 0.72 + R() * 0.3, main = curve([[0, -0.01, 0], [0.03, H * 0.35, -0.02], [-0.02, H * 0.7, 0.015], [0.015, H, 0]], 6);
    stem(out, { pts: main, r0: 0.018, r1: 0.007, sides: 3, color: '#77743f', tip: '#938c50' });
    const tips = [main[main.length - 1]];
    for (let i = 0; i < 2; i++) {
      const from = main[2 + i], a = R() * PI * 2, end = [from[0] + Math.cos(a) * 0.19, from[1] + 0.2 + R() * 0.14, from[2] + Math.sin(a) * 0.19];
      stem(out, { pts: [from, [(from[0] + end[0]) / 2 + Math.cos(a) * 0.04, (from[1] + end[1]) / 2 - 0.02, (from[2] + end[2]) / 2 + Math.sin(a) * 0.04], end], r0: 0.009, r1: 0.004, sides: 3, color: '#77743f' });
      tips.push(end);
    }
    for (let i = 0; i < 10; i++) {
      const y = i < 6 ? 0 : i - 5, a = i * 2.4 + R(), from = i < 6 ? [Math.cos(a) * 0.015, 0.02 + R() * 0.03, Math.sin(a) * 0.015] : main[y];
      leafStrip(out, { base: from, yaw: a, el: 0.55 + R() * 0.6, len: (i < 6 ? 0.4 : 0.27) + R() * 0.12, width: i < 6 ? 0.17 : 0.12, droop: 1.0 + R() * 0.7, fold: 0.3, segs: 5, color: col(i), tip: '#8a8a4a', profile: serrated });
    }
    tips.forEach((t, i) => heads(out, { at: t, kind: 'capitulum', r: i ? 0.064 : 0.086, color: i === 2 ? '#9a8a68' : '#6a4a6a', heart: '#56602c', seed: v * 7 + i, bracts: 6, petals: 9, rings: 1 }));
    return;
  }
  if (kind === 'sapling') {
    const hh = 1.6 + v * 0.35, trunk = curve([[0, -0.02, 0], [0.05, hh * 0.3, 0.02], [0.015, hh * 0.62, -0.03], [0.09, hh, 0.03]], 8);
    stem(out, { pts: trunk, r0: 0.038, r1: 0.008, sides: 4, color: '#6b5a40', tip: '#8a7650' });
    const leavesAt = (p0, p1, n) => {
      for (let k = 0; k < n; k++) {
        const t = k === n - 1 ? 1 : 0.3 + 0.7 * k / n, a = R() * PI * 2;
        leafStrip(out, { base: [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t], yaw: a, el: -0.1 + R() * 0.9, len: 0.17 + R() * 0.1, width: 0.08 + R() * 0.035, droop: 0.9, segs: 2, cols: 2, color: col(k), tip: '#9a9050' });
      }
    };
    for (let i = 0; i < 5; i++) {
      const at = trunk[2 + i], a = i * 2.3 + R(), l = 0.42 - i * 0.04;
      const end = [at[0] + Math.cos(a) * l, at[1] + 0.18 + R() * 0.16, at[2] + Math.sin(a) * l], mid = [at[0] + Math.cos(a) * l * 0.55, at[1] + 0.16, at[2] + Math.sin(a) * l * 0.55];
      stem(out, { pts: [at, mid, end], r0: 0.015, r1: 0.005, sides: 3, color: '#6b5a40' });
      leavesAt(mid, end, 9);
    }
    leavesAt(trunk[6], trunk[8], 11);
    return;
  }
  // arbusto seco: 7 galhos tortos que se abrem + 60 folhas soltas
  const ends = [];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * PI * 2 + R() * 0.6, r = 0.22 + R() * 0.24, h = 0.4 + R() * 0.45;
    const mid = [Math.cos(a) * r * 0.4 + (R() - 0.5) * 0.1, h * 0.62, Math.sin(a) * r * 0.4 + (R() - 0.5) * 0.1], end = [Math.cos(a) * r, h, Math.sin(a) * r];
    stem(out, { pts: [[Math.cos(a) * 0.09, -0.02, Math.sin(a) * 0.09], mid, end], r0: 0.019, r1: 0.004, sides: 3, color: '#75634a', tip: '#948260' });
    const b = a + (i % 2 ? 1.1 : -1.1), fork = [mid[0] + Math.cos(b) * 0.2, mid[1] + 0.14 + R() * 0.1, mid[2] + Math.sin(b) * 0.2];
    stem(out, { pts: [mid, fork], r0: 0.009, r1: 0.003, sides: 3, color: '#7a6848' });
    ends.push([mid, end], [mid, fork]);
  }
  for (let k = 0; k < 60; k++) {
    const [p0, p1] = ends[k % ends.length], t = 0.35 + R() * 0.75, a = R() * PI * 2, e = -0.4 + R() * 1.3;
    ovalLeaf(out, { base: [p0[0] + (p1[0] - p0[0]) * t + (R() - 0.5) * 0.09, p0[1] + (p1[1] - p0[1]) * t + (R() - 0.5) * 0.09, p0[2] + (p1[2] - p0[2]) * t + (R() - 0.5) * 0.09], dir: [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], len: 0.11 + R() * 0.06, width: 0.065 + R() * 0.03, color: col(k % 5) });
  }
}
registerPrimitive('pack:h3-tuft', {
  label: 'Mato', category: 'Terror', icon: '🌿', collider: 'none', hidden: true, defaults: { k: 'tuft', v: 0, s: 1 },
  build(p) {
    const kind = ['tuft', 'weed', 'sapling', 'shrub'].includes(p.k) ? p.k : 'tuft', v = (p.v | 0) % 4, g = grp();
    const body = M(g, plantGeometry(`h3tuft:${kind}:${v}`, out => weedPlant(out, kind, v)), vcol(1, 0));
    body.castShadow = false;
    return g;
  },
});

// ================================================================ CIDADE FANTASMA
// ---------------------------------------------------------------- roda-gigante parada (enferrujada, cabines desbotadas, uma caída)
registerPrimitive('pack:h3-ferris', {
  label: 'Roda-gigante abandonada', category: 'Terror', icon: '🎡', collider: 'none', surface: 'metal', defaults: { r: 6.5, n: 10, v: 0 },
  build(p) {
    const r = Math.max(4, Math.min(9, +p.r || 6.5)), n = Math.max(6, Math.min(14, p.n | 0 || 10)), v = (p.v | 0) % 4, g = grp();
    const H = r + 1.5;
    V(g, `h3fw:${r}:${n}:${v}`, (add, k) => {
      const R = rng(v * 29 + n);
      const rim = RUST[v % 5], pale = '#8d8f88';
      // pés em A (dois lados), eixo, aros, raios e cabines penduradas
      for (const sz of [-1, 1]) {
        const z = sz * 0.55;
        for (const sx of [-1, 1]) { k.rod([0, H, z], [sx * r * 0.62, 0, sz * 1.5], 0.13, '#5f5a50', 6); }
        k.rod([-r * 0.62, 0.15, sz * 1.5], [r * 0.62, 0.15, sz * 1.5], 0.1, '#5f5a50', 5);
        for (const [rr, w] of [[r, 0.07], [r * 0.58, 0.05]]) for (let i = 0; i < 28; i++) { const a0 = i / 28 * PI * 2, a1 = (i + 1) / 28 * PI * 2; k.rod([Math.cos(a0) * rr, H + Math.sin(a0) * rr, z], [Math.cos(a1) * rr, H + Math.sin(a1) * rr, z], w, i % 5 === 0 ? pale : rim, 5); }
        for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2 + 0.1; k.rod([0, H, z], [Math.cos(a) * r, H + Math.sin(a) * r, z], 0.03, i % 3 === 0 ? pale : RUST[i % 5], 4); }
      }
      k.cyl(0.32, 0.32, 1.5, '#4d4a42', 0, H - 0.75, 0, 10, PI / 2); k.cyl(0.52, 0.52, 0.18, '#6b3a1f', 0, H - 0.09, 0.62, 10, PI / 2); k.cyl(0.52, 0.52, 0.18, '#6b3a1f', 0, H - 0.09, -0.62, 10, PI / 2);
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2, px = Math.cos(a) * r, py = H + Math.sin(a) * r;
        if (i === 3 && n > 7) { k.rod([px, py, 0.55], [px + 0.1, py - 0.35, 0.55], 0.02, IRONR, 4); continue; }          // cabine que caiu (só o suporte dobrado)
        const c = FADED[(i + v) % 5];
        k.rod([px, py, 0.55], [px, py, -0.55], 0.035, IRONR, 5);
        k.rod([px, py, 0.4], [px, py - 0.45, 0.4], 0.02, IRONR, 4); k.rod([px, py, -0.4], [px, py - 0.45, -0.4], 0.02, IRONR, 4);
        k.box(1.1, 0.07, 0.95, '#5a5448', px, py - 0.52, 0); k.box(1.1, 0.7, 0.05, c, px, py - 0.5, 0.45); k.box(1.1, 0.7, 0.05, c, px, py - 0.5, -0.45); k.box(0.05, 0.7, 0.9, c, px - 0.55, py - 0.5, 0); k.box(0.05, 0.7, 0.9, c, px + 0.55, py - 0.5, 0);
        k.box(1.22, 0.06, 1.05, mixc(c, '#3a2a1a', 0.45), px, py + 0.2, 0); k.cone(0.55, 0.28, mixc(c, '#3a2a1a', 0.3), px, py + 0.24, 0, 4, 0, 0);
        if (R() < 0.45) k.box(0.9, 0.18, 0.06, RUST[(i + 1) % 5], px, py - 0.4, 0.5);                                   // mancha de ferrugem
      }
      k.box(2.2, 0.3, 1.4, '#6b665a', 0, 0, 2.2); k.box(0.12, 1.7, 0.12, '#6b665a', -0.9, 0, 2.2); k.box(0.12, 1.7, 0.12, '#6b665a', 0.9, 0, 2.2); k.box(2.1, 0.12, 0.7, '#8a8d82', 0, 1.7, 2.2, 0, 0, 0.08);   // bilheteria / plataforma torta
    }, 0.85, 0.3);
    return g;
  },
});

// ---------------------------------------------------------------- carrossel inclinado (plataforma e teto tombados, cavalinhos desbotados)
registerPrimitive('pack:h3-carousel', {
  label: 'Carrossel inclinado', category: 'Terror', icon: '🎠', collider: 'none', surface: 'metal', defaults: { r: 3.2, v: 0 },
  build(p) {
    const r = Math.max(2.2, Math.min(5, +p.r || 3.2)), v = (p.v | 0) % 3, g = grp();
    V(g, `h3cb:${r}:${v}`, (add, k) => { k.cyl(r + 0.15, r + 0.2, 0.32, '#6a655a', 0, 0, 0, 20); k.cyl(0.35, 0.45, 0.45, '#4f4a40', 0, 0.3, 0, 10); }, 0.9, 0.1);
    const top = new THREE.Group(); top.position.set(0, 0.34, 0); top.rotation.set(0.1, 0.3 * (v - 1), -0.07); g.add(top);
    M(top, colored(`h3ct:${r}:${v}`, (add, k) => {
      const R = rng(v * 11 + 7);
      k.cyl(r, r, 0.14, '#7d6a4a', 0, 0.06, 0, 20); k.cyl(0.22, 0.22, 3.1, '#8a7a5a', 0, 0.1, 0, 10);
      const N = 8;
      for (let i = 0; i < N; i++) {
        const a = i / N * PI * 2, hx = Math.cos(a) * r * 0.68, hz = Math.sin(a) * r * 0.68, yaw = -a + PI / 2, y0 = 0.45 + (i % 2) * 0.25, c = FADED[(i + v) % 5];
        k.rod([hx, 0.15, hz], [hx, 2.8, hz], 0.035, '#9a9a8a', 5);                                                                // vara
        if (i === 5) { k.rod([hx, 0.35, hz], [hx + 0.3, 0.2, hz + 0.1], 0.04, '#6b665a', 4); continue; }                          // um cavalinho solto, só a vara
        k.box(0.85, 0.34, 0.3, c, hx, y0 + 0.28, hz, yaw);                                                                         // corpo
        k.box(0.3, 0.55, 0.2, c, hx + Math.cos(yaw) * 0.32, y0 + 0.62, hz - Math.sin(yaw) * 0.32, yaw, 0, -0.5);                   // pescoço
        k.box(0.3, 0.2, 0.16, mixc(c, '#222', 0.2), hx + Math.cos(yaw) * 0.5, y0 + 0.9, hz - Math.sin(yaw) * 0.5, yaw);            // cabeça
        for (const s of [-0.28, 0.28]) { k.box(0.08, 0.4, 0.08, mixc(c, '#222', 0.3), hx + Math.cos(yaw) * s, y0 - 0.0, hz - Math.sin(yaw) * s + 0.06, yaw); k.box(0.08, 0.4, 0.08, mixc(c, '#222', 0.3), hx + Math.cos(yaw) * s, y0, hz - Math.sin(yaw) * s - 0.06, yaw); }
        k.box(0.5, 0.06, 0.04, RUST[i % 5], hx, y0 + 0.2, hz, yaw);
      }
      k.cone(r + 0.55, 1.4, '#7a4a3a', 0, 3.05, 0, 16); k.torus(r + 0.5, 0.06, '#b0a070', 0, 3.1, 0, PI / 2, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; k.box(0.22, 0.28, 0.04, i % 2 ? '#8a6a5a' : '#8d8f88', Math.cos(a) * (r + 0.5), 2.95, Math.sin(a) * (r + 0.5), -a + PI / 2); }
      k.rod([0, 4.4, 0], [0, 4.9, 0], 0.03, '#6b665a', 4); k.sph(0.12, '#a89f60', 0, 4.95, 0, 1, 1, 1, 6, 5);
    }), vcol(0.8, 0.25));
    return g;
  },
});

// ---------------------------------------------------------------- posto de gasolina abandonado (cobertura, 2 bombas, quiosque, placa de preços torta)
registerPrimitive('pack:h3-gas', {
  label: 'Posto abandonado', category: 'Terror', icon: '⛽', collider: 'none', surface: 'concrete', defaults: { w: 13, d: 8, v: 0 },
  build(p) {
    const w = Math.max(10, Math.min(18, +p.w || 13)), d = Math.max(6, Math.min(12, +p.d || 8)), v = (p.v | 0) % 3, g = grp();
    V(g, `h3gs:${w}:${d}:${v}`, (add, k) => {
      const R = rng(v * 7 + 11), red = ['#8a3a2a', '#2f5a7a', '#6a7a3a'][v], top = 4.6;
      // cobertura: laje com faixa colorida, 4 colunas, forro sujo
      k.box(w, 0.28, d, '#8d8f88', 0, top, 0); k.box(w + 0.04, 0.34, 0.5, red, 0, top - 0.02, d / 2); k.box(w + 0.04, 0.34, 0.5, red, 0, top - 0.02, -d / 2);
      k.box(w - 0.3, 0.04, d - 0.3, '#5a5d55', 0, top - 0.05, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(0.42, top, 0.42, '#8d8f88', sx * (w / 2 - 1.4), 0, sz * (d / 2 - 1.0)); k.box(0.45, 0.8, 0.45, RUST[(sx + sz + 4) % 5], sx * (w / 2 - 1.4), 0, sz * (d / 2 - 1.0)); }
      // ilhas e bombas (uma tombada)
      for (let i = 0; i < 2; i++) {
        const x = (i ? 1 : -1) * w * 0.17, z = 0.3;
        k.box(1.2, 0.2, 4.6, '#7d7e76', x, 0, z);
        for (const s of [-1, 1]) {
          const bz = z + s * 1.2;
          if (i === 1 && s === 1) { k.box(0.8, 0.42, 1.5, FADED[2], x - 0.4, 0.2, bz + 0.7, 0.5, 0, 0); k.box(0.5, 0.06, 0.5, '#2a2a2a', x - 0.4, 0.62, bz + 0.7, 0.5); continue; }
          k.box(0.7, 1.55, 0.45, '#8a8d82', x, 0.2, bz); k.box(0.5, 0.3, 0.05, '#1a1d1c', x, 1.2, bz + 0.24); k.box(0.72, 0.18, 0.47, red, x, 1.6, bz);
          k.rod([x + 0.3, 1.0, bz], [x + 0.65, 0.5, bz + 0.2], 0.025, '#1a1a1a', 4); k.rod([x + 0.65, 0.5, bz + 0.2], [x + 0.55, 0.2, bz + 0.5], 0.025, '#1a1a1a', 4);
        }
      }
      // quiosque de loja (de fundos), vidro escuro, porta, toldo caído
      const kz = -d / 2 - 2.6, kw = 7.5, kd = 4.4;
      k.box(kw, 3.2, kd, '#a89f8a', 0, 0, kz); k.box(kw + 0.4, 0.3, kd + 0.5, '#6a6d66', 0, 3.2, kz);
      k.box(kw - 1.4, 1.7, 0.06, '#0f1517', -0.4, 0.8, kz + kd / 2 + 0.02); k.box(1.0, 2.1, 0.07, '#2f2a24', kw / 2 - 1.1, 0.0, kz + kd / 2 + 0.03);
      k.box(kw - 1.4, 0.05, 0.05, '#4a4b44', -0.4, 1.65, kz + kd / 2 + 0.05); k.box(0.05, 1.7, 0.05, '#4a4b44', -0.4, 0.8, kz + kd / 2 + 0.05);
      k.box(kw + 0.2, 0.18, 0.15, red, 0, 2.7, kz + kd / 2 + 0.1);
      k.box(kw - 1.0, 0.06, 1.4, '#5a5d55', 0, 2.2, kz + kd / 2 + 0.8, 0, -0.55);                                                 // toldo caído
      for (let i = 0; i < 5; i++) k.box(0.5 + R() * 0.8, 0.9 + R() * 1.4, 0.04, RUST[i], -kw / 2 + 0.7 + i * 1.5, 2.4, kz + kd / 2 + 0.03);   // ferrugem escorrida
      // mastro com placa de preços (torta)
      const px = w / 2 + 2.2, pz = d / 2 - 0.5;
      k.box(0.22, 7.2, 0.22, '#6a6d66', px, 0, pz, 0, 0, 0.05); k.box(1.5, 2.2, 0.16, '#d8d0b0', px + 0.4, 4.7, pz, 0, 0, 0.18); k.box(1.4, 0.55, 0.18, red, px + 0.35, 6.55, pz, 0, 0, 0.18);
      for (let i = 0; i < 3; i++) k.box(1.1, 0.25, 0.18, '#26282a', px + 0.45 - i * 0.05, 4.4 + i * 0.52, pz, 0, 0, 0.18);
    }, 0.85, 0.1);
    return g;
  },
  segments: (e, root) => {
    const w = Math.max(10, Math.min(18, +e.params?.w || 13)), d = Math.max(6, Math.min(12, +e.params?.d || 8)), kz = -d / 2 - 2.6, kw = 7.5, kd = 4.4, out = [];
    out.push(...polySegs(e, root, [[-kw / 2, kz - kd / 2], [kw / 2, kz - kd / 2], [kw / 2, kz + kd / 2], [-kw / 2, kz + kd / 2]], 0, 3.2));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (w / 2 - 1.4), z = sz * (d / 2 - 1.0); out.push(...polySegs(e, root, [[x - 0.21, z - 0.21], [x + 0.21, z - 0.21], [x + 0.21, z + 0.21], [x - 0.21, z + 0.21]], 0, 4.6)); }
    return out;
  },
});

// ---------------------------------------------------------------- carro enferrujado de portas abertas
// p: { v (cor/tipo), open: 'l'|'r'|'b' (portas abertas) , kind: 'sedan'|'van', flat: pneu vazio }
registerPrimitive('pack:h3-car', {
  label: 'Carro abandonado (portas abertas)', category: 'Terror', icon: '🚗', collider: 'box', surface: 'metal', defaults: { v: 0, open: 'b', kind: 'sedan' },
  build(p) {
    const v = (p.v | 0) % 5, open = ['l', 'r', 'b', 'n'].includes(p.open) ? p.open : 'b', kind = p.kind === 'van' ? 'van' : 'sedan', g = grp();
    V(g, `h3car:${kind}:${v}:${open}`, (add, k) => {
      const R = rng(v * 19 + 3), body = ['#6b5a3a', '#4f6a6a', '#7a3a2a', '#8a8a7a', '#3f5a40'][v], rust = RUST[v % 5], L = kind === 'van' ? 4.9 : 4.3, H = kind === 'van' ? 1.9 : 1.45;
      k.box(1.78, 0.62, L, body, 0, 0.32, 0);                                                                                      // chassi/carroceria
      if (kind === 'van') k.box(1.74, 0.95, L - 1.0, body, 0, 0.9, -0.5); else { k.box(1.62, 0.55, 2.1, body, 0, 0.92, -0.15); k.box(1.5, 0.04, 2.0, '#2c2d2c', 0, 1.46, -0.15); }
      k.box(1.6, 0.52, 0.04, '#0f1517', 0, 1.0, L / 2 - 1.0 - 0.1, 0, -0.5);                                                       // para-brisa escuro
      for (let i = 0; i < 7; i++) k.box(0.25 + R() * 0.5, 0.05, 0.3 + R() * 0.5, rust, (R() - 0.5) * 1.5, 0.3 + R() * 0.9, (R() - 0.5) * L * 0.8 + 0.2, R() * 3);   // ferrugem
      k.box(1.5, 0.04, 0.9, '#3a3a38', 0, 0.64, L / 2 - 0.5);                                                                     // capô sujo
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const flat = sz < 0 && sx > 0 && v % 2 === 0; k.cyl(flat ? 0.28 : 0.34, flat ? 0.28 : 0.34, 0.24, '#1c1c1c', sx * 0.9, flat ? 0.28 : 0.34, sz * L * 0.32, 10, 0, PI / 2); k.cyl(0.14, 0.14, 0.26, '#6a6d66', sx * 0.9, flat ? 0.28 : 0.34, sz * L * 0.32, 6, 0, PI / 2); }
      // portas: as abertas giram 1,05 rad em torno da dobradiça dianteira (hz); as fechadas ficam coladas à lateral
      const doorY = 0.62, hz = kind === 'van' ? 0.9 : 0.55, th = 1.05;
      for (const sx of [-1, 1]) {
        const isOpen = open === 'b' || (open === 'l' && sx < 0) || (open === 'r' && sx > 0), hx = sx * 0.9;
        if (isOpen) k.box(0.05, 0.85, 1.15, body, hx + sx * 0.575 * Math.sin(th), doorY, hz - 0.575 * Math.cos(th), -sx * th);
        else k.box(0.04, 0.85, 1.15, body, hx, doorY, hz - 0.575);
      }
      k.box(0.35, 0.12, 0.05, '#1a1a18', 0.5, 0.45, -L / 2 - 0.02);
    }, 0.85, 0.25);
    return g;
  },
});

// ---------------------------------------------------------------- carrinho de compras tombado
registerPrimitive('pack:h3-cart', {
  label: 'Carrinho de compras tombado', category: 'Terror', icon: '🛒', collider: 'none', surface: 'metal', hidden: true, defaults: { v: 0 },
  build(p) {
    const v = (p.v | 0) % 3, g = grp();
    const m = V(g, `h3cart:${v}`, (add, k) => {
      const c = '#8d908a', r = '#7a4a2a';
      for (let i = 0; i <= 4; i++) { const y = i * 0.1; k.rod([-0.3, y, -0.42], [0.3, y, -0.42], 0.01, c, 3); k.rod([-0.3, y, 0.42], [0.3, y, 0.42], 0.01, c, 3); }
      for (let i = 0; i <= 6; i++) { const x = -0.3 + i * 0.1; k.rod([x, 0, -0.42], [x, 0.42, -0.42], 0.01, i % 3 ? c : r, 3); k.rod([x, 0, 0.42], [x, 0.42, 0.42], 0.01, c, 3); }
      for (let i = 0; i <= 8; i++) k.rod([-0.3, 0, -0.42 + i * 0.105], [0.3, 0, -0.42 + i * 0.105], 0.009, c, 3);
      k.rod([-0.3, 0.42, -0.42], [-0.3, 0.42, 0.42], 0.015, c, 4); k.rod([-0.3, 0.42, 0.42], [-0.62, 0.55, 0.42], 0.018, c, 4); k.rod([-0.3, 0.42, -0.42], [-0.62, 0.55, -0.42], 0.018, c, 4); k.rod([-0.62, 0.55, -0.42], [-0.62, 0.55, 0.42], 0.02, '#a03a2a', 4);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.cyl(0.035, 0.035, 0.03, '#1a1a1a', sx * 0.25, -0.08, sz * 0.38, 6, 0, PI / 2); k.rod([sx * 0.25, 0, sz * 0.38], [sx * 0.25, -0.06, sz * 0.38], 0.01, c, 3); }
    }, 0.6, 0.55);
    m.rotation.set(0, 0, 1.5 + (v - 1) * 0.1); m.position.set(0.0, 0.42, 0);
    g.rotation.y = v * 1.7;
    return g;
  },
});

// ---------------------------------------------------------------- fios arrebentados (entre pontos, com flecha; um lado solto no chão)
// p: { pts: [[x,y,z]…] relativos à entidade (cada trecho entre dois pontos vira 3 fios com flecha), torn: índice do trecho que arrebentou (cai ao chão) }
registerPrimitive('pack:h3-wire', {
  label: 'Fios arrebentados', category: 'Terror', icon: '〰️', collider: 'none', hidden: true, defaults: { pts: [[0, 6, 0], [10, 6, 0]], torn: -1 },
  build(p) {
    const pts = (p.pts || []).map(q => q.map(Number)), g = grp();
    if (pts.length < 2) return g;
    const key = `h3wire:${+p.torn}:${pts.map(q => q.map(r2).join(',')).join(';')}`;
    const m = V(g, key, (add, k) => {
      const R = rng(hashStr(key));
      for (let s = 1; s < pts.length; s++) {
        const a = pts[s - 1], b = pts[s], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(4, Math.round(len / 1.2)), torn = s - 1 === (p.torn | 0);
        for (let w = 0; w < 3; w++) {
          const off = (w - 1) * 0.18, sag = len * 0.035 * (0.8 + R() * 0.5);
          let prev = null;
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            if (torn && t > 0.55) break;
            const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t + off, y = a[1] + (b[1] - a[1]) * t - Math.sin(t * PI) * sag - (torn ? t * t * (a[1] - 1.2) * 0.9 : 0);
            const cur = [x, Math.max(0.05, y), z];
            if (prev) k.rod(prev, cur, 0.011, '#17181a', 3);
            prev = cur;
          }
          if (torn && prev) { k.rod(prev, [prev[0] + 0.5 + R() * 0.4, 0.04, prev[2] + (R() - 0.5) * 0.4], 0.011, '#17181a', 3); }
        }
        for (const q of [a, b]) { k.box(0.45, 0.06, 0.06, '#5a5d55', q[0], q[1] + 0.02, q[2]); for (let w = 0; w < 3; w++) k.cyl(0.03, 0.03, 0.08, '#8d8f88', q[0] - 0.15 + w * 0.15, q[1] + 0.02, q[2], 5); }
      }
    }, 0.6, 0.2);
    m.castShadow = false;
    return g;
  },
});

// ---------------------------------------------------------------- placa torta (poste inclinado, placa dobrada)
registerPrimitive('pack:h3-sign', {
  label: 'Placa torta', category: 'Terror', icon: '🪧', collider: 'none', surface: 'metal', hidden: true, defaults: { v: 0 },
  build(p) {
    const v = (p.v | 0) % 5, g = grp();
    const body = V(g, `h3sign:${v}`, (add, k) => {
      const R = rng(v * 23 + 1);
      k.cyl(0.035, 0.04, 2.5, '#6a6d66', 0, 0, 0, 6);
      if (v === 0) { k.cyl(0.38, 0.38, 0.03, '#8a2a24', 0, 2.2, 0.05, 8, PI / 2); k.box(0.5, 0.09, 0.035, '#d8d4c4', 0, 2.2, 0.07); }                            // PARE
      else if (v === 1) { k.cone(0.45, 0.6, '#c8a838', 0, 1.9, 0.05, 3, PI / 2, 0); k.box(0.07, 0.3, 0.035, '#1a1a1a', 0, 2.05, 0.1); }                       // alerta
      else if (v === 2) { k.box(0.95, 0.3, 0.03, '#2f5a7a', 0, 2.1, 0.05); k.box(0.8, 0.07, 0.035, '#d8d4c4', 0, 2.1, 0.07); }                                    // placa de rua
      else if (v === 3) { k.box(0.7, 0.7, 0.03, '#d8d4c4', 0, 1.8, 0.05, 0, 0, 0.78); k.box(0.52, 0.52, 0.035, '#2f6a8a', 0, 1.8, 0.07, 0, 0, 0.78); }            // placa quadrada em losango
      else { k.box(1.3, 0.5, 0.03, '#d8d0a0', 0, 2.1, 0.05); for (let i = 0; i < 3; i++) k.box(0.9 - i * 0.15, 0.04, 0.035, '#3a3a38', -0.05, 2.2 - i * 0.12, 0.07); }  // anúncio
      for (let i = 0; i < 4; i++) k.box(0.1 + R() * 0.2, 0.05, 0.04, RUST[i], (R() - 0.5) * 0.4, 1.7 + R() * 0.7, 0.08);
    }, 0.75, 0.35);
    body.rotation.z = (v % 2 ? -1 : 1) * (0.1 + (v * 0.04));
    body.rotation.x = 0.06 * (v - 2);
    return g;
  },
});

// ---------------------------------------------------------------- decalques: ferrugem escorrida, tinta descascando, rachaduras, umidade (UM atlas, UM material)
// Atlas 4×4 de células 128 px: linha 0 = ferrugem escorrida, 1 = tinta descascando, 2 = rachaduras, 3 = manchas de umidade/mofo.
const decalAtlas = () => ctex('h3decal-atlas', 512, 512, (c, W, H) => {
  const R = rng(4242), cs = 128;
  const cell = (cx, cy, fn) => { c.save(); c.beginPath(); c.rect(cx * cs, cy * cs, cs, cs); c.clip(); c.translate(cx * cs, cy * cs); fn(); c.restore(); };
  c.clearRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) cell(i, 0, () => {                                          // ferrugem escorrida (parte de cima para baixo)
    const g0 = c.createRadialGradient(64, 0, 4, 64, 0, 60); g0.addColorStop(0, 'rgba(115,58,24,0.7)'); g0.addColorStop(1, 'rgba(115,58,24,0)'); c.fillStyle = g0; c.fillRect(0, 0, cs, 50);
    const n = 5 + i * 2;
    for (let k = 0; k < n; k++) {
      const x = 8 + R() * 112, w = 2 + R() * 7, len = 45 + R() * 80, g = c.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, `rgba(${100 + R() * 40 | 0},${48 + R() * 20 | 0},22,0.8)`); g.addColorStop(0.7, 'rgba(90,45,20,0.35)'); g.addColorStop(1, 'rgba(90,45,20,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(x - w / 2, 0); c.lineTo(x + w / 2, 0); c.lineTo(x + w * (0.2 + R() * 0.5), len); c.lineTo(x - w * 0.1, len * 0.95); c.fill();
    }
  });
  for (let i = 0; i < 4; i++) cell(i, 1, () => {                                          // tinta descascando: placas claras com borda enrolada e fundo escuro
    for (let k = 0; k < 7 + i * 2; k++) {
      const x = R() * 128, y = R() * 128, r = 10 + R() * 24;
      c.beginPath(); for (let j = 0; j < 9; j++) { const a = j / 9 * PI * 2, rr = r * (0.55 + R() * 0.6); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.8; j ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath();
      c.fillStyle = 'rgba(30,26,22,0.55)'; c.fill();
      c.beginPath(); for (let j = 0; j < 9; j++) { const a = j / 9 * PI * 2, rr = r * (0.3 + R() * 0.4); const px = x + 3 + Math.cos(a) * rr, py = y + 2 + Math.sin(a) * rr * 0.8; j ? c.lineTo(px, py) : c.moveTo(px, py); } c.closePath();
      c.fillStyle = `rgba(${190 + R() * 40 | 0},${185 + R() * 40 | 0},${165 + R() * 30 | 0},0.75)`; c.fill();
    }
  });
  for (let i = 0; i < 4; i++) cell(i, 2, () => {                                          // rachaduras: passeio aleatório com ramos
    c.lineCap = 'round'; c.strokeStyle = 'rgba(12,11,9,0.92)';
    const walk = (x, y, a, len, w, depth) => {
      if (len < 6 || depth > 3) return;
      c.lineWidth = w; c.beginPath(); c.moveTo(x, y);
      let px = x, py = y; const steps = Math.round(len / 7);
      for (let s = 0; s < steps; s++) { a += (R() - 0.5) * 0.9; px += Math.cos(a) * 7; py += Math.sin(a) * 7; c.lineTo(px, py); if (R() < 0.22) walk(px, py, a + (R() < 0.5 ? 0.9 : -0.9), len * 0.5, Math.max(0.8, w * 0.65), depth + 1); }
      c.stroke();
    };
    walk(64, 64, R() * PI * 2, 90, 3 + i * 0.4, 0); walk(64, 64, R() * PI * 2, 70, 2.4, 0); walk(64, 64, R() * PI * 2, 60, 2, 0);
  });
  for (let i = 0; i < 4; i++) cell(i, 3, () => {                                          // umidade: mancha escura de cima para baixo com mofo esverdeado
    const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(30,38,30,0.6)'); g.addColorStop(0.6, 'rgba(36,44,34,0.3)'); g.addColorStop(1, 'rgba(36,44,34,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(128, 0); for (let x = 128; x >= 0; x -= 16) c.lineTo(x, 70 + R() * 55); c.closePath(); c.fill();
    for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(${60 + R() * 30 | 0},${88 + R() * 40 | 0},${50 + R() * 20 | 0},${0.1 + R() * 0.3})`; c.fillRect(R() * 128, R() * 90, 1 + R() * 4, 1 + R() * 3); }
  });
});
const decalMat = () => mat('h3decal', () => new THREE.MeshStandardMaterial({ map: decalAtlas(), transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
/**
 * p.list: [[célula 0..15, x, y, z, yaw, largura, altura, plano]…] relativos à entidade. plano 0 = vertical (centro em y, frente em +z local girada por yaw);
 * plano 1 = deitado no chão (y, a largura em x e a altura em z locais, girado por yaw).
 */
registerPrimitive('pack:h3-decals', {
  label: 'Manchas e rachaduras', category: 'Terror', icon: '🩹', collider: 'none', hidden: true, defaults: { list: [] },
  build(p) {
    const list = Array.isArray(p.list) ? p.list : [], g = grp();
    if (!list.length) return g;
    const pos = new Float32Array(list.length * 12), nor = new Float32Array(list.length * 12), uv = new Float32Array(list.length * 8), idx = new Uint32Array(list.length * 6);
    list.forEach((it, i) => {
      const [cell, x, y, z, yaw, w, h, flat] = it.map(Number), c = Math.cos(yaw), s = Math.sin(yaw), cx = cell % 4, cy = Math.floor(cell / 4) % 4;
      // cantos locais (u: ao longo da largura; vv: altura ou profundidade)
      const cs = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
      for (let q = 0; q < 4; q++) {
        const [u, vv] = cs[q];
        let lx = u, ly = 0, lz = 0;
        if (flat) { lz = -vv; } else { ly = vv; }
        pos.set([x + lx * c + lz * s, y + ly, z - lx * s + lz * c], i * 12 + q * 3);
        nor.set(flat ? [0, 1, 0] : [s, 0, c], i * 12 + q * 3);
        const uu = (cx + (q === 0 || q === 3 ? 0.02 : 0.98)) / 4, vq = 1 - (cy + (q < 2 ? 0.98 : 0.02)) / 4;
        uv.set([uu, vq], i * 8 + q * 2);
      }
      const b = i * 4; idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.userData.shared = false;
    const m = new THREE.Mesh(geo, decalMat()); m.castShadow = false; m.receiveShadow = false; m.renderOrder = 2;
    g.add(m);
    return g;
  },
});

registerFootprints({
  'h3-ferris': [14, 6, 0, 'Roda-gigante abandonada', 'none'], 'h3-carousel': [8, 8, 0, 'Carrossel inclinado', 'none'], 'h3-gas': [14, 12, 0, 'Posto abandonado', 'none'], 'h3-car': [1.9, 4.4, 1, 'Carro abandonado'],
  'h3-cart': [1, 0.9, 0, 'Carrinho de compras tombado', 'none'], 'h3-wire': [10, 1, 0, 'Fios arrebentados', 'none'], 'h3-sign': [0.6, 0.3, 0, 'Placa torta', 'none'], 'h3-decals': [4, 4, 0, 'Manchas', 'none'],
  'h3-well': [2.2, 2.2, 1, 'Poço lacrado'], 'h3-railing': [3, 0.3, 0, 'Grade torta', 'none'], 'h3-tomb': [0.9, 0.5, 0, 'Lápide musgosa', 'none'], 'h3-lantern': [0.8, 0.3, 0, 'Lanterna balançando', 'none'],
  'h3-gate': [3, 0.6, 0, 'Portão que range', 'none'], 'h3-gwin': [1, 0.1, 0, 'Janela com brilho', 'none'], 'h3-crow': [0.3, 0.3, 0, 'Corvo', 'none'], 'h3-tuft': [0.6, 0.6, 0, 'Mato', 'none'], 'h3-rot': [1, 1, 0, 'Casa apodrecida', 'none'],
});
