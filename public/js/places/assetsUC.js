// V8 (U-C, 6.2 itens 8, 11-18) — peças novas do comércio pequeno/noturno e das garagens: loja 24h (fachada com faixa LED e placa
// 24H, geladeira iluminada, ATM), sorveteria (toldo ondulado, janela de atendimento, guarda-sol, vitrine de bolas), cafeteria
// (toldo minimalista em ferro preto, espresso cromada, filamentos 2400 K), padaria (cestos de pães, sacos de farinha, placa
// pendurada, chaminé), pizzaria (forno a lenha 1900 K, lenha, toalha xadrez, string lights, venezianas), lanchonete diner
// (faixa cromada com neon, banquetas, booth, cardápio iluminado), boate (fachada com neon e brilho pulsante, holofote que
// varre o céu, painéis acústicos), oficina (capela do portão de enrolar) e garagem cyberpunk (braço de solda, holograma de
// peças, portas com pistões, vigas/dutos/cabos, hovercar, moto, piso molhado).
// Cada peça = UMA malha de cor por vértice (build/kit3d.js, cache por chave) + no máximo UMA emissiva HDR (build/glowKit.js,
// usa o bloom que já existe) — sem luz nem pass novos. Animadas (tick) só mexem em transformações e em UNIFORMS/opacidade
// de materiais compartilhados (nada de alocação por quadro). Auto-registradas (como pack:<id>) e com ocupação em
// registerFootprints ao importar (importado por build/store24.js).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, grp, CM, M, mat, geo, std, plane, ctex, rng, part, glass } from '../build/kit3d.js';
import { GM, glowPlane } from '../build/glowKit.js';
import { addSteam } from '../build/foodAssets.js';

export const UC_DEFS = {};
const def = (id, d) => { UC_DEFS[id] = { category: 'Comércio', collider: 'none', defaults: {}, ...d }; };
const col = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const num = (v, d, a, b) => { const n = Number.isFinite(+v) ? +v : d; return Math.min(b, Math.max(a, n)); };
const FONT = '"Segoe UI", Arial, sans-serif';
/** Cores de lâmpada por temperatura (aprox.) — mesmas dos pedidos da Fase 6. */
export const KEL = { k1900: '#ff8a2c', k2400: '#ffa24d', k2700: '#ffb46b', k4500: '#ffe2c4', k5000: '#fff0e0' };
const STEEL = '#aab0b7', DARK = '#23272d', CHROME = '#d5dae0', MATTE_BLACK = '#17181b';
const T = g => { g.userData.temp = true; return g; };
const noShadow = o => { o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; return o; };
const tex = (key, w, h, draw) => ctex(key, w, h, draw);

