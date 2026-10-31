// Personagens 2.5D (pacote A): mídia de token 'doll' pintada no cliente a partir da receita,
// API app.characters (catálogo de roupas/cabelos/acessórios para guarda-roupa e lojas),
// e ajustes de qualidade/memória em ⚙️ Ajustes.
import { registerMediaType, registerTokenAddon } from '../engine/entities/tokenView.js';
import { DollController, DOLL_POSES, service, prefs, savePrefs, QUALITY_MAX } from '../characters/dollMedia.js';
import { buildApi } from '../characters/index.js';

export function install(app) {
  app.characters = buildApi(app);

  registerMediaType('doll', {
    build(view, media) {
      const ctl = new DollController(app, view, media);
      return {
        texture: ctl.tex,
        tick: (v, dt, t, camera) => ctl.tick(v, dt, t, camera),
        dispose: () => ctl.dispose(),
        controller: ctl,
        isDoll: true,
        poses: DOLL_POSES,
        handlesPose: p => DOLL_POSES.includes(p),
      };
    },
  });

  registerTokenAddon({
    // roda depois dos addons dos outros pacotes (instalados antes): placa do nome na altura da cabeça
    tick(view) { view.custom?.controller?.applyPlate(view); },
    update(view, e, changes) {
      const ctl = view.custom?.controller;
      if (!ctl || !changes) return;
      const keys = Object.keys(changes);
      // roupa, arma, membros perdidos (pacote E) e lanterna (pacote I) mudam o desenho
      if (keys.some(k => k.startsWith('outfit') || k.startsWith('equipped') || k.startsWith('limbs') || k.startsWith('gear'))) ctl.markDirty();
      // animação de uma vez sincronizada (token.anim) — o núcleo só conhece as de spritesheet
      if (keys.includes('anim') && e.anim?.name) { view.animState = e.anim.name; view.animTime = 0; view.oneShot = true; }
    },
  });

  // fila de pintura (workers) — 1× por quadro
  app.frameHooks.push(() => { service().pump(4); });

  app.settingsSections.push({
    title: '🧑‍🎨 Personagens 2.5D',
    render(el) {
      const row = (label, input) => { const d = document.createElement('label'); d.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0'; const s = document.createElement('span'); s.textContent = label; s.style.flex = '1'; d.append(s, input); return d; };
      const q = document.createElement('select');
      for (const [v, l] of [['low', 'Baixa (rápida)'], ['medium', 'Média'], ['high', 'Alta']]) { const o = document.createElement('option'); o.value = v; o.textContent = l; o.selected = prefs.quality === v; q.append(o); }
      q.onchange = () => { prefs.quality = q.value; savePrefs(); };
      const mb = document.createElement('input');
      mb.type = 'number'; mb.min = 64; mb.max = 2048; mb.step = 32; mb.value = prefs.budgetMB; mb.style.width = '80px';
      mb.onchange = () => { prefs.budgetMB = Math.max(64, +mb.value || 256); savePrefs(); service().setBudget(prefs.budgetMB); };
      const info = document.createElement('div');
      info.style.cssText = 'font-size:12px;opacity:.7;margin-top:6px';
      const upd = () => { if (!info.isConnected) return; const s = service().info(); info.textContent = `Quadros em cache: ${s.frames} (${s.MB} MB de ${s.budgetMB} MB) · pintados: ${s.painted + s.mainPainted} · média ${s.avgPaintMs} ms · workers: ${s.workers}`; setTimeout(upd, 1000); };
      el.append(row('Qualidade dos personagens (resolução máx. ' + QUALITY_MAX[prefs.quality] + ' px)', q), row('Memória para quadros (MB)', mb), info);
      upd();
    },
  });
}
