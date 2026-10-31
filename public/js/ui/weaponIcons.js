// Ícones de armas em SVG (silhuetas com gradientes de metal/madeira) — no lugar dos emojis
// (🔫 aparece como pistola d'água na maioria dos sistemas).
//   weaponIconEl(def, size) → <img>   ·   weaponIconUrl(def) → data URL   ·   weaponGlyph(def) → texto curto
const DEFS = `
<defs>
  <linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f7fb"/><stop offset=".45" stop-color="#c2c9d3"/><stop offset="1" stop-color="#6f7885"/></linearGradient>
  <linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c636e"/><stop offset=".5" stop-color="#2c3038"/><stop offset="1" stop-color="#15171b"/></linearGradient>
  <linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c58b4e"/><stop offset="1" stop-color="#5b3517"/></linearGradient>
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a3"/><stop offset="1" stop-color="#a87412"/></linearGradient>
  <linearGradient id="r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a2a22"/><stop offset="1" stop-color="#140d0a"/></linearGradient>
  <linearGradient id="v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d8a52"/><stop offset="1" stop-color="#3a4226"/></linearGradient>
  <linearGradient id="gl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f5a24"/><stop offset=".45" stop-color="#7fb36a"/><stop offset="1" stop-color="#25481c"/></linearGradient>
  <linearGradient id="rd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7a120c"/><stop offset=".5" stop-color="#d23a2a"/><stop offset="1" stop-color="#6a0f0a"/></linearGradient>
  <radialGradient id="fl" cx=".5" cy=".8" r=".6"><stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#ffb02e"/><stop offset="1" stop-color="#ff4a10" stop-opacity="0"/></radialGradient>
  <radialGradient id="o" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="var(--c,#8fd0ff)"/><stop offset="1" stop-color="var(--c,#8fd0ff)" stop-opacity="0"/></radialGradient>
</defs>`;

