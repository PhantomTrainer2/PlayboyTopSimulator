// V7 (35) — identidade de fachada por tipo de estabelecimento: material da parede, toldo listrado, letreiro com
// cores próprias e um marco de longe (cone de sorvete, placa de açougue, caixotes da mercearia). Assim dá para dizer
// o que é cada prédio sem entrar. API pequena:
//   facadeOf(kind)                  → especificação (ou null: sem identidade, segue o comportamento antigo)
//   applyFacade(B, kind, opts)      → põe toldo, letreiro e marco na frente do volume; devolve true se aplicou
// B = Builder (coordenadas locais: origem no centro da construção, +Z = rua). Use `facade: kind` no plano do
// estabelecimento (assemble/assemblePlaced) ou chame applyFacade direto (places/gen.js). Para um tipo novo (W2):
// acrescente uma entrada em FACADES; nada mais muda.
export const FACADES = {
  'corner-store': { material: 'brick', sign: { bg: '#16382a', color: '#f4f1ea' }, awning: { colors: ['#2e8b57', '#f4f1ea'], depth: 1.2, n: 8, span: 0.8 }, landmark: 'crates' },
  'market-big': { material: 'concrete', sign: { bg: '#0b3d91', color: '#ffd23f' }, awning: { colors: ['#0b3d91', '#ffffff'], depth: 2.4, n: 14, span: 0.92, y: 2.7 }, landmark: 'carts', noSign: true }, // V8 (U-B): o letreiro grande do teto (ubDecor) leva o nome
  butcher: { material: 'plaster', sign: { bg: '#5e0c10', color: '#ffe9d6' }, awning: { colors: ['#b3261e', '#f4f1ea'], depth: 1.3, n: 10, span: 0.9 }, landmark: 'butcher-sign' },
  cafe: { material: 'brick', sign: { bg: '#2a1a12', color: '#e8c66a' }, awning: { colors: ['#2b1d14', '#e8c66a'], depth: 1.5, n: 12, span: 0.9 }, landmark: 'bistro' },
  icecream: { material: 'plaster', sign: { bg: '#fff8f0', color: '#ff4f8b' }, awning: { colors: ['#ff4f8b', '#ffffff'], depth: 1.4, n: 12, span: 0.9 }, landmark: 'cone' },
  // V7 (33): shopping — concreto, toldo rosa e branco, letreiro neon e carrinhos na calçada
  mall: { material: 'concrete', sign: { bg: '#1d1f22', color: '#ff006e' }, awning: { colors: ['#ff006e', '#ffffff'], depth: 2.2, n: 16, span: 0.75, y: 2.9 }, landmark: 'carts', noAwning: true }, // V8 (U-B): a pele de vidro (build/ubDecor.js) e o letreiro 3D do teto substituem toldo e placa
  restaurant: { material: 'brick', sign: { bg: '#0d0d0d', color: '#f5d061' }, awning: { colors: ['#1d1f22', '#c9a227'], depth: 1.6, n: 10, span: 0.7 }, landmark: 'planters' },
  // V7 (W1d): padaria (pães e caixotes), pizzaria (mesinhas na calçada) e lanchonete (vasos, toldo vermelho e amarelo)
  bakery: { material: 'brick', sign: { bg: '#7a3b1d', color: '#ffe9b8' }, awning: { colors: ['#f4e1b5', '#8e5a2b'], depth: 1.3, n: 10, span: 0.85 }, landmark: 'crates' },
  pizzeria: { material: 'brick', sign: { bg: '#8e1d22', color: '#ffd23f' }, awning: { colors: ['#8e1d22', '#f4f1ea'], depth: 1.5, n: 10, span: 0.85 }, landmark: 'bistro' },
  fastfood: { material: 'plaster', sign: { bg: '#c0352d', color: '#ffd23f' }, awning: { colors: ['#c0352d', '#ffd23f'], depth: 1.6, n: 12, span: 0.9 }, landmark: 'planters' },
  // V7 (W2b): hospital — reboco claro, toldo branco e vermelho sobre a entrada, letreiro vermelho e cadeiras de rodas na calçada
  // V7 (W2e): boate — reboco escuro, toldo preto e rosa neon, letreiro rosa e vasos na porta
  nightclub: { material: 'concrete', sign: { bg: '#07030d', color: '#ff2fb0' }, awning: { colors: ['#07030d', '#ff2fb0'], depth: 1.8, n: 14, span: 0.6, y: 2.6 }, landmark: 'planters' },
  hospital: { material: 'plaster', sign: { bg: '#ffffff', color: '#e63946' }, awning: { colors: ['#ffffff', '#e63946'], depth: 1.8, n: 12, span: 0.8 }, landmark: 'wheelchairs' },
  // V7 (W2g, 25): escola americana — tijolo, toldo azul-marinho e dourado, letreiro dourado e mastro com bandeira na calçada
  school: { material: 'brick', sign: { bg: '#1d3557', color: '#ffd23f' }, awning: { colors: ['#1d3557', '#ffd23f'], depth: 1.4, n: 10, span: 0.7 }, landmark: 'flag', marquise: { w: 6, d: 2.4, h: 3.2 } }, // V8 (U-B): marquise de concreto no lugar do toldo
  // V8 (W2 D6): fachadas FUNDIDAS (fused: true): uma entidade 'facade-awning' (toldo + vitrine + placa com símbolo) no
  // lugar do letreiro padrão. Sem marco na calçada (cada marco era mais uma entidade). Paleta e símbolo por tipo.
  library: { fused: true, symbol: '📚', frame: '#2f3b2f', glass: '#cfe3d8', sign: { bg: '#2f3b2f', color: '#f2e2b8' }, awning: { colors: ['#2f4a3a', '#e9dcc0'], depth: 1.3, n: 10, span: 0.8 } },
  'shop-clothes': { fused: true, symbol: '👗', frame: '#2b2f36', glass: '#f7d6e6', sign: { bg: '#1d1f22', color: '#ff006e' }, awning: { colors: ['#ff006e', '#ffffff'], depth: 1.4, n: 10, span: 0.85 } },
  'shop-weapons': { fused: true, symbol: '⚔️', frame: '#1a1a1a', glass: '#a9b4c0', sign: { bg: '#1b1b1b', color: '#e63946' }, awning: { colors: ['#2b2f36', '#8a8f96'], depth: 1.3, n: 8, span: 0.85 } },
  'shop-accessories': { fused: true, symbol: '💍', frame: '#1a1430', glass: '#e6e0ff', sign: { bg: '#1a1430', color: '#c9a227' }, awning: { colors: ['#1a1430', '#c9a227'], depth: 1.2, n: 10, span: 0.8 } },
  'shop-barber': { fused: true, symbol: '✂️', frame: '#0f2e4a', glass: '#d7ecff', sign: { bg: '#0f2e4a', color: '#ffffff' }, awning: { colors: ['#3a86ff', '#ffffff'], depth: 1.3, n: 12, span: 0.8 } },
  'shop-general': { fused: true, symbol: '🛒', frame: '#2d5a27', glass: '#e3f1d5', sign: { bg: '#2d5a27', color: '#f4f1ea' }, awning: { colors: ['#90be6d', '#f4f1ea'], depth: 1.4, n: 8, span: 0.85 } },
  // oficina mecânica (modo moderno): faixas de obra amarelo e preto, letreiro amarelo
  garage: { fused: true, symbol: '🔧', frame: '#222831', glass: '#c4ccd6', sign: { bg: '#222831', color: '#ffd23f' }, awning: { colors: ['#ffd23f', '#222831'], depth: 1.5, n: 12, span: 0.9 } },
};

