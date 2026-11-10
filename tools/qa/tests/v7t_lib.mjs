// V7 pacote T — ajudantes: gerar um mapa de terror como o diálogo (T_HELPERS do T1 da V5) e achar/olhar coisas nele.
export { T_HELPERS } from './v5t_lib.mjs';
export { D_HELPERS } from './v6d_lib.mjs';

/** JS para mainEval: window.__h com consultas da cena (tokens de terror, animação atual do boneco, câmera de perto). */
export const H_HELPERS = `
  window.__h = {
    app: window.vtt,
    toks() { return Object.values(window.vtt.store.scene?.entities || {}).filter(e => e.kind === 'token'); },
    view(id) { return window.vtt.scenes.view(id); },
    anim(id) { const v = window.vtt.scenes.view(id); return v?.custom?.controller?.curAnim || v?.custom?.curAnim || v?.animState || null; },
    async look(p, dist = 4, h = 1.6, ang = 0.6) {
      const app = window.vtt;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(p[0] + Math.sin(ang) * dist, (p[1] || 0) + h, p[2] + Math.cos(ang) * dist);
      app.cameras.controls.target.set(p[0], (p[1] || 0) + 0.8, p[2]); app.cameras.controls.update();
      for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r));
      await new Promise(r => setTimeout(r, 700));
    },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
  };
`;
