// Pacote E — Destruição, armas e gore (cliente). Ver server/mods/destruction.js para as regras autoritativas.
//   app.blood = { splatter(position, {amount, direction}), pool(tokenId), wound(tokenId, at, kind), hit(tokenId, opts), clearWounds, clearAll }
//   app.destruction = { damage, explode, detonate, ignite, extinguish, repair, rebuild, profile, hitWindowsAlong, flags, setDismember, setAccuracy }
//   app.gore = { maybeDismember(tokenId, info), sever(tokenId, limb), restore(tokenId), spurt(origin, dir, n) }
//   app.gunSounds = { play(name, pos, opts), reload(def, pos, opts), prewarm(names), envAt(pos) }
//   app.bloodText = { edit(id), place(point, normal, params), render(params), fonts }
//   app.arms.ordnance = { showPreview, hidePreview } (prévia do arremesso no modo ação)
import * as THREE from 'three';
import { registerEntityKind } from '../shared/entities.js';
import { registerViewClass } from '../engine/sceneManager.js';
import { makeDecalView, warmDecals } from '../destruction/decals.js';
import { installWarm, moldMaterial, moldObjectVariants } from '../destruction/warm.js';
import { windowCrackMaterial } from '../engine/entities/windowView.js';
import { Debris, CollapseFx, DoorFx, RubbleView, playExplosion } from '../destruction/fx.js';
import { FireSystem } from '../destruction/fire.js';
import { installWounds } from '../destruction/wounds.js';
import { installBlood } from '../destruction/blood.js';
import { installUi } from '../destruction/ui.js';
import { propProfile, onWall } from '../destruction/rules.js';
import { installGunSounds } from '../destruction/gunsounds.js';
import { TrailFx, installOrdnance } from '../destruction/ordnance.js';
import { installLimbs } from '../destruction/limbs.js';
import { PaintView, installPaint, warmPaint } from '../destruction/paint.js';
import { installBloodText } from '../destruction/bloodtext.js';
import { warmWounds } from '../destruction/wounds.js';

