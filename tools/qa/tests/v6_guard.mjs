// V6 item 9 — proteção da aba: Ctrl+letra fora de campo de texto não vai para o navegador (Ctrl+C/V/X/Z/Y e AltGr
// continuam); recarregar/fechar no meio da mesa pede confirmação ("beforeunload"); botão ⛶ na barra; agachar no Ctrl ok.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt;
    const key = (code, o = {}, target = window) => { const ev = new KeyboardEvent('keydown', { code, key: code.replace('Key', '').toLowerCase(), cancelable: true, bubbles: true, ...o }); target.dispatchEvent(ev); return ev.defaultPrevented; };
    const out = {
      ctrlW: key('KeyW', { ctrlKey: true }), ctrlS: key('KeyS', { ctrlKey: true }), ctrlD: key('KeyD', { ctrlKey: true }), ctrlP: key('KeyP', { ctrlKey: true }), ctrl1: key('Digit1', { ctrlKey: true }), f3: key('F3', {}),
      ctrlC: key('KeyC', { ctrlKey: true }), ctrlZ: key('KeyZ', { ctrlKey: true }), // (o "desfazer" do próprio jogo segura o Ctrl+Z) altGrQ: key('KeyQ', { ctrlKey: true, altKey: true }), plainW: key('KeyW'),
    };
    const inp = document.createElement('input'); document.body.append(inp); inp.focus();
    out.inputCtrlS = key('KeyS', { ctrlKey: true }, inp); inp.remove();
    const bu = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };
    out.unload = bu();
    app.leaving = true; out.unloadLeaving = bu(); app.leaving = false;
    localStorage.setItem('vtt:guardTab', '0'); out.unloadOff = bu(); out.ctrlSOff = key('KeyS', { ctrlKey: true }); localStorage.removeItem('vtt:guardTab');
    out.fullBtn = !![...app.topbar.children].find(b => b.textContent === '⛶');
    out.section = !!app.settingsSections.find(s => s.title.includes('Proteção da aba'));
    out.keyboardLockApi = !!navigator.keyboard?.lock;
    return out;
  `);
  // recarregar de verdade: o diálogo "Sair do site?" aparece (aceito pelo harness) e a mesa volta
  const dialogs = [];
  page.on('dialog', d => dialogs.push(d.type()));
  await page.mouse.click(700, 450);
  await page.keyboard.press('KeyA');
  await page.reload();
  await page.waitForFunction(() => window.vtt?.store?.state, null, { timeout: 60000 }).catch(() => { });
  const back = await mainEval(page, `return !!window.vtt?.store?.state;`);
  await page.screenshot({ path: `${outDir}/guard.png` });
  const o = r.r || {};
  const pass = r.ok && o.ctrlW && o.ctrlS && o.ctrlD && o.ctrlP && o.ctrl1 && o.f3 && !o.ctrlC && !o.altGrQ && !o.plainW && !o.inputCtrlS
    && o.unload && !o.unloadLeaving && !o.unloadOff && !o.ctrlSOff && o.fullBtn && o.section && back.r === true;
  return { r, dialogs, back, pass };
};
