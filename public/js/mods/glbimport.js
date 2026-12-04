// V7 (item 46, pedido Z): modelo 3D pronto (GLB/VRM) como alternativa ao personagem procedural.
// Pontos de entrada: botão "Modelo 3D pronto" no criador de personagens (app.characters.creatorExtensions, ao lado
// de "Importar PNG") e item no botão direito (token: trocar por modelo; chão: novo personagem com modelo).
// A lógica fica em characters/import/glbImport.js; aqui só se liga ao app (app.glbImport).
import { openLibrary, applyModel, importFile, prewarm, MODEL_FOLDER } from '../characters/import/glbImport.js';
import { h, clear } from '../ui/dom.js';

/**
 * Seletor do criador: "Aparência: 🧍 Procedural | 📦 Modelo 3D pronto". Procedural = o boneco 2.5D que o criador
 * já edita (vale com o botão "Aplicar"); Modelo = lista os modelos da mesa e aplica o escolhido ao token/ficha.
 */
function appearancePicker(app, ctx) {
  const st = app.store;
  const ro = !!ctx?.readOnly;
  const cur = (ctx?.tokenId && st.entity?.(ctx.tokenId)?.media) || (ctx?.actorId && st.actor?.(ctx.actorId)?.tokenMedia) || null;
  let mode = cur?.type === 'model' ? 'model' : 'proc';
  const box = h('div.glb-pick', { style: { display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px', boxSizing: 'border-box' } });
  const modes = h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } });
  const panel = h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } });
  const note = h('div', { style: { fontSize: '11px', opacity: 0.75 } });
  function paint() {
    clear(modes); clear(panel);
    modes.append(
      h('b', { style: { fontSize: '12px' } }, 'Aparência:'),
      h(mode === 'proc' ? 'button.primary' : 'button', { disabled: ro, onclick: () => { mode = 'proc'; paint(); } }, '🧍 Procedural'),
      h(mode === 'model' ? 'button.primary' : 'button', { disabled: ro, onclick: () => { mode = 'model'; paint(); } }, '📦 Modelo 3D pronto'));
    if (mode === 'proc') {
      note.textContent = cur?.type === 'model'
        ? 'Hoje o token usa um modelo 3D. Ajuste o boneco e clique em "Aplicar" para voltar ao procedural.'
        : 'Boneco 2.5D (o padrão). Ajuste o personagem e clique em "Aplicar".';
      return;
    }
    const models = (st.state.assets || []).filter(a => a.type === 'model' && a.folder === MODEL_FOLDER).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const sel = h('select', { title: 'Modelos 3D da mesa', disabled: ro || !models.length }, models.map(a => h('option', { value: a.id }, a.name)));
    const use = h('button.primary', {
      disabled: ro || !models.length, title: 'Aplica o modelo ao personagem (fecha o criador)',
      onclick: async () => {
        const a = models.find(x => x.id === sel.value);
        if (!a) return;
        try { await applyModel(app, a, { tokenId: ctx?.tokenId || null, actorId: ctx?.actorId || null }); app.toast('📦 Modelo aplicado.', 'ok'); ctx?.close?.(); }
        catch (err) { app.toast(err.message || String(err), 'error', 6000); }
      },
    }, 'Usar este modelo');
    const manage = h('button', {
      disabled: ro, onclick: () => openLibrary(app, { tokenId: ctx?.tokenId || null, actorId: ctx?.actorId || null, close: () => ctx?.close?.() }),
    }, st.isGM ? '📦 Importar / gerenciar' : '📦 Ver modelos');
    panel.append(sel, use, manage);
    note.textContent = models.length
      ? 'O modelo substitui o boneco. Os modelos ficam na mesa para todos os tokens.'
      : (st.isGM ? 'Nenhum modelo na mesa ainda. Importe um .glb (até 25 MB).' : 'O mestre ainda não importou modelos 3D.');
  }
  box.append(modes, panel, note);
  paint();
  return box;
}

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

  // V7 (Z): seletor "Aparência: Procedural | Modelo 3D pronto" no criador (ctx de creatorExtensions.render)
  const ext = { icon: '📦', label: 'Aparência', title: 'Aparência do personagem: boneco procedural ou modelo 3D da mesa', render: ctx => appearancePicker(app, ctx) };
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
    if (!st.isGM) return []; // V8 (1.3a): só o mestre cria personagem novo (o servidor também recusa)
    return [{ icon: '📦', label: 'Novo personagem com modelo 3D aqui', action: () => openLibrary(app, { position: point.toArray() }) }];
  });
}
