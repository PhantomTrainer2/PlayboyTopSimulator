// Limpeza do HTML do Diário (texto rico simples). Função pura: roda no servidor (antes de gravar)
// e no cliente (antes de exibir). Só passam tags/atributos da lista; scripts, estilos e eventos somem.
const ALLOWED = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li',
  'blockquote', 'a', 'img', 'span', 'div', 'hr', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'font', 'sub', 'sup', 'mark']);
const DROP_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'title', 'head', 'textarea', 'select', 'button', 'form']);
const VOID = new Set(['br', 'img', 'hr']);
const ATTRS = {
  a: ['href', 'data-link', 'title', 'target'],
  img: ['src', 'alt', 'width', 'height', 'title'],
  font: ['color'],
  td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'],
};
const STYLE_PROPS = new Set(['color', 'background-color', 'text-align', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'width', 'max-width', 'float', 'margin']);

const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function safeUrl(u, img = false) {
  const v = String(u || '').trim().replace(/[\u0000-\u001f\s]+/g, '');
  if (/^(https?:)?\/\//i.test(v) || /^\/(?!\/)/.test(v) || /^#/.test(v)) return v;
  if (/^mailto:/i.test(v) && !img) return v;
  if (img && /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(v)) return v;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && !v.startsWith('data:')) return v; // relativo
  return null;
}

function cleanStyle(s) {
  const out = [];
  for (const part of String(s || '').split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (!STYLE_PROPS.has(k)) continue;
    if (/url\s*\(|expression|javascript:|[<>"]/i.test(v) || v.length > 60) continue;
    out.push(`${k}: ${v}`);
  }
  return out.join('; ');
}

const LINK_RE = /^(scene|token|entry|actor):[\w-]{1,64}$/;

/** Limpa o HTML. `maxLen` corta textos absurdos (padrão 400 mil caracteres). */
export function sanitizeHtml(html, maxLen = 400000) {
  let src = String(html ?? '');
  if (src.length > maxLen) src = src.slice(0, maxLen);
  src = src.replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<![^>]*>/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  let out = '';
  const stack = [];
  let dropDepth = 0;
  let dropTag = null;
  const re = /<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    const text = src.slice(last, m.index);
    if (!dropDepth) out += text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    last = re.lastIndex;
    const closing = !!m[1];
    const tag = m[2].toLowerCase();
    if (dropDepth) {
      if (tag === dropTag) dropDepth += closing ? -1 : (/\/\s*$/.test(m[3]) ? 0 : 1);
      if (!dropDepth) dropTag = null;
      continue;
    }
    if (DROP_CONTENT.has(tag)) { if (!closing && !/\/\s*$/.test(m[3])) { dropDepth = 1; dropTag = tag; } continue; }
    if (!ALLOWED.has(tag)) continue;
    if (closing) {
      if (VOID.has(tag)) continue;
      const i = stack.lastIndexOf(tag);
      if (i < 0) continue;
      while (stack.length > i) out += `</${stack.pop()}>`;
      continue;
    }
    // atributos
    const attrs = [];
    const allowed = ATTRS[tag] || [];
    const are = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let a;
    while ((a = are.exec(m[3]))) {
      const name = a[1].toLowerCase();
      const val = a[3] ?? a[4] ?? a[5] ?? '';
      if (name.startsWith('on')) continue;
      if (name === 'style') { const st = cleanStyle(val); if (st) attrs.push(`style="${escAttr(st)}"`); continue; }
      if (name === 'class' && /^[\w -]{1,60}$/.test(val) && /^(jr-|align-)/.test(val)) { attrs.push(`class="${escAttr(val)}"`); continue; }
      if (!allowed.includes(name)) continue;
      if (name === 'href') { const u = safeUrl(val); if (u) attrs.push(`href="${escAttr(u)}"`); continue; }
      if (name === 'src') { const u = safeUrl(val, true); if (u) attrs.push(`src="${escAttr(u)}"`); continue; }
      if (name === 'data-link') { if (LINK_RE.test(val)) attrs.push(`data-link="${escAttr(val)}"`); continue; }
      if (name === 'target') { attrs.push('target="_blank" rel="noopener noreferrer"'); continue; }
      if (['width', 'height', 'colspan', 'rowspan'].includes(name)) { if (/^\d{1,4}%?$/.test(val)) attrs.push(`${name}="${val}"`); continue; }
      if (name === 'color') { if (/^#?[\w]{1,20}$/.test(val)) attrs.push(`color="${escAttr(val)}"`); continue; }
      attrs.push(`${name}="${escAttr(val).slice(0, 300)}"`);
    }
    if (tag === 'img' && !attrs.some(x => x.startsWith('src='))) continue;
    out += `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`;
    if (!VOID.has(tag)) { if (stack.length > 60) { out = out.slice(0, out.lastIndexOf('<')); continue; } stack.push(tag); }
  }
  if (!dropDepth) out += src.slice(last).replace(/</g, '&lt;').replace(/>/g, '&gt;');
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** Texto puro (para busca e prévia). */
export function htmlToText(html) {
  return String(html || '').replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}
