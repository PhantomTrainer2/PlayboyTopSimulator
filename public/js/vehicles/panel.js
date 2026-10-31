// Painel do mestre "🚗 Veículos": falhas dos faróis (terror / interferência) — controle deslizante da
// cena inteira e zonas de interferência (centro, raio, força) — e atalhos para chaves/perícia.
// Estado na cena: scene.vehFx = { flicker: 0..1, zones: [{ id, name, x, z, r, k }] }.
import { h, clear } from '../ui/dom.js';

export function installVehiclePanel(app, mgr) {
  const st = app.store;
  let el = null;
  const fx = () => st.scene?.vehFx || { flicker: 0, zones: [] };
  const save = next => st.updateScene(st.scene.id, { vehFx: { flicker: 0, zones: [], ...fx(), ...next } }).catch(err => app.toast(err.message, 'error'));
  st.on('scene.updated', () => { if (el?.isConnected) draw(); });
  app.extraPanels.push({ icon: '🚗', label: 'Veículos', gm: true, render(e) { el = e; draw(); } });

  function draw() {
    clear(el);
    const F = fx();
    el.append(h('div.panel-title', '🚗 Veículos e montarias'));
    el.append(h('div.form-section', '💡 Faróis que piscam e falham'));
    el.append(h('p.hint', 'Para cenas de terror ou zonas de interferência: os faróis dos veículos tremem, piscam e apagam de repente. Todos veem a mesma falha (sincronizado pelo relógio do servidor).'));
    const pct = Math.round((F.flicker || 0) * 100);
    const lbl = h('span', `${pct}%`);
    const sl = h('input', { type: 'range', min: 0, max: 100, step: 5, value: pct });
    sl.oninput = () => { lbl.textContent = `${sl.value}%`; };
    sl.onchange = () => save({ flicker: +sl.value / 100 });
    el.append(h('div.form-row', h('span.form-label', 'Ocorrência na cena toda'), sl, lbl));
    el.append(h('div.form-section', '📡 Zonas de interferência'));
    const zones = F.zones || [];
    if (!zones.length) el.append(h('p.hint', 'Nenhuma zona. Crie uma no alvo da câmera (centro da tela).'));
    zones.forEach((z, i) => {
      const r = h('input', { type: 'number', min: 2, max: 200, step: 1, value: Math.round(z.r), style: { width: '64px' } });
      const k = h('input', { type: 'range', min: 10, max: 100, step: 5, value: Math.round((z.k ?? 1) * 100) });
      const upd = () => save({ zones: zones.map((x, j) => (j === i ? { ...x, r: Math.max(2, +r.value || 10), k: +k.value / 100 } : x)) });
      r.onchange = upd; k.onchange = upd;
      const box = h('div', { style: { border: '1px solid rgba(255,255,255,.12)', borderRadius: '8px', padding: '6px 8px', margin: '6px 0' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, h('b', { style: { flex: '1' } }, `📡 ${z.name || 'Zona ' + (i + 1)}`), h('span.hint', `(${Math.round(z.x)}, ${Math.round(z.z)})`),
          h('button.mini', { title: 'Ir até a zona', onclick: () => app.cameras.focusOn?.([z.x, 0, z.z]) }, '🎯'),
          h('button.mini', { title: 'Apagar', onclick: () => save({ zones: zones.filter((_, j) => j !== i) }) }, '🗑')),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' } }, h('span', 'Raio (m)'), r, h('span', 'Força'), k));
      el.append(box);
    });
    el.append(h('div.form-actions', h('button', {
      onclick: () => {
        const t = app.cameras.target;
        const z = { id: 'z' + Date.now().toString(36), name: `Zona ${zones.length + 1}`, x: Math.round(t.x * 10) / 10, z: Math.round(t.z * 10) / 10, r: 18, k: 0.8 };
        save({ zones: [...zones, z] });
      },
    }, '➕ Zona de interferência aqui (alvo da câmera)')));
    el.append(h('div.form-section', '🔑 Chaves e perícia'));
    el.append(h('p.hint', 'Botão direito no veículo → "Dar a chave a um token…" / "Exigir a chave". Botão direito num token → "Perícia ao volante" (0 a 10; vazio = usa a ficha). Veículos de NPC: deixe a chave no inventário do dono e o carro trancado.'));
    const list = mgr.list();
    el.append(h('div.hint', `${list.length} veículo(s)/montaria(s) na cena.`));
  }
}
