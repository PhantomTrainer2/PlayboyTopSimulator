// Visual dos itens (pacote I): partículas coloridas ao beber/comer/poção, aura enquanto o efeito dura,
// vapor/fumaça e chiado ao cozinhar. Tratadores de fx sincronizados (o servidor manda 'item.fx' e 'item.cook').
import * as THREE from 'three';
import { playItemSound } from './sounds.js';
import { playG } from '../build/sounds.js';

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

  // V8 (2.4e): panela explodiu (algo não comestível) — fumaça preta, fuligem, estrondo e comida/panela voando (emojis em sprites)
  const emojiTex = new Map();
  const texOf = ch => {
    let t = emojiTex.get(ch);
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.font = '46px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 36);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true;
    emojiTex.set(ch, t);
    return t;
  };
  const flying = [];
  app.registerFx('item.boom', fx => {
    const p = fx.position;
    if (!p) return;
    const r = Math.max(0.5, fx.radius || 2.5);
    const top = [p[0], p[1] + 0.9, p[2]];
    app.vfx.spawn('smoke', { position: top, color: '#1b1b1d', duration: 2.6, scale: 1.2 + r * 0.25 });
    app.vfx.spawn('smoke', { position: [p[0], p[1] + 0.5, p[2]], color: '#3a3a3e', duration: 1.8, scale: 0.8 + r * 0.2 });
    app.vfx.spawn('sparkles', { position: top, color: '#ffb347', duration: 0.6, scale: 1.1 });
    if (fx.harm) app.vfx.spawn('explosion', { position: top, scale: Math.min(1.6, 0.35 + r * 0.25), duration: 0.9 });
    playG(app, 'kitchen-boom', { position: top, volume: 1, refDistance: 3, maxDistance: 60 });
    const cam = app.engine?.camera?.position;
    if (cam && Math.hypot(cam.x - p[0], cam.z - p[2]) < 14) app.cameras?.shake?.(0.12, 0.45);
    // a comida e a panela voam
    const emo = [...(fx.icons || []), '🍳', '🥘', '🍲', '🥄', '🔩', '🍖', '🥕'].slice(0, 14);
    const group = (flying._g ||= (() => { const g = new THREE.Group(); g.name = 'boom-debris'; Object.assign(g.userData, { noPick: true, helper: false }); app.engine.scene.add(g); return g; })());
    for (let i = 0; i < emo.length; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texOf(emo[i]), transparent: true, depthWrite: false, toneMapped: false }));
      sp.scale.setScalar(0.3 + Math.random() * 0.25);
      sp.position.set(top[0], top[1], top[2]);
      sp.userData.noPick = true;
      const a = Math.random() * 6.283, v = 1.5 + Math.random() * 2.8;
      group.add(sp);
      flying.push({ sp, vx: Math.cos(a) * v, vy: 3.2 + Math.random() * 3.5, vz: Math.sin(a) * v, spin: (Math.random() - 0.5) * 9, life: 1.7 + Math.random() * 0.9, t: 0, floor: p[1] + 0.12 });
    }
  });
  app.frameHooks.push(dt => {
    if (!flying.length) return;
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.t += dt; f.vy -= 9.8 * dt;
      f.sp.position.x += f.vx * dt; f.sp.position.y += f.vy * dt; f.sp.position.z += f.vz * dt;
      if (f.sp.position.y < f.floor) { f.sp.position.y = f.floor; f.vy = Math.abs(f.vy) > 1.2 ? -f.vy * 0.35 : 0; f.vx *= 0.6; f.vz *= 0.6; f.spin *= 0.5; }
      f.sp.material.rotation += f.spin * dt;
      f.sp.material.opacity = Math.min(1, Math.max(0, (f.life - f.t) * 2));
      if (f.t >= f.life) { f.sp.removeFromParent(); f.sp.material.dispose(); flying.splice(i, 1); }
    }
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
