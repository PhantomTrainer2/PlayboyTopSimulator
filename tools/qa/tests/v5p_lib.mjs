// Ajudantes do pacote P (V5): os do pacote F + câmera olhando para a frente de um objeto e espera de objetos prontos.
import { F_HELPERS } from './v5f_lib.mjs';
export const P_HELPERS = F_HELPERS + `
  Object.assign(window.__f, {
    ents(pred) { return Object.values(window.vtt.store.scene.entities).filter(pred); },
    byPrim(p) { return this.ents(e => e.primitive === 'pack:' + p); },
    /** câmera na frente (+Z local) do objeto: dist (m), altura h, alvo a lift m do chão */
    look(e, dist = 3, h = 1.7, lift = 1, sideways = 0) {
      const r = e.rotation?.[1] || 0, fx = Math.sin(r), fz = Math.cos(r), sx = Math.cos(r), sz = -Math.sin(r);
      const p = e.position;
      this.cam(p[0] + fx * dist + sx * sideways, (p[1] || 0) + h, p[2] + fz * dist + sz * sideways + 0.001, p[0], (p[1] || 0) + lift, p[2]);
    },
    async ready(ms = 20000) {
      const app = window.vtt, t0 = performance.now();
      while (performance.now() - t0 < ms) {
        const props = Object.values(app.store.scene.entities).filter(e => e.kind === 'prop');
        const pending = props.filter(e => { const v = app.scenes.view(e.id); return v && !v.content; }).length;
        if (!pending) return true;
        await this.sleep(300);
      }
      return false;
    },
    /** veste NPCs sem mídia com bonecos aleatórios (como o diálogo do gerador faz) */
    async dress(max = 14) {
      const app = window.vtt, st = app.store;
      const C = await import('/js/characters/catalog.js');
      const list = Object.values(st.scene.entities).filter(e => e.kind === 'token' && !e.media?.recipe).slice(0, max);
      for (const e of list) await st.updateEntity(e.id, { media: { type: 'doll', recipe: { ...C.randomRecipe((e.npc?.seed || 7) % 1e6, e.npc?.era ? { era: e.npc.era } : {}), name: e.name } } });
      return list.length;
    },
    /** desenhos e triângulos de UM quadro inteiro (todos os passes) */
    async drawn() {
      const R = window.vtt.engine.renderer; R.info.autoReset = false; R.info.reset();
      await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
      const out = { calls: R.info.render.calls, tris: R.info.render.triangles };
      R.info.autoReset = true; return out;
    },
    errors: [],
  });
  window.addEventListener('error', ev => window.__f.errors.push(String(ev.message)));
`;
