// Painel "Arsenal": armas da mesa (modelos prontos + criadas pelo mestre), editor com prévia 3D
// (forma, cores, brilho lendário, imagem 2D ou modelo 3D importado, dano, munição, efeitos e mira)
// e equipar / sacar / recarregar nos tokens.
import { weaponIconEl, weaponGlyph } from '../weaponIcons.js';
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, confirm, buildForm } from '../dom.js';
import { setPath, deepClone } from '../../core/util.js';
import { TEMPLATES, KIND_LABELS, CALIBERS, normalizeWeapon, weaponList, resolveWeapon, equipState, buildWeaponObject, damageTypes, getDamageType, playWeaponSound, reserveCount } from '../../engine/weapons.js';
import { ORDNANCE } from '../../destruction/rules.js';
import { VFX_TYPES } from '../../engine/vfx.js';
import { toggleDrawn } from '../../engine/actionMode.js';

const ICON = { melee: '⚔️', firearm: '🔫', bow: '🏹', magic: '🪄', throwable: '💣', launcher: '🚀' };
const MOUNTS = [['hip', 'Cintura / quadril'], ['back', 'Costas'], ['holster', 'Coldre (perna)']];
const SOUNDS = [['sword', 'Lâmina'], ['heavy', 'Pesada'], ['whoosh', 'Sopro'], ['pistol', 'Pistola (9mm)'], ['revolver', 'Revólver'], ['rifle', 'Fuzil de assalto'], ['smg', 'Submetralhadora'], ['shotgun', 'Escopeta (bomba)'], ['sniper', 'Rifle de precisão (ferrolho)'], ['bow', 'Arco'], ['crossbow', 'Besta'], ['launcher', 'Lança-foguetes'], ['throw', 'Arremesso'], ['magic', 'Magia'], ['clang', 'Metal']];
const CROSSHAIRS = [['dot', 'Ponto'], ['cross', 'Cruz'], ['circle', 'Círculo'], ['shotgun', 'Escopeta (aberta)'], ['bow', 'Arco'], ['throw', 'Arremesso (arco da trajetória)']];
const GRENADES = [['frag', 'Fragmentação'], ['fire', 'Incendiária (molotov)'], ['smoke', 'Fumaça'], ['dynamite', 'Dinamite'], ['c4', 'C4']];
/** Itens de munição que o mestre pode dar (inventário do pacote I). */
const AMMO_KITS = [
  ['9mm', 'Caixa 9mm (50)', { kind: 'ammo', name: 'Caixa de munição 9mm', icon: '🧷', weight: 0.6, data: { caliber: '9mm', rounds: 50 } }],
  ['mag-9mm', 'Pente 9mm (15)', { kind: 'magazine', name: 'Pente 9mm (15)', icon: '🗃️', weight: 0.25, data: { caliber: '9mm', rounds: 15, capacity: 15 } }],
  ['mag-9mm-30', 'Pente 9mm de SMG (30)', { kind: 'magazine', name: 'Pente 9mm (30)', icon: '🗃️', weight: 0.35, data: { caliber: '9mm', rounds: 30, capacity: 30 } }],
  ['.38', 'Caixa .38 (50)', { kind: 'ammo', name: 'Caixa de munição .38', icon: '🧷', weight: 0.6, data: { caliber: '.38', rounds: 50 } }],
  ['.45', 'Caixa .45 (50)', { kind: 'ammo', name: 'Caixa de munição .45', icon: '🧷', weight: 0.8, data: { caliber: '.45', rounds: 50 } }],
  ['5.56', 'Caixa 5.56 (30)', { kind: 'ammo', name: 'Caixa de munição 5.56', icon: '🧷', weight: 0.5, data: { caliber: '5.56', rounds: 30 } }],
  ['mag-5.56', 'Pente 5.56 (30)', { kind: 'magazine', name: 'Pente 5.56 (30)', icon: '🗃️', weight: 0.25, data: { caliber: '5.56', rounds: 30, capacity: 30 } }],
  ['7.62', 'Caixa 7.62 (20)', { kind: 'ammo', name: 'Caixa de munição 7.62', icon: '🧷', weight: 0.6, data: { caliber: '7.62', rounds: 20 } }],
  ['mag-7.62', 'Pente 7.62 de precisão (5)', { kind: 'magazine', name: 'Pente 7.62 (5)', icon: '🗃️', weight: 0.2, data: { caliber: '7.62', rounds: 5, capacity: 5 } }],
  ['12ga', 'Cartuchos 12ga (25)', { kind: 'ammo', name: 'Caixa de cartuchos 12ga', icon: '🧷', weight: 1.1, data: { caliber: '12ga', rounds: 25 } }],
  ['flecha', 'Aljava de flechas (20)', { kind: 'ammo', name: 'Aljava de flechas', icon: '🏹', weight: 1, data: { caliber: 'flecha', rounds: 20 } }],
  ['virote', 'Virotes (20)', { kind: 'ammo', name: 'Virotes de besta', icon: '🎯', weight: 1, data: { caliber: 'virote', rounds: 20 } }],
  ['foguete', 'Foguete (1)', { kind: 'ammo', name: 'Foguete', icon: '🚀', weight: 2.5, data: { caliber: 'foguete', rounds: 1 } }],
  ['g-frag', 'Granada', { kind: 'grenade', name: 'Granada', icon: '💣', weight: 0.4, data: { type: 'frag' } }],
  ['g-fire', 'Coquetel molotov', { kind: 'grenade', name: 'Coquetel molotov', icon: '🍾', weight: 0.7, data: { type: 'fire' } }],
  ['g-smoke', 'Granada de fumaça', { kind: 'grenade', name: 'Granada de fumaça', icon: '🌫️', weight: 0.4, data: { type: 'smoke' } }],
  ['g-dyn', 'Dinamite', { kind: 'grenade', name: 'Dinamite', icon: '🧨', weight: 0.3, data: { type: 'dynamite' } }],
  ['g-c4', 'Carga de C4', { kind: 'grenade', name: 'Carga de C4', icon: '🧱', weight: 0.6, data: { type: 'c4' } }],
];
/** Kit sugerido para a arma: o que dar quando o mestre clica em "munição desta arma". */
function kitFor(def) {
  const m = def?.magazine;
  if (!m) return null;
  if (m.grenade) return AMMO_KITS.find(k => k[2].kind === 'grenade' && k[2].data.type === m.grenade) || AMMO_KITS.find(k => k[0] === 'g-frag');
  const cal = m.caliber;
  if (m.mag) return AMMO_KITS.find(k => k[2].kind === 'magazine' && k[2].data.caliber === cal && k[2].data.capacity === m.size) || AMMO_KITS.find(k => k[2].kind === 'magazine' && k[2].data.caliber === cal) || AMMO_KITS.find(k => k[0] === cal);
  return AMMO_KITS.find(k => k[0] === cal) || null;
}
const ATTACKS = ['slash', 'thrust', 'overhead'];
const TPL = 'tpl:';

