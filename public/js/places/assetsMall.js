// V7 (pacote W2a, item 33) — objetos do shopping: fileira de poltronas de cinema (UMA malha por fileira), tela de cinema
// (material emissivo, sem luz real) e um conjunto de academia (duas esteiras, banco e rack de anilhas). Cada objeto é
// uma malha fundida com cor por vértice (CM) = 1 desenho; registrado em mods/places.js → registerPlaces.
import * as THREE from 'three';
import { PI, geo, glass, grp, CM, M, mat, std, glow, openAnimator, part, ctex, plane, box } from '../build/kit3d.js';
import { signFont } from '../engine/signFonts.js';

export const MALL_DEFS = {};
const def = (id, d) => { MALL_DEFS[id] = d; };

const SEAT = '#7a1c24', SEAT_DARK = '#4e1116', ARM = '#2b2b2f';

/** Fileira de poltronas (params.rows × params.cols), encosto e braços; origem = centro da fileira, de frente para +Z. */
def('cinema-rows', {
  label: 'Poltronas de cinema (fileiras)', category: 'Cinema', icon: '💺', collider: 'box',
  defaults: { rows: 3, cols: 7 },
  build: p => {
    const rows = Math.max(1, Math.min(5, Math.round(Number(p.rows) || 3)));
    const cols = Math.max(2, Math.min(12, Math.round(Number(p.cols) || 7)));
    const pitch = 0.62, rowPitch = 0.92;
    const g = grp();
    CM(g, 'pp-cinemarows' + rows + 'x' + cols, (a, k) => {
      for (let r = 0; r < rows; r++) {
        const z = (r - (rows - 1) / 2) * rowPitch;
        const lift = r * 0.2; // degraus da plateia: cada fileira um pouco mais alta
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * pitch;
          k.box(0.5, 0.1, 0.5, SEAT, x, 0.44 + lift, z);            // assento
          k.box(0.5, 0.5, 0.08, SEAT_DARK, x, 0.72 + lift, z - 0.21); // encosto
          k.box(0.06, 0.2, 0.46, ARM, x - 0.28, 0.6 + lift, z);     // braço esquerdo
          k.box(0.06, 0.2, 0.46, ARM, x + 0.28, 0.6 + lift, z);     // braço direito
        }
      }
    }, 0.7);
    return g;
  },
});

/** Tela de cinema: painel escuro com moldura e brilho fraco (material emissivo, sem luz real). */
def('cinema-screen', {
  label: 'Tela de cinema', category: 'Cinema', icon: '🎬', collider: 'none',
  defaults: { w: 6.4, h: 3.4 },
  build: p => {
    const w = Math.max(2, Number(p.w) || 6.4), h = Math.max(1.2, Number(p.h) || 3.4);
    const g = grp();
    CM(g, 'pp-cinemascreen' + w + 'x' + h, (a, k) => {
      k.box(w + 0.3, h + 0.3, 0.12, '#141418', 0, 1.2 + h / 2, 0);   // moldura
      k.box(w, h, 0.04, '#1b1f2a', 0, 1.2 + h / 2, 0.05);            // tela apagada
    }, 0.9);
    M(g, geo('pp-cinemaglow' + w + 'x' + h, () => new THREE.PlaneGeometry(w * 0.92, h * 0.92)), glow('#9fb8ff', 0.5, '#0b0d14'), 0, 1.2 + h / 2, 0.075).castShadow = false;
    return g;
  },
});

