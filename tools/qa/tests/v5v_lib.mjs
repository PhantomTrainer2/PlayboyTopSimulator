// Ajudantes dos testes do pacote V (modo criativo): posição na tela de uma entidade e escolha de um pixel que o
// clique do modo criativo realmente acerta.
export const V_HELPERS = `
  window.__v = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async frames(n = 10) { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); },
    /** Ponto de mira de uma entidade (mundo). */
    aim(e) {
      if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + Math.min(1.4, (e.height ?? 3) * 0.5), (e.a[1] + e.b[1]) / 2];
      const p = e.position;
      if (e.kind === 'prop' && /^tree/.test(e.primitive || '')) return [p[0], p[1] + 1.2, p[2]];
      if (e.kind === 'token') return [p[0], p[1] + 0.8, p[2]];
      if (e.kind === 'light') return [p[0], p[1], p[2]];
      return [p[0], p[1] + 0.35, p[2]];
    },
    /** Câmera olhando para a entidade (de cima, inclinada). */
    look(e, dist = 9, h = 7) {
      const app = window.vtt; const [x, y, z] = this.aim(e);
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(x + dist * 0.55, y + h, z + dist);
      app.cameras.controls.target.set(x, y, z); app.cameras.controls.update();
    },
    /** Pixel (coordenadas da página) onde o pick do modo criativo acerta a entidade; procura em volta do centro. */
    async screenOf(id) {
      const app = window.vtt; const T = await import('three');
      await this.frames(3);
      const e = app.store.entity(id); const rect = app.interaction.dom.getBoundingClientRect();
      const w = new T.Vector3(...this.aim(e)).project(app.engine.camera);
      const cx = rect.left + (w.x + 1) / 2 * rect.width, cy = rect.top + (1 - w.y) / 2 * rect.height;
      for (const [dx, dy] of [[0, 0], [0, 6], [0, -6], [6, 0], [-6, 0], [0, 14], [0, -14], [12, 8], [-12, 8], [0, 24], [0, -24], [20, 0], [-20, 0]]) {
        const x = cx + dx, y = cy + dy;
        const ndc = new T.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
        const hit = app.creative.pick(ndc, { full: true });
        if (hit?.id === id) return { x, y, ok: true };
      }
      return { x: cx, y: cy, ok: false };
    },
    /** Primeira entidade (que passa no filtro) que o clique consegue acertar sem nada na frente. */
    async findVisible(filter, max = 40) {
      const list = Object.values(window.vtt.store.scene.entities).filter(filter).slice(0, max);
      for (const e of list) {
        this.look(e); await this.frames(4);
        const s = await this.screenOf(e.id);
        if (s.ok) return e.id;
      }
      return null;
    },
  };
`;
