// V7 (43) — menu do botão direito em grupos (dropdowns), para não poluir o menu do token/objeto/chão.
//   groupMenu(items, { gm }) recebe a lista "plana" de sempre (itens { icon, label, action, group? }, '-' e
//   { header }) e devolve: cabeçalho, ⭐ mais usados (contagem por navegador), itens soltos e grupos
//   { group: true, icon, label, items } que o contextMenu (ui/dom.js) mostra fechados (clique abre).
// API para módulos: o item aceita `group: 'Combate'` (ou o provedor `fn.menuGroup = 'Itens'`); sem grupo, o nome do
// item sugere um (heurística abaixo) e, se nada servir, vai para "Outros". Um provedor que começa com { header } vira
// um grupo com esse título (ex.: "🚶 Modo de andar"). Menus pequenos (≤ 9 itens) continuam planos, como antes.
const USE_KEY = 'vtt:menuUse';

/** Grupos conhecidos, na ordem do menu. */
export const MENU_GROUPS = [
  { id: 'Ações', icon: '✋' }, { id: 'Personagem', icon: '🧍' }, { id: 'Itens', icon: '🎒' }, { id: 'Combate', icon: '⚔️' },
  { id: 'Social', icon: '💬' }, { id: 'Câmera', icon: '🎥' }, { id: 'Ambiente', icon: '🌦️' }, { id: 'Mestre', icon: '👑' },
  { id: 'Edição', icon: '✏️' }, { id: 'Outros', icon: '⋯' },
];
const ORDER = new Map(MENU_GROUPS.map((g, i) => [g.id, i]));
const RX = [
  ['Edição', /^(excluir|duplicar|copiar|recortar|colar|propriedades|travar posi|destravar|configurar token|ocultar \(|mostrar aos|importar marcadores)/i],
  ['Câmera', /c[aâ]mera|cinematogr|seguir com a c|vis[aã]o do/i],
  ['Mestre', /donos|apar[eê]ncia|todos|levar a c|velocidade de arrasto|rolar a ficha|carteira de|dar dinheiro aos|fantasma|bestiári|ficha autom|v[ií]nculos|transformar em|revelar|tornar cont[eê]iner|ressuscit|reviver|matar|curar tudo|teleport|resetar|mestre/i],
  ['Combate', /atac|combate|alvo|\barmas?\b|dano|golpe|finaliza|glory|mirar|recarreg|empunh|dispar|atirar|desmembr|nocaut|agarr|derrubar|iniciativa|explos|granada|desarm|sangue|sangra|ferir/i],
  ['Social', /convers|abra[cç]|beij|dan[cç]|social|cumpriment|acen|apoiar|encostar|aperto de m|carinho|flert|segurar a m|massag|discut|briga|falar|voz\b/i],
  ['Itens', /invent|mochila|\bitens?\b|guardar|pegar|vender|comprar|loja|dinheiro|carteira|furtar|revistar|saque|ba[uú]\b|bolsa|equip|lanterna|[oó]culos|comer|beber|porta-malas|ca[cç]amba|alforje|prateleira|produto|cozinhar|receita|livro|ler\b|largar|vara de/i],
  ['Personagem', /ficha|condi[cç]|anima[cç]|pose|modo de andar|andar|correr|agachar|deitar|sentar|levantar|express|roupa|visual|necessidade|dormir|descans|banho|banheiro|vaso|urinar|higiene|temperatura|carregar|subir|descer|escalar|pular|nadar|mergulh|personagem|embriag|estado|per[ií]cia|nata[cç]|f[oô]lego|aura|vis[aã]o|classe/i],
  ['Ambiente', /\bluz\b|ligar|desligar|\bsom\b|sons|clima|fogo|inc[eê]ndio|[aá]gua|porta|janela|cortina|tocar|m[uú]sica|neve|chuva|vento|energia|disjuntor|árvore|planta|colher|pesca|barro|lama|molhar/i],
  ['Ações', /abrir|fechar|interag|usar|puxar|apertar|acionar|entrar|sair|dirigir|montar|desmontar|a[cç][oõ]es/i],
];
const clean = s => String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/[…:].*$/, '').replace(/\s+/g, ' ').trim();
/** Grupo sugerido pelo texto do item. */
export function guessGroup(it) {
  const t = `${it.label || ''}`;
  for (const [g, rx] of RX) if (rx.test(t)) return g;
  return 'Outros';
}
const keyOf = it => `${it.icon || ''}|${clean(it.label).replace(/\d+/g, '').slice(0, 28)}`;
function uses() { try { return JSON.parse(localStorage.getItem(USE_KEY) || '{}') || {}; } catch { return {}; } }
function bump(k) {
  try {
    const u = uses();
    u[k] = (u[k] || 0) + 1;
    const ks = Object.keys(u);
    if (ks.length > 300) for (const x of ks.sort((a, b) => u[a] - u[b]).slice(0, 100)) delete u[x];
    localStorage.setItem(USE_KEY, JSON.stringify(u));
  } catch { }
}