const CSS = `
.arsenal { display: flex; flex-direction: column; gap: 10px; }
.arsenal .ars-head { display: flex; gap: 6px; align-items: center; }
.arsenal .ars-head input { flex: 1; min-width: 0; }
.arsenal .ars-cur { padding: 8px; border: 1px solid var(--border, #2d3240); border-radius: 10px; background: var(--panel-2, #1d2029); display: flex; flex-direction: column; gap: 6px; }
.arsenal .ars-cur .row { display: flex; flex-wrap: wrap; gap: 5px; }
.arsenal .ars-cur .row button { font-size: 12px; padding: 3px 8px; }
.arsenal .ars-sec { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--text-dim, #9aa0ad); margin-top: 4px; }
.arsenal .ars-item { display: grid; grid-template-columns: 32px 1fr; gap: 2px 8px; padding: 7px 8px; border-radius: 10px; background: var(--panel-2, #1d2029); border: 1px solid transparent; }
.arsenal .ars-item:hover { border-color: var(--border, #2d3240); }
.arsenal .ars-item .ic { grid-row: span 3; font-size: 22px; display: grid; place-items: center; border-radius: 8px; background: var(--panel-3, #262a35); }
.arsenal .ars-item .nm { font-weight: 600; display: flex; gap: 6px; align-items: center; }
.arsenal .ars-item .nm .leg { font-size: 10px; padding: 1px 6px; border-radius: 99px; background: linear-gradient(90deg,#ffb84d,#ff5ce0); color: #111; font-weight: 700; }
.arsenal .ars-item .nm .pl { font-size: 10px; padding: 1px 6px; border-radius: 99px; background: #2b4d3a; color: #bff5d2; }
.arsenal .ars-item .st { font-size: 11.5px; color: var(--text-dim, #9aa0ad); }
.arsenal .ars-item .bt { display: flex; gap: 4px; flex-wrap: wrap; }
.arsenal .ars-item .bt button { font-size: 11.5px; padding: 2px 7px; }
.arsenal .dur { height: 5px; border-radius: 3px; background: #2d3240; overflow: hidden; }
.arsenal .dur > i { display: block; height: 100%; background: linear-gradient(90deg,#3ddc84,#f5a524); }
.ars-editor { display: grid; grid-template-columns: 270px 1fr; gap: 12px; min-height: 0; }
.ars-editor .ars-left { display: flex; flex-direction: column; gap: 8px; }
.ars-editor .ars-prev { width: 270px; height: 200px; border-radius: 12px; background: radial-gradient(circle at 50% 40%, #2b3040, #101218); cursor: grab; display: block; }
.ars-editor .ars-actions { display: flex; flex-direction: column; gap: 5px; }
.ars-editor .ars-actions button { text-align: left; }
.ars-editor .ars-form { max-height: 62vh; overflow: auto; padding-right: 4px; }
.ars-editor .ars-tip { font-size: 11px; color: var(--text-dim, #9aa0ad); line-height: 1.35; }
.ars-equip-list { display: flex; flex-direction: column; gap: 4px; max-height: 60vh; overflow: auto; }
.ars-equip-list button { display: flex; gap: 8px; align-items: center; text-align: left; }
@media (max-width: 640px) { .ars-editor { grid-template-columns: 1fr; } .ars-editor .ars-prev { width: 100%; } }
`;
function injectCss() { if (!document.getElementById('vtt-arsenal-css')) document.head.append(h('style#vtt-arsenal-css', CSS)); }

// ---------------------------------------------------------------- utilidades
/** Texto curto (para <select>/toasts). Em HTML use weaponIconEl (SVG). */
export function weaponIcon(def) { return weaponGlyph(def); }

/** Token em que as ações do painel se aplicam: selecionado (que eu controlo) ou o meu primeiro token. */
export function activeToken(app) {
  const st = app.store;
  const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && (st.isGM || st.ownsEntity(e)));
  if (sel) return sel;
  return st.isGM ? null : (st.myTokens?.() || [])[0] || null;
}

export function canEquip(app, token, def) {
  const st = app.store;
  if (!token || !def) return false;
  return st.isGM || (st.ownsEntity(token) && !!def.allowPlayers);
}

