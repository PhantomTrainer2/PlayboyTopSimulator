// V8 (2.4a) — Contêineres (baú, caixão, sarcófago): menu "Conteúdo" do mestre e efeitos de armadilha/surpresa.
// O conteúdo 3D dentro do recipiente é montado por inventory/contents.js (a partir da primitiva, ao abrir). As regras e
// gatilhos (refém, vampiro, mímico, armadilha) ficam no servidor: server/mods/containers.js (container.fill).
const OPTIONS = [
  ['gold', '🪙', 'Ouro / Moedas'],
  ['bones', '🦴', 'Ossos / Esqueleto'],
  ['corpse', '⚰️', 'Cadáver'],
  ['person', '🧍', 'Pessoa viva'],
  ['hostage', '🧎', 'Refém'],
  ['vampire', '🧛', 'Vampiro'],
  ['treasure', '💎', 'Tesouros / Artefatos'],
  ['arms', '⚔️', 'Armas / Itens'],
  ['trap', '🪤', 'Armadilha (2d6 perfurante, uma vez)'],
  ['mimic', '👹', 'Mímico (vira monstro ao abrir)'],
  ['empty', '🫙', 'Vazio'],
];
const LABEL = Object.fromEntries(OPTIONS.map(([id, , l]) => [id, l]));
const FILLABLE = /^(pack:(chest|coffin|sarcophagus)|chest)$/;

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');

  // pré-carrega (no ócio, depois que o jogo assentou) os módulos do item no chão e do conteúdo dos recipientes: o 1º item largado /
  // 1º baú aberto não paga a análise desses arquivos no meio do jogo
  const preload = () => { for (const m of ['../inventory/itemModels.js', '../books/examine.js', '../vehicles/cargo.js', '../inventory/contents.js', '../engine/weapons.js']) import(m).catch(() => { }); };
  setTimeout(() => (window.requestIdleCallback || (f => setTimeout(f, 200)))(preload), 15000);

  const fillable = e => e?.kind === 'prop' && (FILLABLE.test(String(e.primitive || '')) || e.interact?.type === 'chest');

  // ---- menu do mestre: Conteúdo ▸
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!st.isGM || !fillable(e)) return null;
    const cur = e.container?.fill;
    const out = [{ header: `📦 Conteúdo${cur ? ` — agora: ${LABEL[cur] || cur}` : ''}` }];
    for (const [id, icon, label] of OPTIONS) {
      out.push({
        icon, label: `${label}${cur === id ? ' ✓' : ''}`,
        action: () => app.socket.request('container.fill', { sceneId: st.viewSceneId, id: e.id, category: id })
          .then(r => app.toast(`📦 Conteúdo: ${r?.label || label}${r?.items ? ` (${r.items} item(ns))` : ''}`, 'ok', 2500)).catch(toastErr),
      });
    }
    if (e.container?.trap?.armed) out.push({ icon: '🪤', label: 'Armadilha armada (dispara ao um jogador abrir)', disabled: true, action: () => { } });
    return out;
  });

  // ---- efeitos locais (visíveis para todos)
  app.registerFx?.('cont.trap', fx => {
    const p = fx.position || [0, 0, 0];
    try { app.vfx?.spawn('wood-splinters', { position: p, scale: 0.9 }); } catch { }
    app.audio?.playOneShot('metal-hit', { position: p, volume: 0.9 });
    app.audio?.playOneShot('wood-hit', { position: p, volume: 0.7 });
    app.cameras?.shake?.(0.08, 0.3);
  });
  app.registerFx?.('cont.spawn', fx => {
    const p = fx.position || [0, 0, 0];
    try { app.vfx?.spawn('smoke', { position: p, scale: fx.mimic ? 1.2 : 0.7 }); } catch { }
    app.audio?.playOneShot(fx.mimic ? 'wood-break' : 'door-open', { position: p, volume: 0.8 });
    if (fx.mimic) app.cameras?.shake?.(0.06, 0.25);
  });
}
