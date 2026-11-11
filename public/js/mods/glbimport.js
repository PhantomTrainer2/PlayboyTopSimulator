// V7 (item 46, pedido Z): modelo 3D pronto (GLB/VRM) como alternativa ao personagem procedural.
// Pontos de entrada: botão "Modelo 3D pronto" no criador de personagens (app.characters.creatorExtensions, ao lado
// de "Importar PNG") e item no botão direito (token: trocar por modelo; chão: novo personagem com modelo).
// A lógica fica em characters/import/glbImport.js; aqui só se liga ao app (app.glbImport).
import { openLibrary, applyModel, importFile, prewarm, MODEL_FOLDER } from '../characters/import/glbImport.js';

export function install(app) {
  app.glbImport = {
    open: opts => openLibrary(app, opts),
    apply: (asset, opts) => applyModel(app, asset, opts),
    importFile: (file, opts) => importFile(app, file, opts),
  };

  // modelo novo na biblioteca (chega a todos pelo broadcast de assets): pré-compila em segundo plano
  const seen = new Set();
  app.store.on?.('assets', () => {
    for (const a of app.store.state?.assets || []) {
      if (a.type !== 'model' || a.folder !== MODEL_FOLDER || seen.has(a.id)) continue;
      seen.add(a.id);
      setTimeout(() => prewarm(app, a), 1200);
    }
  });

  const ext = {
    icon: '📦', label: 'Modelo 3D pronto', title: 'Usar um modelo 3D (GLB) da mesa; o mestre importa novos',
    onClick: ctx => {
      if (ctx?.readOnly) { app.toast?.('🔒 Aparência travada pelo mestre.', 'error'); return; }
      openLibrary(app, { tokenId: ctx?.tokenId || null, actorId: ctx?.actorId || null, close: () => ctx?.close?.() });
    },
  };
  const addExt = () => { const L = app.characters?.creatorExtensions; if (Array.isArray(L)) { if (!L.includes(ext)) L.push(ext); return true; } return false; };
  if (!addExt()) { let n = 0; const iv = setInterval(() => { if (addExt() || ++n > 40) clearInterval(iv); }, 250); }

  app.contextMenuProviders.push(({ entity, point }) => {
    const st = app.store;
    if (!st?.state || st.isSpectator) return [];
    if (entity) {
      if (entity.kind !== 'token' || !st.ownsEntity(entity)) return [];
      if (app.perms?.canCustomize && !app.perms.canCustomize(entity)) return [];
      return [{ icon: '📦', label: 'Trocar por modelo 3D', action: () => openLibrary(app, { tokenId: entity.id }) }];
    }
    if (!point || Array.isArray(app.characters?.creatorExtensions)) return [];
    if (!st.isGM && (st.state.settings?.allowPlayerTokens === false || !st.myActor?.())) return [];
    return [{ icon: '📦', label: 'Novo personagem com modelo 3D aqui', action: () => openLibrary(app, { position: point.toArray() }) }];
  });
}
