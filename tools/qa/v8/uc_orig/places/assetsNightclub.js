// V7 (pacote W2e, item 38) — boate grande: palco do DJ com equipamento de verdade (mesa, toca-discos, monitores,
// laptop), caixas de som empilhadas, telão de LED e prateleira de garrafas de formas e cores diferentes. Mesmo
// contrato de places/assetsClub.js (registerPlaces). As peças com LED usam os materiais compartilhados do show
// (places/show.js): a cor muda por uniform, sem shader novo no meio do jogo. Sem luz real.
import { PI, grp, CM, M, plane, part } from '../build/kit3d.js';
import { SHOW, mats } from './show.js';

export const NIGHTCLUB_DEFS = {};
const def = (id, d) => { NIGHTCLUB_DEFS[id] = d; };
const noShadow = o => { o.castShadow = false; o.receiveShadow = false; o.userData.noAO = true; return o; };

// ------------------------------------------------------------------ palco e equipamento do DJ
// Palco elevado 0,35 m com a mesa comprida: dois toca-discos, mixer, laptop, monitores de palco e a parede de LED
// atrás. Os toca-discos giram enquanto o show está ligado (tick, como o dj-booth).
def('dj-stage-big', {
  label: 'Palco do DJ (grande)', category: 'Boate', icon: '🎚️', collider: 'box', surface: 'stone', defaults: { w: 8 },
  build: p => {
    const g = grp(); const w = Math.max(4, +p.w || 8);
    CM(g, 'pp-djstage' + w, (a, k) => {
      k.box(w, 0.35, 2.6, '#16161c', 0, 0.175, 0); k.box(w + 0.06, 0.04, 2.66, '#2a2a33', 0, 0.37, 0);
      // mesa de DJ comprida, na frente do palco (o DJ fica atrás, com a borda da mesa na altura do peito)
      k.box(w - 0.6, 0.9, 0.85, '#101015', 0, 0.8, 0.45); k.box(w - 0.5, 0.05, 0.95, '#25252d', 0, 1.26, 0.45);
      for (let i = 0; i < 16; i++) k.cyl(0.018, 0.018, 0.02, '#8a8f96', -w / 2 + 0.9 + i * ((w - 2.0) / 15), 1.3, 0.25, 8);
      k.box(w - 0.8, 0.02, 0.14, '#1a1a20', 0, 1.29, 0.82); // placa de fader
      // monitores de palco inclinados para o DJ
      for (const x of [-w / 2 + 0.6, w / 2 - 0.6]) k.box(0.5, 0.4, 0.3, '#0c0c10', x, 0.55, 0.9, 0, 0, 0);
    }, 0.45, 0.3);
    // toca-discos (2) e mixer no meio da mesa: peças que giram
    const plats = [];
    for (const x of [-1.25, 1.25]) {
      const dk = part(grp()); dk.position.set(x, 1.3, 0.5); g.add(dk);
      CM(dk, 'pp-cdj', (a, k) => { k.box(0.9, 0.06, 0.9, '#0d0d10', 0, 0, 0); k.box(0.92, 0.012, 0.92, '#1d1d24', 0, 0.03, 0); }, 0.5, 0.2);
      const pl = part(grp()); pl.position.set(0, 0.06, 0); dk.add(pl);
      CM(pl, 'pp-cdj-plat', (a, k) => { k.cyl(0.36, 0.36, 0.02, '#111113', 0, 0, 0, 28); k.cyl(0.07, 0.07, 0.024, '#c8102e', 0, 0.002, 0, 14); k.box(0.3, 0.004, 0.02, '#6b6f78', 0.14, 0.014, 0); }, 0.3);
      plats.push(pl);
    }
    CM(g, 'pp-mixer', (a, k) => { k.box(0.9, 0.08, 0.7, '#18181f', 0, 1.3, 0.5); for (let i = 0; i < 8; i++) k.box(0.03, 0.12, 0.03, i % 2 ? '#ff2fb0' : '#00e5ff', -0.36 + i * 0.1, 1.36, 0.45); }, 0.4, 0.3);
    // laptop aberto na ponta da mesa
    CM(g, 'pp-laptop', (a, k) => { k.box(0.42, 0.02, 0.3, '#2b2b33', w / 2 - 1.1, 1.3, 0.42); k.box(0.42, 0.3, 0.012, '#2b2b33', w / 2 - 1.1, 1.45, 0.27, -0.25); }, 0.5, 0.2);
    // telão LED atrás do DJ (faixas de LED pulsando pelo material compartilhado)
    const scr = M(g, plane(w - 1.0, 1.9), mats.led(), 0, 1.8, -1.22); noShadow(scr);
    g.userData.animated = true;
    return { object: g, tick: dt => { const sp = SHOW.on ? 3.5 : 0; for (const pl of plats) pl.rotation.y += dt * sp; } };
  },
});