// ======================================================================== LOJA 24H (8)
/** Fachada: faixa (fascia) com placa luminosa, faixa LED contínua, montantes de alumínio e placa lateral "24H". Origem: parede (z = 0), centro. */
def('uc-s24-front', {
  label: 'Fachada da loja 24h', icon: '🏪', defaults: { w: 10.5, text: 'LOJA 24H', posts: [] },
  build: p => {
    const g = grp(), w = num(p.w, 10.5, 3, 30), text = String(p.text || 'LOJA 24H').toUpperCase().slice(0, 16);
    const posts = (Array.isArray(p.posts) ? p.posts : []).map(Number).filter(Number.isFinite).slice(0, 14);
    CM(g, `uc-s24f${w}|${posts.map(x => x.toFixed(2)).join(',')}`, (add, k) => {
      k.box(w, 0.74, 0.2, '#23272d', 0, 2.28, 0.1, 0, 0, 0, [0, 1]);              // fascia
      k.box(w + 0.08, 0.06, 0.28, CHROME, 0, 3.0, 0.14); k.box(w + 0.04, 0.06, 0.26, CHROME, 0, 2.24, 0.13); // acabamentos de alumínio
      for (const x of posts) k.box(0.07, 2.24, 0.12, '#c4cad1', x, 0.0, 0.06);        // montantes do vidro
      k.box(w, 0.08, 0.12, '#c4cad1', 0, 0.0, 0.06);                                  // rodapé de alumínio
      k.box(0.12, 1.1, 1.1, '#23272d', w / 2 - 0.4, 2.1, 0.6);                        // placa lateral (corpo)
      k.rod([w / 2 - 0.4, 2.95, 0.05], [w / 2 - 0.4, 2.95, 0.55], 0.025, CHROME);
    }, 0.35, 0.7);
    GM(g, `uc-s24led${w}`, (add, k) => { k.box(w - 0.1, 0.05, 0.05, '#e3f6ff', 0, 2.25, 0.28); k.box(w - 0.1, 0.05, 0.05, '#e3f6ff', 0, 3.0, 0.3); k.box(w - 0.1, 0.03, 0.03, '#2de2ff', 0, 2.31, 0.285); }, 2.7);
    const tw = 1024, th = Math.max(64, Math.round(tw * 0.6 / (w - 0.3)));
    const t = tex(`uc-s24sign:${text}:${w}`, tw, th, (c, W, H) => {
      c.fillStyle = '#10141a'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#ff9d1c'; c.fillRect(0, 0, W, H * 0.08); c.fillStyle = '#e8312f'; c.fillRect(0, H * 0.08, W, H * 0.06); c.fillStyle = '#25b34a'; c.fillRect(0, H * 0.14, W, H * 0.06);
      c.textBaseline = 'middle'; c.fillStyle = '#ffffff'; c.textAlign = 'left';
      let fs = Math.round(H * 0.5); do { c.font = `bold ${fs}px ${FONT}`; fs -= 4; } while (c.measureText(text).width > W * 0.6 && fs > 16);
      c.shadowColor = '#46d9ff'; c.shadowBlur = 14; c.fillText(text, W * 0.04, H * 0.6);
      c.shadowBlur = 0; c.fillStyle = '#ffd400'; const bx = W * 0.74, bw = W * 0.22; c.beginPath(); c.roundRect(bx, H * 0.26, bw, H * 0.62, H * 0.1); c.fill();
      c.fillStyle = '#d6001c'; c.textAlign = 'center'; c.font = `900 ${Math.round(H * 0.5)}px ${FONT}`; c.fillText('24H', bx + bw / 2, H * 0.6);
    });
    glowPlane(g, w - 0.3, 0.6, t, 2.4, 0, 2.62, 0.205);
    // placa lateral (as duas faces)
    const tb = tex('uc-s24blade', 256, 256, (c, W, H) => {
      c.fillStyle = '#d6001c'; c.beginPath(); c.roundRect(8, 8, W - 16, H - 16, 28); c.fill(); c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${Math.round(H * 0.46)}px ${FONT}`; c.fillText('24H', W / 2, H * 0.5); c.font = `bold ${Math.round(H * 0.11)}px ${FONT}`; c.fillText('ABERTO', W / 2, H * 0.82);
    });
    for (const s of [-1, 1]) { const m = glowPlane(g, 1.0, 1.0, tb, 2.6, w / 2 - 0.4 + s * 0.065, 2.65, 0.6); m.rotation.y = s * PI / 2; }
    return g;
  },
});
/** Caixa eletrônico: corpo cinza-azulado, tela e leitor com brilho, letreiro "ATM". Origem: chão, frente +z. */
def('uc-atm', {
  label: 'Caixa eletrônico (ATM)', icon: '🏧', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'uc-atm', (add, k) => {
      k.box(0.72, 1.55, 0.42, '#3b4350', 0, 0, 0); k.box(0.76, 0.06, 0.46, '#232830', 0, 1.55, 0); k.box(0.78, 0.12, 0.5, '#2a3039', 0, 0, 0);
      k.box(0.5, 0.3, 0.05, '#171b21', 0, 1.0, 0.215, 0, -0.35);                        // moldura da tela
      k.box(0.36, 0.12, 0.05, '#20262e', 0, 0.78, 0.23, 0, -0.1);                         // teclado
      for (let i = 0; i < 9; i++) k.box(0.05, 0.015, 0.04, '#9aa3ad', -0.08 + (i % 3) * 0.08, 0.8 + Math.floor(i / 3) * 0.035, 0.26, 0, -0.1);
      k.box(0.32, 0.05, 0.1, '#0e1014', 0, 0.62, 0.23);                                   // dispensador
    }, 0.45, 0.45);
    GM(g, 'uc-atm-glow', (add, k) => { k.box(0.4, 0.22, 0.01, '#79ffd0', 0, 0.96, 0.246, 0, -0.35); k.box(0.2, 0.025, 0.01, '#ffd24d', 0, 0.665, 0.285); k.box(0.5, 0.1, 0.02, '#46d9ff', 0, 1.42, 0.2); }, 3);
    return g;
  },
});
/** Geladeira de bebidas de porta de vidro, com prateleiras de latas e fitas LED brancas. Origem: chão, frente +z. */
def('uc-cooler', {
  label: 'Geladeira iluminada (bebidas)', icon: '🧊', collider: 'box', defaults: { w: 1.25 },
  build: p => {
    const g = grp(), w = num(p.w, 1.25, 0.8, 2.5), n = Math.max(3, Math.floor((w - 0.2) / 0.105));
    CM(g, `uc-cool${w}`, (add, k) => {
      k.box(w, 0.22, 0.62, '#2b3038', 0, 0, 0); k.box(w, 1.96, 0.08, '#d8dde2', 0, 0.22, -0.27, 0, 0, 0, [3, 5]);
      for (const s of [-1, 1]) k.box(0.05, 1.96, 0.6, '#cfd5db', s * (w / 2 - 0.025), 0.22, -0.01);
      k.box(w, 0.16, 0.62, '#22262c', 0, 2.18, 0); k.box(w - 0.06, 0.05, 0.02, '#2de2ff', 0, 2.22, 0.315);
      const R = rng(w * 100 | 0), cans = ['#d6001c', '#1d6fd1', '#ffd23a', '#25a244', '#ff8a1c', '#f4f1ea', '#7a2cc4'];
      for (let s = 0; s < 4; s++) {
        const y = 0.5 + s * 0.4;
        k.box(w - 0.1, 0.02, 0.5, '#9aa2ab', 0, y, -0.02, 0, 0, 0, [3, 4]);
        for (let i = 0; i < n; i++) k.box(0.075, 0.2 + R() * 0.05, 0.075, cans[(i * 3 + s + (R() < 0.3 ? 1 : 0)) % cans.length], -w / 2 + 0.12 + i * 0.105, y + 0.02, -0.02 + (R() - 0.5) * 0.04, 0, 0, 0, [3, 5]);
      }
      for (let i = 0; i < 2; i++) k.box(0.02, 0.5, 0.03, '#59606a', -w / 4 + i * w / 2, 0.9, 0.335);  // puxadores
    }, 0.4, 0.3);
    GM(g, `uc-coolled${w}`, (add, k) => { for (let s = 0; s < 4; s++) k.box(w - 0.12, 0.025, 0.03, '#f3fbff', 0, 0.9 + s * 0.4 - 0.05 + 0.4 - 0.4, 0.2); for (const x of [-1, 1]) k.box(0.025, 1.8, 0.03, '#f3fbff', x * (w / 2 - 0.07), 0.3, 0.27); }, 2.6);
    M(g, plane(w - 0.1, 1.84), glass('#cfe8f5', 0.12), 0, 1.2, 0.322).castShadow = false;
    return g;
  },
});
/** Painéis de LED de teto (emissivo): fileiras de barras com moldura escura. Origem: centro; use y ≈ 2,95. */
def('uc-ceiling-leds', {
  label: 'Painéis de LED de teto', icon: '💡', defaults: { w: 6, d: 4, rows: 3, color: '#fff0e0', i: 2.6 },
  build: p => {
    const g = grp(), w = num(p.w, 6, 0.5, 30), d = num(p.d, 4, 0.5, 30), rows = Math.max(1, Math.min(8, p.rows | 0 || 3)), c = col(p.color, '#fff0e0'), inten = num(p.i, 2.6, 1, 6);
    CM(g, `uc-cled${w},${d},${rows}`, (add, k) => { for (let r = 0; r < rows; r++) k.box(w, 0.025, 0.26, '#2b2f35', 0, 0, -d / 2 + (r + 0.5) * d / rows); }, 0.6, 0.2);
    GM(g, `uc-cledg${w},${d},${rows},${c}`, (add, k) => { for (let r = 0; r < rows; r++) k.box(w - 0.1, 0.01, 0.18, c, 0, -0.012, -d / 2 + (r + 0.5) * d / rows); }, inten);
    return g;
  },
});

// ======================================================================== SORVETERIA (11)
/** Toldo ondulado: faixas alternadas inclinadas com barra e festão (scallop) na frente. Origem: parede (z = 0), centro, y = altura da borda baixa. */
def('uc-wavy-awning', {
  label: 'Toldo ondulado', icon: '⛱️', defaults: { w: 7, d: 1.5, c1: '#ff8fb1', c2: '#ffffff' },
  build: p => {
    const g = grp(), w = num(p.w, 7, 1.5, 20), d = num(p.d, 1.5, 0.6, 3), c1 = col(p.c1, '#ff8fb1'), c2 = col(p.c2, '#ffffff');
    const n = Math.max(4, Math.round(w / 0.3)), sw = w / n, drop = 0.25, val = 0.16, ang = Math.atan2(drop, d), hyp = Math.hypot(drop, d);
    CM(g, `uc-wavy${w},${d},${c1},${c2}`, (add, k) => {
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? c2 : c1, x = -w / 2 + (i + 0.5) * sw;
        k.box(sw * 0.995, 0.03, hyp, c, x, val + drop / 2 - 0.015, d / 2, 0, ang, 0, [3]);   // lona inclinada (a borda da frente é a mais baixa)
        k.box(sw * 0.995, val, 0.03, c, x, 0, d);                                      // babado
        const disc = new THREE.CylinderGeometry(sw / 2, sw / 2, 0.03, 8); disc.userData.temp = true;
        add(disc, c, x, 0, d + 0.004, PI / 2, 0, 0);                                    // festão (a metade de baixo aparece)
      }
      for (const s of [-1, 1]) k.rod([s * (w / 2 - 0.05), val + drop + 0.55, 0.03], [s * (w / 2 - 0.05), val + 0.02, d - 0.04], 0.018, STEEL);
      k.box(w, 0.05, 0.05, '#c9ced6', 0, val + drop, 0.03);
    }, 0.8);
    return g;
  },
});
/** Janela de atendimento: moldura de madeira branca, balcão externo, vidro aceso, toldo pastel e placa. Origem: parede (z = 0), centro. */
def('uc-service-window', {
  label: 'Janela de atendimento', icon: '🍦', defaults: { w: 1.6, trim: '#ff7aa8', text: 'ATENDIMENTO' },
  build: p => {
    const g = grp(), w = num(p.w, 1.6, 1, 3), trim = col(p.trim, '#ff7aa8'), text = String(p.text || 'ATENDIMENTO').toUpperCase().slice(0, 14);
    CM(g, `uc-swin${w},${trim}`, (add, k) => {
      for (const s of [-1, 1]) k.box(0.12, 1.25, 0.1, '#fbf6ee', s * (w / 2 + 0.06), 0.85, 0.05);
      k.box(w + 0.24, 0.12, 0.1, '#fbf6ee', 0, 2.1, 0.05); k.box(w + 0.24, 0.1, 0.1, '#fbf6ee', 0, 0.8, 0.05);
      k.box(w + 0.4, 0.05, 0.42, '#fbf6ee', 0, 0.95, 0.21); k.box(w + 0.44, 0.02, 0.46, trim, 0, 1.0, 0.21);   // balcão externo
      k.box(w + 0.5, 0.05, 0.6, trim, 0, 2.22, 0.3, 0, 0.18);                                                     // marquise
      for (let i = 0; i < 6; i++) k.box((w + 0.5) / 6 - 0.02, 0.052, 0.62, i % 2 ? '#ffffff' : trim, -(w + 0.5) / 2 + ((w + 0.5) / 6) * (i + 0.5), 2.22, 0.3, 0, 0.18);
      for (const s of [-1, 1]) k.box(0.05, 1.2, 0.46, '#fbf6ee', s * (w / 2 + 0.3), 0.85, 0.02, s * 0.6);          // venezianas abertas
    }, 0.55);
    GM(g, `uc-swinglow${w}`, (add, k) => { k.box(w, 1.22, 0.01, '#ffe3b0', 0, 0.88, 0.02); }, 1.7);
    const t = tex(`uc-swint:${text}:${trim}`, 256, 64, (c, W, H) => { c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H); c.fillStyle = trim; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold 34px ${FONT}`; c.fillText(text, W / 2, H / 2 + 2); });
    M(g, plane(0.9, 0.22), std('#ffffff', 0.7), 0, 2.45, 0.09).material = mat(`uc-swinm${text}${trim}`, () => new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    return g;
  },
});
/** Mesa redonda com guarda-sol listrado pastel (mesa de calçada). Origem: chão, no centro da mesa. */
def('uc-parasol-table', {
  label: 'Mesa com guarda-sol', icon: '⛱️', collider: 'box', defaults: { c1: '#ff8fb1', c2: '#ffffff', top: '#fbf6ee' },
  build: p => {
    const g = grp(), c1 = col(p.c1, '#ff8fb1'), c2 = col(p.c2, '#ffffff'), top = col(p.top, '#fbf6ee');
    CM(g, `uc-par${c1},${c2},${top}`, (add, k) => {
      k.cyl(0.4, 0.4, 0.035, top, 0, 0.72, 0, 20); k.cyl(0.03, 0.04, 0.72, '#fbf6ee', 0, 0, 0, 8); k.cyl(0.24, 0.26, 0.03, '#fbf6ee', 0, 0, 0, 14);
      k.cyl(0.02, 0.02, 1.55, '#e9e5dc', 0, 0.75, 0, 6);
      for (let s = 0; s < 8; s++) { const cone = new THREE.ConeGeometry(1.05, 0.38, 8, 1, false, s * PI / 4, PI / 4); cone.userData.temp = true; add(cone, s % 2 ? c2 : c1, 0, 2.2 + 0.19, 0); }
      k.sph(0.04, '#e9e5dc', 0, 2.6, 0, 1, 1, 1, 6, 4);
    }, 0.7);
    return g;
  },
});
/** Vitrine de sorvete colorida (balcão baixo de vidro com 8 cubas de bolas de todas as cores). Origem: chão, frente +z. */
def('uc-scoop-vitrine', {
  label: 'Vitrine de sorvete colorida', icon: '🍨', collider: 'box', defaults: {},
  build: () => {
    const g = grp(), flav = ['#ff8fb1', '#fff1b6', '#8ee3c9', '#b79bff', '#ffb35c', '#7cc4ff', '#f4f1ea', '#ff5f7e'];
    CM(g, 'uc-scoopv', (add, k) => {
      k.box(1.5, 0.95, 0.7, '#fbf6ee', 0, 0, 0); k.box(1.52, 0.06, 0.72, '#ff7aa8', 0, 0.95, 0);
      for (let i = 0; i < 6; i++) k.box(1.5 / 6 - 0.01, 0.2, 0.01, i % 2 ? '#ffd1e0' : '#ffffff', -0.625 + i * 0.25, 0.08, 0.355);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        const x = -0.55 + c * 0.37, z = -0.15 + r * 0.3, f = flav[(r * 4 + c) % flav.length];
        k.cyl(0.14, 0.12, 0.1, '#e8e4dc', x, 1.01, z, 12);
        for (let b = 0; b < 3; b++) k.sph(0.075, f, x + (b - 1) * 0.07, 1.13 + (b === 1 ? 0.04 : 0), z + (b % 2) * 0.04 - 0.02, 1, 0.9, 1, 8, 6);
      }
    }, 0.5);
    GM(g, 'uc-scoopvg', (add, k) => { k.box(1.4, 0.02, 0.03, '#fff6fb', 0, 1.46, 0.28); }, 3);
    M(g, new THREE.BoxGeometry(1.48, 0.4, 0.66), glass('#e8f4ff', 0.18), 0, 1.25, 0).castShadow = false;
    return g;
  },
});