/**
 * Agrupa a lista do menu. Devolve a lista para o contextMenu (com entradas de grupo) e marca `search` quando é grande.
 * opts: { min = 9 (abaixo disso fica plano), top = 4 (mais usados) }
 */
export function groupMenu(items, { min = 9, top = 4 } = {}) {
  const list = (items || []).filter(Boolean);
  const head = [];
  let i = 0;
  while (i < list.length && list[i] && typeof list[i] === 'object' && list[i].header && !head.length) { head.push(list[i]); i++; }
  // divide em blocos (cada provedor vem separado por '-'); bloco que começa com cabeçalho vira grupo próprio
  const blocks = [];
  let cur = [];
  for (; i < list.length; i++) { const it = list[i]; if (it === '-') { if (cur.length) blocks.push(cur); cur = []; } else cur.push(it); }
  if (cur.length) blocks.push(cur);
  const acts = [];
  for (const b of blocks) {
    let g = null;
    for (const it of b) {
      if (it.header) { const t = clean(it.header).slice(0, 40); const k = t ? guessGroup({ label: t.replace(/^\S+\s/, '') }) : null; g = k && k !== 'Outros' ? k : (t || null); continue; }
      if (typeof it !== 'object' || (!it.action && !it.items)) continue;
      const k = keyOf(it);
      const run = it.action;
      acts.push({ ...it, group: it.group || g || guessGroup(it), _k: k, action: run ? (...a) => { bump(k); return run(...a); } : undefined });
    }
  }
  const count = acts.length;
  // menu pequeno: plano como antes (separadores entre blocos)
  if (count <= min) {
    const out = [...head];
    let last = null;
    for (const it of acts) { if (last && last !== it.group && out.length > head.length) out.push('-'); out.push(it); last = it.group; }
    return out;
  }
  const u = uses();
  const fav = acts.filter(it => (u[it._k] || 0) >= 2 && !it.danger).sort((a, b) => u[b._k] - u[a._k]).slice(0, top);
  const favKeys = new Set(fav.map(it => it._k));
  const groups = new Map();
  for (const it of acts) { if (favKeys.has(it._k)) continue; if (!groups.has(it.group)) groups.set(it.group, []); groups.get(it.group).push(it); }
  const rank = g => (ORDER.has(g) ? ORDER.get(g) : 4.5); // grupos de módulos (cabeçalhos) entre os conhecidos
  // ⭐ mais usados no topo, depois os itens que estariam sozinhos num grupo (1 clique), depois os grupos fechados
  const out = [...head];
  if (fav.length) out.push(...fav.map(it => ({ ...it, fav: true })));
  const loose = [], packs = [];
  const gl = [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  for (const [g, arr] of gl) {
    if (arr.length === 1 && g !== 'Edição' && g !== 'Mestre') { loose.push(arr[0]); continue; }
    const known = MENU_GROUPS.find(x => x.id === g);
    packs.push({ group: true, icon: known?.icon || arr[0].icon || '▸', label: g, items: arr });
  }
  if (loose.length) { if (out.length > head.length) out.push('-'); out.push(...loose); }
  if (packs.length) { if (out.length > head.length) out.push('-'); out.push(...packs); }
  out.search = count > 14;
  return out;
}