// silhuetas em viewBox 64×64 (lâminas e canos apontando para a direita/cima)
const SHAPES = {
  pistol: `<path d="M8 19h41l3 2v7H8z" fill="url(#d)"/><rect x="8" y="22" width="44" height="2" fill="#fff" opacity=".18"/><path d="M13 28h15l-2 4h-4l-4 17h-9l4-17z" fill="url(#d)"/><path d="M27 32c0 4 5 4 6 0" stroke="#3a3f47" stroke-width="2.4" fill="none"/><rect x="49" y="21" width="5" height="3" fill="#0b0c0e"/>`,
  revolver: `<rect x="26" y="20" width="30" height="5" rx="1.5" fill="url(#m)"/><rect x="18" y="18" width="13" height="11" rx="3" fill="url(#m)"/><path d="M16 21h4v8l-6 18H6l6-18z" fill="url(#w)"/><path d="M27 29c0 4 5 4 6 0" stroke="#59606b" stroke-width="2.4" fill="none"/><circle cx="24" cy="23.5" r="2" fill="#3b414a"/><path d="M15 17l4 1" stroke="#59606b" stroke-width="2"/>`,
  rifle: `<path d="M4 26l12-2h22l4-4h18v6H44l-3 4H16l-12 6z" fill="url(#d)"/><rect x="38" y="26" width="6" height="12" rx="1" fill="url(#d)" transform="rotate(12 41 32)"/><path d="M24 30h6l-1 10h-6z" fill="url(#d)"/><rect x="22" y="16" width="14" height="4" rx="2" fill="#16181c"/><rect x="58" y="21" width="5" height="2" fill="#0b0c0e"/>`,
  shotgun: `<path d="M3 30l14-4h44v6H20l-15 6z" fill="url(#w)"/><rect x="18" y="22" width="44" height="4" rx="1.5" fill="url(#m)"/><rect x="36" y="26" width="16" height="4" rx="1.5" fill="url(#w)"/><path d="M22 32h5l-1 6h-4z" fill="url(#d)"/>`,
  smg: `<path d="M10 20h38l2 2v6H10z" fill="url(#d)"/><rect x="48" y="22" width="12" height="3" fill="url(#d)"/><path d="M18 28h7l-2 16h-6z" fill="url(#d)"/><path d="M30 28h6l-1 8h-6z" fill="url(#d)"/><path d="M10 22l-7 3v4h7" fill="url(#d)"/>`,
  sniper: `<path d="M3 28l12-3h46v4H18l-14 7z" fill="url(#d)"/><rect x="20" y="16" width="20" height="5" rx="2.5" fill="url(#d)"/><circle cx="20" cy="18.5" r="3.4" fill="#14161a" stroke="#6f7885"/><circle cx="40" cy="18.5" r="3" fill="#14161a" stroke="#6f7885"/><path d="M26 29h5l-1 9h-5z" fill="url(#d)"/><path d="M50 29l-3 11M54 29l3 11" stroke="#2c3038" stroke-width="2"/>`,
  sword: `<path d="M32 4l4 6v32h-8V10z" fill="url(#m)"/><path d="M32 6v36" stroke="#fff" stroke-width="1" opacity=".5"/><rect x="20" y="42" width="24" height="4" rx="2" fill="url(#g)"/><rect x="29.5" y="46" width="5" height="11" rx="2" fill="url(#r)"/><circle cx="32" cy="59" r="3.2" fill="url(#g)"/>`,
  katana: `<path d="M44 4c-2 14-7 27-15 38l-3-2c8-11 13-23 15-36z" fill="url(#m)"/><path d="M43 6c-2 13-7 25-14 35" stroke="#fff" stroke-width=".8" opacity=".6" fill="none"/><ellipse cx="27" cy="43" rx="6" ry="2.6" transform="rotate(-35 27 43)" fill="url(#g)"/><path d="M25 45l-8 12 3 2 8-12z" fill="#16131a"/><path d="M23.5 47.5l-5 8" stroke="#c9b27a" stroke-width="1.2" stroke-dasharray="1.5 1.5"/>`,
  axe: `<rect x="29" y="12" width="5" height="48" rx="2" fill="url(#w)"/><path d="M33 10c10-2 20 2 24 10 2 6 1 12-4 16-6-4-13-5-20-4z" fill="url(#m)"/><path d="M55 14c3 6 3 13-2 20" stroke="#fff" stroke-width="1.2" opacity=".6" fill="none"/><path d="M29 14l-6 3 6 4z" fill="url(#m)"/>`,
  hammer: `<rect x="29.5" y="20" width="5" height="40" rx="2" fill="url(#w)"/><rect x="14" y="8" width="36" height="14" rx="3" fill="url(#m)"/><rect x="14" y="8" width="36" height="3" rx="1.5" fill="#fff" opacity=".35"/><rect x="28" y="55" width="8" height="5" rx="1" fill="url(#d)"/>`,
  dagger: `<path d="M32 10l4 8v20h-8V18z" fill="url(#m)"/><path d="M32 12v26" stroke="#fff" stroke-width=".8" opacity=".55"/><path d="M22 38h20l-3 4H25z" fill="url(#g)"/><rect x="29.5" y="42" width="5" height="12" rx="2" fill="url(#r)"/><circle cx="32" cy="56" r="2.6" fill="url(#g)"/>`,
  spear: `<rect x="30" y="18" width="4" height="44" rx="2" fill="url(#w)"/><path d="M32 2l6 12-6 6-6-6z" fill="url(#m)"/><path d="M28 19h8l-1 3h-6z" fill="url(#g)"/><path d="M32 4v14" stroke="#fff" stroke-width=".8" opacity=".6"/>`,
  greatsword: `<path d="M32 2l5 7v35H27V9z" fill="url(#m)"/><path d="M32 4v38" stroke="#fff" stroke-width="1.2" opacity=".55"/><path d="M14 44h36l-4 5H18z" fill="url(#g)"/><rect x="29" y="49" width="6" height="11" rx="2" fill="url(#r)"/><circle cx="32" cy="61" r="2.8" fill="url(#g)"/>`,
  machete: `<path d="M18 40c8-14 22-26 38-30 2 6-4 14-12 20-6 5-14 9-22 13z" fill="url(#m)"/><path d="M22 41c10-8 22-18 32-28" stroke="#fff" stroke-width=".9" opacity=".5" fill="none"/><path d="M19 42l-9 10 4 4 10-10z" fill="url(#r)"/>`,
  bow: `<path d="M18 6c22 6 22 46 0 52" stroke="url(#w)" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M18 6v52" stroke="#e8e2d0" stroke-width="1.2"/><path d="M14 32h40" stroke="#c9a46a" stroke-width="2"/><path d="M54 32l-7-4v8z" fill="url(#m)"/><path d="M15 32l-4-3m4 3l-4 3" stroke="#d24" stroke-width="2"/>`,
  crossbow: `<rect x="14" y="29" width="40" height="6" rx="2" fill="url(#w)"/><path d="M42 12c6 8 6 32 0 40" stroke="url(#d)" stroke-width="4" fill="none"/><path d="M42 12l-16 20 16 20" stroke="#e8e2d0" stroke-width="1.2" fill="none"/><path d="M18 32h40" stroke="#c9a46a" stroke-width="1.6"/><path d="M58 32l-6-3v6z" fill="url(#m)"/><path d="M22 35h6l-2 10h-6z" fill="url(#w)"/>`,
  staff: `<rect x="29.5" y="18" width="5" height="44" rx="2.5" fill="url(#w)"/><path d="M32 18c-8-2-10-10-6-14M32 18c8-2 10-10 6-14" stroke="url(#w)" stroke-width="3" fill="none"/><circle cx="32" cy="10" r="11" fill="url(#o)"/><circle cx="32" cy="10" r="4.5" fill="var(--c,#8fd0ff)"/>`,
  wand: `<rect x="17" y="30" width="34" height="4" rx="2" transform="rotate(-40 34 32)" fill="url(#r)"/><rect x="17" y="30" width="10" height="4" rx="2" transform="rotate(-40 34 32)" fill="url(#g)"/><circle cx="47" cy="16" r="10" fill="url(#o)"/><path d="M47 9v14M40 16h14" stroke="#fff" stroke-width="1.4" opacity=".9"/>`,
  grenade: `<ellipse cx="30" cy="38" rx="15" ry="18" fill="url(#v)"/><path d="M16 32h28M15 40h30M18 48h24" stroke="#2a3020" stroke-width="2" opacity=".7"/><path d="M26 30v-8h9v8z" fill="url(#m)"/><path d="M34 20l14 4-2 4-13-3z" fill="url(#m)"/><circle cx="24" cy="18" r="5" fill="none" stroke="url(#g)" stroke-width="2.4"/><ellipse cx="25" cy="31" rx="5" ry="3" fill="#fff" opacity=".18"/>`,
  molotov: `<path d="M25 24h14v6c6 4 8 9 8 16v10c0 3-2 5-5 5H22c-3 0-5-2-5-5V46c0-7 2-12 8-16z" fill="url(#gl)" opacity=".95"/><path d="M20 44h24v12H20z" fill="#b8892e" opacity=".35"/><rect x="27" y="14" width="10" height="11" rx="2" fill="#2f5a24"/><path d="M29 15c-3-4 0-8 3-10 3 2 6 6 3 10z" fill="#e9dcc0"/><path d="M32 2c4 4 5 8 2 12-3-2-6-5-2-12z" fill="url(#fl)"/><path d="M28 6c-4 3-3 7 0 9-3-2-5-6 0-9z" fill="url(#fl)" opacity=".8"/>`,
  dynamite: `<rect x="12" y="20" width="10" height="34" rx="4" fill="url(#rd)"/><rect x="24" y="18" width="10" height="36" rx="4" fill="url(#rd)"/><rect x="36" y="20" width="10" height="34" rx="4" fill="url(#rd)"/><rect x="10" y="26" width="38" height="5" fill="#e8d9b0"/><rect x="10" y="44" width="38" height="5" fill="#e8d9b0"/><path d="M29 18c0-6 6-8 10-12" stroke="#222" stroke-width="2" fill="none"/><circle cx="40" cy="6" r="4" fill="url(#fl)"/>`,
  c4: `<rect x="8" y="24" width="48" height="24" rx="3" fill="#d8cfae"/><rect x="8" y="24" width="48" height="5" rx="2" fill="#fff" opacity=".3"/><rect x="20" y="16" width="20" height="12" rx="2" fill="url(#d)"/><circle cx="34" cy="21" r="2.2" fill="#ff2a2a"/><path d="M14 34c10 2 8 8 18 8M14 38c10 2 12 6 22 6" stroke="#c22" stroke-width="2" fill="none"/><path d="M14 36c12-2 14 4 26 3" stroke="#2a5bd8" stroke-width="2" fill="none"/>`,
  smoke: `<rect x="20" y="24" width="22" height="32" rx="4" fill="url(#m)"/><rect x="20" y="34" width="22" height="9" fill="#5d6670"/><rect x="26" y="16" width="10" height="9" rx="2" fill="url(#d)"/><circle cx="44" cy="14" r="9" fill="#cfd6dc" opacity=".75"/><circle cx="52" cy="22" r="7" fill="#e6eaee" opacity=".7"/><circle cx="36" cy="8" r="6" fill="#dfe4e8" opacity=".7"/>`,
  bazooka: `<rect x="4" y="22" width="56" height="12" rx="6" fill="url(#v)"/><rect x="4" y="22" width="56" height="3" rx="1.5" fill="#fff" opacity=".25"/><rect x="2" y="20" width="6" height="16" rx="2" fill="url(#d)"/><rect x="56" y="20" width="6" height="16" rx="2" fill="url(#d)"/><path d="M26 34h6l-1 12h-6zM40 34h5l-1 9h-5z" fill="url(#d)"/><rect x="28" y="14" width="12" height="8" rx="2" fill="url(#d)"/><path d="M62 28l-6-5v10z" fill="#5a6340"/>`,
  launcher: `<rect x="10" y="16" width="44" height="26" rx="3" fill="url(#d)"/><circle cx="20" cy="24" r="4" fill="#0d0e10" stroke="#6f7885"/><circle cx="32" cy="24" r="4" fill="#0d0e10" stroke="#6f7885"/><circle cx="20" cy="34" r="4" fill="#0d0e10" stroke="#6f7885"/><circle cx="32" cy="34" r="4" fill="#0d0e10" stroke="#6f7885"/><path d="M38 42h6l-2 12h-6z" fill="url(#d)"/><path d="M46 24h14l-4 5H46z" fill="url(#rd)"/>`,
  fist: `<path d="M18 26c0-5 4-7 8-6 1-4 5-5 8-3 2-3 7-3 9 0 3-1 7 1 7 5v14c0 9-6 16-16 16h-4c-7 0-12-5-12-12z" fill="#e2b48c" stroke="#8a5a3a" stroke-width="1.6"/><path d="M26 20v10M34 18v12M43 18v12" stroke="#8a5a3a" stroke-width="1.4"/><path d="M18 34c4-2 9-1 12 2" stroke="#8a5a3a" stroke-width="1.6" fill="none"/>`,
};