// ======================================================================== CAFETERIA (12)
/** Frente da cafeteria: toldo minimalista em chapa preta fosca, montantes de ferro preto, LED quente 2400 K e placa de ferro. Origem: parede (z = 0), centro. */
def('uc-cafe-front', {
  label: 'Frente da cafeteria (ferro preto)', icon: '☕', defaults: { w: 7, posts: [], text: 'CAFÉ' },
  build: p => {
    const g = grp(), w = num(p.w, 7, 2, 20), text = String(p.text || 'CAFÉ').toUpperCase().slice(0, 10);
    const posts = (Array.isArray(p.posts) ? p.posts : []).map(Number).filter(Number.isFinite).slice(0, 12);
    CM(g, `uc-cafef${w}|${posts.map(x => x.toFixed(2)).join(',')}`, (add, k) => {
      k.box(w, 0.045, 1.35, MATTE_BLACK, 0, 2.5, 0.675, 0, 0.06);                   // toldo plano, fininho
      k.box(w, 0.1, 0.04, MATTE_BLACK, 0, 2.44, 1.34);
      for (const s of [-1, 1]) k.rod([s * (w / 2 - 0.25), 3.0, 0.03], [s * (w / 2 - 0.25), 2.5, 1.2], 0.014, MATTE_BLACK);
      for (const x of posts) k.box(0.05, 2.4, 0.06, MATTE_BLACK, x, 0, 0.03);        // montantes finos
      k.box(w, 0.05, 0.06, MATTE_BLACK, 0, 2.38, 0.03);                              // travessa
      k.rod([w / 2 - 0.5, 2.75, 0.04], [w / 2 - 0.5, 2.75, 0.62], 0.016, MATTE_BLACK); k.cyl(0.35, 0.35, 0.03, MATTE_BLACK, w / 2 - 0.5, 2.4, 0.64, 18, PI / 2); // braço da placa redonda
    }, 0.85, 0.15);
    GM(g, `uc-cafefg${w}`, (add, k) => { k.box(w - 0.1, 0.03, 0.03, '#ffa24d', 0, 2.42, 1.36); k.box(0.46, 0.03, 0.03, '#ffa24d', w / 2 - 0.5, 2.4, 0.67); }, 2.6);
    const t = tex(`uc-cafes:${text}`, 256, 256, (c, W, H) => { c.fillStyle = '#17181b'; c.beginPath(); c.arc(W / 2, H / 2, W / 2, 0, PI * 2); c.fill(); c.strokeStyle = '#e8c66a'; c.lineWidth = 8; c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 14, 0, PI * 2); c.stroke(); c.fillStyle = '#e8c66a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${text.length > 5 ? 56 : 80}px ${FONT}`; c.fillText(text, W / 2, H / 2 - 10); c.font = `32px ${FONT}`; c.fillText('☕ 2400K', W / 2, H / 2 + 62); });
    for (const s of [-1, 1]) { const m = M(g, geo('uc-circ', () => new THREE.CircleGeometry(0.34, 20)), mat(`uc-cafesm${text}`, () => new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })), w / 2 - 0.5 + s * 0.017, 2.4, 0.64); m.rotation.y = s * PI / 2; m.castShadow = false; }
    return g;
  },
});
/** Máquina de espresso cromada (duas cabeças, vapor sutil). Origem: sobre o balcão (y da mesa), frente +z. */
def('uc-espresso', {
  label: 'Máquina de espresso cromada', icon: '☕', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'uc-espo-d', (add, k) => { k.box(0.74, 0.04, 0.46, '#1a1b1e', 0, 0, 0); k.box(0.6, 0.05, 0.32, '#232427', 0, 0.04, 0); for (const x of [-0.2, 0.2]) { k.cyl(0.05, 0.045, 0.05, '#17181b', x, 0.12, 0.2, 10); k.box(0.1, 0.02, 0.1, '#2b2c30', x, 0.0, 0.18); } k.box(0.4, 0.02, 0.1, '#17181b', 0, 0.2, 0.22); }, 0.5, 0.3);
    CM(g, 'uc-espo-c', (add, k) => {
      k.box(0.7, 0.4, 0.44, CHROME, 0, 0.09, -0.02); k.box(0.72, 0.05, 0.46, '#eef0f2', 0, 0.49, -0.02);
      const dome = new THREE.SphereGeometry(0.22, 14, 8, 0, PI * 2, 0, PI / 2); dome.userData.temp = true; add(dome, '#eef0f2', 0, 0.54, -0.06, 0, 0, 0, 1.4, 0.7, 0.9);
      for (const x of [-0.2, 0.2]) { k.cyl(0.07, 0.07, 0.06, '#9aa0a6', x, 0.06, 0.22, 12); k.rod([x, 0.1, 0.22], [x + 0.14 * Math.sign(x), 0.1, 0.34], 0.018, '#2b2c30'); }
      k.rod([0.34, 0.3, 0.16], [0.4, 0.08, 0.3], 0.012, '#e8ecef'); k.sph(0.03, '#2b2c30', 0.4, 0.08, 0.3, 1, 1, 1, 6, 4);
      for (const x of [-0.32, 0.32]) k.sph(0.025, '#222', x, 0.36, 0.215, 1, 1, 0.5, 6, 4);
    }, 0.12, 0.95);
    GM(g, 'uc-espog', (add, k) => { k.box(0.14, 0.05, 0.01, '#7dffb0', 0, 0.38, 0.206); k.box(0.2, 0.012, 0.01, '#ffa24d', 0, 0.44, 0.206); }, 3);
    const st = addSteam(g, 4, 0.02, 0.36); st.position.set(0.4, 0, 0.3);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; } };
  },
});
/** Fileira de pendentes com lâmpadas de filamento (2400 K): cabo preto, soquete e bulbo emissivo. Origem: centro da fileira no teto (y 0 = chão; teto em 2,95). */
def('uc-filament-pendants', {
  label: 'Pendentes de filamento', icon: '💡', defaults: { n: 3, gap: 1.4, drop: 0.9, color: '#ffa24d' },
  build: p => {
    const g = grp(), n = Math.max(1, Math.min(9, p.n | 0 || 3)), gap = num(p.gap, 1.4, 0.5, 4), drop = num(p.drop, 0.9, 0.3, 1.6), c = col(p.color, '#ffa24d');
    CM(g, `uc-fil${n},${gap},${drop}`, (add, k) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * gap; k.cyl(0.006, 0.006, drop, MATTE_BLACK, x, 2.95 - drop, 0, 4); k.cyl(0.03, 0.03, 0.09, '#2b2220', x, 2.95 - drop - 0.07, 0, 8); k.cyl(0.05, 0.02, 0.02, '#c9a227', x, 2.95 - drop - 0.1, 0, 8); k.cyl(0.04, 0.04, 0.02, MATTE_BLACK, x, 2.93, 0, 8); } }, 0.6, 0.4);
    GM(g, `uc-filg${n},${gap},${drop},${c}`, (add, k) => { for (let i = 0; i < n; i++) k.sph(0.055, c, (i - (n - 1) / 2) * gap, 2.95 - drop - 0.2, 0, 1, 1.25, 1, 10, 8); }, 3.4);
    return g;
  },
});

