// V5 (pacote X, pedido 7) — ✏️ Desenhar mapa (estilo Dungeon Alchemist). Só instala app.mapDraw; a prancheta
// (ui/mapDraw.js) e o gerador (build/fromDrawing.js) carregam na primeira abertura — nada custa na entrada da mesa nem
// por quadro. Botões no diálogo 🏗️ Construir: "✏️ Desenhar mapa" e "🖍️ Desenhar sobre o mapa atual".
//   app.mapDraw = { open(opts), close(), isOpen, current (último desenho, até recarregar), api() → módulo da prancheta }
export function install(app) {
  let mod = null;
  const load = async () => (mod ||= await import('../ui/mapDraw.js'));
  app.mapDraw = {
    current: null,
    async open(opts = {}) {
      if (!app.store.isGM) { app.toast('Só o mestre desenha mapas.', 'info'); return; }
      try { (await load()).openMapDraw(app, opts); }
      catch (err) { console.error('[desenho]', err); app.toast('Não deu para abrir a prancheta: ' + err.message, 'error'); }
    },
    close() { mod?.closeMapDraw(); },
    get isOpen() { return !!mod?.isOpen(); },
    api: () => mod,
  };
}
