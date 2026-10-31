// Estilos da comunicação (rádio, celular, botões flutuantes, aba do mestre). Injetados uma vez.
const CSS = `
.comms-dock { position: fixed; right: calc(var(--side-w) + 12px); bottom: 56px; z-index: 46; display: flex; flex-direction: column; gap: 6px; }
body.side-collapsed .comms-dock { right: 40px; }
body.ui-hidden .comms-dock, body.stream .comms-dock { display: none !important; }
.comms-btn { position: relative; width: 44px; height: 44px; padding: 0; font-size: 22px; border-radius: 14px; background: var(--panel); box-shadow: var(--shadow); }
.comms-btn.tx { background: #7a1020; border-color: #ff4d6d; animation: comms-pulse 0.9s infinite; }
.comms-btn.rx { border-color: #3ddc84; box-shadow: 0 0 0 2px rgba(61,220,132,.35), var(--shadow); }
.comms-btn.ring { animation: comms-shake 0.5s infinite; border-color: #3ddc84; }
.comms-btn.call { border-color: #3ddc84; }
.comms-badge { position: absolute; top: -5px; right: -6px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; font-size: 10px; line-height: 18px; background: #2d6b45; color: #fff; }
.comms-badge.red { background: var(--danger); }
@keyframes comms-pulse { 50% { box-shadow: 0 0 0 6px rgba(255,77,109,.25); } }
@keyframes comms-shake { 0%,100% { transform: rotate(0); } 25% { transform: rotate(-9deg); } 75% { transform: rotate(9deg); } }
body.comms-tx::after { content: '📻 TRANSMITINDO'; position: fixed; top: 52px; left: 50%; transform: translateX(-50%); z-index: 9000; background: #7a1020; color: #fff; font-weight: 700; letter-spacing: .08em; padding: 4px 14px; border-radius: 999px; font-size: 12px; pointer-events: none; }

.comms-win .win-body { padding: 10px; }
.radio-ui { display: flex; flex-direction: column; gap: 8px; }
.radio-face { background: linear-gradient(180deg, #2c3036, #1b1d22); border: 1px solid #3a3f48; border-radius: 12px; padding: 10px; }
.radio-face.off { opacity: .55; }
.radio-lcd { display: flex; align-items: center; gap: 6px; background: #1f2a12; border: 1px solid #44582a; border-radius: 8px; padding: 6px 8px; color: #c7f27a; font-family: 'Cascadia Code', Consolas, monospace; }
.radio-lcd input { background: #121a08; color: #d8ff8a; border-color: #44582a; }
.radio-lcd .radio-ch { font-size: 10px; letter-spacing: .1em; }
.radio-lcd .sig { margin-left: auto; letter-spacing: 1px; }
.radio-ptt { user-select: none; touch-action: none; }
.radio-ptt.tx { background: #7a1020; border-color: #ff4d6d; color: #fff; }
.radio-rx { font-size: 12px; color: #9fe8b9; min-height: 18px; }

.phone-win { width: 312px !important; }
.phone-win .win-body { padding: 8px; background: #0b0c10; }
.phone { position: relative; width: 280px; height: 520px; margin: 0 auto; border-radius: 34px; padding: 12px 10px 30px; background: #050608; border: 2px solid #2c2f37; box-shadow: inset 0 0 0 2px #15171c; }
.phone-screen { position: relative; width: 100%; height: 100%; border-radius: 24px; overflow: hidden; display: flex; flex-direction: column; color: #fff; background-size: cover !important; }
.ph-home-btn { position: absolute; left: 50%; bottom: 9px; width: 90px; height: 5px; margin-left: -45px; border-radius: 3px; background: #4a4e58; cursor: pointer; }
.ph-status { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 6px 14px 4px; font-size: 11px; font-weight: 600; background: rgba(0,0,0,.25); }
.ph-op { opacity: .75; font-weight: 400; }
.ph-select { margin: 4px 8px; width: calc(100% - 16px); font-size: 12px; padding: 3px 6px; background: rgba(0,0,0,.45); }
.ph-home { flex: 1; display: flex; flex-direction: column; align-items: center; padding-top: 40px; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
.ph-name { font-size: 20px; font-weight: 700; text-align: center; }
.ph-num { font-size: 12px; opacity: .8; margin-bottom: 30px; }
.ph-apps { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px 28px; }
.ph-app { display: flex; flex-direction: column; align-items: center; gap: 4px; background: none; border: 0; color: #fff; padding: 0; }
.ph-app small { font-size: 11px; }
.ph-icon { position: relative; width: 58px; height: 58px; border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 28px; background: rgba(255,255,255,.16); backdrop-filter: blur(6px); box-shadow: 0 4px 14px rgba(0,0,0,.35); }
.ph-badge { position: absolute; top: -5px; right: -5px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #ff3b30; font-size: 11px; line-height: 18px; text-align: center; color: #fff; }
.ph-row .ph-badge { position: static; }
.ph-bar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: rgba(0,0,0,.45); }
.ph-title { flex: 1; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ph-back { background: none; border: 0; color: #4fa3ff; font-size: 24px; line-height: 1; padding: 0 6px; }
.ph-bar-btns { display: flex; gap: 4px; }
.ph-mini { background: rgba(255,255,255,.12); border: 0; color: #fff; padding: 4px 7px; border-radius: 8px; font-size: 12px; }
.ph-mini.on { background: #2f7d4b; }
.ph-list { flex: 1; overflow-y: auto; background: rgba(0,0,0,.35); }
.ph-row { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 8px 10px; background: none; border: 0; border-bottom: 1px solid rgba(255,255,255,.08); border-radius: 0; color: #fff; }
.ph-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ph-row-main small { opacity: .7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ph-avatar { width: 34px; height: 34px; border-radius: 50%; background: #4a5b7d; display: flex; align-items: center; justify-content: center; font-weight: 700; flex-shrink: 0; }
.ph-avatar.big { width: 84px; height: 84px; font-size: 36px; margin: 34px auto 10px; }
.ph-empty { padding: 30px 14px; text-align: center; opacity: .7; font-size: 13px; }
.ph-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; background: rgba(0,0,0,.45); align-items: center; justify-content: center; }
.ph-actions .ph-select { margin: 0; }
.ph-thread { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; background: rgba(0,0,0,.4); }
.ph-msg { position: relative; align-self: flex-start; max-width: 80%; padding: 6px 10px 14px; border-radius: 14px 14px 14px 4px; background: #2b2f3a; font-size: 13px; word-wrap: break-word; white-space: pre-wrap; }
.ph-msg.me { align-self: flex-end; background: #1f6feb; border-radius: 14px 14px 4px 14px; }
.ph-msg.sys { align-self: center; background: rgba(255,255,255,.1); font-size: 11px; }
.ph-msg img { display: block; max-width: 100%; border-radius: 8px; margin-bottom: 4px; cursor: zoom-in; }
.ph-msg small { position: absolute; right: 8px; bottom: 2px; font-size: 9px; opacity: .7; }
.ph-del { position: absolute; top: -6px; left: -6px; width: 18px; height: 18px; padding: 0; border-radius: 50%; font-size: 11px; line-height: 16px; display: none; background: #333; color: #fff; border: 0; }
.ph-msg:hover .ph-del { display: block; }
.ph-compose { display: flex; gap: 4px; padding: 6px; background: rgba(0,0,0,.6); align-items: center; }
.ph-input { flex: 1; border-radius: 16px !important; padding: 5px 10px !important; }
.ph-send { width: 32px; height: 32px; padding: 0; border-radius: 50%; background: #1f6feb; border: 0; color: #fff; }
.ph-dial { margin: 14px 14px 6px; width: calc(100% - 28px) !important; text-align: center; font-size: 22px !important; letter-spacing: 2px; background: rgba(0,0,0,.4) !important; }
.ph-keys { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 6px 26px; flex: 1; align-content: start; }
.ph-key { height: 50px; border-radius: 50%; font-size: 20px; background: rgba(255,255,255,.14); border: 0; color: #fff; }
.ph-call, .ph-hang { width: 58px; height: 58px; border-radius: 50%; font-size: 24px; border: 0; color: #fff; padding: 0; }
.ph-call { background: #2fbf5b; }
.ph-hang { background: #ff3b30; }
.ph-callscreen { flex: 1; display: flex; flex-direction: column; align-items: center; background: rgba(0,0,0,.55); backdrop-filter: blur(6px); }
.ph-callstate { margin: 6px 0 auto; opacity: .85; }
.ph-callbtns { display: flex; gap: 22px; align-items: center; margin: 20px 0 40px; }
.ph-settings { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 10px; background: rgba(0,0,0,.45); }
.ph-settings label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.ph-colors { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ph-color { width: 26px; height: 26px; border-radius: 50%; padding: 0; border: 2px solid rgba(255,255,255,.25); }
.ph-color.on { border-color: #fff; }

.comms-sec { display: flex; flex-direction: column; gap: 4px; }
.comms-row { display: flex; align-items: center; gap: 6px; padding: 4px 6px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; font-size: 12px; }
.comms-row .grow { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.comms-row small { color: var(--text-dim); }
.mini-sel { width: auto !important; max-width: 150px; padding: 2px 4px !important; font-size: 11px; }
.mini-in { width: 54px !important; padding: 2px 4px !important; font-size: 11px; text-align: center; }
.comms-dbg { font-size: 11px; padding: 3px 6px; border-left: 3px solid var(--accent); background: var(--panel-2); border-radius: 4px; }
`;

export function injectCommsStyle() {
  if (document.getElementById('comms-style')) return;
  const s = document.createElement('style');
  s.id = 'comms-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}