// ======================================================================== PADARIA (13)
/** Mesa de madeira com 3 cestos de vime transbordando pães/baguetes e duas luminárias douradas (2700 K). Origem: chão, centro. */
def('uc-bread-display', {
  label: 'Cestos de pães', icon: '🥖', collider: 'box', defaults: { w: 1.6 },
  build: p => {
    const g = grp(), w = num(p.w, 1.6, 1, 3), n = w > 2.2 ? 4 : 3;
    CM(g, `uc-bread${w}`, (add, k) => {
      k.box(w, 0.06, 0.78, '#6b4a2e', 0, 0.84, 0); k.box(w - 0.1, 0.05, 0.7, '#7e5a38', 0, 0.2, 0);
      for (const s of [-1, 1]) for (const z of [-0.32, 0.32]) k.box(0.07, 0.84, 0.07, '#4e341f', s * (w / 2 - 0.07), 0, z);
      const R = rng(11 + (w * 10 | 0)), br = ['#d9a04a', '#c98a36', '#e8b866', '#b97a2f'];
      for (let b = 0; b < n; b++) {
        const x = -w / 2 + (b + 0.5) * w / n, rr = Math.min(0.26, w / n / 2 - 0.05);
        k.cyl(rr, rr * 0.82, 0.22, '#c89b5e', x, 0.9, 0, 14); for (const y of [0.97, 1.05]) k.cyl(rr + 0.004, rr + 0.004, 0.018, '#8a5f2c', x, y, 0, 14);
        k.torus(rr, 0.016, '#a87a3e', x, 1.12, 0, PI / 2);
        for (let i = 0; i < 7; i++) { const a = R() * PI * 2, d = R() * rr * 0.55; k.sph(0.075 + R() * 0.03, br[i % 4], x + Math.cos(a) * d, 1.12 + R() * 0.05, Math.sin(a) * d, 1.3, 0.75, 1, 8, 6); }
        if (b % 2 === 0) for (let i = 0; i < 3; i++) k.rod([x - 0.08 + i * 0.08, 1.05, 0.02], [x - 0.12 + i * 0.12, 1.48, -0.04 + i * 0.03], 0.032, i % 2 ? '#d9a04a' : '#c98a36', 6);
      }
      for (const s of [-1, 1]) { k.rod([s * (w / 2 - 0.35), 1.7, 0], [s * (w / 2 - 0.35), 2.45, 0], 0.012, '#7a5a1d'); const lamp = new THREE.ConeGeometry(0.2, 0.2, 14, 1, true); lamp.userData.temp = true; add(lamp, '#b88a2e', s * (w / 2 - 0.35), 1.7, 0, 0, 0, 0, 1, 1, 1); }
    }, 0.6, 0.15);
    GM(g, `uc-breadg${w}`, (add, k) => { for (const s of [-1, 1]) k.sph(0.06, KEL.k2700, s * (w / 2 - 0.35), 1.66, 0, 1, 1, 1, 8, 6); }, 3.4);
    return g;
  },
});
/** Prateleiras de parede com cestos de baguetes em pé. Origem: chão, costas na parede (z = 0 é o encosto), frente +z. */
def('uc-baguette-wall', {
  label: 'Parede de baguetes', icon: '🥖', collider: 'box', defaults: { w: 1.8 },
  build: p => {
    const g = grp(), w = num(p.w, 1.8, 1, 3.2), n = Math.max(2, Math.floor(w / 0.6));
    CM(g, `uc-bagw${w}`, (add, k) => {
      k.box(w, 1.5, 0.05, '#5e3e26', 0, 0.55, -0.15); k.box(w + 0.06, 0.1, 0.4, '#4e341f', 0, 0, 0, 0, 0, 0, [3]);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * w / n;
        for (const y of [0.15, 0.78, 1.38]) { k.box(w / n - 0.06, 0.04, 0.34, '#7e5a38', x, y, 0.02); k.cyl(0.14, 0.12, 0.2, '#c89b5e', x, y + 0.04, 0.04, 12); for (let b = 0; b < 4; b++) k.rod([x - 0.09 + b * 0.06, y + 0.12, 0.04], [x - 0.12 + b * 0.08, y + 0.5, 0.02 + (b % 2) * 0.03], 0.03, b % 2 ? '#d9a04a' : '#c98a36', 6); }
      }
    }, 0.65);
    return g;
  },
});
/** Pilha de sacos de farinha sobre um pallet. Origem: chão, centro. */
def('uc-flour-sacks', {
  label: 'Sacos de farinha', icon: '🌾', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'uc-flour', (add, k) => {
      for (let i = 0; i < 4; i++) k.box(0.9, 0.04, 0.1, '#9a7448', 0, 0.06, -0.3 + i * 0.2); for (const x of [-0.4, 0, 0.4]) k.box(0.08, 0.06, 0.8, '#7e5a38', x, 0, 0);
      const sack = (x, y, z, ry) => { k.box(0.5, 0.16, 0.36, '#efe6d2', x, y, z, ry); k.sph(0.25, '#f3ead7', x, y + 0.14, z, 1, 0.45, 0.75, 8, 6); k.box(0.34, 0.1, 0.005, '#c0352d', x, y + 0.1, z + 0.185 * Math.cos(ry || 0), ry); k.box(0.14, 0.08, 0.1, '#d8cdb5', x, y + 0.27, z - 0.05, ry); };
      for (const x of [-0.25, 0.25]) for (const z of [-0.2, 0.2]) sack(x, 0.1, z, 0);
      sack(0, 0.45, 0, 0.1); sack(-0.1, 0.8, 0.02, -0.12);
    }, 0.95);
    return g;
  },
});
/** Placa pendurada (perpendicular à fachada) com pão e espiga de trigo. Origem: parede (z = 0), y = chão; braço a 2,7 m. */
def('uc-bakery-sign', {
  label: 'Placa temática da padaria', icon: '🥖', defaults: { text: 'PÃO QUENTE' },
  build: p => {
    const g = grp(), text = String(p.text || 'PÃO QUENTE').toUpperCase().slice(0, 14);
    CM(g, 'uc-bkrs', (add, k) => { k.rod([0, 2.78, 0.02], [0, 2.78, 0.82], 0.02, MATTE_BLACK); k.rod([0, 2.35, 0.02], [0, 2.78, 0.62], 0.015, MATTE_BLACK); for (const z of [0.2, 0.78]) k.rod([0, 2.78, z], [0, 2.58, z], 0.008, MATTE_BLACK); k.box(0.07, 0.62, 0.7, '#6b3a1d', 0, 1.96, 0.5, 0, 0, 0); }, 0.8, 0.2);
    const t = tex(`uc-bkrt:${text}`, 512, 438, (c, W, H) => {
      c.fillStyle = '#6b3a1d'; c.fillRect(0, 0, W, H); c.fillStyle = '#f6dca0'; c.fillRect(14, 14, W - 28, H - 28);
      c.fillStyle = '#6b3a1d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold 78px ${FONT}`; c.fillText(text.split(' ')[0], W / 2, H * 0.62); c.font = `bold 52px ${FONT}`; c.fillText(text.split(' ').slice(1).join(' '), W / 2, H * 0.82);
      c.fillStyle = '#c98a36'; c.beginPath(); c.ellipse(W / 2, H * 0.3, 110, 54, 0, 0, PI * 2); c.fill(); c.strokeStyle = '#8a5a22'; c.lineWidth = 6; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(W / 2 + i * 34 - 12, H * 0.3 - 34); c.lineTo(W / 2 + i * 34 + 12, H * 0.3 + 34); c.stroke(); }
      c.strokeStyle = '#a87a1d'; c.lineWidth = 5; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(W / 2 + s * 150, H * 0.42); c.lineTo(W / 2 + s * 150, H * 0.14); c.stroke(); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(W / 2 + s * (150 + (i % 2 ? 12 : -12)), H * 0.16 + i * 16, 7, 14, s * 0.4, 0, PI * 2); c.stroke(); } }
    });
    const sm = mat(`uc-bkrm${text}`, () => new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }));
    for (const s of [-1, 1]) { const m = M(g, plane(0.68, 0.58), sm, s * 0.036, 1.96, 0.5); m.rotation.y = s * PI / 2; m.castShadow = false; }
    return g;
  },
});
/** Chaminé de tijolo queimado com cobertura e fumaça fina. Origem: topo da laje (sobre o teto). */
def('uc-chimney', {
  label: 'Chaminé de tijolo', icon: '🏭', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'uc-chim', (add, k) => { k.box(0.74, 0.18, 0.74, '#5a3220', 0, 0, 0); k.box(0.62, 1.7, 0.62, '#7a3b2a', 0, 0.18, 0); for (let i = 0; i < 7; i++) k.box(0.64, 0.025, 0.64, '#3a2118', 0, 0.3 + i * 0.24, 0); k.box(0.78, 0.1, 0.78, '#4a2a1d', 0, 1.88, 0); k.box(0.5, 0.06, 0.5, '#17100c', 0, 1.97, 0); }, 0.9);
    const st = addSteam(g, 4, 0.1, 2.0); g.userData.animated = true;
    return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; } };
  },
});

// ======================================================================== PIZZARIA (14)
/** Forno a lenha abobadado: base de tijolo, cúpula terracota, boca em arco com fogo 1900 K e chaminé. Origem: chão, frente +z. */
def('uc-wood-oven', {
  label: 'Forno a lenha abobadado', icon: '🔥', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'uc-woven', (add, k) => {
      k.box(1.7, 0.85, 1.35, '#b45a35', 0, 0, 0); k.box(1.76, 0.06, 1.41, '#6b3a22', 0, 0.85, 0); k.box(1.2, 0.3, 0.05, '#3a2a22', 0, 0.12, 0.69);
      add(T(new THREE.SphereGeometry(0.78, 18, 12)), '#c4673b', 0, 0.88, -0.05, 0, 0, 0, 1.05, 0.82, 0.88);
      k.cyl(0.18, 0.2, 0.1, '#7a3b22', 0, 1.5, -0.2, 10);                                // pescoço da chaminé
      k.box(0.34, 1.0, 0.34, '#8c4a2c', 0.0, 1.55, -0.3); k.box(0.42, 0.06, 0.42, '#4a2a1d', 0, 2.55, -0.3);
      k.box(0.7, 0.5, 0.2, '#2a1b15', 0, 0.9, 0.6); k.sph(0.35, '#2a1b15', 0, 1.14, 0.6, 1, 0.8, 0.3, 12, 6);  // boca em arco
      k.box(0.85, 0.04, 0.3, '#8a8f96', 0, 0.78, 0.72);                                   // pá/aba de metal
      for (let i = 0; i < 6; i++) k.box(0.5, 0.025, 0.03, '#d9b88a', -0.0, 0.2 + i * 0.1, 0.71);
    }, 0.9);
    GM(g, 'uc-wovg', (add, k) => { k.box(0.56, 0.34, 0.03, '#ff9329', 0, 0.94, 0.706); add(T(new THREE.SphereGeometry(0.28, 10, 6)), '#ffb347', 0, 1.1, 0.7, 0, 0, 0, 1, 0.8, 0.12); k.box(0.46, 0.1, 0.03, '#ff4d1a', 0, 0.92, 0.72); k.cone(0.08, 0.3, '#ffd27a', -0.1, 0.94, 0.72, 6); k.cone(0.06, 0.24, '#ffbb55', 0.1, 0.94, 0.72, 6); }, 4.5);
    return g;
  },
});
/** Lenha empilhada (toras), pilha encostada. Origem: chão, centro; toras ao longo de x. */
def('uc-firewood', {
  label: 'Lenha empilhada', icon: '🪵', collider: 'box', defaults: { n: 4 },
  build: p => {
    const g = grp(), n = Math.max(2, Math.min(6, p.n | 0 || 4));
    CM(g, `uc-fire2${n}`, (add, k) => {
      k.box(0.86, 0.04, 0.5, '#4e341f', 0, 0, 0);
      for (let row = 0; row < n - 1; row++) { const cnt = n - row; for (let i = 0; i < cnt; i++) { const z = (i - (cnt - 1) / 2) * 0.19, y = 0.13 + row * 0.16, c = ['#6b4a2e', '#7e5a38', '#5a3d26', '#8a6a44'][(i + row) % 4]; k.cyl(0.09, 0.09, 0.8, c, 0, y - 0.4, z, 8, 0, PI / 2); k.cyl(0.075, 0.075, 0.01, '#d8b277', 0.4, y - 0.005, z, 8, 0, PI / 2); } }
    }, 0.95);
    return g;
  },
});
/** Mesa com toalha xadrez vermelho e branco (saia caída) sobre pedestal de madeira. Origem: chão, centro. */
def('uc-checker-table', {
  label: 'Mesa com toalha xadrez', icon: '🍕', collider: 'box', defaults: { c1: '#c01f26' },
  build: p => {
    const g = grp(), c1 = col(p.c1, '#c01f26');
    CM(g, 'uc-chkt', (add, k) => { k.cyl(0.04, 0.05, 0.46, '#4e341f', 0, 0, 0, 8); k.cyl(0.26, 0.28, 0.04, '#4e341f', 0, 0, 0, 14); }, 0.7);
    const t = tex(`uc-chkx:${c1}`, 256, 256, (c, W, H) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); c.fillStyle = c1; const s = W / 8; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 0) c.fillRect(x * s, y * s, s, s); });
    const cm = mat(`uc-chkm${c1}`, () => new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }));
    M(g, geo('uc-chkc', () => new THREE.CylinderGeometry(0.42, 0.5, 0.31, 20, 1, false)), cm, 0, 0.6, 0);
    return g;
  },
});
/** Cordão de luzes (festão) com lâmpadas quentes 2700 K. Origem: centro; estende-se em x; pendura a partir de y (ponta) com flecha. */
def('uc-string-lights', {
  label: 'Cordão de luzes', icon: '✨', defaults: { l: 6, sag: 0.35, color: '#ffb46b' },
  build: p => {
    const g = grp(), l = num(p.l, 6, 1, 24), sag = num(p.sag, 0.35, 0.05, 1), c = col(p.color, '#ffb46b'), n = Math.max(3, Math.round(l / 0.45)), seg = Math.max(6, Math.round(l / 0.5));
    const y = x => -sag * (1 - Math.pow(x / (l / 2), 2));
    CM(g, `uc-strl${l},${sag}`, (add, k) => { for (let s = 0; s < seg; s++) { const a = -l / 2 + (s / seg) * l, b = -l / 2 + ((s + 1) / seg) * l; k.rod([a, y(a), 0], [b, y(b), 0], 0.008, MATTE_BLACK, 4); } for (let i = 0; i < n; i++) { const x = -l / 2 + (i + 0.5) * l / n; k.cyl(0.012, 0.012, 0.05, MATTE_BLACK, x, y(x) - 0.06, 0, 4); } }, 0.8);
    GM(g, `uc-strlg${l},${sag},${c}`, (add, k) => { for (let i = 0; i < n; i++) { const x = -l / 2 + (i + 0.5) * l / n; k.sph(0.04, c, x, y(x) - 0.1, 0, 1, 1.2, 1, 6, 4); } }, 3.2);
    return g;
  },
});
/** Par de venezianas verde-oliva abertas ao lado de uma janela. Origem: parede (z = 0), centro da janela; params.gap = largura da janela. */
def('uc-shutters', {
  label: 'Venezianas', icon: '🪟', defaults: { gap: 1.5, h: 1.6, y: 0.5, color: '#5d6b2e' },
  build: p => {
    const g = grp(), gap = num(p.gap, 1.5, 0.6, 4), h = num(p.h, 1.6, 0.6, 2.4), y0 = num(p.y, 0.5, 0, 2), c = col(p.color, '#5d6b2e');
    CM(g, `uc-shut${gap},${h},${y0},${c}`, (add, k) => { for (const s of [-1, 1]) { const x = s * (gap / 2 + 0.26); k.box(0.46, h, 0.04, c, x, y0, 0.03); for (let i = 0; i < Math.floor(h / 0.1); i++) k.box(0.4, 0.02, 0.03, '#46521f', x, y0 + 0.06 + i * 0.1, 0.06, 0, -0.5); k.box(0.46, 0.04, 0.06, '#46521f', x, y0 + h, 0.03); } }, 0.8);
    return g;
  },
});

