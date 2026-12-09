// V8 (H2, 8.2.2 + 8.2.3) — Mapas de terror "Vila assombrada" e "Cidade fantasma" (Pripyat). Importar este módulo registra os dois tipos de mapa
// por cima dos antigos (build/horrorVillageV8.js, build/ghostCity.js) e os objetos novos (build/horrorProps3.js: primitivas pack:h3-*), de modo que mapas
// salvos e mapas novos funcionam em todo cliente. Chaves de segurança (teste A/B sem recarregar): `globalThis.__legacyHorrorVillage = true` volta à vila
// antiga; no diálogo, o estilo "Neblina / noite (antigo)" da cidade fantasma devolve o clima de antes.
//
// Janelas que apagam: as janelas distantes da vila assombrada (primitiva pack:h3-gwin, painel emissivo HDR sem luz real) APAGAM quando um personagem
// de jogador chega a menos de ~14 m e voltam a acender quando ele se afasta de ~20 m (histerese). A checagem roda a ~4 Hz (não por quadro) sobre uma
// lista em cache, sem alocar; liga/desliga só `root.visible` (nunca troca de material nem de programa de shader). Nada vai ao servidor.
import '../build/horrorProps3.js';
import '../build/horrorVillageV8.js';
import '../build/ghostCity.js';

const NEAR = 14, FAR = 20, PERIOD = 0.25;
const GLOW = 'pack:h3-gwin';

export function install(app) {
  const st = app.store;
  let dirty = true, acc = 0, lastBuild = 0;
  const glows = [], toks = [];   // glows: { id, x, z } (reconstruído só quando entram/saem entidades); toks: reaproveitado a cada checagem
  const state = new Map();       // id → aceso? (true = aceso)
  const rebuild = now => {
    glows.length = 0; lastBuild = now;
    const ents = st.scene?.entities;
    if (ents) for (const k in ents) { const e = ents[k]; if (e.kind === 'prop' && e.primitive === GLOW && e.position) glows.push({ id: e.id, x: e.position[0], z: e.position[2] }); }
    for (const id of state.keys()) if (!glows.some(g => g.id === id)) state.delete(id);
    dirty = false;
  };
  const mark = () => { dirty = true; };
  app.scenes?.on?.('loaded', mark); app.scenes?.on?.('entity.added', e => { if (e?.primitive === GLOW) mark(); }); app.scenes?.on?.('entity.removed', (id, kind) => { if (kind === 'prop') mark(); });
  st.on?.('view.scene', () => { state.clear(); mark(); });

  function tick() {
    if (!glows.length) return;
    toks.length = 0;
    const ents = st.scene?.entities;
    if (ents) for (const k in ents) { const e = ents[k]; if (e.kind === 'token' && !e.npc && !e.hxSpawn && !e.hidden && e.disposition !== 'hostile' && e.position) toks.push(e); }
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i];
      let d = 1e18;
      for (let j = 0; j < toks.length; j++) { const p = toks[j].position, dx = p[0] - g.x, dz = p[2] - g.z, dd = dx * dx + dz * dz; if (dd < d) d = dd; }
      const dist = Math.sqrt(d), was = state.has(g.id) ? state.get(g.id) : true, on = was ? dist >= NEAR : dist > FAR;
      state.set(g.id, on);
      const v = app.scenes?.views?.get?.(g.id);
      if (v?.root && v.root.visible !== on) v.root.visible = on;
    }
  }
  app.frameHooks.push(dt => {
    acc += dt;
    if (acc < PERIOD) return;
    acc = 0;
    if (dirty) { const now = performance.now(); if (now - lastBuild < 400) return; rebuild(now); }
    tick();
  });
  app.horrorGlow = { glows, state, tick, rebuild: () => rebuild(performance.now()), NEAR, FAR };
}