export async function equipWeapon(app, tokenId, def) {
  const t = app.store.entity(tokenId);
  if (!t || !def) return;
  try { await app.store.updateEntity(tokenId, { equipped: equipState(def) }); }
  catch (err) { app.toast(err.message, 'error'); return; }
  app.playFx({ type: 'weapon', act: 'draw', tokenId, sound: def.kind === 'melee' ? 'sword' : 'reload' });
  app.toast(`${weaponIcon(def)} ${t.name} equipou ${def.name}.`, 'ok');
  // arremessável: pega o primeiro do inventário
  if (def.kind === 'throwable' && app.inventory) setTimeout(() => {
    const e = app.store.entity(tokenId);
    if ((e?.equipped?.ammo ?? 0) > 0) return;
    if ((reserveCount(app, e, def) ?? 0) > 0) app.arms?.action?.reload(tokenId);
    else if (app.store.isGM) app.toast(`Sem "${def.magazine?.ammoItem || def.name}" no inventário de ${t.name} — use 📦 Dar munição / explosivos.`, 'info');
  }, 250);
}

export async function unequipWeapon(app, tokenId) {
  await app.store.updateEntity(tokenId, { equipped: null }).catch(err => app.toast(err.message, 'error'));
}

function statsLine(def) {
  const dt = getDamageType(def.damageType);
  const parts = [KIND_LABELS[def.kind] || def.kind, `${def.damage || '—'} ${dt?.label?.split(' ')[0] || ''}`.trim()];
  if (def.kind === 'melee') parts.push(`alcance ${def.range ?? '?'} m`);
  else parts.push(`${def.range ?? '?'} m`);
  if (def.magazine) parts.push(def.magazine.caliber ? `${def.magazine.size} × ${def.magazine.caliber}` : `pente ${def.magazine.size} (${def.magazine.ammoItem || 'munição'})`);
  if (def.blast) parts.push(def.blast.fire ? `fogo ${def.blast.fire} m` : def.blast.smoke ? 'fumaça' : `explosão ${def.blast.radius} m · ${def.blast.power} dano`);
  if (def.blast?.fuse) parts.push(`pavio ${def.blast.fuse}s`);
  if (def.automatic) parts.push('automática');
  if (def.pellets > 1) parts.push(`${def.pellets} projéteis`);
  if (def.durability) parts.push(`durab. ${def.durability.max}`);
  return parts.join(' · ');
}

/** Cópia editável a partir de um modelo pronto ou de uma arma da biblioteca. */
function editableCopy(def, { asNew = false } = {}) {
  const w = deepClone(def);
  delete w.builtin;
  delete w.ownerId;
  delete w.updatedAt;
  if (asNew || String(w.id || '').startsWith(TPL)) delete w.id;
  w.model ||= {};
  w.model.colors ||= {};
  w.model.source ||= 'procedural';
  w.fx ||= {};
  return w;
}

