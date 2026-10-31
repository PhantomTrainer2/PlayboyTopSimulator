// Leitor de livros e notas no palco 3D (V5, pedido 90). O texto das páginas é desenhado no canvas e, no painel
// "📄 Texto", vai como textContent (nunca HTML).
import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { OpenBook, buildNote } from './book3d.js';
import { styleOf } from './model.js';

const BW = 0.158, BH = 0.232;

/** Abre o livro/nota (dados completos) no palco. */
export function openReader(app, stage, book, { subtitle = null, hint = null, onClose = null } = {}) {
  return book.kind === 'book' ? openBook(app, stage, book, { subtitle, hint, onClose }) : openNote(app, stage, book, { subtitle, hint, onClose });
}

/** Texto da página como elementos (textContent: o texto do mestre nunca vira HTML). "# " título, "## " subtítulo, "---" linha. */
function textBlock(text) {
  const box = h('div');
  if (!String(text || '').trim()) { box.append(h('i', '(em branco)')); return box; }
  for (const line of String(text).split(/\r?\n/)) {
    if (/^#\s/.test(line)) box.append(h('div.st-h1', line.slice(2)));
    else if (/^##\s/.test(line)) box.append(h('div.st-h2', line.slice(3)));
    else if (/^-{3,}\s*$/.test(line)) box.append(h('hr'));
    else box.append(h('div', line || ' '));
  }
  return box;
}
function textPanel(entries) {
  const box = h('div.st-text');
  for (const [label, text] of entries) {
    if (label) box.append(h('h4', label));
    box.append(textBlock(text));
  }
  return box;
}

function openBook(app, stage, book, { subtitle, hint, onClose }) {
  let panel = null;
  const pg = h('span.st-pg');
  const bStart = h('button', { title: 'Fechar o livro (Home)', onclick: () => ob.goto(0) }, '⏮ Capa');
  const bPrev = h('button', { title: 'Página anterior (←)', onclick: () => ob.prev() }, '◀');
  const bNext = h('button', { title: 'Próxima página (→)', onclick: () => ob.next() }, '▶');
  const bEnd = h('button', { title: 'Contracapa (End)', onclick: () => ob.goto(ob.L) }, 'Contracapa ⏭');
  const bText = h('button', { title: 'Mostrar o texto das páginas abertas ao lado (para ler com calma)', onclick: () => togglePanel() }, '📄 Texto');
  const refresh = () => {
    pg.textContent = ob.label();
    bPrev.disabled = ob.atStart; bStart.disabled = ob.t === 0;
    bNext.disabled = ob.atEnd; bEnd.disabled = ob.t === ob.L;
    if (panel) fillPanel();
  };
  const fillPanel = () => {
    const v = ob.visiblePages();
    const n = book.pages.length;
    const list = [v.left, v.right].filter(x => x != null && x >= 0 && x < n);
    const fresh = textPanel(list.length ? list.map(i => [`Página ${i + 1}`, (book.pages[i].text || '') + (book.pages[i].img && !book.pages[i].text ? '(página ilustrada)' : '')]) : [[book.title, book.author ? `por ${book.author}` : '']]);
    panel.replaceWith(fresh);
    panel = fresh;
  };
  const togglePanel = () => {
    if (panel) { panel.remove(); panel = null; bText.classList.remove('on'); stage.setSidePanel(0); return; }
    panel = h('div.st-text');
    stage.active?.layer.append(panel);
    bText.classList.add('on');
    fillPanel();
    stage.setSidePanel(panel.offsetWidth + 14);
  };
  const ob = new OpenBook(book, { app, onTurn: refresh });
  ob.object.userData.fitSize = new THREE.Vector3(BW * 2 + 0.02, BH + 0.01, 0.05);
  refresh();
  return stage.show({
    title: `📖 ${book.title}`, subtitle: subtitle ?? (book.author ? `por ${book.author}` : `${book.pages.length} página(s)`),
    object: ob.object,
    hint: hint || 'Clique na página da direita/esquerda (ou ← →) para folhear · arraste inclina · roda aproxima · Esc fecha',
    onClose,
    controller: {
      rotate: 'limited', autoSpin: false, float: true, minZoom: 0.3, maxZoom: 2.2, book: ob,
      ui: h('span', { style: { display: 'contents' } }, bStart, bPrev, pg, bNext, bEnd, bText),
      update: dt => ob.update(dt),
      onClick: (ev, ndc) => { if (ndc.x >= 0) ob.next(); else ob.prev(); return true; },
      onKey: ev => {
        if (['ArrowRight', 'PageDown', ' '].includes(ev.key)) { ob.next(); return true; }
        if (['ArrowLeft', 'PageUp', 'Backspace'].includes(ev.key)) { ob.prev(); return true; }
        if (ev.key === 'Home') { ob.goto(0); return true; }
        if (ev.key === 'End') { ob.goto(ob.L); return true; }
        return false;
      },
      dispose: () => ob.dispose(),
    },
  }).then(() => ob);
}

function openNote(app, stage, book, { subtitle, hint, onClose }) {
  const nb = buildNote(book, app);
  let panel = null;
  const bText = h('button', { title: 'Mostrar o texto ao lado', onclick: () => {
    if (panel) { panel.remove(); panel = null; stage.setSidePanel(0); return; }
    panel = textPanel([[nb.hasBack ? 'Frente' : '', book.pages[0]?.text || ''], ...(nb.hasBack ? [['Verso', book.pages[1]?.text || '']] : [])]);
    stage.active?.layer.append(panel);
    stage.setSidePanel(panel.offsetWidth + 14);
  } }, '📄 Texto');
  const bFlip = nb.hasBack ? h('button', { title: 'Ver o verso (V)', onclick: () => nb.flip() }, '🔄 Virar') : null;
  return stage.show({
    title: `${styleOf(book.style).icon} ${book.title}`, subtitle: subtitle ?? styleOf(book.style).label,
    object: nb.object, onClose,
    hint: hint || 'Arraste para girar · roda do mouse aproxima · duplo clique centraliza · Esc fecha',
    controller: {
      rotate: 'free', autoSpin: false, float: true, minZoom: 0.25, maxZoom: 2.5,
      ui: h('span', { style: { display: 'contents' } }, bFlip, bText),
      update: dt => nb.update(dt),
      onKey: ev => { if ((ev.key === 'v' || ev.key === 'V') && nb.hasBack) { nb.flip(); return true; } return false; },
      dispose: () => nb.dispose(),
    },
  }).then(() => nb);
}

/** Livro "genérico" (item sem texto, achado num móvel): páginas em branco. */
export function blankBook(item) {
  const n = /pergaminho|carta|bilhete|jornal|relat|documento/i.test(item?.name || '') ? 1 : 6;
  const isNote = n === 1;
  return {
    id: 'tmp:' + (item?.id || 'x'), kind: isNote ? 'note' : 'book', style: isNote ? (/pergaminho/i.test(item.name) ? 'scroll' : /carta/i.test(item.name) ? 'letter-modern' : 'crumpled') : 'book',
    title: item?.name || 'Livro', author: '', pages: Array.from({ length: n }, () => ({ text: '' })),
    coverColor: '#5a3a22', paper: 'aged', font: 'serif', ink: '#2a1d12', size: 1,
  };
}