const BASE_TO_SHAPE = {
  espada: 'sword', katana: 'katana', wakizashi: 'katana', ninjato: 'katana', nodachi: 'katana', tanto: 'dagger', naginata: 'spear', kusarigama: 'machete', machado: 'axe', martelo: 'hammer', adaga: 'dagger', lanca: 'spear', montante: 'greatsword', facao: 'machete',
  pistola: 'pistol', revolver: 'revolver', fuzil: 'rifle', escopeta: 'shotgun', submetralhadora: 'smg', sniper: 'sniper',
  arco: 'bow', besta: 'crossbow', cajado: 'staff', varinha: 'wand',
  granada: 'grenade', molotov: 'molotov', dinamite: 'dynamite', c4: 'c4', fumaca: 'smoke', bazuca: 'bazooka', lancafoguetes: 'launcher',
};
const NAME_HINTS = [
  [/molotov|coquetel/i, 'molotov'], [/dinamite|dynamite|tnt/i, 'dynamite'], [/\bc-?4\b|pl[aá]stico|carga/i, 'c4'], [/fuma[cç]a|smoke/i, 'smoke'], [/granada|grenade/i, 'grenade'], [/bazuca|bazooka|rpg/i, 'bazooka'], [/foguete|rocket|m[ií]ssil/i, 'launcher'],
  [/katana|tachi|wakizashi/i, 'katana'], [/machad|axe|machadinha/i, 'axe'], [/martel|maça|maca|clava|hammer|mace/i, 'hammer'],
  [/adaga|faca|punhal|dagger|knife/i, 'dagger'], [/lan[cç]a|spear|tridente|alabarda|pique/i, 'spear'], [/montante|greatsword|claymore/i, 'greatsword'],
  [/fac[aã]o|machete|cutelo/i, 'machete'], [/espada|sabre|sword|cimitarra|rapieira/i, 'sword'], [/rev[oó]lver/i, 'revolver'],
  [/escopeta|shotgun|doze/i, 'shotgun'], [/sub|smg|uzi|mp5/i, 'smg'], [/sniper|precis|ferrolho/i, 'sniper'], [/fuzil|rifle|ak|ar-15|carabina/i, 'rifle'],
  [/pistola|glock|pistol/i, 'pistol'], [/besta|crossbow/i, 'crossbow'], [/arco|bow/i, 'bow'], [/cajado|staff|bast[aã]o/i, 'staff'], [/varinha|wand/i, 'wand'],
];
const KIND_DEFAULT = { melee: 'sword', firearm: 'pistol', bow: 'bow', magic: 'staff', throwable: 'grenade', launcher: 'bazooka' };

