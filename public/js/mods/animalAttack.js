// V8 (2.1g) — ATAQUE DE ANIMAL (tecla R → app.animalAttack → app.events 'animal.attack' {tokenId, mountId, animalId}).
//  Montarias (vehicles/mounts.js): cavalo/mula/camelo = coice (pernas traseiras, atinge ATRÁS) · lobo = mordida · urso = patada ·
//  elefante/mamute = tromba + pisada. O elefante psíquico de guerra (meta.psychic) mantém o laser do R (vehicles/psychic.js) — aqui ignora.
//  Monstros 2D (token.monster com art.kind: canine, bear…): animação do TokenAnimator + som.
//  Visível para todos: app.playFx('animal.attack') → o animate da montaria consome `parts.attack = { kind }` (~0,6 s) + som posicional.
//  Dano: arco a partir do ANIMAL (cavalo 1d8+2, mula/camelo 1d6, lobo 2d4+2, urso 2d6+4, elefante/mamute 3d8), recarga 1,2 s,
//  respeitando Longe demais (2.1a), economia de ações (2.1b), ação livre com d20 (2.1c) e Caído/morto (2.1d).
import * as THREE from 'three';
import { applyHit } from '../engine/actionMode.js';
import { freeRule, toastFreeOff, rollToHit } from '../engine/combatRules.js';
import { synth, sleep } from '../actions/util.js';
import { monsterById } from '../dnd/monsters.js';

const COOLDOWN_MS = 1200, CONTACT_MS = 320;
// espécie → { kind (animação), formula, range (m a partir do centro do animal), arc (°), back (atinge atrás), snd, label, dtype }
const SPECIES = {
  horse: { kind: 'kick', formula: '1d8+2', range: 2.7, arc: 120, back: true, snd: 'whinny', label: 'Coice', dtype: 'contundente' },
  donkey: { kind: 'kick', formula: '1d6', range: 2.5, arc: 120, back: true, snd: 'whinny', label: 'Coice', dtype: 'contundente' },
  camel: { kind: 'kick', formula: '1d6', range: 2.8, arc: 120, back: true, snd: 'whinny', label: 'Coice', dtype: 'contundente' },
  wolf: { kind: 'bite', formula: '2d4+2', range: 2.5, arc: 90, back: false, snd: 'growl', snd2: 'bite', label: 'Mordida', dtype: 'perfurante' },
  bear: { kind: 'swipe', formula: '2d6+4', range: 2.6, arc: 120, back: false, snd: 'roar', label: 'Patada', dtype: 'cortante' },
  elephant: { kind: 'trunk', formula: '3d8', range: 3.6, arc: 110, back: false, snd: 'trumpet', label: 'Tromba e pisada', dtype: 'contundente' },
  mammoth: { kind: 'trunk', formula: '3d8', range: 3.8, arc: 110, back: false, snd: 'trumpet', label: 'Tromba e pisada', dtype: 'contundente' },
};
// monstros 2D por art.kind: animação 'attack-thrust' + som + dano modesto
const MONSTER = {
  canine: { formula: '1d8+1', snd: 'growl', snd2: 'bite', label: 'Mordida', dtype: 'perfurante' },
  bear: { formula: '2d6+4', snd: 'roar', label: 'Patada', dtype: 'cortante' },
  owlbear: { formula: '2d8+4', snd: 'roar', label: 'Patada', dtype: 'cortante' },
  rat: { formula: '1d4', snd: 'bite', label: 'Mordida', dtype: 'perfurante' },
  spider: { formula: '1d6', snd: 'bite', label: 'Mordida', dtype: 'perfurante' },
  bat: { formula: '1d4', snd: 'bite', label: 'Mordida', dtype: 'perfurante' },
  dragon: { formula: '2d10', snd: 'roar', label: 'Mordida', dtype: 'perfurante' },
  wyvern: { formula: '2d8', snd: 'roar', label: 'Mordida', dtype: 'perfurante' },
  hydra: { formula: '2d8', snd: 'roar', label: 'Mordida', dtype: 'perfurante' },
};
const MONSTER_DEFAULT = { formula: '1d8', snd: 'growl', snd2: 'bite', label: 'Ataque', dtype: 'cortante' };
const wrapA = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