/** Especificação da fachada do tipo (ou null). */
export function facadeOf(kind) { return (kind && FACADES[kind]) || null; }

/**
 * Põe a identidade da fachada na frente (+Z) do volume W×D: toldo listrado sobre a porta, letreiro na cor do tipo
 * e o marco do tipo na calçada/entrada. Devolve false (e não faz nada) se o tipo não tem fachada.
 */
export function applyFacade(B, kind, { W, D, text = '', signColor = null, y = null } = {}) {
  const f = facadeOf(kind);
  if (!f) return false;
  const a = f.awning, span = Math.min(W - 0.6, Math.max(2.2, W * a.span));
  if (f.fused) { // V8 (W2 D6): uma entidade só (toldo + vitrine + placa), origem no piso, na frente do volume
    B.item('facade-awning', 0, 0, D / 2, 0, { collider: 'none', params: { w: r2(span), d: a.depth, n: a.n, ay: a.y ?? 2.45, colors: a.colors, frame: f.frame, glass: f.glass, text: String(text).toUpperCase().slice(0, 18), symbol: f.symbol || '', color: signColor || f.sign.color, bg: f.sign.bg } });
    return true;
  }
  const ay = a.y ?? 2.45;
  // V8 (U-B): marquise de concreto/aço (f.marquise) ou nada (f.noAwning) no lugar do toldo listrado
  if (f.marquise) B.item('facade-marquise', 0, 0.006, D / 2, 0, { collider: 'none', params: { w: Math.min(f.marquise.w, W - 0.6), d: f.marquise.d, h: f.marquise.h } });
  else if (!f.noAwning) // toldo: encostado na parede, acima da porta/vitrines (a lona cai para fora)
    B.item('awning-stripes', 0, ay, D / 2 + 0.01, 0, { collider: 'none', params: { w: r2(span), d: a.depth, n: a.n, colors: a.colors } });
  // letreiro: cor e fundo do tipo (texto em maiúsculas, cortado para caber)
  const s = f.sign;
  // V8 W2 D7: o store-sign tem o centro em 2,45 m do ponto de origem; a placa deve ficar logo acima do toldo (centro ≈ ay + 0,3).
  // Antes, y = ay + 0,55 punha o centro a ~5,4 m do chão (≈2,7 m acima do toldo).
  if (!f.noAwning && !f.noSign) B.item('store-sign', 0, y ?? (ay - 2.15), D / 2 + 0.17, 0, { collider: 'none', params: { text: String(text).toUpperCase().slice(0, 18), color: signColor || s.color, bg: s.bg } });
  // marco de longe
  switch (f.landmark) {
    case 'crates':
      for (const x of [-W / 2 + 0.9, W / 2 - 0.9]) B.item('produce-crate', r2(x), 0.006, D / 2 + 1.5, 0, { collider: 'none' });
      break;
    case 'carts':
      for (let k = 0; k < 3; k++) B.item('shopping-cart', r2(-W / 2 + 1.1 + k * 0.6), 0.006, D / 2 + 1.8, 0, { collider: 'none' });
      break;
    case 'butcher-sign':
      B.item('butcher-sign', 0, 2.95, D / 2 + 0.12, 0, { collider: 'none' });
      break;
    case 'bistro':
      for (const x of [-W / 2 + 1.1, W / 2 - 1.1]) B.item('bistro-table', r2(x), 0.006, D / 2 + 1.3, 0, { collider: 'none', params: { color: '#2b1d14' } });
      break;
    case 'cone':
      B.item('giant-cone-sign', r2(W / 2 + 0.8), 0.006, D / 2 + 1.2, 0, { collider: 'none' });
      break;
    case 'planters':
      for (const x of [-1.2, 1.2]) B.item('potted-plant', r2(x), 0.006, D / 2 + 0.9, 0, { collider: 'none' });
      break;
    case 'flag': // V7 (W2g): mastro com bandeira na calçada, ao lado da entrada da escola
      // V8 (U-B): bandeira que balança ao vento (primitiva 'flag' do nature.js; cloth shader com uniforms de vento compartilhados)
      B.prop('flag', r2(-W / 2 + 1.6), 0.006, r2(D / 2 + 1.6), 0, { name: 'Bandeira ao vento', collider: 'none', params: { height: 6.2, width: 1.9, pattern: 'stripes', color: '#c8102e', color2: '#ffffff', pole: 'metal' } });
      break;
    case 'wheelchairs': // V7 (W2b): cadeiras de rodas encostadas na calçada, ao lado da entrada
      for (const x of [-1.6, 1.6]) B.item('wheelchair', r2(x), 0.006, D / 2 + 1.0, Math.PI, { collider: 'none' });
      break;
    default: break;
  }
  return true;
}

const r2 = v => Math.round(v * 100) / 100;