export function install(app) {
  registerEntityKind('decals', () => ({ name: 'Sangue e marcas', list: [], n: 0, cfg: {} }), 'Sangue e marcas');
  registerEntityKind('rubble', () => ({ name: 'Entulho', footprint: null, y: 0, height: 1, seed: 1, palette: ['#8b8178'], groupId: null, count: 200 }), 'Entulho');
  registerEntityKind('paint', () => ({ name: 'Pintura (spray)', dots: [], n: 0 }), 'Pintura (spray)');
  registerViewClass('decals', makeDecalView(app));
  registerViewClass('rubble', RubbleView);
  registerViewClass('paint', PaintView);

  const debris = new Debris(app.engine.scene);
  const collapse = new CollapseFx(app, debris);
  const doors = new DoorFx(app, debris);
  const fire = new FireSystem(app);
  const trails = new TrailFx(app);
  installGunSounds(app);
  installWounds(app);
  installBlood(app, { trails, debris });
  installUi(app);
  app.destruction._flash = (pos, s) => fire.flash(pos, s);
  app.destruction._debris = debris;
  app.destruction._collapse = collapse;
  app.destruction._fire = fire;
  app.gore = installLimbs(app, { drops: app.blood._drops, trails, debris });
  const ord = installOrdnance(app, { trails, flash: (pos, s) => fire.flash(pos, s) });
  if (app.arms) app.arms.ordnance = ord;
  app.destruction.spray = installPaint(app); // { tool, opt } — opções da ferramenta 🎨
  installBloodText(app);
  // pré-compilação dos shaders do pacote (pedido 59): moldes de tudo que só aparece em jogo
  moldObjectVariants();
  warmDecals();
  warmPaint();
  warmWounds();
  moldMaterial(windowCrackMaterial(), { instanced: true });
  moldMaterial(windowCrackMaterial());
  installWarm(app);

  app.registerFx('destr.boom', fx => { if (fx.p) playExplosion(app, debris, fx); });
  app.registerFx('destr.collapse', fx => { if (fx.fp) collapse.play(fx); });

  // ------------------------------------------------------------ reações locais a mudanças de estado
  const st = app.store;
  const cache = new Map(); // id → estado anterior relevante (o store altera a entidade no lugar)
  const snap = e => ({ state: e.state, hp: e.hp, glassHp: e.glassHp, burn: e.burn ? e.burn.t0 : 0, wreck: e.wreck?.s || null });
  const fill = () => { cache.clear(); for (const e of Object.values(st.scene?.entities || {})) if (['door', 'window', 'prop', 'wall'].includes(e.kind)) cache.set(e.id, snap(e)); };
  st.on('load', fill);
  st.on('view.scene', fill);
  st.on('entity.created', (sid, e) => { if (sid === st.viewSceneId) cache.set(e.id, snap(e)); });
  const jitter = new Map();
  // V8 (2.3a): poste/semáforo/cerca que tomba (wreck 'toppled'): anima a queda (~0,65 s) com som e poeira; o estado final é do próprio
  // PropView (também após recarregar a página). Mesma animação em todos os clientes (disparada pela mudança de estado).
  const topples = new Map();
  function startTopple(e, view) {
    if (typeof view._applyTopple !== 'function' || !view.content) return;
    view._tk = 0; view._applyTopple();
    const box = new THREE.Box3().setFromObject(view.content);
    const h = box.isEmpty() ? 3 : Math.max(0.6, box.max.y - box.min.y);
    const cls = propProfile(e).cls;
    app.audio?.playOneShot(cls === 'wood' ? 'wood-break' : 'metal-hit', { position: [e.position[0], e.position[1] + 0.8, e.position[2]], volume: 0.5, rate: 0.6 });
    topples.set(e.id, { t: 0, dur: 0.65, h, cls });
  }
  function landTopple(v, T) {
    const e = v.e, d = e.wreck?.dir || [1, 0];
    const x = e.position[0] + d[0] * T.h * 0.8, z = e.position[2] + d[1] * T.h * 0.8, y = e.position[1] + 0.2;
    app.vfx.spawn('dust-impact', { position: [x, y, z], color: '#a89f94' });
    app.vfx.spawn('dust-impact', { position: [e.position[0] + d[0] * T.h * 0.4, y, e.position[2] + d[1] * T.h * 0.4], color: '#a89f94' });
    app.audio?.playOneShot(T.cls === 'wood' ? 'wood-break' : 'metal-hit', { position: [x, y, z], volume: 0.9, rate: 0.85 });
    if (app.engine.camera.position.distanceToSquared(v.root.position) < 225) app.cameras.shake?.(0.07, 0.25);
  }
  st.on('entity.updated', (sid, e) => {
    if (sid !== st.viewSceneId || !['door', 'window', 'prop', 'wall'].includes(e.kind)) return;
    const b = cache.get(e.id) || {};
    cache.set(e.id, snap(e));
    const view = app.scenes.view(e.id);
    if (!view) return;
    if (e.kind === 'prop' && e.wreck?.s === 'toppled' && b.wreck !== 'toppled') startTopple(e, view); // V8 (2.3a)
    if (e.burn && b.burn !== e.burn.t0) fire.onChange(e, b.burn ? { burn: true } : null);
    const mid = e.a ? [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1.1, (e.a[1] + e.b[1]) / 2] : e.position;
    if (e.kind === 'door') {
      if (e.state === 'destroyed' && b.state && b.state !== 'destroyed') doors.topple(view);
      else if (e.state !== 'destroyed' && typeof e.hp === 'number' && typeof b.hp === 'number' ? e.hp < b.hp : (typeof e.hp === 'number' && b.hp === undefined)) {
        app.vfx.spawn('wood-splinters', { position: mid, scale: 0.8, color: e.color });
        app.audio?.playOneShot('wood-hit', { position: mid });
        jitter.set(e.id, 0.3);
      }
    } else if (e.kind === 'window' && e.state === 'destroyed' && b.state !== 'destroyed') {
      // a moldura cai em pedaços (também quando a parede hospedeira é destruída)
      const wy = (e.bottom || 0) + (e.sill ?? 0.9) + (e.height ?? 1.2) / 2;
      const c = new THREE.Vector3(mid[0], wy, mid[2]);
      debris.burst(c, { count: 14, speed: [1.2, 3.2], up: 0.4, size: [0.05, 0.12], color: e.color || '#5b4a3a', floor: e.bottom || 0, planks: 0.9, life: 12 });
      if (b.state !== 'broken') debris.burst(c, { count: 16, speed: [1.5, 4], up: 0.3, size: [0.02, 0.06], color: '#cfe8ff', floor: e.bottom || 0, planks: 0, life: 6 });
    } else if (e.kind === 'window' && e.state !== 'broken' && e.state !== 'destroyed' && typeof e.glassHp === 'number' && (b.glassHp === undefined || e.glassHp < b.glassHp)) {
      app.audio?.playOneShot('glass', { position: mid, volume: 0.25 });
    } else if (e.kind === 'prop' && e.wreck && e.wreck.s !== b.wreck && (e.wreck.s === 'broken' || e.wreck.s === 'crushed')) {
      const p = propProfile(e);
      const box = view.content ? new THREE.Box3().setFromObject(view.content) : null;
      const c = box && !box.isEmpty() ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(e.position[0], e.position[1] + 0.5, e.position[2]);
      const size = box && !box.isEmpty() ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
      let col = '#7a5634';
      view.content?.traverse(o => { if (o.isMesh && o.material?.color && col === '#7a5634') col = '#' + o.material.color.getHexString(); });
      debris.burst(c, { count: Math.round(Math.min(40, 8 + size.x * size.y * size.z * 10)), speed: [1.2, 3.5], size: [0.05, Math.min(0.3, 0.08 + size.length() * 0.06)], color: col, floor: e.position[1], planks: p.cls === 'wood' ? 0.6 : 0.1, life: 14 });
      app.vfx.spawn(p.cls === 'wood' ? 'wood-splinters' : p.cls === 'metal' ? 'metal-sparks' : 'stone-debris', { position: c.toArray(), scale: 1.2 });
      app.vfx.spawn('dust-impact', { position: [c.x, e.position[1] + 0.2, c.z], color: '#a89f94' });
      app.audio?.playOneShot(p.cls === 'wood' ? 'wood-break' : p.cls === 'metal' ? 'metal-hit' : 'rubble', { position: c.toArray(), volume: 0.8 });
    }
  });

  // batente de porta sem parede (a parede caiu): some também — nada fica "flutuando" no lugar da parede
  let orphanT = 0;
  const hideOrphans = () => {
    for (const v of app.scenes.viewsOf('door')) {
      const e = v.e;
      if (e.state !== 'destroyed') { if (v._orphanHidden) { v._orphanHidden = false; v.root.visible = true; for (const hd of v._handles || []) hd?.setVisible?.(true); } continue; }
      let gone = !!e.frameGone;
      if (!gone) {
        const host = app.scenes.viewsOf('wall').map(w => w.e).find(w => onWall(e, w));
        gone = !host || host.state === 'destroyed';
      }
      if (gone) { v._orphanHidden = true; v.root.visible = false; for (const hd of v._handles || []) hd?.setVisible?.(false); }
    }
  };
  app.frameHooks.push((dt, t) => {
    if (!st.state) return;
    if ((orphanT += dt) > 0.5) { orphanT = 0; hideOrphans(); }
    debris.update(dt);
    if (topples.size) {
      for (const [id, T] of topples) {
        const v = app.scenes.view(id);
        if (!v?.e || v.e.wreck?.s !== 'toppled') { topples.delete(id); continue; }
        T.t += dt;
        const k = Math.min(1, T.t / T.dur);
        v._tk = k * k; // acelera como uma queda
        v._applyTopple();
        if (k >= 1) { v._tk = undefined; v._applyTopple(); landTopple(v, T); topples.delete(id); }
      }
    }
    collapse.update(dt);
    doors.update(dt);
    fire.update(dt, t);
    for (const [id, left] of jitter) {
      const v = app.scenes.view(id);
      const e = v?.e;
      if (!e) { jitter.delete(id); continue; }
      const k = left - dt;
      if (k <= 0) { v.root.position.set(e.a[0], e.bottom || 0, e.a[1]); jitter.delete(id); continue; }
      jitter.set(id, k);
      v.root.position.set(e.a[0] + Math.sin(k * 90) * 0.02 * k / 0.3, e.bottom || 0, e.a[1] + Math.cos(k * 77) * 0.02 * k / 0.3);
    }
  });
  fill();
}