// ------------------------------------------------------------------ caixas de som empilhadas (grandes)
def('speaker-stack', {
  label: 'Pilha de caixas de som', category: 'Boate', icon: '🔊', collider: 'box', defaults: { h: 2.4 },
  build: p => {
    const g = grp(); const h = Math.max(1.6, +p.h || 2.4);
    CM(g, 'pp-stack' + h.toFixed(1), (a, k) => {
      k.box(1.3, h, 1.1, '#101014', 0, h / 2, 0); k.box(1.34, 0.05, 1.14, '#2b2b33', 0, h + 0.025, 0);
      // cada caixa da pilha: woofer grande e corneta
      const n = Math.max(2, Math.round(h / 0.6));
      for (let i = 0; i < n; i++) {
        const y = 0.3 + i * (h - 0.5) / n + 0.25;
        k.cyl(0.26, 0.26, 0.04, '#0a0a0c', 0, y, 0.56, 24, PI / 2);
        k.cyl(0.1, 0.13, 0.08, '#2a2a30', 0, y + 0.02, 0.58, 18, PI / 2);
      }
    }, 0.6, 0.2);
    return g;
  },
});

// ------------------------------------------------------------------ telão de LED (fundo do palco, paredes)
def('led-screen', {
  label: 'Telão de LED', category: 'Boate', icon: '📺', collider: 'none', defaults: { w: 4, h: 2.4 },
  build: p => {
    const g = grp(); const w = Math.max(1, +p.w || 4), h = Math.max(1, +p.h || 2.4);
    CM(g, 'pp-screen' + w + h, (a, k) => { k.box(w + 0.12, h + 0.12, 0.08, '#0a0a0c', 0, 0, -0.05); }, 0.6, 0.2);
    noShadow(M(g, plane(w, h), mats.led(), 0, 0, 0.005));
    return g;
  },
});

// ------------------------------------------------------------------ prateleira de garrafas (bar grande)
// Garrafas de formas diferentes (cilíndricas, quadradas, de gargalo longo, de bico), com rótulos de cores variadas:
// 3 prateleiras, 1 malha por cor (CM). Decorativa: a venda continua no balcão (bar-counter / bottle-wall).
const BOTTLES = ['#2e6b3a', '#7a1f24', '#c9a227', '#1d3557', '#ffffff', '#d9732f', '#5b2a86', '#0e6e6e', '#e9e5dc'];
def('bottle-shelf-big', {
  label: 'Prateleira de garrafas (bar grande)', category: 'Boate', icon: '🍾', collider: 'box', defaults: { l: 3.6 },
  build: p => {
    const g = grp(); const l = Math.max(1.6, +p.l || 3.6);
    CM(g, 'pp-shelfbox' + l, (a, k) => {
      k.box(l, 2.3, 0.4, '#1a1410', 0, 1.15, 0);
      for (const y of [0.45, 1.05, 1.65, 2.2]) k.box(l, 0.04, 0.42, '#3a2b20', 0, y, 0.01);
    }, 0.6, 0.1);
    // V7 (W2e): luz de fundo (painel basic, sempre claro) atrás das garrafas e fita quente sob cada prateleira:
    // antes a prateleira sumia na penumbra do bar
    noShadow(M(g, plane(l - 0.1, 2.1), mats.shelf(), 0, 1.15, -0.19));
    for (const y of [0.45, 1.05, 1.65, 2.2]) noShadow(M(g, plane(l - 0.14, 0.03), mats.shelf(), 0, y - 0.012, 0.215));
    const n = Math.max(4, Math.round(l / 0.28));
    const shelves = [0.5, 1.1, 1.7];
    for (let s = 0; s < shelves.length; s++) {
      CM(g, 'pp-bottles' + l + s, (a, k) => {
        for (let i = 0; i < n; i++) {
          const x = -l / 2 + 0.2 + (i * (l - 0.4)) / (n - 1), c = BOTTLES[(i * 3 + s * 2) % BOTTLES.length], kind = (i + s) % 4, y = shelves[s];
          if (kind === 0) { k.cyl(0.04, 0.045, 0.2, c, x, y + 0.1, 0.02, 10); k.cyl(0.015, 0.02, 0.1, c, x, y + 0.25, 0.02, 8); }
          else if (kind === 1) { k.box(0.08, 0.24, 0.08, c, x, y + 0.12, 0.02); k.box(0.05, 0.06, 0.05, '#e9e5dc', x, y + 0.27, 0.02); }
          else if (kind === 2) { k.cyl(0.05, 0.05, 0.18, c, x, y + 0.09, 0.02, 12); k.cyl(0.05, 0.02, 0.08, c, x, y + 0.22, 0.02, 12); }
          else { k.cyl(0.035, 0.05, 0.3, c, x, y + 0.15, 0.02, 10); }
        }
      }, 0.3, 0.2);
    }
    return g;
  },
});

// ------------------------------------------------------------------ neblina baixa (pista e palco)
// V7 (W2e): manchas aditivas a 12 cm do chão; a opacidade acompanha o show (places/show.js, updateShow).
def('fog-low', {
  label: 'Neblina baixa', category: 'Boate', icon: '🌫️', collider: 'none', defaults: { w: 8, d: 6 },
  build: p => {
    const g = grp(); const w = Math.max(1, +p.w || 8), d = Math.max(1, +p.d || 6);
    const f = noShadow(M(g, plane(w, d), mats.fog(), 0, 0.12, 0, -PI / 2));
    f.renderOrder = 5;
    return g;
  },
});
