// V6 (item 9) — atalhos do navegador não passam por cima dos comandos do jogo.
// O caso clássico: agachar é Ctrl e andar é W → andando agachado sai Ctrl+W e a aba fecha.
//  1) Ctrl/⌘ + letra/número fora de campos de texto: o navegador não salva a página, não abre favoritos, histórico,
//     busca, impressão, downloads… (Ctrl+C/V/X/Z/Y continuam valendo; AltGr = Ctrl+Alt fica de fora). F3/F6/F10
//     (busca, barra de endereço, menu) também ficam com o jogo.
//  2) Ctrl+W, Ctrl+T, Ctrl+N e Ctrl+Q o navegador NÃO deixa nenhuma página bloquear numa aba comum. Por isso:
//     a) enquanto estiver numa mesa, fechar/recarregar a aba pede confirmação ("Sair do site?");
//     b) em tela cheia pelo jogo (botão ⛶ ou F11) o teclado fica "travado" (Keyboard Lock do Chrome/Edge): aí até
//        Ctrl+W vai para o jogo e não fecha nada. Para sair da tela cheia: segure Esc.
// ⚙️ Ajustes → "🛡️ Proteção da aba" liga/desliga (salvo neste navegador).
const STORE = 'vtt:guardTab';
const KEEP = new Set(['KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY']);
const FKEYS = new Set(['F3', 'F6', 'F10']);

const isTyping = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
};

export function guardEnabled() {
  try { return localStorage.getItem(STORE) !== '0'; } catch { return true; }
}
export function setGuardEnabled(on) {
  try { localStorage.setItem(STORE, on ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta sessão */ }
}

export function install(app) {
  let btn = null; // botão ⛶ da barra de cima
  // 1) atalhos que a página PODE segurar
  window.addEventListener('keydown', ev => {
    if (!guardEnabled() || isTyping()) return;
    if (FKEYS.has(ev.code)) { ev.preventDefault(); return; }
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    if (/^(Key[A-Z]|Digit[0-9])$/.test(ev.code) && !KEEP.has(ev.code)) ev.preventDefault();
  }, true);

  // 2a) fechar/recarregar a aba no meio da mesa pede confirmação (o 🚪 "Sair da mesa" e o "Entrar novamente" não)
  window.addEventListener('beforeunload', ev => {
    if (!guardEnabled() || app.leaving || !app.store?.state) return;
    ev.preventDefault();
    ev.returnValue = ''; // navegadores antigos
  });

  // 2b) tela cheia com teclado travado
  const lockKeys = () => {
    if (!document.fullscreenElement || !navigator.keyboard?.lock) return;
    navigator.keyboard.lock().catch(err => console.warn('[proteção] teclado não travou', err));
  };
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) lockKeys();
    else navigator.keyboard?.unlock?.();
    if (btn) btn.classList.toggle('active', !!document.fullscreenElement);
  });
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      lockKeys();
      if (navigator.keyboard?.lock) app.toast('⛶ Tela cheia: Ctrl+W e os outros atalhos do navegador ficam com o jogo. Segure Esc para sair.', 'info', 6000);
    } catch (err) { app.toast('Tela cheia indisponível: ' + (err?.message || err), 'error'); }
  };
  app.toggleFullscreen = toggleFull;
  // F11 do navegador não trava o teclado: troca pela tela cheia do jogo
  window.addEventListener('keydown', ev => {
    if (ev.code !== 'F11' || !guardEnabled() || isTyping()) return;
    ev.preventDefault();
    toggleFull();
  }, true);

  // botão ⛶ na barra de cima (a barra é montada depois dos módulos)
  const addBtn = (tries = 0) => {
    const bar = app.topbar;
    if (!bar || !bar.childElementCount) { if (tries < 50) setTimeout(() => addBtn(tries + 1), 100); return; }
    btn = document.createElement('button');
    btn.className = 'top-btn';
    btn.textContent = '⛶';
    btn.title = 'Tela cheia (F11) — nela o Ctrl+W e os outros atalhos do navegador não fecham a aba. Segure Esc para sair.';
    btn.onclick = () => toggleFull();
    const hide = [...bar.children].find(el => el.title?.startsWith('Esconder interface'));
    bar.insertBefore(btn, hide || null);
  };
  addBtn();

  app.settingsSections?.push({
    title: '🛡️ Proteção da aba (Ctrl+W, F5…)',
    render(el) {
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = guardEnabled();
      cb.onchange = () => setGuardEnabled(cb.checked);
      const row = document.createElement('label'); row.className = 'check-row';
      row.append(cb, ' Proteger a aba: atalhos do navegador ficam com o jogo e fechar/recarregar pede confirmação');
      const hint = document.createElement('div'); hint.className = 'hint';
      hint.textContent = 'Ctrl+W/Ctrl+T/Ctrl+N o navegador não deixa bloquear numa aba comum (vai pedir confirmação para fechar). Em tela cheia pelo jogo (⛶ ou F11) eles também ficam com o jogo; segure Esc para sair da tela cheia.';
      el.append(row, hint);
    },
  });
}
