// Aba "🎒 Inventário" do jogador (pacote H, pedido 58). Usa a API do pacote I (app.inventory):
//  - inventário pessoal (o painel do I, com arrastar/usar);
//  - inventários VINCULADOS a mim pelo mestre (veículos, baús…): sempre dá para VER; para USAR/abrir
//    é preciso estar a até 2 m do objeto (ou dentro do veículo) — regra dos 2 m;
//  - mestre: vincular qualquer veículo/contêiner a 1, 2, todos ou quantos jogadores quiser.
import * as THREE from 'three';
import { h, clear } from '../ui/dom.js';

const REACH = 2;
const _box = new THREE.Box3();
const _v = new THREE.Vector3();

const isVehicle = e => e?.kind === 'prop' && (e.interact?.type === 'vehicle' || /^(veh|mount):/.test(e.primitive || ''));
const icon = e => (isVehicle(e) ? (/^mount:/.test(e.primitive || '') ? '🐎' : '🚗') : e.kind === 'token' ? '🧍' : '🧰');

export function renderInventoryTab(app, el) {
  const st = app.store;
  const inv = app.inventory;
  const personal = h('div.pinv-personal');
  const linkedBox = h('div.pinv-linked');
  const gmBox = h('div.pinv-gm');
  const expanded = new Set();
  el.append(personal, h('div.form-section', '🔗 Vinculados a você'), linkedBox);
  if (st.isGM) el.append(h('div.form-section', '🛠️ Vincular inventários (mestre)'), gmBox);

  // ---------------------------------------------------------------- pessoal
  if (inv?.renderPanel) inv.renderPanel(personal);
  else {
    const draw = () => {
      clear(personal);
      const toks = st.myTokens();
      if (!toks.length) { personal.append(h('div.empty', 'Você ainda não tem um personagem nesta cena.')); return; }
      for (const t of toks) {
        personal.append(h('div.form-section', `🎒 ${t.name || 'Personagem'}`));
        const items = t.inventory?.items || [];
        personal.append(items.length ? h('div.pinv-items', items.map(it => h('div.pinv-item', h('span', it.icon || '📦'), h('span.grow', it.name), it.qty > 1 ? h('small', '×' + it.qty) : null))) : h('div.hint', 'Mochila vazia.'));
      }
    };
    draw();
    st.on('entity.updated', (sid, e, ch) => { if (e.kind === 'token' && ch && Object.keys(ch).some(k => k.startsWith('inventory'))) draw(); });
    st.on('view.scene', draw);
  }

  // ---------------------------------------------------------------- distância (caixa do objeto, não o centro)
  const myToken = () => inv?.actingToken?.() || st.myTokens()[0] || null;
  // extensão da caixa relativa à posição do objeto (o modelo de veículo é montado depois, sob demanda)
  const extents = new Map(); // id → { x0, x1, z0, z1, ry }
  function distTo(e, tok) {
    if (!tok) return Infinity;
    if (tok.vehicleId === e.id || tok.mountId === e.id) return 0;
    const v = app.scenes.view(e.id);
    const tv = app.scenes.view(tok.id);
    const p = tv?.displayPos || _v.set(...tok.position);
    const ry = e.rotation?.[1] || 0;
    let ex = extents.get(e.id);
    if (v?.root && (!ex || Math.abs(ex.ry - ry) > 0.01)) {
      _box.setFromObject(v.root);
      if (!_box.isEmpty()) {
        ex = { x0: _box.min.x - e.position[0], x1: _box.max.x - e.position[0], z0: _box.min.z - e.position[2], z1: _box.max.z - e.position[2], ry };
        extents.set(e.id, ex);
      }
    }
    if (ex) {
      const x = p.x - e.position[0], z = p.z - e.position[2];
      return Math.hypot(Math.max(ex.x0 - x, 0, x - ex.x1), Math.max(ex.z0 - z, 0, z - ex.z1));
    }
    // modelo ainda não montado: centro menos a folga de tamanho do inventário (mesma regra do pacote I)
    const reach = e.inventory?.reach ?? (isVehicle(e) ? 1.2 : 0.4);
    return Math.max(0, Math.hypot(e.position[0] - p.x, e.position[2] - p.z) - reach);
  }

  const linkedTo = e => e.inventory?.linkedUsers || [];
  function linkedForMe() {
    const me = st.user.id;
    return Object.values(st.scene?.entities || {}).filter(e => e.inventory && (st.isGM ? linkedTo(e).length : linkedTo(e).includes(me)));
  }

  // ---------------------------------------------------------------- vinculados
  let lastKey = '';
  function drawLinked(force = false) {
    if (!el.isConnected) return;
    const tok = myToken();
    const list = linkedForMe().sort((a, b) => (isVehicle(b) - isVehicle(a)) || String(a.name).localeCompare(String(b.name)));
    const rows = list.map(e => ({ e, d: distTo(e, tok) }));
    // só refaz o DOM quando algo visível mudou (distância arredondada, itens, lista)
    const key = rows.map(r => `${r.e.id}:${Math.round(Math.min(r.d, 999) * 2)}:${r.e.inventory.items?.length || 0}:${expanded.has(r.e.id)}:${linkedTo(r.e).join(',')}`).join('|') + (tok?.id || '');
    if (!force && key === lastKey) return;
    lastKey = key;
    clear(linkedBox);
    if (!rows.length) {
      linkedBox.append(h('div.hint', st.isGM ? 'Nenhum inventário vinculado a jogadores nesta cena.' : 'Nenhum veículo ou baú vinculado a você nesta cena.'));
      return;
    }
    for (const { e, d } of rows) {
      const near = st.isGM || d <= REACH;
      const items = e.inventory.items || [];
      const users = linkedTo(e).map(id => st.userName(id)).join(', ');
      const card = h('div.pinv-card' + (near ? '.near' : ''),
        h('div.pinv-head',
          h('span.pinv-icon', icon(e)),
          h('span.grow', h('b', e.inventory.name || e.name || 'Inventário'), h('small', st.isGM ? ` · ${users}` : ''),
            h('div.pinv-dist', !tok && !st.isGM ? 'Sem personagem na cena' : d === 0 ? '✅ Você está dentro' : near ? `✅ Ao alcance${Number.isFinite(d) && !st.isGM ? ` (${d.toFixed(1)} m)` : ''}` : `📍 A ${d.toFixed(1)} m — chegue a até ${REACH} m para usar`)),
          h('span.pinv-count', `${items.length}/${e.inventory.slots || '?'}`)),
        h('div.panel-toolbar',
          h('button.mini', { onclick: () => { if (expanded.has(e.id)) expanded.delete(e.id); else expanded.add(e.id); drawLinked(true); } }, expanded.has(e.id) ? '🙈 Esconder' : '👁 Ver itens'),
          h('button.mini' + (near ? '.primary' : ''), { disabled: !near, title: near ? 'Abrir para pegar/guardar/usar' : `Chegue a até ${REACH} m`, onclick: () => inv?.open?.(e.id, tok ? { as: tok.id } : {}) }, '🎒 Abrir / usar'),
          h('button.mini', { title: 'Mostrar no mapa', onclick: () => app.cameras.focusOn(e.position) }, '🎯')),
        expanded.has(e.id) ? (items.length ? h('div.pinv-items', items.map(it => h('div.pinv-item', { title: it.desc || '' }, h('span', it.icon || inv?.iconOf?.(it.kind) || '📦'), h('span.grow', it.name), it.qty > 1 ? h('small', '×' + it.qty) : null))) : h('div.hint', 'Vazio.')) : null,
      );
      linkedBox.append(card);
    }
  }

  // ---------------------------------------------------------------- mestre: vincular
  let gmSel = null;
  function drawGM() {
    if (!st.isGM) return;
    clear(gmBox);
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'prop' || (e.kind === 'token' && e.inventory));
    const cands = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'prop' && (isVehicle(e) || e.inventory))
      .sort((a, b) => (isVehicle(b) - isVehicle(a)) || String(a.name).localeCompare(String(b.name)));
    if (sel && !cands.includes(sel)) cands.unshift(sel);
    if (!gmSel || !st.entity(gmSel)) gmSel = sel?.id || cands[0]?.id || null;
    if (!cands.length) { gmBox.append(h('div.hint', 'Coloque um veículo ou um baú na cena (ou selecione um objeto) para vincular.')); return; }
    const pick = h('select', { onchange: ev => { gmSel = ev.target.value; drawGM(); } }, cands.map(e => h('option', { value: e.id, selected: e.id === gmSel }, `${icon(e)} ${e.inventory?.name || e.name || e.id}${e.inventory ? '' : ' (sem inventário ainda)'}`)));
    const target = st.entity(gmSel);
    const players = Object.values(st.state.users || {}).filter(u => !u.stream && u.role !== 'gm');
    const cur = new Set(linkedTo(target || {}));
    const boxes = players.map(u => h('label.check-row', h('input', { type: 'checkbox', checked: cur.has(u.id), dataset: { uid: u.id } }), h('span.jr-dot', { style: { background: u.color } }), ' ', u.name, u.online ? '' : ' (offline)'));
    const setAll = v => { for (const b of boxes) b.querySelector('input').checked = v; };
    gmBox.append(
      h('label.form-row', h('span.form-label', 'Objeto'), pick),
      players.length ? h('div.pinv-players', boxes) : h('div.hint', 'Nenhum jogador entrou na mesa ainda.'),
      h('div.panel-toolbar',
        h('button.mini', { onclick: () => setAll(true) }, 'Todos'), h('button.mini', { onclick: () => setAll(false) }, 'Nenhum'),
        h('button.mini.primary', { onclick: async () => {
          const ids = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.dataset.uid);
          try {
            if (inv?.link) await inv.link(gmSel, ids);
            else await st.updateEntity(gmSel, target.inventory ? { 'inventory.linkedUsers': ids } : { inventory: { slots: 12, items: [], linkedUsers: ids } });
            app.toast(ids.length ? `🔗 Vinculado a ${ids.length} jogador(es). Eles veem de longe e usam a até ${REACH} m.` : '🔗 Vínculo removido.', 'ok', 4000);
            drawLinked(true); drawGM();
          } catch (err) { app.toast(err.message, 'error'); }
        } }, '🔗 Salvar vínculo'),
        h('button.mini', { title: 'Selecionar na cena', onclick: () => { const e = st.entity(gmSel); if (e) { app.interaction.select([e.id]); app.cameras.focusOn(e.position); } } }, '🎯')),
      h('p.hint', `Os jogadores vinculados veem os itens daqui de qualquer lugar, mas só pegam/guardam/usam a até ${REACH} m do objeto (ou dentro do veículo).`),
    );
  }

  drawLinked(true);
  drawGM();
  // atualização leve (distância muda quando o token anda); só refaz o DOM se mudou
  const timer = setInterval(() => { if (!el.isConnected) return clearInterval(timer); if (el.closest('.tab-pane.active')) drawLinked(); }, 700);
  let gmT = null;
  const gmLater = () => { if (gmT) return; gmT = setTimeout(() => { gmT = null; const a = document.activeElement; if (a && gmBox.contains(a) && a.tagName === 'SELECT') return; drawGM(); }, 300); };
  const relevant = e => e && (e.kind === 'prop' || e.kind === 'token') && (e.inventory || isVehicle(e));
  st.on('entity.updated', (sid, e, ch) => {
    if (!ch) return;
    if (Object.keys(ch).some(k => k.startsWith('inventory'))) { drawLinked(true); gmLater(); return; }
    // meu token andou: recalcula já (só refaz o DOM se a distância visível mudou)
    if (e.kind === 'token' && 'position' in ch && st.ownsEntityStrict?.(e) && el.closest('.tab-pane.active')) setTimeout(() => drawLinked(), 350);
  });
  st.on('entity.created', (sid, e) => { if (relevant(e)) gmLater(); });
  st.on('entity.deleted', (sid, ids, removed) => { if ((removed || []).some(relevant)) { drawLinked(true); gmLater(); } });
  st.on('view.scene', () => { drawLinked(true); gmLater(); });
  st.on('users', gmLater);
  if (st.isGM) app.interaction.on?.('selection', gmLater);
}