// ---------------------------------------------------------------- painel
export function renderArsenalPanel(app, el) {
  injectCss();
  const st = app.store;
  let filter = '';
  const root = h('div.arsenal');
  const cur = h('div.ars-cur');
  const list = h('div');
  const search = h('input', { type: 'search', placeholder: 'Buscar arma…', oninput: e => { filter = e.target.value.toLowerCase(); drawList(); } });
  const head = h('div.ars-head', search);
  root.append(head, cur, list);
  el.append(root);

  const drawHead = () => {
    clear(head);
    head.append(search);
    if (st.isGM) head.append(h('button.primary', { title: 'Criar arma a partir de um modelo', onclick: () => newWeaponDialog(app) }, '＋ Nova arma'));
  };

  const drawCur = () => {
    clear(cur);
    const t = activeToken(app);
    if (!t) { cur.append(h('div.ars-tip', st.isGM ? 'Selecione um token para equipar armas nele.' : 'Selecione o seu token para equipar uma arma.')); return; }
    const def = t.equipped?.weaponId ? resolveWeapon(app, t.equipped.weaponId) : null;
    const eq = t.equipped || {};
    cur.append(h('div.ars-curline', h('b', `♟️ ${t.name}`), ' — ', def ? h('span.ars-wpn', weaponIconEl(def, 22), ' ' + def.name) : h('i', 'desarmado')));
    if (def) {
      const info = [];
      if (def.magazine) info.push(`🔸 ${eq.ammo ?? 0}/${def.magazine.size} · reserva ${reserveCount(app, t, def) ?? 0}`);
      if (eq.drawn === false) info.push('guardada');
      if (info.length) cur.append(h('div.ars-tip', info.join(' · ')));
      if (def.durability) {
        const max = def.durability.max || 1, now = eq.durability ?? max;
        cur.append(h('div.dur', { title: `Durabilidade ${now}/${max}` }, h('i', { style: { width: Math.max(0, Math.min(100, now / max * 100)) + '%' } })));
      }
      const row = h('div.row',
        h('button', { onclick: () => toggleDrawn(app, t.id) }, eq.drawn === false ? '✋ Sacar' : '🫳 Guardar'),
        def.magazine ? h('button', { onclick: () => app.arms?.action?.reload(t.id) }, '🔄 Recarregar') : null,
        h('button', { onclick: () => app.arms?.action?.toggle(t.id) }, `⚔️ Modo ação (${app.keys?.label('act.mode') || '—'})`),
        h('button', { onclick: () => app.arms?.attackDialog?.(t.id) }, '🎯 Atacar…'),
        h('button', { onclick: () => unequipWeapon(app, t.id) }, '✖ Desequipar'),
      );
      if (st.isGM) {
        if (def.durability) row.append(h('button', { title: 'Restaura a durabilidade', onclick: () => st.updateEntity(t.id, { 'equipped.durability': def.durability.max }) }, '🔧 Reparar'));
        if (def.magazine) row.append(h('button', { title: 'Enche a arma agora', onclick: () => st.updateEntity(t.id, { 'equipped.ammo': def.magazine.size }) }, '🔸 Encher'));
        if (def.magazine) row.append(h('button', { title: 'Dar munição desta arma (itens no inventário do token)', onclick: () => giveKit(app, t.id, kitFor(def), def) }, '📦 Munição desta arma'));
      }
      cur.append(row);
    }
    if (st.isGM) gmTokenRow(app, cur, t);
  };

  const drawList = () => {
    clear(list);
    const all = weaponList(app).filter(w => !filter || (w.name || '').toLowerCase().includes(filter) || (KIND_LABELS[w.kind] || '').toLowerCase().includes(filter));
    const lib = all.filter(w => !w.builtin);
    const tpl = all.filter(w => w.builtin);
    const t = activeToken(app);
    const card = def => {
      const legendary = (def.model?.glow || 0) > 0.5;
      const bt = h('div.bt');
      if (canEquip(app, t, def)) {
        const on = t.equipped?.weaponId === def.id;
        bt.append(h('button' + (on ? '.primary' : ''), { title: `Equipar em ${t.name}`, onclick: () => on ? unequipWeapon(app, t.id) : equipWeapon(app, t.id, def) }, on ? '✔ Equipada' : '🗡️ Equipar'));
      }
      if (st.isGM) {
        if (def.builtin) bt.append(h('button', { title: 'Criar uma versão personalizada', onclick: () => openWeaponEditor(app, editableCopy(def, { asNew: true })) }, '🎨 Personalizar'));
        else {
          bt.append(h('button', { onclick: () => openWeaponEditor(app, editableCopy(app.store.library('weapons')[def.id] || def)) }, '✏️ Editar'));
          bt.append(h('button', { onclick: () => duplicateWeapon(app, def) }, '📑'));
          bt.append(h('button.danger', { title: 'Excluir', onclick: () => deleteWeapon(app, def) }, '🗑'));
        }
      }
      const el = h('div.ars-item',
        h('div.ic', { style: legendary ? { boxShadow: `0 0 12px ${def.model.colors.glow}` } : {} }, weaponIconEl(def, 30)),
        h('div.nm', def.name, legendary ? h('span.leg', 'LENDÁRIA') : null, !def.builtin && def.allowPlayers && st.isGM ? h('span.pl', 'jogadores') : null),
        h('div.st', statsLine(def)),
        bt);
      // V5 (39): o mestre arrasta a arma para o chão (saquinho) ou para um token (inventário) — app.itemLib
      if (st.isGM && app.itemLib?.dragStart) { el.draggable = true; el.title = 'Arraste para o mapa (chão ou token)'; el.addEventListener('dragstart', ev => app.itemLib.dragStart(ev, app.itemLib.weaponItem(def), 1)); }
      return el;
    };
    if (lib.length) { list.append(h('div.ars-sec', st.isGM ? 'Armas da mesa' : 'Armas disponíveis')); lib.forEach(d => list.append(card(d))); }
    else if (!st.isGM) list.append(h('div.ars-tip', 'O mestre ainda não liberou armas para os jogadores.'));
    if (tpl.length) { list.append(h('div.ars-sec', 'Modelos prontos')); tpl.forEach(d => list.append(card(d))); }
    if (st.isGM) list.append(h('div.ars-tip', { style: { marginTop: '8px' } }, `Dica: botão direito em um token → ⚔️ Atacar / 🎬 Animação. Com uma arma equipada, ${app.keys?.label('act.mode') || '—'} entra no modo ação (3ª pessoa); ${app.keys?.label('act.style') || '—'} alterna para mira livre.`));
  };

  const drawAll = () => { if (!st.state) return; drawHead(); drawCur(); drawList(); };
  drawAll();
  let seen = false;
  const alive = () => { if (root.isConnected) seen = true; return !seen || root.isConnected; };
  const offs = [];
  const on = (src, evt, fn) => offs.push(src.on(evt, (...a) => { if (!alive()) { offs.forEach(o => o()); return; } fn(...a); }));
  on(st, 'library', c => { if (c === 'weapons') drawAll(); });
  on(st, 'load', drawAll);
  on(st, 'user.updated', drawAll);
  on(app.interaction, 'selection', () => { drawCur(); drawList(); });
  let tmr = null;
  on(st, 'entity.updated', e => {
    if (e && e.kind && e.kind !== 'token') return;
    clearTimeout(tmr);
    tmr = setTimeout(() => { drawCur(); }, 120);
  });
  return root;
}

// ---------------------------------------------------------------- mestre: precisão, desmembramento, munição
function gmTokenRow(app, cur, t) {
  const st = app.store;
  const acc = Number.isFinite(+t.accuracy) ? +t.accuracy : 5;
  const out = h('span.range-val', String(acc));
  let tmr = null;
  const slider = h('input', { type: 'range', min: 0, max: 10, step: 0.5, value: acc, title: 'Precisão com armas de fogo (0 péssima · 5 normal · 10 atirador de elite)', oninput: ev => { out.textContent = ev.target.value; clearTimeout(tmr); tmr = setTimeout(() => st.updateEntity(t.id, { accuracy: +ev.target.value }).catch(err => app.toast(err.message, 'error')), 250); } });
  cur.append(
    h('div.ars-sec', '🎯 Mestre'),
    h('label.form-row', h('span.form-label', '🎯 Precisão'), h('div.range-wrap', slider, out)),
    h('label.check-row', h('input', { type: 'checkbox', checked: !!t.gore?.dismember, onchange: ev => st.updateEntity(t.id, { 'gore.dismember': ev.target.checked }) }), ' 🦴 Permitir desmembramento neste token'),
    h('div.row', h('button', { onclick: () => ammoDialog(app, t.id) }, '📦 Dar munição / explosivos…')),
  );
}