// ======================================================================== LANCHONETE (15)
/** Faixa de diner na fachada: cromo, listras vermelha e amarela e tubos de neon vermelho/ciano. Origem: parede (z = 0), centro. */
def('uc-diner-band', {
  label: 'Faixa de diner (cromo + neon)', icon: '🍔', defaults: { w: 10 },
  build: p => {
    const g = grp(), w = num(p.w, 10, 2, 30);
    CM(g, `uc-dinerm${w}`, (add, k) => { k.box(w, 0.2, 0.06, '#c0352d', 0, 2.42, 0.03); k.box(w, 0.1, 0.06, '#ffd23f', 0, 2.62, 0.03); k.box(w, 0.1, 0.06, '#f4f1ea', 0, 2.32, 0.03); k.box(w, 0.1, 0.06, '#c0352d', 0, 0.0, 0.03); }, 0.55, 0.05);
    CM(g, `uc-dinerc${w}`, (add, k) => { k.box(w + 0.04, 0.05, 0.1, CHROME, 0, 2.27, 0.05); k.box(w + 0.04, 0.05, 0.1, CHROME, 0, 2.72, 0.05); k.box(w + 0.04, 0.04, 0.09, CHROME, 0, 0.1, 0.045); }, 0.12, 0.95);
    GM(g, `uc-dinerg${w}`, (add, k) => { k.box(w - 0.1, 0.025, 0.025, '#ff3a52', 0, 2.37, 0.1); k.box(w - 0.1, 0.025, 0.025, '#2de2ff', 0, 2.78, 0.1); }, 5);
    return g;
  },
});
/** Banqueta giratória do balcão (assento vermelho, haste cromada, base redonda). Origem: chão. */
def('uc-diner-stool', {
  label: 'Banqueta giratória', icon: '🪑', defaults: { color: '#c0352d' },
  build: p => {
    const g = grp(), c = col(p.color, '#c0352d');
    CM(g, `uc-stool${c}`, (add, k) => { k.cyl(0.19, 0.2, 0.025, '#2b2c30', 0, 0, 0, 14); k.cyl(0.18, 0.18, 0.1, c, 0, 0.6, 0, 16); k.cyl(0.19, 0.19, 0.02, CHROME, 0, 0.62, 0, 16); k.cyl(0.18, 0.18, 0.03, '#2b2c30', 0, 0.57, 0, 16); for (const y of [0.18]) k.torus(0.15, 0.012, CHROME, 0, y, 0, PI / 2); k.cyl(0.028, 0.028, 0.56, CHROME, 0, 0.02, 0, 8); }, 0.2, 0.8);
    return g;
  },
});
/** Booth (cabine) de diner: dois bancos vermelhos com encosto alto e mesa cromada. Origem: chão, centro; as pontas abertas são ±z... a ponta de trás (−z) encosta na parede. */
def('uc-booth', {
  label: 'Booth de diner', icon: '🛋️', collider: 'box', defaults: { color: '#c0352d' },
  build: p => {
    const g = grp(), c = col(p.color, '#c0352d');
    CM(g, `uc-booth${c}`, (add, k) => {
      for (const s of [-1, 1]) { k.box(0.58, 0.42, 1.2, c, s * 0.7, 0.0, 0); k.box(0.13, 0.62, 1.2, c, s * 0.99, 0.3, 0); k.box(0.6, 0.04, 1.24, '#2b2c30', s * 0.7, 0.0, 0); k.box(0.02, 0.5, 1.2, '#7a1b17', s * 0.92, 0.4, 0); }
      k.box(0.7, 0.04, 1.1, '#f4f1ea', 0, 0.72, 0); k.box(0.74, 0.05, 1.14, '#c9ced6', 0, 0.7, 0); k.cyl(0.05, 0.06, 0.7, '#c9ced6', 0, 0.0, 0, 10); k.cyl(0.2, 0.24, 0.03, '#c9ced6', 0, 0.0, 0, 14);
    }, 0.45, 0.2);
    return g;
  },
});
/** Cardápio iluminado (caixa de luz): moldura preta e texto sobre fundo âmbar claro. Origem: parede, y = base da caixa; params.title/lines. */
def('uc-diner-menu', {
  label: 'Cardápio iluminado', icon: '📋', defaults: { w: 1.6, h: 0.9, title: 'CARDÁPIO', lines: 'X-Tudo  R$ 29\nBatatudo  R$ 34\nNuggets  R$ 22\nMilkshake  R$ 15' },
  build: p => {
    const g = grp(), w = num(p.w, 1.6, 0.6, 3), h = num(p.h, 0.9, 0.4, 1.6), title = String(p.title || 'CARDÁPIO').slice(0, 16), lines = String(p.lines || '').split('\n').slice(0, 6);
    CM(g, `uc-dmenu${w},${h}`, (add, k) => { k.box(w + 0.1, h + 0.1, 0.07, '#17181b', 0, 0, 0.035); k.box(w + 0.12, 0.03, 0.09, CHROME, 0, h + 0.1, 0.04); }, 0.4, 0.5);
    const tw = 512, th = Math.round(tw * h / w);
    const t = tex(`uc-dmt:${title}:${lines.join('|')}:${w},${h}`, tw, th, (c, W, H) => {
      c.fillStyle = '#fff1c9'; c.fillRect(0, 0, W, H); c.fillStyle = '#c0352d'; c.fillRect(0, 0, W, H * 0.2); c.fillStyle = '#ffd23f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${Math.round(H * 0.15)}px ${FONT}`; c.fillText(title, W / 2, H * 0.1 + 2);
      c.fillStyle = '#3a1d10'; c.textAlign = 'left'; c.font = `bold ${Math.round(H * 0.095)}px ${FONT}`; lines.forEach((ln, i) => { const [a, b] = ln.split(/\s{2,}/); c.fillText(a || '', W * 0.06, H * (0.3 + i * 0.12)); c.textAlign = 'right'; c.fillText(b || '', W * 0.94, H * (0.3 + i * 0.12)); c.textAlign = 'left'; });
    });
    glowPlane(g, w, h, t, 2.0, 0, h / 2 + 0.05, 0.075);
    return g;
  },
});

