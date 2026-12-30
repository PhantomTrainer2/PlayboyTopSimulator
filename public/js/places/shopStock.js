// V9 (F5-P7) — mercadoria das lojas por tipo e TEMA (dados puros: gerador, cliente e servidor).
// Cada linha aponta para um item da biblioteca (items/library.js entries()); o item inteiro vai junto na loja (`item`), então
// quem compra recebe o mesmo `kind` e `data` da biblioteca (arma ataca, poção cura, vara pesca) — ver giftOf em server/mods/shops.js.
//   STOCK[tipo][tema] = [[idDaBiblioteca, preço, { id?, name?, icon?, cat?, qty? }], …]
// Preço em po (tema medieval/japonês) ou R$ (moderno). `qty` = a linha é um pacote: a loja vende POR UNIDADE (preço ÷ qty).
// Tema novo: acrescente a chave em cada tipo (ou deixe null) e, se precisar, o reserva em THEME_FALLBACK.
import { entries } from '../items/library.js';

/** Tema sem lista própria usa a do tema reserva. */
export const THEME_FALLBACK = { japanese: 'medieval', fantasy: 'medieval', cyber: 'modern' };

export const STOCK = {
  // armas e armazém: só o medieval mora aqui (o moderno continua em build/catalog.js). Ids/nomes/preços antigos primeiro.
  weapons: {
    medieval: [
      ['x:dnd-espada-longa', 15, { id: 'espada', icon: '🗡️', cat: 'Armas' }],
      ['x:dnd-adaga', 2, { id: 'adaga', icon: '🔪', cat: 'Armas' }],
      ['x:dnd-machado-batalha', 10, { id: 'machado', cat: 'Armas' }],
      ['x:dnd-lanca', 1, { id: 'lanca', cat: 'Armas' }],
      ['x:dnd-arco-curto', 25, { id: 'arco', cat: 'Armas' }],
      ['x:dnd-besta-leve', 25, { id: 'besta', cat: 'Armas' }],
      ['x:dnd-flechas', 1, { id: 'flechas', icon: '➶', cat: 'Munição' }],
      ['x:shield', 10, { id: 'escudo', cat: 'Proteção' }],
      ['x:armor-chain', 50, { id: 'cota', cat: 'Proteção' }],
      ['x:armor-leather', 10, { id: 'couro', cat: 'Proteção' }],
    ],
    cyber: null,
  },
  general: {
    medieval: [
      ['p:rope', 1, { id: 'corda-mg', icon: '🪢', cat: 'Utilidades' }],
      ['x:torch', 1, { id: 'tocha-g', name: 'Tochas (5)', cat: 'Utilidades' }],
      ['x:bedroll', 1, { id: 'saco-dormir', cat: 'Acampamento' }],
      { id: 'panela', name: 'Panela de ferro', icon: '🍳', price: 1, cat: 'Acampamento' }, // sem equivalente na biblioteca
      ['x:map', 5, { id: 'mapa-m', name: 'Mapa da região', cat: 'Utilidades' }],
      ['x:backpack', 2, { cat: 'Acampamento' }],
      ['x:dnd-racoes', 0.5, { cat: 'Acampamento' }],
      ['x:tinderbox', 0.5, { cat: 'Acampamento' }],
      ['x:dnd-lanterna-coberta', 5, { cat: 'Utilidades' }],
      ['x:dnd-oleo', 0.1, { cat: 'Utilidades' }],
      ['x:candle', 0.01, { cat: 'Utilidades' }],
      ['x:dnd-kit-escalada', 25, { cat: 'Utilidades' }],
    ],
    cyber: null,
  },
  armor: {
    medieval: [
      ['x:armor-leather', 10, { cat: 'Leve' }], ['x:armor-studded', 45, { cat: 'Leve' }],
      ['x:armor-hide', 10, { cat: 'Média' }], ['x:armor-chain-shirt', 50, { cat: 'Média' }], ['x:armor-scale', 50, { cat: 'Média' }],
      ['x:armor-breastplate', 400, { cat: 'Média' }],
      ['x:armor-ring', 30, { cat: 'Pesada' }], ['x:armor-chain', 75, { cat: 'Pesada' }],
      ['x:shield', 10, { cat: 'Escudos' }],
      ['x:dnd-elmo-aberto', 10, { cat: 'Elmos' }], ['x:dnd-coifa', 8, { cat: 'Elmos' }],
    ],
    japanese: [
      ['x:armor-leather', 10, { name: 'Dō de couro', cat: 'Leve' }],
      ['x:armor-scale', 50, { name: 'Dō de lamelas', cat: 'Média' }],
      ['x:dnd-kabuto', 25, { cat: 'Elmos' }],
    ],
    modern: [
      ['x:vest-ballistic', 4000, { cat: 'Proteção' }], ['x:helmet-tactical', 1500, { cat: 'Proteção' }], ['x:riot-shield', 1800, { cat: 'Proteção' }],
    ],
    cyber: null,
  },
  potions: {
    medieval: [
      ['p:heal', 50], ['p:heal-greater', 150], ['p:antidote', 50], ['p:strength', 120], ['p:speed', 150], ['p:stoneskin', 150],
      ['p:nightsight', 80], ['p:sober', 5], ['x:dnd-agua-benta', 25],
    ],
    modern: [['p:medkit', 120], ['p:antidote', 90], ['p:sober', 40]],
    cyber: null,
  },
  traps: {
    medieval: [
      ['x:dnd-armadilha-caca', 5], ['x:dnd-estrepes', 1], ['x:dnd-esferas', 1], ['x:dnd-sino', 1],
      ['x:dnd-fogo-alquimico', 50], ['x:dnd-acido', 25], ['x:dnd-ferramentas-ladrao', 25],
    ],
    modern: [['x:dnd-armadilha-caca', 250], ['x:dnd-sino', 15], ['x:lockpick-set', 250]],
    cyber: null,
  },
  fishing: {
    medieval: [
      ['f:rod', 5], ['f:worm', 1, { qty: 5 }], ['f:live', 3, { qty: 5 }],
      ['f:tilapia', 1], ['f:truta', 1], ['f:sardinha', 1],
    ],
    modern: [
      ['f:rod', 150], ['f:worm', 5, { qty: 5 }], ['f:live', 15, { qty: 5 }],
      ['f:tilapia', 12], ['f:truta', 25], ['f:sardinha', 6],
    ],
    cyber: null,
  },
};

