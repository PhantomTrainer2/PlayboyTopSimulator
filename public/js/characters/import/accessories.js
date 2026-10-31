// Personagem a partir de PNG (pacote P): aba "Acessórios" do assistente — itens do catálogo do criador
// (app.characters.ACCESSORIES / ACC_SLOTS / WEAPONS) presos aos ossos do boneco importado. O desenho é feito
// no worker (accSprites.js) pelo mesmo pintor dos personagens; aqui só a escolha e o ajuste fino.
import { h } from '../../ui/dom.js';

const MOUNTS = [['hand', 'Na mão'], ['back', 'Nas costas'], ['hip', 'Na cintura']];

/** Lista "limpa" para a mídia/worker (sem itens vazios). */
export function cleanAcc(list) { return (list || []).filter(a => a && a.id && a.id !== 'none').map(a => ({ slot: a.slot, id: a.id, color: a.color || '', mount: a.mount, scale: +(a.scale ?? 1), dx: +(a.dx || 0), dy: +(a.dy || 0), rot: +(a.rot || 0) })); }

export function accessoryUI(app, S, rerender) {
  const C = app.characters || {};
  const ACC = C.ACCESSORIES || [];
  const SLOTS = (C.ACC_SLOTS || [['hat', 'Chapéu'], ['glasses', 'Óculos'], ['mask', 'Máscara'], ['neck', 'Pescoço'], ['ears', 'Orelhas'], ['back', 'Costas'], ['belt', 'Cintura'], ['wrist', 'Pulso']]).filter(([s]) => ['hat', 'glasses', 'mask', 'neck', 'ears', 'back', 'belt', 'wrist'].includes(s));
  const WEAPONS = C.WEAPONS || [];
  S.acc = S.acc || [];
  const find = slot => S.acc.find(a => a.slot === slot);
  const set = (slot, patch) => {
    let a = find(slot);
    if (!patch || patch.id === 'none') { S.acc = S.acc.filter(x => x.slot !== slot); rerender(); return; }
    if (!a) { a = { slot, id: patch.id, color: '', scale: 1, dx: 0, dy: 0, rot: 0 }; S.acc.push(a); }
    Object.assign(a, patch);
    rerender();
  };
  const fine = a => h('div', { style: { margin: '2px 0 8px 12px' } },
    ...[['scale', 'Tamanho', 0.4, 2.5, 0.01, v => Math.round(v * 100) + '%'], ['dx', '← →', -2, 2, 0.01, v => v.toFixed(2)], ['dy', '↓ ↑', -2, 2, 0.01, v => v.toFixed(2)], ['rot', 'Giro', -3.14, 3.14, 0.01, v => Math.round(v * 57.3) + '°']].map(([k, l, mn, mx, st, f]) => {
      const val = h('span', f(a[k] ?? (k === 'scale' ? 1 : 0)));
      return h('div.pi-range', h('span', l), h('input', { type: 'range', min: mn, max: mx, step: st, value: a[k] ?? (k === 'scale' ? 1 : 0), oninput: e => { a[k] = +e.target.value; val.textContent = f(a[k]); } }), val);
    }));
  const box = h('div');
  box.append(h('div.pi-note', 'Os itens são desenhados pelo mesmo pintor do criador de personagens e presos ao osso certo (cabeça, peito, quadril, punho, mão). Se ficar fora do lugar, ajuste tamanho/posição/giro. Mudanças aparecem na prévia.'));
  if (!ACC.length) { box.append(h('div.pi-warn', 'O catálogo do criador não está disponível.')); return box; }
  for (const [slot, label] of SLOTS) {
    const cur = find(slot);
    const items = ACC.filter(a => a.slot === slot);
    const sel = h('select', { onchange: e => { const it = items.find(x => x.id === e.target.value); set(slot, { id: e.target.value, color: it?.color || '' }); } }, items.map(it => h('option', { value: it.id, selected: (cur?.id || 'none') === it.id }, it.label || it.name || it.id)));
    const col = cur ? h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur.color) ? cur.color : (items.find(x => x.id === cur.id)?.color || '#888888'), onchange: e => { cur.color = e.target.value; rerender(); } }) : null;
    box.append(h('div.pi-row', h('span', { style: { width: '120px' } }, label), sel, col));
    if (cur) box.append(fine(cur));
  }
  if (WEAPONS.length) {
    const cur = find('weapon');
    const sel = h('select', { onchange: e => set('weapon', { id: e.target.value, mount: cur?.mount || 'hand' }) }, WEAPONS.map(([id, l]) => h('option', { value: id, selected: (cur?.id || 'none') === id }, l)));
    const mount = cur ? h('select', { onchange: e => { cur.mount = e.target.value; rerender(); } }, MOUNTS.map(([v, l]) => h('option', { value: v, selected: (cur.mount || 'hand') === v }, l))) : null;
    box.append(h('div.pi-h', 'Arma'), h('div.pi-row', sel, mount));
    if (cur) box.append(h('div.pi-note', 'Arma na mão: o personagem usa as poses de empunhar (mesmas dos personagens do criador).'), fine(cur));
  }
  return box;
}