/** Conjunto de academia: duas esteiras, banco de supino e rack de anilhas (1 malha de cor + 1 de metal). */
def('gym-cluster', {
  label: 'Aparelhos de academia', category: 'Academia', icon: '🏋️', collider: 'box',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-gymcluster', (a, k) => {
      for (const x of [-0.8, 0.8]) {                                  // esteiras
        k.box(0.8, 0.12, 1.5, '#2a2d33', x, 0.22, 0);
        k.box(0.7, 0.04, 1.3, '#101216', x, 0.3, 0);
        k.box(0.06, 1.1, 0.06, '#c9ccd1', x - 0.34, 0.8, -0.62);
        k.box(0.06, 1.1, 0.06, '#c9ccd1', x + 0.34, 0.8, -0.62);
        k.box(0.8, 0.06, 0.12, '#1d1f24', x, 1.36, -0.62);
      }
      k.box(0.5, 0.14, 1.2, '#3a3d44', 0, 0.42, 1.0);                 // banco de supino
      k.box(0.12, 0.42, 0.12, '#55595f', 0, 0.2, 1.4);
      k.box(1.1, 0.5, 0.4, '#2d3036', 0, 0.25, -1.3);                 // rack de anilhas
      for (let i = 0; i < 5; i++) k.cyl(0.14, 0.14, 0.06, ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#7f8c8d'][i], -0.4 + i * 0.2, 0.62, -1.3, 10);
      // V8 (D2): estante de halteres (fica ao lado do banco de supino, no mesmo primitivo: sem entidade nova)
      k.box(0.5, 0.45, 0.9, '#2d3036', 0.75, 0.22, 1.0);                // estante
      for (let i = 0; i < 4; i++) {                                     // 4 halteres: barra + duas anilhas, cores por carga
        const z = 0.6 + i * 0.22, c = ['#c0392b', '#2c3e50', '#7f8c8d', '#e67e22'][i];
        k.box(0.04, 0.04, 0.3, '#9aa0a6', 0.75, 0.52, z);
        k.box(0.1, 0.14, 0.14, c, 0.75, 0.52, z - 0.15);
        k.box(0.1, 0.14, 0.14, c, 0.75, 0.52, z + 0.15);
      }
    }, 0.6);
    return g;
  },
});

/** Tabela de cardápio (fast food paródia): painel iluminado com fotos de lanches em cores. */
def('menu-board', {
  label: 'Quadro de cardápio', category: 'Praça', icon: '📋', collider: 'none',
  defaults: { w: 1.8, h: 1.2 },
  build: p => {
    const w = Number(p.w) || 1.8, h = Number(p.h) || 1.2;
    const g = grp();
    // título/itens editados pelo mestre (editor de letreiros, V5 53): UMA malha com a textura (como o de caixinhas, 1 desenho);
    // sem texto, o quadro de cores de antes (CM, 1 desenho)
    if (p.title || p.text) {
      const title = String(p.title || 'Cardápio').slice(0, 24), tc = p.color || '#ffd23f', ff = signFont(p.font || '', 'serif');
      const lines = String(p.text || '').replace(/\r/g, '').split('\n').filter(l => l.trim()).map(l => l.slice(0, 26)).slice(0, 4);
      const key = `mallmenu:${w}x${h}:${title}:${lines.join('|')}:${ff}:${tc}`;
      const tex = ctex(key, 384, 256, (c, tw, th) => { c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, tw, th); c.fillStyle = tc; c.font = `bold 34px ${ff}`; c.textAlign = 'center'; c.fillText(title, tw / 2, 44, tw - 20); c.textAlign = 'left'; c.fillStyle = '#f1faee'; c.font = `26px ${ff}`; lines.forEach((l, i) => c.fillText('• ' + l, 24, 100 + i * 40, tw - 40)); });
      M(g, box(w + 0.1, h + 0.1, 0.06), mat(key.replace('mallmenu:', 'mallmenum:'), () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), 0, 0, 0);
      return g;
    }
    CM(g, 'pp-menuboard' + w + 'x' + h, (a, k) => {
      k.box(w + 0.1, h + 0.1, 0.06, '#1d1f22', 0, 0, 0);
      for (let i = 0; i < 4; i++) k.box(w * 0.7, 0.1, 0.02, ['#ffd23f', '#ff6b35', '#7bd389', '#ffffff'][i], -w * 0.08, h * 0.32 - i * h * 0.22, 0.04);
      k.box(w * 0.18, h * 0.6, 0.02, '#e63946', w * 0.38, 0, 0.04);
    }, 0.5);
    return g;
  },
});

/** V7 (W2k, item 33) — cabine de elevador: fundo, laterais, teto e piso numa malha de cor; as duas folhas da porta são
 *  peças à parte (part: não são fundidas) e deslizam com interact.state ('open' abre, 'closed' fecha — o servidor
 *  muda esse estado ao levar um token). Sem luz real: a placa de andar é um material emissivo. */
