// Estilos das janelas de livros, estantes e calendário (V5, pedidos 68/69/90). Injetados uma vez.
let done = false;
export function ensureBooksStyle() {
  if (done) return;
  done = true;
  const s = document.createElement('style');
  s.textContent = `
.bk-edit .bk-cols { display: grid; grid-template-columns: minmax(250px, 0.9fr) 1.1fr; gap: 14px; }
.bk-edit .bk-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.bk-edit .form-row { display: grid; grid-template-columns: 110px 1fr; align-items: center; gap: 6px; }
.bk-edit .form-row .hint { grid-column: 2; font-size: 11px; }
.bk-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 4px 0; }
.bk-thumb { width: 44px; height: 62px; border: 1px solid var(--border); border-radius: 4px; display: flex; align-items: center; justify-content: center; overflow: hidden; background: rgba(0,0,0,.25); font-size: 9px; }
.bk-thumb img { width: 100%; height: 100%; object-fit: cover; }
.bk-text { width: 100%; box-sizing: border-box; font: 14px/1.45 Georgia, serif; resize: vertical; min-height: 160px; }
.bk-prevwrap { display: flex; justify-content: center; background: rgba(0,0,0,.25); border-radius: 6px; padding: 8px; }
.bk-prev { max-width: 100%; max-height: 300px; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
.bk-warn { color: var(--warn, #f5a524); font-size: 12px; min-height: 0; }
.bk-list { display: flex; flex-direction: column; gap: 4px; }
.bk-item { display: flex; gap: 8px; align-items: center; padding: 5px 6px; border-radius: 6px; background: rgba(255,255,255,.03); }
.bk-item:hover { background: rgba(255,255,255,.07); }
.bk-item .bk-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.bk-item .bk-main b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bk-item .bk-main small { opacity: .7; font-size: 11px; }
.bk-item .bk-acts { display: flex; gap: 3px; align-items: center; }
.bk-cover { border-radius: 2px; box-shadow: 0 1px 4px rgba(0,0,0,.6); flex: none; }
.bk-line { display: flex; gap: 8px; align-items: center; padding: 3px 4px; font-size: 13px; }
.bk-line > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bk-line.late { color: #ff8a7a; }
.bk-shelf .bk-rack { display: flex; align-items: flex-end; gap: 3px; padding: 10px 10px 6px; min-height: 120px; background: linear-gradient(#3b2716, #2a1b0f); border-radius: 6px; border-bottom: 8px solid #5a3d26; overflow-x: auto; flex-wrap: wrap; }
.bk-spine { width: 30px; border-radius: 3px 3px 1px 1px; border: 1px solid rgba(0,0,0,.5); color: #f3dfa6; cursor: pointer; padding: 6px 0; display: flex; flex-direction: column; align-items: center; justify-content: space-between; box-shadow: inset 2px 0 3px rgba(255,255,255,.12), inset -2px 0 3px rgba(0,0,0,.35); }
.bk-spine span { writing-mode: vertical-rl; transform: rotate(180deg); font: 11px Georgia, serif; overflow: hidden; max-height: 85%; text-overflow: ellipsis; white-space: nowrap; }
.bk-spine i { font-style: normal; font-size: 10px; }
.bk-spine.on { outline: 2px solid var(--accent, #e8b04b); transform: translateY(-6px); }
.bk-detail { margin-top: 8px; padding: 8px; border-radius: 6px; background: rgba(255,255,255,.04); }
.bk-detail .bk-dhead { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 6px; }
.bk-dicon { font-size: 36px; }
.inv-books { margin-top: 8px; }
.inv-books summary { cursor: pointer; }
.cal-head { display: flex; align-items: center; gap: 6px; margin: 4px 0; }
.cal-head b { flex: 1; text-align: center; }
.cal-today { text-align: center; font-size: 13px; padding: 4px; background: rgba(232,176,75,.12); border-radius: 6px; margin-bottom: 4px; }
.cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.cal-grid.w8 { grid-template-columns: repeat(8, 1fr); }
.cal-wd { font-size: 10px; text-align: center; opacity: .65; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cal-day { min-height: 38px; border-radius: 4px; background: rgba(255,255,255,.04); padding: 2px 3px; font-size: 11px; cursor: pointer; border: 1px solid transparent; display: flex; flex-direction: column; gap: 1px; overflow: hidden; }
.cal-day:hover { background: rgba(255,255,255,.09); }
.cal-day.today { border-color: var(--accent, #e8b04b); }
.cal-day.sel { background: rgba(232,176,75,.2); }
.cal-day.empty { visibility: hidden; }
.cal-day i { display: block; height: 4px; border-radius: 2px; }
.cal-ev { display: flex; gap: 6px; align-items: flex-start; padding: 4px 6px; border-left: 3px solid; border-radius: 4px; background: rgba(255,255,255,.04); margin: 3px 0; }
.cal-ev .grow { flex: 1; min-width: 0; }
.cal-ev small { display: block; opacity: .7; white-space: pre-wrap; }
.cal-ev.done b { text-decoration: line-through; opacity: .6; }
.cal-ev.late { background: rgba(255,90,80,.12); }
.ph-cal { padding: 6px 8px; overflow: auto; flex: 1; font-size: 12px; }
.ph-cal .cal-today { font-size: 12px; }
.ph-cal .cal-ev { background: rgba(0,0,0,.35); }
`;
  document.head.appendChild(s);
}
