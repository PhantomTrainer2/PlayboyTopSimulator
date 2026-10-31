// Visual dos itens (pacote I): partículas coloridas ao beber/comer/poção, aura enquanto o efeito dura,
// vapor/fumaça e chiado ao cozinhar. Tratadores de fx sincronizados (o servidor manda 'item.fx' e 'item.cook').
import { playItemSound } from './sounds.js';

const VFX = { heal: 'heal', regen: 'sparkles', buff: 'sparkles', vision: 'sparkles', cure: 'heal', sober: 'sparkles', poison: 'poison', debuff: 'smoke', damage: 'blood', drunk: 'sparkles' };

export function installEffects(app) {
  const st = app.store;
  const posOf = id => {
    const v = app.scenes.view(id);
    if (v) return [v.displayPos.x, v.displayPos.y, v.displayPos.z];
    return st.entity(id)?.position || null;
  };

  app.registerFx('item.fx', fx => {
    const p = posOf(fx.id);
    if (!p) return;
    const type = VFX[fx.kind] || 'sparkles';
    if (fx.small) {
      app.vfx.spawn('sparkles', { position: p, color: fx.color, scale: 0.7, duration: 0.25 });
      if (fx.text) app._floatText?.([p[0], p[1] + 2.1, p[2]], fx.text, fx.kind === 'regen' ? '#4dff88' : '#ff4d4d');
      return;
    }
    app.vfx.spawn(type, { position: p, color: fx.color, scale: 0.8, duration: type === 'smoke' ? 0.8 : 0.9 });
    if (fx.kind === 'poison' || fx.kind === 'debuff') app.vfx.spawn('sparkles', { position: p, color: fx.color, scale: 0.6, duration: 0.4 });
  });

  app.registerFx('item.cook', fx => {
    const p = fx.position;
    if (!p) return;
    app.vfx.spawn('smoke', { position: [p[0], p[1] + 0.6, p[2]], color: fx.failed ? '#7a9a3a' : '#e9e9ee', duration: 1.4, scale: 0.6 });
    if (fx.failed) app.vfx.spawn('poison', { position: p, color: '#8fbf3f', duration: 1 });
    else app.vfx.spawn('sparkles', { position: [p[0], p[1] + 0.3, p[2]], color: '#ffcf70', duration: 0.5, scale: 0.7 });
    playItemSound(app, 'sizzle', { position: p, volume: 0.8 });
  });

  // aura: enquanto o efeito durar, faíscas da cor da poção de vez em quando (barato: 1 efeito por ~1,6 s)
  const withFx = new Set();
  const scan = () => { withFx.clear(); for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'token' && e.itemFx?.length) withFx.add(e.id); };
  st.on('load', scan);
  st.on('view.scene', scan);
  st.on('entity.updated', (sid, e, ch) => { if (sid === st.viewSceneId && ch && 'itemFx' in ch) { if (e.itemFx?.length) withFx.add(e.id); else withFx.delete(e.id); } });
  st.on('entity.created', (sid, e) => { if (e?.itemFx?.length) withFx.add(e.id); });
  st.on('entity.deleted', (sid, ids) => { for (const id of ids || []) withFx.delete(id); });
  let acc = 0;
  app.frameHooks.push(dt => {
    if (!withFx.size) return;
    acc += dt;
    if (acc < 1.6) return;
    acc = 0;
    const now = app.socket.serverNow();
    for (const id of withFx) {
      const e = st.entity(id);
      const list = (e?.itemFx || []).filter(f => f.until > now);
      if (!list.length) continue;
      const v = app.scenes.view(id);
      if (!v || v.root.visible === false) continue;
      const f = list[Math.floor(Math.random() * list.length)];
      app.vfx.spawn(f.kind === 'poison' ? 'poison' : 'sparkles', { position: [v.displayPos.x, v.displayPos.y, v.displayPos.z], color: f.color, scale: 0.55, duration: 0.3 });
    }
  });
}
