// Estilos do inventário (injetados uma vez — os mods não têm CSS próprio).
const CSS = `
.inv-scroll { max-height: calc(100vh - 150px); overflow-y: auto; overflow-x: hidden; padding-right: 2px; }
.inv-win { display: flex; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.inv-win > .inv-col { flex: 1 1 300px; min-width: 260px; }
.inv-pane { border: 1px solid var(--border); border-radius: 10px; background: var(--panel-2); padding: 8px; position: relative; }
.inv-pane + .inv-pane { margin-top: 8px; }
.inv-head { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-weight: 600; }
.inv-head .inv-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.inv-head .inv-meta { font-size: 11px; color: var(--text-dim); font-weight: 400; white-space: nowrap; }
.inv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 5px; }
.inv-grid.compact { grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); }
.inv-slot { aspect-ratio: 1; border: 1px solid #343a4a; border-radius: 8px; background: linear-gradient(160deg, #1a1d25, #14161c); position: relative; display: flex; align-items: center; justify-content: center; user-select: none; transition: border-color .12s, background .12s, transform .06s; }
.inv-slot.filled { cursor: grab; background: linear-gradient(160deg, #252a36, #1b1e27); }
.inv-slot.filled:hover { border-color: var(--accent-2); }
.inv-slot.sel { border-color: var(--accent); box-shadow: 0 0 0 2px rgba(124, 92, 255, .35) inset; }
.inv-slot.over { border-color: var(--ok); background: rgba(61, 220, 132, .12); }
.inv-slot.dragging { opacity: .35; }
.inv-slot .inv-icon { font-size: 26px; line-height: 1; filter: drop-shadow(0 2px 2px rgba(0,0,0,.5)); pointer-events: none; }
.inv-grid.compact .inv-slot .inv-icon { font-size: 21px; }
.inv-slot .inv-qty { position: absolute; right: 3px; bottom: 1px; font-size: 11px; font-weight: 700; text-shadow: 0 1px 2px #000, 0 0 3px #000; pointer-events: none; }
.inv-slot .inv-bar { position: absolute; left: 4px; right: 4px; bottom: 3px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.12); overflow: hidden; pointer-events: none; }
.inv-slot .inv-bar > i { display: block; height: 100%; background: var(--ok); }
.inv-slot .inv-tag { position: absolute; left: 3px; top: 2px; font-size: 10px; pointer-events: none; }
.inv-slot.locked-slot { opacity: .5; }
.inv-block { position: absolute; inset: 34px 6px 6px; display: flex; align-items: center; justify-content: center; text-align: center; background: rgba(10, 11, 15, .72); border-radius: 8px; color: var(--text-dim); font-size: 13px; padding: 10px; z-index: 2; }
.inv-details { border: 1px solid var(--border); border-radius: 10px; background: var(--panel-2); padding: 8px 10px; margin-top: 8px; }
.inv-details .inv-dname { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 15px; }
.inv-details .inv-dname .inv-dicon { font-size: 28px; }
.inv-details .inv-dkind { font-size: 11px; color: var(--text-dim); font-weight: 400; }
.inv-details .inv-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.inv-details .inv-stat { display: flex; align-items: center; gap: 8px; font-size: 12px; margin: 4px 0; }
.inv-details .inv-stat > span:first-child { color: var(--text-dim); min-width: 92px; }
.inv-meter { flex: 1; height: 7px; border-radius: 4px; background: rgba(255,255,255,.1); overflow: hidden; }
.inv-meter > i { display: block; height: 100%; background: var(--ok); }
.inv-sheet { margin-top: 8px; }
.inv-sheet-row { display: flex; align-items: center; gap: 6px; padding: 3px 6px; border-radius: 6px; font-size: 12px; }
.inv-sheet-row:nth-child(odd) { background: rgba(255,255,255,.03); }
.inv-sheet-row .grow { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.inv-drop { border: 1px dashed var(--border); border-radius: 8px; padding: 6px; text-align: center; font-size: 12px; color: var(--text-dim); margin-top: 6px; }
.inv-drop.over { border-color: var(--ok); color: var(--ok); }
.inv-gm { margin-top: 8px; }
.inv-gm summary { cursor: pointer; font-size: 12px; color: var(--accent-2); font-weight: 600; }
.inv-gm .panel-toolbar input[type=number] { width: 64px; }
.inv-gm label.check-row { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; }
.inv-users { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; }
.inv-edit .form-row { display: flex; align-items: center; gap: 8px; margin: 5px 0; }
.inv-edit .form-row > span:first-child { min-width: 110px; color: var(--text-dim); font-size: 12px; }
.inv-edit .form-row > input:not([type=checkbox]):not([type=color]), .inv-edit .form-row > select, .inv-edit .form-row > textarea { flex: 1; min-width: 0; }
.inv-edit textarea { font-family: 'Cascadia Code', Consolas, monospace; font-size: 11px; }
.inv-ghost { position: fixed; pointer-events: none; z-index: 99999; font-size: 30px; }
.inv-panel-host .inv-pane { margin-bottom: 8px; }
.inv-recipe { border: 1px solid var(--border); border-radius: 8px; padding: 6px 8px; margin: 5px 0; background: var(--panel-2); font-size: 12px; }
.inv-recipe b { font-size: 13px; }
.inv-pot { display: flex; gap: 6px; flex-wrap: wrap; min-height: 58px; border: 1px dashed var(--border); border-radius: 10px; padding: 6px; align-items: center; justify-content: center; }
.inv-pot .inv-slot { width: 52px; }
.nvg-overlay { position: fixed; inset: 0; pointer-events: none; z-index: 5; mix-blend-mode: normal; }
`;
let done = false;
export function ensureStyle() {
  if (done || typeof document === 'undefined') return;
  done = true;
  const s = document.createElement('style');
  s.id = 'vtt-inventory-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}