export function weaponShape(def) {
  if (!def) return 'fist';
  if (def.icon && SHAPES[def.icon]) return def.icon;
  if (def.base && BASE_TO_SHAPE[def.base]) return BASE_TO_SHAPE[def.base];
  for (const [re, s] of NAME_HINTS) if (re.test(def.name || '')) return s;
  return KIND_DEFAULT[def.kind] || 'sword';
}

const cache = new Map();
/** SVG do ícone (com brilho se a arma for lendária). */
export function weaponIconSvg(def) {
  const shape = weaponShape(def);
  const glow = def?.model?.colors?.glow;
  const legendary = !!(def?.model?.glow > 0.05 || def?.legendary) && glow;
  const color = glow || (def?.kind === 'magic' ? '#8fd0ff' : '#8fd0ff');
  const key = shape + '|' + (legendary ? glow : '') + '|' + color;
  if (cache.has(key)) return cache.get(key);
  const halo = legendary ? `<circle cx="32" cy="32" r="29" fill="none" stroke="${glow}" stroke-width="2.5" opacity=".9"/><circle cx="32" cy="32" r="26" fill="${glow}" opacity=".12"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" style="--c:${color}">${DEFS}${halo}<g filter="none">${SHAPES[shape]}</g></svg>`;
  cache.set(key, svg);
  return svg;
}
export const weaponIconUrl = def => 'data:image/svg+xml;utf8,' + encodeURIComponent(weaponIconSvg(def));

/** Elemento <img> do ícone. */
export function weaponIconEl(def, size = 28) {
  const img = document.createElement('img');
  img.src = weaponIconUrl(def);
  img.width = img.height = size;
  img.alt = def?.name || 'arma';
  img.className = 'weapon-icon';
  img.draggable = false;
  return img;
}

/** Texto curto para lugares que só aceitam texto (listas <select>, toasts). */
export function weaponGlyph(def) {
  const s = weaponShape(def);
  return { grenade: '💣', molotov: '🍾', dynamite: '🧨', c4: '🧱', smoke: '🌫️', bazooka: '🚀', launcher: '🚀', pistol: '⌐', revolver: '⌐', rifle: '╾', shotgun: '╾', smg: '⌐', sniper: '╾', bow: '🏹', crossbow: '🏹', staff: '🔮', wand: '🪄', fist: '👊', axe: '🪓', hammer: '🔨', spear: '🔱', dagger: '🗡️', machete: '🗡️', katana: '⚔️', greatsword: '⚔️', sword: '⚔️' }[s] || '⚔️';
}
