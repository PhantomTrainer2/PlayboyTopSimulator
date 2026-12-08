// W4 (estabelecimentos): peças pequenas da escola que faltavam (o pacote principal da escola está em places/assetsSchool.js).
//   sch-curtain: cortina do palco (valência com festões, duas cortinas laterais com laço e dobras de fundo), 8 m de largura.
// Registrada como "pack:sch-curtain": UMA malha (cor por vértice), sem luz, sem colisor. Origem no centro, na altura do tablado;
// frente = +Z. Altura total 2,3 m (o pé-direito da escola é de 3 m e o tablado tem 0,6 m).
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { grp, CM } from './kit3d.js';

const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);

registerPrimitive('pack:sch-curtain', {
  label: 'Cortina do palco', category: 'Escola', icon: '🎭', collider: 'none', surface: 'wood',
  defaults: { color: '#7a1424' },
  build: p => {
    const c = hex(p.color, '#7a1424');
    const g = grp();
    CM(g, 'schcurtain:' + c, (add, k) => {
      const dark = '#4a0c16', light = '#a02438', gold = '#d8a93c';
      k.box(8.2, 0.08, 0.2, '#2e2118', 0, 2.2, 0);                                          // varão
      for (let i = 0; i < 8; i++) {                                                          // valência: 8 festões alternados
        const x = -3.5 + i;
        k.sph(0.62, i % 2 ? c : dark, x, 2.12, 0.04, 1, 0.42, 0.36, 10, 6);
        k.cyl(0.035, 0.05, 0.16, gold, x + 0.5, 1.92, 0.06, 6);                             // borla
        k.sph(0.06, gold, x + 0.5, 1.88, 0.06, 1, 1, 1, 6, 4);
      }
      k.box(8.0, 0.05, 0.05, gold, 0, 2.02, 0.2);                                             // galão dourado da valência
      for (const s of [-1, 1]) {
        for (let j = 0; j < 8; j++) {                                                        // cortina lateral: 8 dobras de profundidade alternada
          const x = s * (2.45 + j * 0.2), z = (j % 2) * 0.14 - 0.05;
          const flare = j * 0.015;                                                           // abre um pouco embaixo (lado de dentro mais fechado)
          k.box(0.2, 2.0, 0.16 + (j % 2) * 0.05, j % 3 === 1 ? light : (j % 2 ? dark : c), x - s * flare, 0, z);
        }
        k.cyl(0.07, 0.07, 0.05, gold, s * 3.15, 1.05, 0.22, 8, 1.57); k.box(0.7, 0.05, 0.05, gold, s * 3.15, 1.06, 0.12); // laço de amarração
      }
      for (let j = 0; j < 9; j++) k.box(0.42, 2.0, 0.06 + (j % 2) * 0.04, j % 2 ? dark : c, -2.0 + j * 0.5, 0, -0.3);   // dobras da cortina de fundo
    }, 0.95);
    return g;
  },
});
registerFootprints({ 'sch-curtain': [8.0, 0.6, 0, 'Cortina do palco', 'none'] });