// ======================================================================== BOATE (16)
let _pulse = null;
const pulseMat = () => (_pulse ||= mat('uc-pulse', () => new THREE.MeshBasicMaterial({ map: ctex('uc-pulsetex', 128, 256, (c, W, H) => { const gr = c.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, H / 2); gr.addColorStop(0, 'rgba(255,60,200,1)'); gr.addColorStop(0.45, 'rgba(190,60,255,0.55)'); gr.addColorStop(1, 'rgba(60,40,200,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, H); }), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))); // V9 (F7): ≤ 0,25 sobre o vão
/** Fachada da boate: moldura preta fosca (verga e 2 laterais; o vão da porta fica LIVRE), tubos de neon magenta/ciano/violeta e brilho pulsante. Origem: parede (z = 0), centro; params.doorW = vão da porta. */
def('uc-club-front', {
  label: 'Fachada da boate (neon)', icon: '🪩', defaults: { w: 13, doorW: 2.4, doorX: 0 },
  build: p => {
    const g = grp(), w = num(p.w, 13, 4, 40), dw = num(p.doorW, 2.4, 1, 5), dx = num(p.doorX, 0, -10, 10);
    CM(g, `uc-clubf${w},${dw},${dx}`, (add, k) => {
      // V9 (F7): antes um painel cheio (dw + 1 × 3 m) tampava a porta e recebia o clique. A faixa abaixo (0,5 m a partir de 2,5 m) é a verga
      k.box(w, 0.5, 0.18, '#0b0b0f', 0, 2.5, 0.09);
      for (const s of [-1, 1]) { k.box(0.5, 2.5, 0.1, '#111116', dx + s * (dw / 2 + 0.25), 0, 0.05, 0, 0, 0, [3]); k.box(0.14, 2.6, 0.14, '#17171d', dx + s * (dw / 2 + 0.55), 0, 0.1); }
    }, 0.9);
    GM(g, `uc-clubfg${w},${dw},${dx}`, (add, k) => {
      for (const s of [-1, 1]) k.box(0.06, 2.5, 0.06, '#ff2fb0', dx + s * (dw / 2 + 0.2), 0.0, 0.13);
      k.box(dw + 0.46, 0.06, 0.06, '#ff2fb0', dx, 2.5, 0.13);
      k.box(w - 0.3, 0.05, 0.05, '#00e5ff', 0, 2.3, 0.2); k.box(w - 0.3, 0.05, 0.05, '#9b5cff', 0, 2.78, 0.2);
      for (const s of [-1, 1]) k.box(0.05, 0.5, 0.05, '#00e5ff', dx + s * (dw / 2 + 0.9), 2.0, 0.14);
    }, 5.5);
    const pm = pulseMat(), pl = new THREE.Mesh(plane(dw + 2.6, 3.6), pm); pl.position.set(dx, 1.5, 0.22); noShadow(pl); pl.renderOrder = 3; g.add(pl);
    pl.userData.noPick = true; pl.raycast = () => { };   // V9 (F7): o brilho não pega o clique destinado à porta
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { pm.opacity = 0.17 + 0.08 * Math.sin(t * 3.4); } };
  },
});
const BEAMC = new Map();
const beamMat = c => { let m = BEAMC.get(c); if (!m) BEAMC.set(c, m = mat(`uc-beam${c}`, () => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.032, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))); return m; };
/** Holofote da boate: base fixa e feixe longo e fino que varre o céu em cone. Origem: base no chão/teto. */
def('uc-searchlight', {
  label: 'Holofote (varre o céu)', icon: '🔦', defaults: { color: '#ffe9ff' },
  build: (p, ctx) => {
    const g = grp(), c = col(p.color, '#ffe9ff'), ph = ((String(ctx?.entity?.id || 'x').length * 37) % 100) / 16;
    CM(g, 'uc-slbase', (add, k) => { k.box(0.7, 0.2, 0.7, '#1a1b20', 0, 0, 0); k.cyl(0.22, 0.28, 0.2, '#26282e', 0, 0.2, 0, 12); }, 0.5, 0.5);
    const yaw = part(grp()); yaw.position.y = 0.45; g.add(yaw);
    const pitch = part(grp()); pitch.rotation.x = 0.5; yaw.add(pitch);
    CM(pitch, 'uc-slhead', (add, k) => { k.cyl(0.26, 0.22, 0.5, '#2b2e35', 0, 0, 0, 14); k.cyl(0.24, 0.24, 0.02, '#0d0d10', 0, 0.5, 0, 14); }, 0.4, 0.6);
    const lens = new THREE.Mesh(geo('uc-sllens', () => new THREE.CircleGeometry(0.2, 14).rotateX(-PI / 2)), mat('uc-sllensm', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), toneMapped: false }))); lens.position.y = 0.515; noShadow(lens); pitch.add(lens);
    const beam = new THREE.Mesh(geo('uc-slbeam', () => new THREE.CylinderGeometry(0.12, 1.5, 70, 14, 1, true).translate(0, 35.5, 0)), beamMat(c)); beam.frustumCulled = false; noShadow(beam); beam.renderOrder = 4; beam.userData.noDepth = true; pitch.add(beam);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { yaw.rotation.y = t * 0.5 + ph; pitch.rotation.x = 0.42 + 0.2 * Math.sin(t * 0.37 + ph); } };
  },
});
/** Painéis acústicos pretos com nervuras e fio de neon roxo no topo. Origem: centro da faixa, y = base; estende-se em x; frente +z. */
def('uc-acoustic-panels', {
  label: 'Painéis acústicos', icon: '🔇', defaults: { w: 6, h: 1.4, neon: '#9b5cff' },
  build: p => {
    const g = grp(), w = num(p.w, 6, 1, 30), h = num(p.h, 1.4, 0.6, 2.6), nc = col(p.neon, '#9b5cff'), n = Math.max(1, Math.floor(w / 0.62));
    CM(g, `uc-acou${w},${h}`, (add, k) => { for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n, pw = w / n - 0.03; k.box(pw, h, 0.05, i % 2 ? '#1b1b21' : '#141418', x, 0, 0.025, 0, 0, 0, [1, 0, 3]); for (let r = 0; r < 3; r++) k.box(pw / 4, h - 0.1, 0.045, '#222229', x - pw * 0.3 + r * pw * 0.3, 0.05, 0.07); } }, 0.95);
    GM(g, `uc-acoug${w},${h},${nc}`, (add, k) => { k.box(w, 0.03, 0.03, nc, 0, h + 0.04, 0.04); k.box(w, 0.03, 0.03, nc, 0, -0.06, 0.04); }, 4.2);
    return g;
  },
});

// ======================================================================== OFICINA (17)
/** Capela do portão de enrolar (caixa do rolo, trilhos, balizadores amarelo/preto) em torno de um vão. Origem: parede (z = 0), centro do vão, y = chão. */
def('uc-rollup-hood', {
  label: 'Capela do portão de enrolar', icon: '🏭', defaults: { w: 3.2, h: 2.8 },
  build: p => {
    const g = grp(), w = num(p.w, 3.2, 1.5, 6), h = num(p.h, 2.8, 2.2, 3);
    CM(g, `uc-roll${w},${h}`, (add, k) => {
      k.box(w + 0.3, 0.38, 0.3, '#8d959e', 0, h - 0.02, 0.15, 0, 0, 0, [3]); for (let i = 0; i < 6; i++) k.box(w + 0.32, 0.02, 0.31, '#6f777f', 0, h + 0.03 + i * 0.06, 0.155, 0, 0, 0, [3]);
      for (const s of [-1, 1]) { k.box(0.12, h, 0.14, '#6f777f', s * (w / 2 + 0.08), 0, 0.07); k.box(0.2, 0.06, 0.2, '#4f565d', s * (w / 2 + 0.08), 0, 0.1); }
      for (const s of [-1, 1]) { k.cyl(0.1, 0.1, 0.95, '#f2c230', s * (w / 2 + 0.55), 0, 0.9, 10); for (const y of [0.25, 0.55]) k.cyl(0.102, 0.102, 0.12, '#17181b', s * (w / 2 + 0.55), y, 0.9, 10); }
      k.box(w, 0.04, 0.25, '#f2c230', 0, 0.0, 0.2, 0, 0, 0, [3]);
    }, 0.55, 0.5);
    return g;
  },
});