async function giveKit(app, tokenId, kit, def, qty = 2) {
  const st = app.store;
  if (!kit) return app.toast('Esta arma não usa munição de inventário.', 'info');
  if (!app.inventory?.add) {
    // sem o inventário do pacote I: pentes de reserva no próprio token
    const e = st.entity(tokenId);
    await st.updateEntity(tokenId, { 'equipped.reserve': (e?.equipped?.reserve ?? 0) + qty }).catch(err => app.toast(err.message, 'error'));
    return app.toast(`📦 +${qty} carga(s) de reserva para ${def?.name || 'a arma'}.`, 'ok');
  }
  try {
    await app.inventory.add(tokenId, { ...structuredClone(kit[2]), qty });
    app.toast(`📦 ${qty}× ${kit[1]} → ${st.entity(tokenId)?.name || 'token'}.`, 'ok');
  } catch (err) { app.toast(err.message, 'error'); }
}

/** Mestre: escolhe itens de munição/explosivos e quantidades para dar ao token. */
export function ammoDialog(app, tokenId) {
  injectCss();
  const t = app.store.entity(tokenId);
  if (!t) return;
  const qty = {};
  const list = h('div.ars-equip-list');
  for (const k of AMMO_KITS) {
    const n = h('input', { type: 'number', min: 0, max: 99, value: 0, style: { width: '56px' }, oninput: ev => { qty[k[0]] = Math.max(0, Math.min(99, ev.target.value | 0)); } });
    list.append(h('label.form-row', h('span.form-label', `${k[2].icon} ${k[1]}`), n));
  }
  const wid = 'ammo-' + tokenId;
  const give = async () => {
    let n = 0;
    for (const k of AMMO_KITS) if (qty[k[0]] > 0) { await giveKit(app, tokenId, k, null, qty[k[0]]); n++; }
    if (!n) return app.toast('Escolha as quantidades.', 'info');
    closeWindow(wid);
  };
  openWindow(wid, {
    title: `📦 Munição e explosivos — ${t.name}`, width: 360,
    content: h('div', h('div.ars-tip', app.inventory ? 'Os itens vão para o inventário do token (pacote de inventário). A arma recarrega usando o calibre certo: pentes trocam inteiros, caixas completam o que falta.' : 'Sem o inventário: vira carga de reserva da arma equipada.'), list,
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } }, h('button', { onclick: () => closeWindow(wid) }, 'Cancelar'), h('button.primary', { onclick: give }, '📦 Dar'))),
  });
}

// ---------------------------------------------------------------- equipar (janela rápida)
export function openEquipDialog(app, tokenId) {
  injectCss();
  const t = app.store.entity(tokenId);
  if (!t) return;
  const listEl = h('div.ars-equip-list');
  const all = weaponList(app).filter(d => canEquip(app, t, d));
  const wid = 'equip-' + tokenId;
  for (const d of all) {
    const on = t.equipped?.weaponId === d.id;
    listEl.append(h('button' + (on ? '.primary' : ''), { onclick: async () => { closeWindow(wid); await equipWeapon(app, tokenId, d); } },
      weaponIconEl(d, 30), h('span', h('b', d.name), h('div.ars-tip', statsLine(d)))));
  }
  if (!all.length) listEl.append(h('div.ars-tip', 'Nenhuma arma disponível. O mestre pode liberar armas no painel 🗡️ Arsenal.'));
  if (t.equipped?.weaponId) listEl.prepend(h('button.danger', { onclick: async () => { closeWindow(wid); await unequipWeapon(app, tokenId); } }, '✖ Desequipar arma atual'));
  openWindow(wid, { title: `🗡️ Equipar — ${t.name}`, content: listEl, width: 360 });
}

// ---------------------------------------------------------------- ações do mestre
function newWeaponDialog(app) {
  injectCss();
  const listEl = h('div.ars-equip-list');
  for (const [id, t] of Object.entries(TEMPLATES)) {
    listEl.append(h('button', { onclick: () => { closeWindow('ars-new'); openWeaponEditor(app, editableCopy(normalizeWeapon({ ...deepClone(t), base: id }), { asNew: true })); } },
      weaponIconEl({ ...t, base: id }, 30), h('span', h('b', t.name), h('div.ars-tip', KIND_LABELS[t.kind]))));
  }
  openWindow('ars-new', { title: '＋ Nova arma — escolha a base', content: listEl, width: 320 });
}

async function duplicateWeapon(app, def) {
  const src = app.store.library('weapons')[def.id] || def;
  const copy = editableCopy(src, { asNew: true });
  copy.name = `${src.name} (cópia)`;
  try { await app.store.saveLibrary('weapons', copy); app.toast('Arma duplicada.', 'ok'); }
  catch (err) { app.toast(err.message, 'error'); }
}

async function deleteWeapon(app, def) {
  if (!await confirm('Excluir arma', `Excluir "${def.name}" da mesa? Tokens com ela equipada ficarão desarmados.`)) return false;
  try { await app.store.deleteLibrary('weapons', def.id); } catch (err) { app.toast(err.message, 'error'); return false; }
  const ups = app.scenes.tokens().map(v => v.e).filter(e => e.equipped?.weaponId === def.id);
  for (const e of ups) app.store.updateEntity(e.id, { equipped: null }).catch(() => { });
  return true;
}

/** Equipa em todos os tokens de jogadores da cena (e libera a arma para eles). */
async function giveToAllPlayers(app, def) {
  const st = app.store;
  const isPlayerToken = e => (e.ownerIds || []).length || (st.actor(e.actorId)?.ownerIds || []).length;
  const tokens = app.scenes.tokens().map(v => v.e).filter(isPlayerToken);
  if (!tokens.length) return app.toast('Nenhum token de jogador nesta cena.', 'error');
  if (!await confirm('Dar a todos os jogadores', `Equipar "${def.name}" em ${tokens.length} token(s) de jogador?`)) return;
  for (const t of tokens) await app.store.updateEntity(t.id, { equipped: equipState(def) }).catch(() => { });
  app.playFx({ type: 'sound', name: 'magic', volume: 0.5 });
  app.toast(`${def.name} entregue a ${tokens.length} token(s).`, 'ok');
}

