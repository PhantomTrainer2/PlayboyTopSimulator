// V7 (pacote W1b, item 34/2) — objetos do restaurante caro: painel de boiserie/papel de parede (textura procedural
// compartilhada, engine/proceduralTextures.js), quadro com moldura dourada e arranjo de mesa (vela, taças, guardanapo).
// Velas e lâmpadas são materiais emissivos (glow): NÃO criam luzes reais (cada luz nova recompila os materiais da cena).
// O material de textura é um só por (superfície, tamanho) e fica em cache (kit3d mat); nada é criado por quadro.
// Registrado junto aos demais pacotes de places (mods/places.js → registerPlaces).
import { mat, glow, grp, CM, M, box, sph, std } from '../build/kit3d.js';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js';

export const DINING_DEFS = {};
const def = (id, d) => { DINING_DEFS[id] = d; };

/**
 * Painel de parede (lambril de madeira por padrão) com textura de superfície. Origem = centro da peça (no chão),
 * posto pelo encaixe na parede (wallSpot: o painel fica uns 2,5 cm à frente do plano interno). Friso no topo e rodapé
 * escuro para ler como lambril (e não como porta). Material compartilhado por superfície e tamanho.
 */
def('wall-panel', {
  label: 'Painel de parede (lambril)', category: 'Restaurante', icon: '🪵', collider: 'none',
  defaults: { material: 'boiserie', w: 1.4, h: 1.0 },
  build: p => {
    const id = surfaceInfo(p.material) ? p.material : 'boiserie';
    const sc = surfaceInfo(id)?.scale || 1.5;
    const w = Math.max(0.3, Number(p.w) || 1.4), h = Math.max(0.3, Math.min(2.4, Number(p.h) || 1.0));
    const key = `dpanel|${id}|${Math.round(w * 4)}|${Math.round(h * 4)}`;
    const m = mat(key, () => surfaceMaterial(id, { repeat: [w / sc, h / sc] }));
    const trim = mat('dpanel-trim', () => std('#5a3519', 0.5));
    const g = grp();
    M(g, box(w, h, 0.03), m, 0, h / 2, 0.016);                 // painel (espessura 3 cm)
    M(g, box(w + 0.04, 0.05, 0.05), trim, 0, h + 0.012, 0.03); // friso de topo
    M(g, box(w, 0.07, 0.04), trim, 0, 0.035, 0.03);            // rodapé
    return g;
  },
});

/** Quadro (paisagem pintada) com moldura dourada e leve sombra; a tela é a parte colorida (CM). */
def('painting', {
  label: 'Quadro (moldura dourada)', category: 'Restaurante', icon: '🖼️', collider: 'none',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-painting', (a, k) => {
      k.box(1.04, 0.74, 0.04, '#b8892b', 0, 0.98, 0.02);      // moldura
      k.box(0.92, 0.62, 0.05, '#3e6b8a', 0, 0.98, 0.03);      // céu
      k.box(0.92, 0.2, 0.052, '#4f7a3c', 0, 0.78, 0.031);     // campo
      k.box(0.2, 0.26, 0.052, '#e0b25c', 0.22, 1.02, 0.032);  // sol/casa
      k.box(0.3, 0.14, 0.052, '#8b4a2b', -0.24, 0.86, 0.032); // morro
    });
    return g;
  },
});

/** Arranjo de mesa: vela acesa (chama emissiva), duas taças de vinho e guardanapo dobrado. Pousa em y = 0 da peça. */
def('table-setting', {
  label: 'Mesa posta (vela e taças)', category: 'Restaurante', icon: '🕯️', collider: 'none',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-tablesetting3', (a, k) => { // V8 (U-B): toalha branca sob o arranjo
      k.box(0.95, 0.012, 0.52, '#fbfbf8', 0.04, -0.008, 0.04); k.box(0.95, 0.03, 0.01, '#f1f1ec', 0.04, -0.032, 0.3);
      k.cyl(0.035, 0.04, 0.02, '#c9a227', 0, 0, 0, 12);       // castiçal
      k.cyl(0.012, 0.012, 0.13, '#f4f0e6', 0, 0.02, 0, 8);    // vela (V9: encaixada no castiçal)
      k.box(0.2, 0.012, 0.14, '#ffffff', 0.32, 0.004, 0.02);  // guardanapo dobrado
      // taças de vinho (haste e cálice opacos, na mesma malha de cor: sem material extra = menos desenhos)
      for (const x of [-0.22, 0.22]) { k.cyl(0.028, 0.03, 0.004, '#e6eef2', x, 0.004, 0.14, 12); k.cyl(0.004, 0.004, 0.055, '#e6eef2', x, 0.006, 0.14, 6); k.cyl(0.035, 0.012, 0.08, '#dfe9ee', x, 0.06, 0.14, 10); } // V9: com pé, sobre a toalha
    });
    // chama: esfera emissiva pequena (sem luz real; um único material compartilhado)
    M(g, sph(0.014, 8, 6), glow('#ffb347', 3.2, '#ffd9a0'), 0, 0.15, 0);
    return g;
  },
});