export function install(app) {
  const st = app.store;
  const lastAt = new Map(); // animalId → instante do último ataque (recarga de 1,2 s; o R também chega por 'veh.fire' — dedupe)
  const _d = new THREE.Vector3();

  /** Descreve o animal que ataca: { animal (entidade), view, cfg, mount (bool), fwd (rad, atan2 z,x), pos (Vector3) } ou null. */
  function describe(ev) {
    const animal = st.entity(ev.animalId);
    const view = animal && app.scenes.view(animal.id);
    if (!animal || !view) return null;
    if (ev.mountId) {
      const h = view.content?.userData?.veh;
      const sp = h?.meta?.species;
      if (!h || h.meta?.type !== 'mount' || h.meta?.psychic || !SPECIES[sp]) return null; // psíquico: o laser do R continua (psychic.js)
      return { animal, view, cfg: SPECIES[sp], species: sp, mount: true, fwd: Math.PI / 2 - view.root.rotation.y, pos: view.root.position };
    }
    if (animal.kind === 'token') {
      const kind = animal.monster?.id ? monsterById(animal.monster.id)?.art?.kind : null;
      if (animal.monster?.id && !MONSTER[kind]) return null; // R só vale para feras (art.kind do bestiário); monstro humanoide (goblin…) não ataca por aqui
      const cfg = animal.monster?.id ? MONSTER[kind] : MONSTER_DEFAULT;
      return { animal, view, cfg: { ...cfg, kind: 'strike', range: 2.0 + (animal.size?.[0] || 1) * 0.5, arc: 100, back: false }, species: kind || 'animal', mount: false, fwd: animal.facing || 0, pos: view.displayPos };
    }
    return null;
  }

  async function attack(ev) {
    const A = describe(ev);
    if (!A) return;
    const now = performance.now();
    if (now - (lastAt.get(A.animal.id) || 0) < COOLDOWN_MS) return; // recarga (e dedupe do R duplo: carimbo ANTES de qualquer espera)
    lastAt.set(A.animal.id, now);
    const rider = st.entity(ev.tokenId);
    if (!rider) return;
    const dead = app.deadGate?.(rider, { weapon: true }); // morto / Caído (2.1d)
    if (dead) { app.toast(dead, 'error'); return; }
    const spent = await app.combatSpend(rider.id, 'action'); // economia de ações (2.1b): gasta a ação do turno
    if (!spent.ok) { app.toast(spent.reason, 'error'); return; }
    const rule = freeRule(app, rider.id, {}); // ação livre (2.1c)
    app.playFx({ type: 'animal.attack', id: A.animal.id, kind: A.cfg.kind, snd: A.cfg.snd, snd2: A.cfg.snd2 || null, mount: A.mount });
    if (rule === 'block') { toastFreeOff(app); return; }
    await sleep(CONTACT_MS); // o golpe encosta no meio da animação
    const hit = pickTarget(A, rider);
    if (!hit) return;
    // 2.1a: alcance (folga porque quem monta está no assento, longe da borda do animal)
    const far = app.rangeGate(rider.id, hit.id, A.cfg.range + 1.2) || app.losGate?.(rider.id, hit.id); // V9 (2.1g): nem o animal ataca através de parede
    if (far) { app.toast(far, 'error'); return; }
    let crit = false;
    if (rule === 'roll') {
      const d20 = await rollToHit(app, rider, { kind: 'token', id: hit.id }, { melee: true, name: A.cfg.label.toLowerCase() });
      if (!d20.hit) { app.playFx({ type: 'anim', tokenId: hit.id, name: 'dodge', targetId: A.animal.id }); return; }
      crit = !!d20.crit;
    }
    let amount = 1;
    try { amount = Math.max(1, Math.round((await app.rollFormula(A.cfg.formula, { tokenId: rider.id, actorId: rider.actorId || null, flavor: `${A.cfg.label} — dano`, silent: true })).total)); }
    catch { amount = 3; }
    const def = { id: 'animal-' + A.species, name: A.cfg.label, kind: 'melee', damageType: A.cfg.dtype };
    await applyHit(app, rider, def, { kind: 'token', id: hit.id, point: hit.point }, { amount, crit, heavy: A.cfg.kind !== 'bite' });
  }

  /** O token vivo mais perto dentro do arco (à frente do animal; coice: atrás). Fora quem monta, o próprio animal e os mortos. */
  function pickTarget(A, rider) {
    const dirA = A.cfg.back ? A.fwd + Math.PI : A.fwd;
    const half = THREE.MathUtils.degToRad(A.cfg.arc / 2);
    const o = A.pos;
    let best = null;
    for (const v of app.scenes.tokens()) {
      const e = v.e;
      if (e.id === rider.id || e.id === A.animal.id || (A.mount && e.vehicleId === A.animal.id) || !v.root.visible || app.scenes.isDead(e)) continue;
      _d.set(v.displayPos.x - o.x, 0, v.displayPos.z - o.z);
      const len = _d.length();
      const dist = len - Math.max(e.collider?.radius ?? 0.35, 0.3);
      if (dist > A.cfg.range - 0.2 || Math.abs(v.displayPos.y - o.y) > 1.8) continue;
      if (len > 1e-6 && Math.abs(wrapA(Math.atan2(_d.z, _d.x) - dirA)) > half) continue;
      if (!best || dist < best.dist) best = { id: e.id, dist, point: new THREE.Vector3(v.displayPos.x, v.displayPos.y + (e.size?.[1] ?? 1.6) * 0.6, v.displayPos.z) };
    }
    return best;
  }

  app.events?.on('animal.attack', ev => { attack(ev).catch(err => console.warn('[animal]', err?.message || err)); });

  // visível para todos: anima a montaria (parts.attack) ou o monstro 2D e toca o som posicional
  app.registerFx('animal.attack', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    const p = (v.displayPos || v.root.position).toArray();
    const parts = fx.mount ? v.content?.userData?.veh?.parts : null;
    if (parts) parts.attack = { kind: fx.kind };
    else app.arms?.animator?.play?.(fx.id, 'attack-thrust', { duration: 0.5 });
    if (fx.snd) synth(app, fx.snd, p, 1);
    if (fx.snd2) setTimeout(() => { if (app.scenes.view(fx.id)) synth(app, fx.snd2, p, 1); }, CONTACT_MS);
  });

  app.animals = { SPECIES, MONSTER, attack: ev => attack(ev) };
}
