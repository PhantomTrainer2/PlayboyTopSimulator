// Livros e notas (V5, pedidos 68 e 90) — dados puros, usados no cliente E no servidor.
//
// room.state.books = { [id]: Book }
// Book = { id, kind: 'book'|'note', style, title, author, label (nome mostrado no inventário; '' = título),
//          pages: [{ text, img? }],               // texto puro (nunca HTML) e/ou página digitalizada (PNG/JPG)
//          cover?, back?,                          // capa / contracapa (/assets/…)
//          coverColor, paper, font, ink, size,     // aparência
//          seal?,                                  // cor do lacre (carta medieval)
//          catalog, public,                        // aparece no catálogo de todos / qualquer um lê sem ter
//          weight, createdBy, createdAt, updatedAt, rev }
// O item no inventário só guarda a referência: { kind: 'book'|'note', name, icon, weight, data: { bookId, style } }.
// Quem lê: o mestre, livros públicos e quem tem o item num inventário que alcança (servidor: books.read).

export const STYLES = [
  { id: 'book', label: 'Livro', icon: '📕', kind: 'book', w: 0.15, h: 0.22 },
  { id: 'crumpled', label: 'Papel amassado', icon: '📃', kind: 'note', w: 0.21, h: 0.297 },
  { id: 'scroll', label: 'Pergaminho (rolo)', icon: '📜', kind: 'note', w: 0.26, h: 0.46 },
  { id: 'letter-modern', label: 'Carta moderna', icon: '✉️', kind: 'note', w: 0.21, h: 0.297 },
  { id: 'letter-medieval', label: 'Carta medieval (lacrada)', icon: '📜', kind: 'note', w: 0.24, h: 0.32 },
  { id: 'ticket', label: 'Bilhete', icon: '🗒️', kind: 'note', w: 0.15, h: 0.105 },
  { id: 'notebook', label: 'Folha de caderno', icon: '📒', kind: 'note', w: 0.2, h: 0.275 },
];
export const styleOf = id => STYLES.find(s => s.id === id) || STYLES[0];
export const PAPERS = [['cream', 'Creme'], ['white', 'Branco'], ['aged', 'Envelhecido'], ['dark', 'Escuro (pergaminho queimado)']];
export const FONTS = ['serif', 'hand', 'medieval', 'mono', 'sans', 'condensed'];
export const MAX_PAGES = 300;
export const MAX_TEXT = 6000;     // por página
export const MAX_TOTAL = 400000;  // por livro

const str = (v, n) => String(v ?? '').slice(0, n);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : d);
const num = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
/** Só imagens enviadas para a mesa (/assets/…): nada de javascript:, data: ou endereços externos. */
export const assetUrl = v => (typeof v === 'string' && /^\/assets\/[\w.-]{1,90}$/.test(v) ? v : null);

/** Valores padrão por estilo. */
export function styleDefaults(style) {
  switch (style) {
    case 'crumpled': return { paper: 'white', font: 'hand', ink: '#1d2a55', size: 1 };
    case 'scroll': return { paper: 'aged', font: 'medieval', ink: '#3a2412', size: 1 };
    case 'letter-modern': return { paper: 'white', font: 'serif', ink: '#1a1a1a', size: 1 };
    case 'letter-medieval': return { paper: 'aged', font: 'hand', ink: '#2e1c0e', size: 1, seal: '#9a1b1b' };
    case 'ticket': return { paper: 'cream', font: 'hand', ink: '#202a44', size: 1.1 };
    case 'notebook': return { paper: 'white', font: 'hand', ink: '#1b2f7a', size: 1 };
    default: return { paper: 'cream', font: 'serif', ink: '#2a1d12', size: 1, coverColor: '#6b1d24' };
  }
}

/** Normaliza um livro/nota vindo da interface (o servidor chama antes de gravar). */
export function normBook(raw, prev = null) {
  const r = raw || {};
  const style = styleOf(r.style ?? prev?.style).id;
  const def = styleDefaults(style);
  const kind = style === 'book' ? 'book' : 'note';
  const pick = (k, d) => (k in r ? r[k] : prev && k in prev ? prev[k] : d);
  let pages = Array.isArray(r.pages) ? r.pages : (prev?.pages || []);
  const maxPages = kind === 'book' ? MAX_PAGES : 2; // nota: frente e verso
  let total = 0;
  pages = pages.slice(0, maxPages).map(p => {
    const text = str(typeof p === 'string' ? p : p?.text, Math.max(0, Math.min(MAX_TEXT, MAX_TOTAL - total)));
    total += text.length;
    const img = assetUrl(p?.img);
    return img ? { text, img } : { text };
  });
  if (!pages.length) pages = [{ text: '' }];
  const out = {
    kind, style,
    title: str(pick('title', ''), 120).trim() || (kind === 'book' ? 'Livro sem título' : styleOf(style).label),
    author: str(pick('author', ''), 80).trim(),
    label: str(pick('label', ''), 80).trim(),
    pages,
    cover: assetUrl(pick('cover', null)),
    back: assetUrl(pick('back', null)),
    coverColor: hex(pick('coverColor', def.coverColor), def.coverColor || '#6b1d24'),
    paper: PAPERS.some(p => p[0] === pick('paper', def.paper)) ? pick('paper', def.paper) : def.paper,
    font: FONTS.includes(pick('font', def.font)) ? pick('font', def.font) : def.font,
    ink: hex(pick('ink', def.ink), def.ink),
    size: num(pick('size', def.size), 0.6, 2, 1),
    seal: style === 'letter-medieval' ? hex(pick('seal', def.seal), def.seal || '#9a1b1b') : null,
    catalog: !!pick('catalog', false),
    public: !!pick('public', false),
    weight: num(pick('weight', kind === 'book' ? 1 : 0.01), 0, 50, kind === 'book' ? 1 : 0.01),
  };
  if (!out.seal) delete out.seal;
  return out;
}

/** Nome mostrado (o mestre controla: rótulo ou título). */
export const bookName = b => (b?.label || b?.title || 'Livro');
export const bookIcon = b => (b?.kind === 'book' ? '📕' : styleOf(b?.style).icon);

/** Item de inventário que aponta para o livro. */
export function bookItem(b) {
  return { kind: b.kind === 'book' ? 'book' : 'note', name: bookName(b), icon: bookIcon(b), weight: b.weight, data: { bookId: b.id, style: b.style, ...(b.kind === 'book' && b.coverColor ? { color: b.coverColor } : {}) } };
}
export const isBookItem = it => !!it && (it.kind === 'book' || it.kind === 'note') && typeof it.data?.bookId === 'string';
/** Item "genérico" de livro/papel (biblioteca de itens, achados): dá para ler (vazio) e o mestre transforma em livro. */
export const looksLikeBook = it => !!it && !isBookItem(it) && /livro|grim[oó]rio|di[aá]rio|caderno|pergaminho|carta|bilhete|jornal|relat[oó]rio|documento/i.test(it.name || '');

/** Estantes reconhecidas pelo tipo do objeto (geradores/pacotes) ou marcadas pelo mestre. */
export const SHELF_PRIMS = new Set(['pack:bookshelf-old', 'pack:bookshelf-modern', 'pack:library-shelf']);
export const isShelf = e => !!e && e.kind === 'prop' && (SHELF_PRIMS.has(e.primitive) || e.bookshelf === true || e.inventory?.shelf === true);
