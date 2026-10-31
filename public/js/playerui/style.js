// Estilos do Diário e da aba de inventário do jogador (pacote H). Injetados uma vez.
const CSS = `
.jr-list { display: flex; flex-direction: column; gap: 4px; }
.jr-item { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 9px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 10px; }
.jr-item:hover { border-color: var(--accent); }
.jr-icon { font-size: 20px; }
.jr-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.jr-main small { color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jr-badge { font-size: 12px; color: var(--text-dim); }
.journal-win .win-body { display: flex; flex-direction: column; }
.jr-win { display: flex; flex-direction: column; gap: 8px; min-height: 100%; }
.jr-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; border-bottom: 1px solid var(--border); padding-bottom: 6px; }
.jr-meta { color: var(--text-dim); font-size: 12px; }
.jr-content, .jr-editor { font-family: Georgia, 'Times New Roman', serif; font-size: 15px; line-height: 1.6; color: #ece6da; }
.jr-content { padding: 4px 6px 20px; overflow-wrap: anywhere; }
.jr-content img, .jr-editor img { max-width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 18px rgba(0,0,0,.45); margin: 6px 0; }
.jr-content h2, .jr-editor h2 { font-size: 22px; margin: 12px 0 6px; color: #f3d48c; border-bottom: 1px solid rgba(243,212,140,.25); }
.jr-content h3, .jr-editor h3 { font-size: 18px; margin: 10px 0 4px; color: #e8c475; }
.jr-content blockquote, .jr-editor blockquote { margin: 8px 0; padding: 6px 12px; border-left: 3px solid #b8954e; background: rgba(184,149,78,.08); font-style: italic; }
.jr-content a[data-link], .jr-editor a[data-link] { color: #9fd0ff; text-decoration: none; background: rgba(79,163,255,.12); border: 1px solid rgba(79,163,255,.35); border-radius: 6px; padding: 0 5px; cursor: pointer; white-space: nowrap; }
.jr-content a[data-link]:hover { background: rgba(79,163,255,.25); }
.jr-edit-head { display: flex; gap: 6px; align-items: center; }
.jr-title { font-size: 17px !important; font-weight: 700; }
.jr-folder { max-width: 150px; }
.jr-iconbtn { font-size: 20px; padding: 2px 8px; }
.jr-iconbtn.on { border-color: var(--accent); background: rgba(124,92,255,.25); }
.jr-icons { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.jr-toolbar { display: flex; flex-wrap: wrap; gap: 3px; padding: 4px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; position: sticky; top: -12px; z-index: 2; }
.jr-tb { padding: 2px 7px; font-size: 13px; min-width: 28px; }
.jr-color { width: 30px !important; height: 26px !important; }
.jr-editor { flex: 1; min-height: 260px; padding: 10px 12px; background: #15130f; border: 1px solid var(--border); border-radius: 10px; outline: none; overflow-wrap: anywhere; }
.jr-editor:focus { border-color: var(--accent); }
.jr-notice { background: rgba(245,165,36,.15); border: 1px solid rgba(245,165,36,.5); color: var(--warn); padding: 6px 8px; border-radius: 8px; font-size: 12px; }
.jr-status { color: var(--ok); font-size: 12px; margin-right: auto; }
.jr-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; }

.pinv-card { border: 1px solid var(--border); background: var(--panel-2); border-radius: 10px; padding: 6px 8px; margin: 4px 0; }
.pinv-card.near { border-color: rgba(61,220,132,.55); }
.pinv-head { display: flex; align-items: center; gap: 8px; }
.pinv-icon { font-size: 22px; }
.pinv-dist { font-size: 11px; color: var(--text-dim); }
.pinv-card.near .pinv-dist { color: var(--ok); }
.pinv-count { font-size: 11px; color: var(--text-dim); }
.pinv-items { display: grid; grid-template-columns: repeat(2, 1fr); gap: 3px; margin-top: 4px; }
.pinv-item { display: flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 6px; background: rgba(0,0,0,.25); border-radius: 6px; }
.pinv-item .grow { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pinv-players { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
`;

export function injectPlayerUiStyle() {
  if (document.getElementById('playerui-style')) return;
  const s = document.createElement('style');
  s.id = 'playerui-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}