def('elevator-cabin', {
  label: 'Cabine de elevador', category: 'Shopping', icon: '🛗', collider: 'none',
  defaults: {},
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'pp-elevcabin', (a, k) => {
      k.box(2.0, 2.5, 0.08, '#aeb7c2', 0, 1.25, -1.1);     // fundo
      k.box(0.08, 2.5, 2.2, '#aeb7c2', -1.0, 1.25, 0);     // lateral esquerda
      k.box(0.08, 2.5, 2.2, '#aeb7c2', 1.0, 1.25, 0);      // lateral direita
      k.box(2.2, 0.1, 2.5, '#5d6570', 0, 2.55, 0);         // teto
      k.box(2.0, 0.08, 2.2, '#3a3f47', 0, 0.04, 0);       // piso da cabine
      k.box(0.06, 1.0, 0.3, '#262b33', 0.93, 1.3, -0.45);  // painel de botões (parede direita, por dentro)
      for (let i = 0; i < 4; i++) k.box(0.03, 0.09, 0.09, '#e9ecef', 0.96, 1.7 - i * 0.16, -0.45);
    }, 0.6, 0.2);
    const leaf = x => part(M(g, geo('pp-elevleaf', () => new THREE.BoxGeometry(0.55, 2.3, 0.06)), std('#c9d1da', 0.35, 0.6), x, 1.15, 1.1));
    const L = leaf(-0.3), R = leaf(0.3);
    M(g, geo('pp-elevlamp', () => new THREE.BoxGeometry(0.4, 0.14, 0.02)), glow('#ffd23f', 1.2, '#222429'), 0, 2.42, 1.12).castShadow = false;
    const tick = openAnimator(ctx, k => { L.position.x = -0.3 - k * 0.5; R.position.x = 0.3 + k * 0.5; }, 3.5);
    return { object: g, tick };
  },
});

/** V7 (W2l, estacionamento) — fileira de vagas da cobertura: UMA malha de cor (linhas de separação) e UMA placa com os
 *  números (textura de canvas, 1 desenho). Vagas ao longo de +Z, com `pitch` de passo e `depth` de profundidade em X;
 *  origem = centro da fileira, no nível do piso (o piso da cobertura fica na altura da origem). Placa do lado do corredor. */
def('mall-park-row', {
  label: 'Fileira de vagas numeradas', category: 'Estacionamento', icon: '🅿️', collider: 'none',
  defaults: { n: 12, pitch: 2.5, depth: 5.2 },
  build: p => {
    const n = Math.max(1, Math.min(20, Math.round(Number(p.n) || 12))), pitch = Number(p.pitch) || 2.5, dep = Number(p.depth) || 5.2;
    const g = grp();
    CM(g, 'pp-parkrow' + n + 'x' + pitch + 'x' + dep, (a, k) => {
      for (let i = 0; i <= n; i++) k.box(dep, 0.012, 0.1, '#f4f4f0', 0, 0.006, (i - n / 2) * pitch); // linhas de vaga
      k.box(0.1, 0.012, n * pitch, '#f4f4f0', -dep / 2 + 0.05, 0.006, 0);                              // linha do corredor
    }, 0.9);
    // placa: uma faixa com os números das vagas (uma malha; a linha i fica no centro da vaga i, de cima para baixo = −Z → +Z)
    const CELL = 128, tex = ctex('parknum' + n + 'x' + pitch, 128, CELL * n, (c, w, h) => {
      c.fillStyle = '#2b2f36'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#f4f4f0'; c.font = 'bold 84px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i < n; i++) c.fillText(String(i + 1).padStart(2, '0'), w / 2, i * CELL + CELL / 2 + 4);
    });
    M(g, plane(0.5, pitch * n), std('#ffffff', 0.8, 0, { map: tex }), -dep / 2 + 0.35, 0.02, 0, -PI / 2);
    return g;
  },
});

/** V7 (W2l, estacionamento) — guarita da cobertura: caixa de alvenaria com janela escura e telhado; a porta fica de
 *  frente para +Z. Origem no piso. Sem luz real (a janela é cor escura). */
def('mall-booth', {
  label: 'Guarita do estacionamento', category: 'Estacionamento', icon: '🛂', collider: 'box',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-mallbooth', (a, k) => {
      k.box(2.2, 2.3, 2.2, '#dfe6ec', 0, 1.15, 0);        // corpo
      k.box(2.4, 0.12, 2.4, '#3a3f47', 0, 2.36, 0);       // telhado (beiral)
      k.box(1.5, 0.9, 0.04, '#27313a', 0, 1.35, 1.11);    // janela da frente (escura)
      k.box(1.9, 0.12, 0.6, '#9aa4ae', 0, 0.9, 1.25);     // balcão
      k.box(0.9, 0.7, 0.04, '#27313a', -0.5, 1.35, -1.11); // janela de trás
    }, 0.7);
    return g;
  },
});