// ======================================================================== GARAGEM CYBERPUNK (18)
const CY = { cyan: '#00e5ff', mag: '#ff2fb0', amber: '#ffb000' };
let _holo = null;
const holoMats = () => (_holo ||= { fill: mat('uc-holof', () => new THREE.MeshBasicMaterial({ color: '#16c4e8', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })), wire: mat('uc-holow', () => new THREE.MeshBasicMaterial({ color: '#7ff3ff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true, toneMapped: false })) });
/** Holograma de peças: projetor de mesa e 3 peças (engrenagem, roda, bloco do motor) flutuando e girando em ciano aditivo. Origem: chão (mesa em y 0). */
def('uc-cy-holo', {
  label: 'Holograma de peças', icon: '💠', defaults: { y: 1.0 },
  build: p => {
    const g = grp(), y0 = num(p.y, 1.0, 0.6, 2.2), HM = holoMats();
    CM(g, 'uc-cyholo-b', (add, k) => { k.cyl(0.42, 0.5, 0.14, '#1b1f27', 0, 0, 0, 16); k.cyl(0.3, 0.3, 0.04, '#2b3340', 0, 0.14, 0, 16); }, 0.4, 0.8);
    GM(g, 'uc-cyholo-g', (add, k) => { k.cyl(0.26, 0.26, 0.012, '#46e7ff', 0, 0.18, 0, 16); }, 4);
    const spin = [];
    const mk = (geoKey, make, x, z, s) => { const pv = part(grp()); pv.position.set(x, y0, z); g.add(pv); const a = new THREE.Mesh(geo(geoKey, make), HM.fill), b = new THREE.Mesh(a.geometry, HM.wire); for (const m of [a, b]) { noShadow(m); m.renderOrder = 5; m.userData.noDepth = true; pv.add(m); } pv.scale.setScalar(s); spin.push(pv); return pv; };
    mk('uc-hgear', () => { const m = [new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14)]; for (let i = 0; i < 10; i++) { const t = new THREE.BoxGeometry(0.07, 0.08, 0.07); t.translate(0.23, 0, 0); t.rotateY(i * PI / 5); m.push(t); } return mergeSimple(m); }, 0, 0, 1);
    mk('uc-hwheel', () => { const t = new THREE.TorusGeometry(0.24, 0.07, 6, 16); t.rotateX(PI / 2); return t; }, -0.55, 0.15, 1);
    mk('uc-hblock', () => { const b = [new THREE.BoxGeometry(0.4, 0.22, 0.24)]; for (let i = 0; i < 4; i++) { const c = new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8); c.translate(-0.15 + i * 0.1, 0.17, 0); b.push(c); } return mergeSimple(b); }, 0.55, -0.1, 1);
    g.userData.animated = true;
    let T = 0;
    return { object: g, tick: dt => { T += dt; spin[0].rotation.y += dt * 0.9; spin[1].rotation.y -= dt * 0.7; spin[1].rotation.x = 0.4; spin[2].rotation.y += dt * 0.5; for (let i = 0; i < 3; i++) spin[i].position.y = y0 + 0.08 * Math.sin(T * 1.4 + i * 2.1); HM.fill.opacity = 0.14 + 0.04 * Math.sin(T * 17) + (Math.sin(T * 1.7) > 0.985 ? -0.1 : 0); } };
  },
});
/** Mescla simples de geometrias (indexadas ou não) sem cor — usada só pelos hologramas. */
function mergeSimple(list) {
  const pos = [], idx = [];
  for (const g of list) { const base = pos.length / 3, p = g.attributes.position; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)); if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(base + i); g.dispose(); }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setIndex(idx); m.computeVertexNormals(); return m;
}
/** Braço robótico de solda: base, torre giratória, dois segmentos e tocha com faíscas (animado). Origem: chão, centro da base. */
def('uc-cy-arm', {
  label: 'Braço robótico de solda', icon: '🦾', collider: 'box', defaults: { color: '#ffb000' },
  build: (p, ctx) => {
    const g = grp(), c = col(p.color, '#ffb000'), ph = ((String(ctx?.entity?.id || 'a').length * 29) % 100) / 10;
    CM(g, 'uc-cyarm-b', (add, k) => { k.cyl(0.42, 0.46, 0.18, '#2a2f38', 0, 0, 0, 16); for (let i = 0; i < 4; i++) k.cyl(0.03, 0.03, 0.04, '#9aa3ad', Math.cos(i * PI / 2) * 0.34, 0.18, Math.sin(i * PI / 2) * 0.34, 6); }, 0.4, 0.7);
    const turret = part(grp()); turret.position.y = 0.18; g.add(turret);
    CM(turret, 'uc-cyarm-t', (add, k) => { k.cyl(0.26, 0.3, 0.32, c, 0, 0, 0, 14); k.box(0.3, 0.26, 0.3, '#2a2f38', 0, 0.3, 0); }, 0.5, 0.6);
    const sh = part(grp()); sh.position.set(0, 0.44, 0); turret.add(sh);
    CM(sh, 'uc-cyarm-s', (add, k) => { k.cyl(0.12, 0.12, 0.34, '#3b4350', 0, -0.17, 0, 10, 0, PI / 2); k.box(0.16, 1.15, 0.2, c, 0, 0, 0); k.cyl(0.1, 0.1, 0.26, '#3b4350', 0, 0.97, 0, 10, 0, PI / 2); }, 0.45, 0.65);
    const el = part(grp()); el.position.set(0, 1.1, 0); sh.add(el);
    CM(el, 'uc-cyarm-e', (add, k) => { k.box(0.13, 0.95, 0.16, '#d8dde2', 0, 0, 0); k.cyl(0.08, 0.08, 0.2, '#3b4350', 0, 0.8, 0, 10, 0, PI / 2); }, 0.35, 0.8);
    const wr = part(grp()); wr.position.set(0, 0.9, 0); el.add(wr);
    CM(wr, 'uc-cyarm-w', (add, k) => { k.box(0.1, 0.3, 0.1, '#2a2f38', 0, 0, 0); k.cyl(0.03, 0.015, 0.22, '#9aa3ad', 0, 0.3, 0, 8); }, 0.4, 0.7);
    const tip = new THREE.Group(); tip.position.set(0, 0.54, 0); wr.add(tip);
    const sparkM = mat('uc-spark', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.5, 1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const core = new THREE.Mesh(geo('uc-sparkc', () => new THREE.SphereGeometry(0.05, 6, 4)), sparkM); noShadow(core); tip.add(core);
    const streakG = geo('uc-streak', () => new THREE.PlaneGeometry(0.012, 0.22).translate(0, 0.11, 0)), st = [];
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(streakG, sparkM); noShadow(m); m.renderOrder = 4; m.userData.noDepth = true; tip.add(m); st.push(m); }
    g.userData.animated = true;
    return {
      object: g,
      tick: (dt, t) => {
        const T = t + ph;
        turret.rotation.y = 0.9 * Math.sin(T * 0.45);
        sh.rotation.x = -0.45 + 0.25 * Math.sin(T * 0.7);
        el.rotation.x = 1.15 + 0.3 * Math.sin(T * 0.9 + 1);
        wr.rotation.x = 0.6 + 0.2 * Math.sin(T * 1.3);
        const on = Math.sin(T * 41) > -0.25 && Math.sin(T * 0.9) > -0.35; // solda por rajadas
        core.visible = on; core.scale.setScalar(0.7 + 0.5 * Math.abs(Math.sin(T * 63)));
        for (let i = 0; i < st.length; i++) { st[i].visible = on; const a = T * 29 + i * 1.7; st[i].rotation.set(Math.sin(a) * 1.3, i, 1.2 + Math.cos(a * 1.3) * 0.9); st[i].scale.y = 0.5 + 0.9 * Math.abs(Math.sin(T * 47 + i)); }
      },
    };
  },
});
/** Moldura de porta blindada com pistões hidráulicos e faixas de aviso âmbar. Origem: parede (z = 0), centro do vão, y = chão. */
def('uc-cy-doorframe', {
  label: 'Moldura de porta blindada', icon: '🚪', defaults: { w: 3, h: 2.8 },
  build: p => {
    const g = grp(), w = num(p.w, 3, 1.2, 6), h = num(p.h, 2.8, 2, 3);
    CM(g, `uc-cydf${w},${h}`, (add, k) => {
      for (const s of [-1, 1]) { k.box(0.34, h + 0.2, 0.3, '#2a2f38', s * (w / 2 + 0.17), 0, 0.15); k.box(0.12, h, 0.08, '#4f565d', s * (w / 2 + 0.17), 0, 0.34);
        k.cyl(0.07, 0.07, 1.1, '#8d959e', s * (w / 2 + 0.5), 0.2, 0.26, 10); k.cyl(0.035, 0.035, 0.9, '#d8dde2', s * (w / 2 + 0.5), 1.28, 0.26, 8); k.rod([s * (w / 2 + 0.5), 2.1, 0.26], [s * (w / 2 + 0.2), 2.45, 0.2], 0.03, '#d8dde2'); k.sph(0.06, '#3b4350', s * (w / 2 + 0.5), 0.2, 0.26, 1, 1, 1, 6, 4); }
      k.box(w + 0.7, 0.4, 0.34, '#2a2f38', 0, h - 0.05, 0.17);
      for (let i = 0; i < 10; i++) k.box(0.18, 0.1, 0.01, i % 2 ? '#17181b' : '#ffb000', -w / 2 - 0.3 + (i + 0.5) * (w + 0.6) / 10, h + 0.08, 0.35);
    }, 0.45, 0.7);
    GM(g, `uc-cydfg${w},${h}`, (add, k) => { for (const s of [-1, 1]) k.box(0.03, h - 0.3, 0.02, CY.amber, s * (w / 2 + 0.04), 0.15, 0.36); k.box(w, 0.03, 0.02, CY.cyan, 0, h - 0.22, 0.36); }, 4.5);
    return g;
  },
});
/** Posições [x, y, z, cor] dos LEDs de status nos dutos longos das vigas (determinísticas por d; o duto fica em z = ±d/4, raio 0,14, y -0,55). */
const cyLeds = (w, d) => { const R = rng(31 + d | 0), cs = [CY.cyan, CY.mag, CY.amber], out = []; for (let i = 0; i < 14; i++) { const x = (R() * 2 - 1) * ((w - 2.4) / 2 - 0.15), y = -0.55 + (R() - 0.5) * 0.08, sd = R() < 0.5 ? -1 : 1, zc = R() < 0.5 ? -d / 4 : d / 4; out.push([x, y, zc + sd * 0.145, cs[i % 3]]); } return out; };
/** Vigas de aço, dutos redondos e feixes de cabos (com LEDs) sob o teto. Origem: centro do galpão, y = teto (2,95). */
def('uc-cy-beams', {
  label: 'Vigas, dutos e cabos', icon: '🏗️', defaults: { w: 14, d: 14 },
  build: p => {
    const g = grp(), w = num(p.w, 14, 4, 40), d = num(p.d, 14, 4, 40), nb = Math.max(2, Math.round(d / 3.2));
    CM(g, `uc-cybm${w},${d}`, (add, k) => {
      for (let i = 0; i < nb; i++) { const z = -d / 2 + (i + 0.5) * d / nb; if (Math.abs(z) < 1.2) continue; k.box(w - 0.3, 0.1, 0.34, '#3a4049', 0, -0.2, z); k.box(w - 0.3, 0.26, 0.05, '#454c56', 0, -0.28, z); k.box(w - 0.3, 0.06, 0.34, '#3a4049', 0, -0.44, z); }
      for (const s of [-1, 1]) { k.cyl(0.2, 0.2, d - 0.4, '#5a6068', s * (w / 2 - 1.1), -0.62 - (d - 0.4) / 2, 0, 12, PI / 2); for (let i = 0; i < 5; i++) k.cyl(0.23, 0.23, 0.07, '#2a2f38', s * (w / 2 - 1.1), -0.655, -d / 2 + 0.7 + i * (d - 1.4) / 4, 12, PI / 2); }
      k.cyl(0.14, 0.14, w - 2.4, '#6b7078', 0, -0.55 - (w - 2.4) / 2, -d / 4, 10, 0, PI / 2); k.cyl(0.14, 0.14, w - 2.4, '#6b7078', 0, -0.55 - (w - 2.4) / 2, d / 4, 10, 0, PI / 2);
      const R = rng(9 + w * 3 | 0);
      for (let b = 0; b < 5; b++) { const x0 = -w / 2 + 1.2 + R() * (w - 2.4), z = -d / 2 + 0.6 + R() * (d - 1.2); let px = x0, py = -0.18; for (let s = 0; s < 6; s++) { const nx = px + 0.18 + R() * 0.1, ny = -0.18 - Math.sin((s + 1) / 6 * PI) * 0.65 - (s > 3 ? 0.2 : 0); k.rod([px, py, z], [nx, ny, z], 0.022, b % 2 ? '#151619' : '#26292f', 4); px = nx; py = ny; } }
      for (const [x, y, z] of cyLeds(w, d)) k.box(0.07, 0.035, 0.02, '#15171b', x, y, z - Math.sign(z - Math.sign(z) * d / 4) * 0.01);
    }, 0.5, 0.75);
    // P9: o "retângulo rosa não identificado perto do teto" era um LED magenta desta peça: 10 × 4 cm, solto a 7 cm do duto (z = ±d/4 ± 0,21) e com HDR 4,5,
    // que de perto estourava num retângulo rosa chapado. Agora os LEDs de status são pontos de 3,5 × 2 cm colados na lateral dos dois dutos longos
    // (raio 0,14, eixo y -0,55), cada um com uma plaquinha escura de apoio, em intensidade 1,6 (mantém a cor) numa malha própria; os neons das vigas seguem em 4,5.
    GM(g, `uc-cybl${w},${d}`, (add, k) => { for (const [x, y, z, c] of cyLeds(w, d)) k.box(0.035, 0.02, 0.02, c, x, y, z); }, 1.6);
    GM(g, `uc-cybg${w},${d}`, (add, k) => {
      // neons sob a mesa inferior das vigas (colados: mesa em y -0,44 ± 0,03, meia-largura 0,17), em vez de pendurados a 2 cm da borda
      for (let i = 0; i < nb; i++) { const zz = -d / 2 + (i + 0.5) * d / nb; if (Math.abs(zz) >= 1.2) k.box(w - 0.5, 0.03, 0.03, i % 2 ? CY.mag : CY.cyan, 0, -0.485, zz + 0.12); }
    }, 4.5);
    return g;
  },
});
/** Hovercar: carroceria baixa e angulosa, cabine de vidro escuro, turbinas e luz de chão ciano pulsante. Origem: chão, frente +z. */
def('uc-cy-hovercar', {
  label: 'Hovercar', icon: '🚘', collider: 'box', defaults: { color: '#1b2030', glow: '#00e5ff' },
  build: p => {
    const g = grp(), c = col(p.color, '#1b2030'), gl = col(p.glow, '#00e5ff'), body = part(grp()); body.position.y = 0.38; g.add(body);
    CM(body, `uc-cyhov${c}`, (add, k) => {
      k.box(1.7, 0.34, 3.9, c, 0, 0, 0); add(T(new THREE.SphereGeometry(1, 12, 8)), c, 0, 0.3, 0.2, 0, 0, 0, 0.82, 0.42, 1.55); k.box(1.9, 0.1, 1.2, '#10131c', 0, 0.28, -1.5); k.box(1.4, 0.04, 0.3, '#2a2f3f', 0, 0.52, -1.8);
      for (const s of [-1, 1]) { k.cyl(0.3, 0.3, 0.5, '#2b3040', s * 1.05, -0.3, -1.3, 12, 0, PI / 2); k.cyl(0.3, 0.3, 0.5, '#2b3040', s * 1.05, -0.3, 1.2, 12, 0, PI / 2); }
      k.box(0.5, 0.04, 0.1, '#ffb000', 0, 0.16, 1.95);
    }, 0.3, 0.85);
    M(body, geo('uc-hovcan', () => new THREE.SphereGeometry(1, 12, 8, 0, PI * 2, 0, PI / 2)), mat('uc-hovglass', () => new THREE.MeshStandardMaterial({ color: '#0b1018', roughness: 0.05, metalness: 0.9 })), 0, 0.36, 0.25, 0, 0, 0, 0.7, 0.4, 1.25).castShadow = false;
    GM(body, `uc-hovg${gl}`, (add, k) => { for (const s of [-1, 1]) { k.box(0.06, 0.05, 0.9, gl, s * 0.86, 0.12, 0.2); for (const z of [-1.3, 1.2]) k.cyl(0.22, 0.22, 0.02, gl, s * 1.05 + s * 0.26, -0.05, z, 12, 0, PI / 2); } k.box(1.5, 0.03, 0.03, '#ff2fb0', 0, 0.2, -1.97); k.box(1.2, 0.04, 0.04, '#e8fbff', 0, 0.2, 1.96); }, 5);
    const un = new THREE.Mesh(geo('uc-hovunder', () => new THREE.PlaneGeometry(2.2, 4.3).rotateX(-PI / 2)), mat(`uc-hovun${gl}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(gl).multiplyScalar(0.7), map: ctex('uc-hovunt', 64, 128, (c2, W, H) => { const r = c2.createRadialGradient(W / 2, H / 2, 2, W / 2, H / 2, H / 2); r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = r; c2.fillRect(0, 0, W, H); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    un.position.y = 0.025; noShadow(un); g.add(un);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { body.position.y = 0.38 + 0.025 * Math.sin(t * 1.6); } };
  },
});
/** Moto cibernética: rodas em anel de neon, chassi baixo, farol e escapamentos. Origem: chão, frente +z. */
def('uc-cy-bike', {
  label: 'Moto cibernética', icon: '🏍️', collider: 'box', defaults: { color: '#2a1a3a', glow: '#ff2fb0' },
  build: p => {
    const g = grp(), c = col(p.color, '#2a1a3a'), gl = col(p.glow, '#ff2fb0');
    CM(g, `uc-cybike${c}`, (add, k) => {
      k.box(0.36, 0.3, 1.1, c, 0, 0.45, 0); add(T(new THREE.SphereGeometry(0.34, 10, 8)), c, 0, 0.78, 0.2, 0, 0, 0, 0.8, 0.6, 1.2); k.box(0.3, 0.1, 0.6, '#10131c', 0, 0.92, -0.35);
      k.rod([0, 0.7, 0.65], [0, 0.38, 0.95], 0.04, '#9aa3ad'); k.rod([0, 0.7, 0.65], [0, 1.15, 0.6], 0.03, '#3b4350'); k.box(0.7, 0.04, 0.06, '#3b4350', 0, 1.15, 0.6);
      k.rod([0, 0.5, -0.5], [0, 0.35, -0.85], 0.05, '#3b4350'); k.cyl(0.07, 0.07, 0.5, '#3b4350', 0.18, 0.13, -0.3, 8, PI / 2);
      for (const z of [0.95, -0.85]) k.cyl(0.07, 0.07, 0.1, '#2b3040', 0, 0.33, z, 10, 0, PI / 2);
    }, 0.3, 0.85);
    GM(g, `uc-cybikeg${gl}`, (add, k) => { for (const z of [0.95, -0.85]) k.torus(0.37, 0.045, gl, 0, 0.38, z, 0, PI / 2); k.box(0.2, 0.1, 0.04, '#e8fbff', 0, 0.9, 1.0); k.box(0.04, 0.04, 0.5, '#00e5ff', 0.19, 0.46, 0.1); }, 5);
    return g;
  },
});
/** Piso de concreto escuro molhado (roughness 0,25): lâmina plana sobre o piso, para a garagem cyberpunk. Origem: centro; y ≈ topo do piso. */
def('uc-cy-wetfloor', {
  label: 'Piso molhado', icon: '💧', defaults: { w: 12, d: 12 },
  build: p => {
    const g = grp(), w = num(p.w, 12, 1, 40), d = num(p.d, 12, 1, 40);
    const m = new THREE.Mesh(geo(`uc-wetg${w},${d}`, () => new THREE.PlaneGeometry(w, d).rotateX(-PI / 2)), mat('uc-wetm', () => new THREE.MeshStandardMaterial({ color: '#12151b', roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.82, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.position.y = 0.012; m.castShadow = false; m.receiveShadow = true; g.add(m);
    return g;
  },
});
/** Tubo de neon de parede (ciano/magenta/âmbar) com suporte escuro. Origem: centro; estende-se em x; frente +z. */
def('uc-cy-neon', {
  label: 'Tubo de neon', icon: '〰️', defaults: { l: 4, color: '#00e5ff' },
  build: p => {
    const g = grp(), l = num(p.l, 4, 0.3, 20), c = col(p.color, '#00e5ff');
    CM(g, `uc-cyn${l}`, (add, k) => { k.box(l + 0.1, 0.1, 0.04, '#17181b', 0, -0.05, 0.02); for (const x of [-l / 2 + 0.1, l / 2 - 0.1]) k.box(0.04, 0.1, 0.08, '#3b4350', x, -0.05, 0.04); }, 0.5, 0.5);
    GM(g, `uc-cyng${l},${c}`, (add, k) => { k.box(l, 0.04, 0.03, c, 0, -0.03, 0.08); }, 5.5);
    return g;
  },
});

// ------------------------------------------------------------------ registro e ocupação
for (const [id, d] of Object.entries(UC_DEFS)) {
  const build = d.build;
  registerPrimitive('pack:' + id, { ...d, build(params, ctx) { const res = build({ ...(d.defaults || {}), ...(params || {}) }, ctx || {}); const obj = res?.isObject3D ? res : res?.object; if (obj) obj.traverse(o => { if (o.isMesh) o.userData.packId = id; }); return res; } });
}
export const UC_ASSET_IDS = Object.keys(UC_DEFS);
registerFootprints({
  'uc-s24-front': [10.5, 0.6, 1, 'Fachada da loja 24h', 'none'], 'uc-atm': [0.8, 0.5, 0, 'Caixa eletrônico (ATM)', 'box'], 'uc-cooler': [1.25, 0.66, 1, 'Geladeira iluminada', 'box'], 'uc-ceiling-leds': [6, 4, 0, 'Painéis de LED', 'none'],
  'uc-wavy-awning': [7, 1.6, 0, 'Toldo ondulado', 'none'], 'uc-service-window': [1.8, 0.5, 0, 'Janela de atendimento', 'none'], 'uc-parasol-table': [1.1, 1.1, 1, 'Mesa com guarda-sol', 'box'], 'uc-scoop-vitrine': [1.5, 0.7, 0, 'Vitrine de sorvete colorida', 'box'],
  'uc-cafe-front': [7, 1.4, 0, 'Frente da cafeteria', 'none'], 'uc-espresso': [0.8, 0.52, 0, 'Máquina de espresso cromada', 'none'], 'uc-filament-pendants': [4, 0.3, 0, 'Pendentes de filamento', 'none'],
  'uc-bread-display': [1.6, 0.8, 0, 'Cestos de pães', 'box'], 'uc-baguette-wall': [1.8, 0.4, 1, 'Parede de baguetes', 'box'], 'uc-flour-sacks': [1.0, 0.8, 0, 'Sacos de farinha', 'box'], 'uc-bakery-sign': [0.2, 0.9, 0, 'Placa da padaria', 'none'], 'uc-chimney': [0.8, 0.8, 0, 'Chaminé', 'none'],
  'uc-wood-oven': [1.8, 1.5, 0, 'Forno a lenha', 'box'], 'uc-firewood': [0.9, 0.5, 0, 'Lenha empilhada', 'box'], 'uc-checker-table': [0.8, 0.8, 0, 'Mesa com toalha xadrez', 'box'], 'uc-string-lights': [6, 0.1, 0, 'Cordão de luzes', 'none'], 'uc-shutters': [2.5, 0.1, 0, 'Venezianas', 'none'],
  'uc-diner-band': [10, 0.2, 0, 'Faixa de diner', 'none'], 'uc-diner-stool': [0.45, 0.45, 0, 'Banqueta giratória', 'none'], 'uc-booth': [2.1, 1.3, 0, 'Booth de diner', 'box'], 'uc-diner-menu': [1.7, 0.1, 1, 'Cardápio iluminado', 'none'],
  'uc-club-front': [13, 0.4, 0, 'Fachada da boate', 'none'], 'uc-searchlight': [0.8, 0.8, 0, 'Holofote', 'none'], 'uc-acoustic-panels': [6, 0.1, 0, 'Painéis acústicos', 'none'],
  'uc-rollup-hood': [4, 0.4, 0, 'Capela do portão', 'none'],
  'uc-cy-holo': [1.0, 1.0, 0, 'Holograma de peças', 'box'], 'uc-cy-arm': [0.9, 0.9, 1, 'Braço robótico de solda', 'box'], 'uc-cy-doorframe': [3.8, 0.5, 0, 'Moldura de porta blindada', 'none'], 'uc-cy-beams': [14, 14, 0, 'Vigas, dutos e cabos', 'none'],
  'uc-cy-hovercar': [2.2, 4.2, 0, 'Hovercar', 'box'], 'uc-cy-bike': [0.7, 2.0, 0, 'Moto cibernética', 'box'], 'uc-cy-wetfloor': [12, 12, 0, 'Piso molhado', 'none'], 'uc-cy-neon': [4, 0.1, 0, 'Tubo de neon', 'none'],
});