// ---------------------------------------------------------------- prévia 3D (turntable)
class WeaponPreview {
  constructor(app, w = 270, hh = 200) {
    this.app = app;
    this.w = w; this.hh = hh;
    this.canvas = h('canvas.ars-prev');
    this.tok = 0;
    this.dist = 1.6;
    this.yaw = 0.6;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      this.renderer.setSize(w, hh, true);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } catch (err) { console.warn('[arsenal] prévia indisponível', err); this.renderer = null; }
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2420, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(2, 3, 2.5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb0ff, 1.4); rim.position.set(-2.5, 1, -2); this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(32, w / hh, 0.01, 60);
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    // arrastar para girar
    this.canvas.addEventListener('pointerdown', ev => {
      this.drag = { x: ev.clientX, yaw: this.yaw };
      this.canvas.setPointerCapture(ev.pointerId);
    });
    this.canvas.addEventListener('pointermove', ev => { if (this.drag) this.yaw = this.drag.yaw + (ev.clientX - this.drag.x) * 0.012; });
    this.canvas.addEventListener('pointerup', () => { this.drag = null; });
    this.canvas.addEventListener('wheel', ev => { ev.preventDefault(); this.dist = Math.max(0.3, Math.min(8, this.dist * (ev.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
    this._started = false;
    this._last = performance.now();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  async set(def) {
    const tok = ++this.tok;
    let built;
    try { built = await buildWeaponObject(def, this.app); }
    catch (err) { console.warn('[arsenal] prévia', err); return; }
    if (tok !== this.tok || !this.renderer) return;
    for (const c of [...this.pivot.children]) c.removeFromParent();
    const obj = built.object;
    // comprimento ao longo de +Z → deitar na horizontal (eixo X da tela)
    const holder = new THREE.Group();
    obj.rotation.y = Math.PI / 2;
    holder.add(obj);
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    if (!box.isEmpty()) {
      const c = box.getCenter(new THREE.Vector3());
      obj.position.sub(c);
      this.dist = Math.max(0.35, box.getSize(new THREE.Vector3()).length() * 1.35);
    }
    this.pivot.add(holder);
    this.mixer = built.mixer;
    if (built.mixer && built.clips?.[0]) built.mixer.clipAction(built.clips[0]).play();
  }

  _loop(now) {
    if (this.canvas.isConnected) this._started = true;
    else if (this._started) return this.dispose();
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;
    if (!this.renderer || !this.canvas.isConnected) return;
    if (!this.drag) this.yaw += dt * 0.6;
    this.pivot.rotation.y = this.yaw;
    this.mixer?.update(dt);
    this.camera.position.set(0, this.dist * 0.28, this.dist);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
    this.renderer = null;
  }
}

// ---------------------------------------------------------------- editor
/** Abre o editor (somente mestre). `w` = definição editável (sem id = nova). */
export function openWeaponEditor(app, w, reuseId = null) {
  injectCss();
  const st = app.store;
  if (!st.isGM) return;
  const winId = reuseId || 'weapon-editor-' + (w.id || 'new-' + Date.now().toString(36));
  const preview = new WeaponPreview(app);
  let dirty = !w.id;
  let tmr = null;
  const refreshPreview = () => { clearTimeout(tmr); tmr = setTimeout(() => preview.set(normalizeWeapon(w)), 120); };
  const isGun = o => o.kind === 'firearm' || o.kind === 'bow' || o.kind === 'magic' || o.kind === 'launcher' || o.kind === 'throwable';
  const usesAmmo = o => o.kind === 'firearm' || o.kind === 'bow' || o.kind === 'launcher' || o.kind === 'throwable';
  const boom = o => o.kind === 'throwable' || o.kind === 'launcher';
  const colorLabel = { blade: 'Lâmina / cano', handle: 'Cabo / coronha', guard: 'Guarda / detalhes', accent: 'Acabamento', glow: 'Cor do brilho / energia' };
  const vfxOpts = [['', '(padrão do tipo de dano)'], ...VFX_TYPES.map(v => [v.id, v.label])];
  const fields = [
    { section: 'Geral' },
    { path: 'name', label: 'Nome' },
    { path: 'base', label: 'Forma base', type: 'select', options: Object.entries(TEMPLATES).map(([id, t]) => [id, `${weaponGlyph({ ...t, base: id })} ${t.name}`]) },
    { path: 'kind', label: 'Tipo', type: 'select', options: Object.entries(KIND_LABELS) },
    { path: 'mount', label: 'Guardada em', type: 'select', options: MOUNTS },
    { path: 'allowPlayers', label: 'Disponível para os jogadores equiparem', type: 'checkbox' },
    { path: 'description', label: 'Descrição', type: 'textarea', rows: 2 },
    { section: 'Aparência' },
    { path: 'model.source', label: 'Origem', type: 'select', options: [['procedural', 'Procedural (forma base)'], ['image', 'Imagem 2D (PNG)'], ['model', 'Modelo 3D (GLB/GLTF/FBX)']] },
    { path: 'model.imageUrl', label: 'Imagem', type: 'asset', assetType: 'image', show: o => o.model?.source === 'image' },
    { path: 'model.modelUrl', label: 'Modelo 3D', type: 'asset', assetType: 'model', show: o => o.model?.source === 'model' },
    ...Object.entries(colorLabel).map(([k, label]) => ({ path: 'model.colors.' + k, label, type: 'color', show: o => o.model?.source !== 'image' && (k !== 'glow' || (o.model?.glow || 0) > 0 || o.kind === 'magic') })),
    { path: 'model.glow', label: 'Brilho lendário', type: 'range', min: 0, max: 3, step: 0.05 },
    { path: 'model.scale', label: 'Escala', type: 'range', min: 0.2, max: 3, step: 0.05 },
    { path: 'model.offset', label: 'Deslocamento (x y z)', type: 'vec3', step: 0.01, show: o => o.model?.source === 'model' },
    { path: 'model.rotation', label: 'Rotação (rad x y z)', type: 'vec3', step: 0.05, show: o => o.model?.source === 'model' },
    { path: 'model.clips.attack', label: 'Clipe: ataque', placeholder: 'nome da animação do modelo', show: o => o.model?.source === 'model' },
    { path: 'model.clips.shoot', label: 'Clipe: disparo', show: o => o.model?.source === 'model' && isGun(o) },
    { path: 'model.clips.reload', label: 'Clipe: recarga', show: o => o.model?.source === 'model' && isGun(o) },
    { section: 'Dano' },
    { path: 'damage', label: 'Fórmula de dano', placeholder: 'ex.: 2d6+2' },
    { path: 'damageType', label: 'Tipo de dano', type: 'select', options: damageTypes().map(d => [d.id, d.label]) },
    { path: 'range', label: 'Alcance (m)', type: 'number', step: 0.1, min: 0.5 },
    { path: 'arc', label: 'Arco do golpe (graus)', type: 'number', min: 10, max: 360, show: o => o.kind === 'melee' },
    { path: 'attacks', label: 'Golpes (slash, thrust, overhead)', show: o => o.kind === 'melee', hint: 'slash = lateral, thrust = estocada, overhead = de cima (pesado)' },
    { path: 'durability.max', label: 'Durabilidade máxima', type: 'number', min: 0, show: o => o.kind === 'melee' },
    { path: 'durability.perHit', label: 'Desgaste por golpe', type: 'number', min: 0, show: o => o.kind === 'melee' },
    { section: 'Disparo / projéteis' },
    { path: 'fireRate', label: 'Cadência (disparos/s)', type: 'number', step: 0.1, min: 0.1, show: isGun },
    { path: 'automatic', label: 'Automática (segurar botão)', type: 'checkbox', show: isGun },
    { path: 'spread', label: 'Dispersão (graus)', type: 'number', step: 0.1, min: 0, show: isGun },
    { path: 'pellets', label: 'Projéteis por disparo', type: 'number', min: 1, max: 20, show: isGun },
    { path: 'magazine.size', label: 'Capacidade do pente', type: 'number', min: 1, show: usesAmmo },
    { path: 'magazine.caliber', label: 'Calibre (itens de munição do inventário)', type: 'select', options: [['', '(pelo nome do item)'], ...CALIBERS.map(c => [c, c])], show: o => usesAmmo(o) && o.kind !== 'throwable' },
    { path: 'magazine.mag', label: 'Usa pentes destacáveis (troca o pente inteiro)', type: 'checkbox', show: o => o.kind === 'firearm' },
    { path: 'magazine.grenade', label: 'Tipo de granada (item do inventário)', type: 'select', options: GRENADES, show: o => o.kind === 'throwable' },
    { path: 'magazine.ammoItem', label: 'Nome do item de munição (ficha)', placeholder: 'ex.: Pente de pistola', show: usesAmmo },
    { path: 'reloadTime', label: 'Tempo de recarga (s)', type: 'number', step: 0.1, min: 0.1, show: usesAmmo },
    { type: 'custom', render: () => h('div.form-section', '💥 Explosão'), show: boom },
    { path: 'blast.radius', label: 'Raio da explosão (m)', type: 'range', min: 0, max: 15, step: 0.5, show: boom },
    { path: 'blast.power', label: 'Potência (dano no centro)', type: 'range', min: 0, max: 150, step: 1, show: boom },
    { path: 'blast.fuse', label: 'Pavio (s) — 0 = explode ao bater', type: 'number', min: 0, max: 30, step: 0.1, show: o => o.kind === 'throwable' },
    { path: 'blast.bounce', label: 'Quique (0 = gruda, 0,9 = bola de borracha)', type: 'range', min: 0, max: 0.9, step: 0.05, show: o => o.kind === 'throwable' },
    { path: 'blast.fire', label: 'Área de fogo (m) — molotov', type: 'range', min: 0, max: 6, step: 0.1, show: o => o.kind === 'throwable' },
    { path: 'blast.smoke', label: 'Nuvem de fumaça (m)', type: 'range', min: 0, max: 12, step: 0.5, show: o => o.kind === 'throwable' },
    { path: 'blast.sticky', label: 'Gruda onde cai (carga)', type: 'checkbox', show: o => o.kind === 'throwable' },
    { path: 'blast.remote', label: `Detonação remota pelo dono (tecla ${app.keys?.label('act.detonate') || '—'})`, type: 'checkbox', show: o => o.kind === 'throwable' },
    { path: 'blast.rocket', label: 'Velocidade do foguete (m/s)', type: 'number', min: 5, max: 200, step: 1, show: o => o.kind === 'launcher' },
    { path: 'zoom', label: 'Luneta (zoom ao mirar)', type: 'checkbox', show: isGun },
    { path: 'crosshair', label: 'Mira', type: 'select', options: CROSSHAIRS, show: isGun },
    { section: 'Efeitos' },
    { path: 'fx.trail', label: 'Rastro do golpe', type: 'color', show: o => o.kind === 'melee' },
    // V5 (41): pincelada de tinta sumi-e seguindo a lâmina (padrão nas armas japonesas)
    { path: 'fx.ink', label: 'Rastro de tinta (sumi-e)', type: 'checkbox', show: o => o.kind === 'melee' },
    { path: 'fx.inkColor', label: 'Cor da tinta', type: 'color', show: o => o.kind === 'melee' && o.fx?.ink },
    { path: 'fx.muzzle', label: 'Clarão do disparo', type: 'color', show: isGun },
    { path: 'fx.tracer', label: 'Rastro do projétil', type: 'color', show: isGun },
    { path: 'fx.impact', label: 'Efeito no impacto', type: 'select', options: vfxOpts, show: o => isGun(o) && !boom(o) },
    { path: 'fx.sound', label: 'Som', type: 'select', options: SOUNDS },
  ];
  // golpes como texto
  const shown = { ...w, attacks: Array.isArray(w.attacks) ? w.attacks.join(', ') : w.attacks };
  const form = buildForm(shown, fields, (path, value) => {
    if (path === 'attacks') {
      const arr = String(value || '').split(/[,\s]+/).map(s => s.trim()).filter(s => ATTACKS.includes(s));
      w.attacks = arr.length ? arr : ['slash'];
      setPath(shown, path, value);
    } else {
      setPath(w, path, value);
      setPath(shown, path, value);
    }
    if (path === 'base') {
      // troca de forma: herda cores/padrões da nova base mantendo o nome
      const t = TEMPLATES[value];
      if (t && (!w.model?.source || w.model.source === 'procedural')) { w.model.colors = { ...t.model.colors }; shown.model = w.model; }
      if (t && w.fx) { if (t.fx?.ink) w.fx.ink = true; else if (w.fx.ink) delete w.fx.ink; shown.fx = w.fx; } // forma japonesa já vem com tinta
    }
    if (path === 'kind' && value !== 'melee' && !w.magazine && value !== 'magic') { w.magazine = { size: 10, ammoItem: 'Munição' }; shown.magazine = w.magazine; }
    if (path === 'kind' && value === 'magic') { w.magazine = null; shown.magazine = null; }
    if (path === 'kind' && value === 'throwable') { w.magazine = { size: 1, ammoItem: 'Granada', grenade: 'frag' }; w.blast = { ...ORDNANCE.granada, ...(w.blast || {}) }; w.crosshair = 'throw'; w.fx.sound = 'throw'; shown.magazine = w.magazine; shown.blast = w.blast; }
    if (path === 'kind' && value === 'launcher') { w.magazine = { size: 1, ammoItem: 'Foguete', caliber: 'foguete' }; w.blast = { ...ORDNANCE.bazuca, ...(w.blast || {}) }; w.fx.sound = 'launcher'; shown.magazine = w.magazine; shown.blast = w.blast; }
    dirty = true;
    form.refresh();
    refreshPreview();
    status.textContent = '● alterações não salvas';
  }, { pickAsset: t => app.pickAsset(t) });

  const status = h('div.ars-tip', dirty ? '● nova arma (ainda não salva)' : 'salva');
  const save = async () => {
    const out = deepClone(w);
    delete out.builtin;
    if (String(out.id || '').startsWith(TPL)) delete out.id;
    if (!out.name?.trim()) out.name = 'Arma';
    try {
      const r = await st.saveLibrary('weapons', out);
      w.id = r?.id || w.id;
      dirty = false;
      status.textContent = '✔ salva';
      app.toast(`Arma "${out.name}" salva.`, 'ok');
      return w.id;
    } catch (err) { app.toast(err.message, 'error'); return null; }
  };
  const ensureSaved = async () => (dirty || !w.id ? await save() : w.id);
  const btn = (label, fn, cls = '') => h('button' + cls, { onclick: fn }, label);
  const actions = h('div.ars-actions',
    btn('💾 Salvar', save, '.primary'),
    btn('🗡️ Equipar no token selecionado', async () => {
      const t = activeToken(app);
      if (!t) return app.toast('Selecione um token.', 'error');
      const id = await ensureSaved();
      const def = id && resolveWeapon(app, id);
      if (def) equipWeapon(app, t.id, def);
    }),
    btn('👥 Dar a todos os jogadores', async () => {
      w.allowPlayers = true;
      const id = await save();
      const def = id && resolveWeapon(app, id);
      if (def) giveToAllPlayers(app, def);
    }),
    btn('✨ Tornar lendária', () => {
      w.model.glow = Math.max(1.4, w.model.glow || 0);
      w.model.colors.glow = w.model.colors.glow && w.model.colors.glow !== '#7c5cff' ? w.model.colors.glow : '#ffb347';
      w.fx.trail = w.model.colors.glow;
      if (!/✦/.test(w.name || '')) w.name = `✦ ${w.name || 'Arma'}`;
      dirty = true;
      openWeaponEditor(app, w, winId); // redesenha o formulário com os novos valores
    }),
    btn('🔊 Testar som', () => playWeaponSound(app, w.fx?.sound || 'sword', null, 0.9)),
    btn('📑 Duplicar', async () => {
      const copy = editableCopy(w, { asNew: true });
      copy.name = `${w.name} (cópia)`;
      try { await st.saveLibrary('weapons', copy); app.toast('Arma duplicada.', 'ok'); } catch (err) { app.toast(err.message, 'error'); }
    }),
    w.id ? btn('🗑 Excluir', async () => { if (await deleteWeapon(app, w)) closeWindow(winId); }, '.danger') : null,
  );
  const content = h('div.ars-editor',
    h('div.ars-left', preview.canvas, h('div.ars-tip', 'Arraste para girar · roda do mouse aproxima.'), actions, status),
    h('div.ars-form', form));
  // reabrir (ex.: "Tornar lendária") substitui o conteúdo da mesma janela
  openWindow(winId, { title: `🗡️ ${w.id ? 'Editar' : 'Nova'} arma — ${w.name || ''}`, content, width: 720 });
  preview.set(normalizeWeapon(w));
  return winId;
}
