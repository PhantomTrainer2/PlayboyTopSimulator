// V7 (pacote W1d) — objetos das comidas novas: forno de tijolo (padaria e pizzaria, com brasa) e chapa de grelhados
// (lanchonete, com hambúrgueres). Cada um é UMA malha fundida com cor por vértice (CM) = 1 desenho, como os de
// places/assetsShops.js. Registrado em mods/places.js junto com os demais pacotes de places.
import { grp, CM } from '../build/kit3d.js';
import { addSteam } from '../build/foodAssets.js'; // V8 (U-C, 15): fumaça leve da chapa

export const FOOD_DEFS = {};
const def = (id, d) => { FOOD_DEFS[id] = d; };

/** Forno de tijolo: cúpula, boca em arco com brasa acesa e chaminé. Usado na padaria (forno de pão) e na pizzaria. */
def('brick-oven', {
  label: 'Forno de tijolo', category: 'Padaria', icon: '🔥', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-brickoven', (a, k) => {
      k.box(1.5, 0.9, 1.0, '#9a4a2e', 0, 0, 0);                 // corpo de tijolo
      k.sph(0.75, '#a85636', 0, 0.9, 0, 1, 0.55, 1, 14, 8);      // cúpula
      k.box(1.56, 0.06, 1.06, '#5a2e1c', 0, 0.9, 0);            // beiral
      k.box(0.62, 0.46, 0.06, '#2b0d05', 0, 0.22, 0.52);        // boca do forno
      k.box(0.5, 0.3, 0.05, '#ff8a2a', 0, 0.2, 0.55);           // brasa
      k.box(0.16, 0.5, 0.16, '#5a2e1c', 0.55, 1.4, -0.3);       // chaminé
      k.box(0.7, 0.05, 0.5, '#8c9196', 0, 0.45, 0.78);          // pá/prateleira de metal na frente
    }, 0.85);
    return g;
  },
});

/** Chapa de grelhados (lanchonete): bancada de aço, chapa escura e hambúrgueres na grelha. */
def('grill-plate', {
  label: 'Chapa de grelhados', category: 'Lanchonete', icon: '🍔', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-grill', (a, k) => {
      k.box(1.8, 0.9, 0.7, '#9aa1a8', 0, 0, 0);                  // bancada de aço
      k.box(1.76, 0.04, 0.66, '#2f3338', 0, 0.92, 0);           // chapa escura
      for (let i = 0; i < 4; i++) k.box(0.1, 0.02, 0.6, '#55595f', -0.66 + i * 0.44, 0.95, 0);   // ranhuras
      for (let i = 0; i < 3; i++) k.box(0.2, 0.05, 0.2, '#6b3f22', -0.5 + i * 0.5, 0.98, 0.05);  // hambúrgueres
      k.box(0.3, 0.08, 0.04, '#c0352d', 0.66, 0.96, 0.22);      // bandeja de molhos (vermelho)
      k.box(0.3, 0.08, 0.04, '#e8c03a', 0.66, 0.96, 0.02);      // (amarelo)
    }, 0.8);
    // V8 (U-C, 15): fumaça leve subindo da chapa (poucas partículas: 5; só uniforme de tempo por quadro)
    const smoke = addSteam(g, 5, 0.3, 1.0); smoke.position.x = -0.2;
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { smoke.material.uniforms.uTime.value = t; } };
  },
});