const CAT = { weapons: 'Armas', general: 'Utilidades', armor: 'Proteção', potions: 'Poções', traps: 'Armadilhas', fishing: 'Pesca' };

let BY_ID = null; // só na primeira loja pedida (a biblioteca não é montada na carga do catálogo)
const byId = () => (BY_ID ||= new Map(entries().map(e => [e.id, e])));

function toItem(kind, row) {
  if (!Array.isArray(row)) return { ...row };
  const [libId, price, o = {}] = row;
  const e = byId().get(libId);
  if (!e) return null; // id errado não derruba o jogo — checkStock() acusa no teste
  const item = structuredClone(e.item);
  return {
    id: o.id || libId.slice(libId.indexOf(':') + 1), name: o.name || item.name, icon: o.icon || item.icon,
    price: Math.round((price / (o.qty || 1)) * 100) / 100, cat: o.cat || CAT[kind], item,
  };
}

/** Itens de loja (cópias) do tipo no tema, seguindo o reserva; null = este tipo/tema não tem lista aqui. */
export function stockItems(kind, theme = 'medieval') {
  const table = STOCK[kind];
  if (!table) return null;
  for (let t = theme; t; t = THEME_FALLBACK[t]) if (table[t]) return table[t].map(row => toItem(kind, row)).filter(Boolean);
  return null;
}

/** Para os testes: lança erro no primeiro id que não existe na biblioteca. */
export function checkStock() {
  for (const [kind, table] of Object.entries(STOCK)) for (const [theme, rows] of Object.entries(table)) {
    for (const row of rows || []) if (Array.isArray(row) && !byId().has(row[0])) throw new Error(`shopStock ${kind}/${theme}: id inexistente ${row[0]}`);
  }
}
