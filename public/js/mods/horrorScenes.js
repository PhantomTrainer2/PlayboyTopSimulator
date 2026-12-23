// V7 (pacote T, itens 3, 20 e 22) — vida (e morte) nos mapas de terror, no cliente:
//  - gente perturbada (token.hact): a animação do boneco/PNG vem daqui (app.social.animFor envolvido) — chorar, balançar,
//    rezar, cavar, reanimar um corpo, arranhar a porta…; "andar sem rumo" vai e volta numa reta (deslocamento visual
//    pelo relógio do servidor: todos os clientes veem igual, sem mensagens);
//  - cenas em loop (token.hscene): os dois lados tocam a mesma animação no mesmo instante (relógio do servidor); nos
//    golpes, sangue (app.gore.spurt, só visual) e som — só perto da câmera; a decapitação espera alguém chegar perto
//    (o servidor dá o golpe: server/mods/horrorScenes.js);
//  - corpos presos (token.rig): pendurado pelo pescoço/pés com física de pêndulo (balança, gira na corda, reage a
//    quem esbarra, a golpes e ao "empurrar"), corda 3D; deitado em cima da mesa/maca ou preso no chão (não desliza);
//    corpo solto que leva golpe desliza com o ragdoll do pacote R (gore.fall);
//  - monstros aleatórios: token.hxSpawn (geradores) vira um monstro do criador de terror antes de criar (prepare);
//  - menus do mestre (grupo 🩸 Terror): comportamento, cena com o selecionado, prender/soltar/cortar a corda, cena aqui.
// Desempenho: nada por quadro sem estado de terror; física e efeitos só a ≤ 35 m da câmera; sem alocação por quadro.
import * as THREE from 'three';
import { contextMenu } from '../ui/dom.js';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { logLimited } from '../core/util.js';
import { reachOf, stepAlong, gridOf } from '../shared/npcRoute.js';
import { ACTS, ACT_BY, SCENES, SCENE_BY, roleOf, RIGS, sceneTokens, hangedToken, corpseToken, rngOf } from '../horror/acts.js';
import { randomDesign, normalizeDesign, presetById } from '../horror/spec.js';
import { playHorrorSynth } from '../horror/sounds.js';
import { playGush, playCrack, playGlorySlash, playStomp } from '../gore/sounds.js';

const NEAR = 35, FX_NEAR = 26;
const _v = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qs = new THREE.Quaternion(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const isDeadPose = e => e?.pose === 'dead';
const HANGING = new Set(['hang', 'feet']);
let lastPointer = [innerWidth / 2, innerHeight / 2];
const sub = (icon, label, items) => ({ icon, label, action: () => setTimeout(() => contextMenu(lastPointer[0], lastPointer[1], items), 0) });

export function install(app) {
  const st = app.store;
  const now = () => (app.socket?.serverNow ? app.socket.serverNow() : Date.now());
  const views = new Set(); // views com estado de terror (act/cena/corpo preso)
  const camPos = new THREE.Vector3();

  // ---------------------------------------------------------------- monstros e ferramentas antes de criar
  /** Troca os pedidos dos geradores (hxSpawn, hxTool) por tokens prontos. Chamado por npc/cityFolk.js (dressGenerated). */
  async function prepare(ents) {
    if (!Array.isArray(ents)) return 0;
    let n = 0;
    let C = null, DM = null;
    for (const e of ents) {
      if (e?.kind !== 'token') continue;
      if (e.hxSpawn) {
        const sp = e.hxSpawn, need = sp.need || {};
        const fixed = sp.preset ? presetById(sp.preset)?.design : null; // V9 (3.3): "Monstro: …" pede um predefinido
        let d = fixed ? structuredClone(fixed) : null;
        for (let k = 0; !d && k < 40; k++) {
          const c = randomDesign((sp.seed + k * 7919) % 1e9, sp.lv ?? 0.7);
          if (need.bodies && !need.bodies.includes(c.body)) continue;
          if (!need.bodies && c.body === 'fantasma' && k < 20 && (sp.seed + k) % 3) continue; // fantasma: menos comum
          d = c; break;
        }
        d ||= randomDesign(sp.seed, sp.lv ?? 0.7);
        if (need.weapon && (!d.weapon || d.weapon === 'nenhuma')) d.weapon = ['cutelo', 'lamina', 'marreta'][sp.seed % 3];
        if (need.minH && d.height < need.minH) d.height = +(need.minH + (sp.seed % 40) / 100).toFixed(2);
        d = normalizeDesign(d);
        let fields = null;
        try { fields = app.horror?.tokenFields ? app.horror.tokenFields(d, e.position) : null; } catch (err) { logLimited('warn', 'terror monstro', err); }
        if (!fields) {
          C ||= await import('../characters/catalog.js'); DM ||= await import('../characters/dollMedia.js');
          const { designToRecipe } = await import('../horror/spec.js');
          const recipe = C.normalize(designToRecipe(d));
          fields = { media: { type: 'doll', recipe }, size: DM.dollTokenSize(recipe), disposition: 'hostile', horror: { id: null, sfx: d.sfx, nd: d.nd || 0, design: d } };
        }
        const keep = { position: e.position, facing: e.facing, level: e.level, groupId: e.groupId, hscene: e.hscene };
        Object.assign(e, fields, keep);
        e.name = d.name;
        if (!e.hscene) delete e.hscene;
        delete e.hxSpawn;
        n++;
      }
      if (e.hxTool && !e.media?.recipe) {
        C ||= await import('../characters/catalog.js'); DM ||= await import('../characters/dollMedia.js');
        const seed = (e.npc?.seed || hashStr(e.name || 'x')) % 1e9;
        const r = JSON.parse(JSON.stringify(C.randomRecipe(seed, { era: e.npc?.era === 'medieval' ? 'medieval' : 'moderno', base: seed % 2 ? 'fem' : 'masc' })));
        r.name = ''; r.weapons = [{ type: e.hxTool, mount: 'hand', ...(e.hxTool === 'quarterstaff' ? { color: '#6b4a2a' } : {}) }];
        const recipe = C.normalize(r);
        e.media = { type: 'doll', recipe };
        e.size = DM.dollTokenSize(recipe);
        e.collider = { ...(e.collider || {}), radius: 0.25, height: +(recipe.body.height).toFixed(2) };
        delete e.hxTool;
      }
    }
    return n;
  }

  async function fixSpawn(e) {
    const copy = { ...e, hxSpawn: e.hxSpawn };
    await prepare([copy]);
    if (!copy.media?.recipe) return;
    const ch = { media: copy.media, size: copy.size, collider: copy.collider, name: copy.name, disposition: copy.disposition, horror: copy.horror, hxSpawn: null };
    await st.updateEntity(e.id, ch).catch(err => logLimited('warn', 'terror fallback', err));
  }

  // ---------------------------------------------------------------- estado por token
  function sync(view, changes = null) {
    const e = view.e;
    const has = !!(e?.hact || e?.hscene || (e?.rig && HANGING.has(e.rig.m)));
    if (!has) { if (view._hxScn) drop(view); return; }
    const fresh = !view._hxScn;
    const H = view._hxScn || (view._hxScn = { cacheT: -9, partners: [], ok: false, lastU: -1, sfxT: 2 + Math.random() * 4, w: null, f0: e.facing || 0, phys: null, rope: null, pushT: 0, lifted: false });
    H.cacheT = -9; // refaz os parceiros
    if (!e.hact || e.hact.k !== 'wander') { if (H.w) { view.e.facing = H.f0; H.w = null; } }
    // o facing local muda na torção da corda / no vai e volta: a referência só muda quando o servidor manda outro
    if (fresh || !changes || 'facing' in changes) H.f0 = e.facing || 0;
    if (e.rig && HANGING.has(e.rig.m)) ensureRope(view, H); else removeRope(view, H);
    views.add(view);
  }
  function drop(view) {
    const H = view._hxScn;
    if (!H) return;
    removeRope(view, H);
    if (H.phys || H.lifted) { view.anim.position.set(0, 0, 0); view.anim.quaternion.identity(); }
    if (H.phys || H.w) view.e.facing = H.f0;
    view._hxScn = null;
    views.delete(view);
  }

  // ---------------------------------------------------------------- corda (malha compartilhada, aquecida 1×)
  let ropeGeo = null, ropeMat = null, ropeWarm = null;
  function ropeAssets() {
    if (!ropeGeo) { ropeGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6, 1); ropeGeo.translate(0, 0.5, 0); }
    if (!ropeMat) ropeMat = new THREE.MeshStandardMaterial({ color: 0x6a5539, roughness: 0.95, metalness: 0 });
    return [ropeGeo, ropeMat];
  }
  function warmRope() {
    if (ropeWarm || !app.scenes?.warmObject) return ropeWarm;
    const [g, m] = ropeAssets();
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.set(0, -500, 0); mesh.updateMatrixWorld(true);
    ropeWarm = Promise.resolve(app.scenes.warmObject(mesh)).catch(() => null);
    return ropeWarm;
  }
  function ensureRope(view, H) {
    if (H.rope) return;
    const [g, m] = ropeAssets();
    const r = new THREE.Mesh(g, m);
    r.castShadow = true; r.userData.noPick = true; r.raycast = () => { };
    r.visible = false;
    H.rope = r;
    view.root.add(r);
    Promise.resolve(warmRope()).then(() => { if (H.rope === r) r.visible = true; });
  }
  function removeRope(view, H) { if (H?.rope) { H.rope.removeFromParent(); H.rope = null; } }

  // ---------------------------------------------------------------- parceiros da cena (2×/s)
  function partners(view, H, t) {
    if (t - H.cacheT < 0.5) return H.partners;
    H.cacheT = t;
    H.partners.length = 0;
    const id = view.e.hscene?.id;
    if (!id) return H.partners;
    for (const v of views) if (v !== view && v.e?.hscene?.id === id) H.partners.push(v);
    return H.partners;
  }
  /** A cena vale agora para este token? (todos os papéis presentes, ninguém fora do lugar, atacante vivo) */
  function sceneOk(view, H, t) {
    const e = view.e, hs = e.hscene, S = SCENE_BY[hs.k];
    if (!S) return false;
    const ps = partners(view, H, t);
    if (!ps.length) return false;
    if (view.dragging || e.vehicleId || e.climbing) return false;
    for (const p of ps) {
      const ro = roleOf(hs.k, p.e.hscene.r);
      if (!ro) return false;
      if (ro.kind !== 'corpse' && isDeadPose(p.e) && !(hs.ph === 'post' && p.e.hscene.r === 'victim')) return false; // o atacante morreu: acabou
      if (app.scenes.isDead?.(p.e) && ro.kind !== 'corpse' && p.e.hscene.r !== 'victim') return false;
    }
    if (app.scenes.isDead?.(e)) return false;
    return true;
  }
  const actOk = (view, e) => {
    const a = e.hact;
    if (!a || !ACT_BY[a.k] || isDeadPose(e) || view.dragging || e.vehicleId || e.climbing || (e.pose && e.pose !== 'stand')) return false;
    if (app.scenes.isDead?.(e)) return false;
    if (Array.isArray(a.p)) { const p = view.displayPos; if (Math.hypot(p.x - a.p[0], p.z - a.p[2]) > 0.6) return false; }
    return true;
  };

  // ---------------------------------------------------------------- animação (boneco/PNG)
  function animFor(view, e) {
    const H = view._hxScn;
    if (!H) return null;
    const o = H.ao || (H.ao = { anim: '', t: null });
    if (e.hscene && !isDeadPose(e)) {
      const t = performance.now() / 1000;
      if (!sceneOk(view, H, t)) return null;
      const ro = roleOf(e.hscene.k, e.hscene.r);
      if (!ro?.anim) return null;
      o.anim = e.hscene.ph === 'post' && ro.post ? ro.post : ro.anim;
      o.t = Math.max(0, now() - (e.hscene.t || 0)) / 1000;
      return o;
    }
    if (e.hact && !e.react && actOk(view, e)) {
      const A = ACT_BY[e.hact.k];
      o.t = null;
      if (A.path) { o.anim = H.w?.moving ? 'walk_tired' : 'hn_stare'; if (H.w?.moving) o.t = H.w.m / 1.003; return o; } // V9 (3.1): passada pelos metros (walk_tired = 1,003 m/s)
      o.anim = A.anim;
      return o;
    }
    return null;
  }
  function deathAnimFor(view) {
    const r = view?.e?.rig;
    if (r?.m === 'hang') return { death: 'hc_hang', dead: 'hc_hang' };
    if (r?.m === 'feet') return { death: 'hc_hang_feet', dead: 'hc_hang_feet' };
    return null;
  }
  function lateHooks() {
    const soc = (app.social ||= {});
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => { try { const r = animFor(v, e || v.e); if (r) return r; } catch (err) { logLimited('warn', 'terror anim', err); } return prevFor ? prevFor(v, e) : null; };
    const prevDeath = app.deathAnims;
    app.deathAnims = view => deathAnimFor(view) || (prevDeath ? prevDeath(view) : null);
    // golpe em corpo pendurado: balança; corpo solto: desliza (ragdoll do pacote R) — quem bateu manda
    const prevW = app.fxHandlers.get('weapon');
    app.registerFx('weapon', (fx, meta) => {
      try { prevW?.(fx, meta); } catch (err) { logLimited('warn', 'terror armas', err); }
      try {
        if (fx?.act !== 'impact' || !fx.targetId) return;
        const v = app.scenes.view(fx.targetId);
        if (!v?.e) return;
        const from = Array.isArray(fx.from) ? fx.from : null;
        if (v.e.rig && HANGING.has(v.e.rig.m)) { if (from) impulse(v, v.displayPos.x - from[0], v.displayPos.z - from[2], 1.4); return; }
        if (meta?.local && isDeadPose(v.e) && !v.e.rig && from) knock(v.e, v.displayPos.x - from[0], v.displayPos.z - from[2], 1.3);
      } catch (err) { logLimited('warn', 'terror impacto', err); }
    });
  }
  setTimeout(lateHooks, 0);

  // ---------------------------------------------------------------- física do pendurado
  function physOf(view) {
    const H = view._hxScn;
    if (!H.phys) {
      const s = hashStr(view.e.id || 'x');
      H.phys = { th: [((s % 100) / 100 - 0.5) * 0.12, (((s >> 7) % 100) / 100 - 0.5) * 0.12], w: [0, 0], tw: ((s >> 3) % 100) / 100 * 0.6 - 0.3, tv: 0.15, last: null };
    }
    return H.phys;
  }
  function impulse(view, dx, dz, s = 1) {
    if (!view?._hxScn || !view.e.rig || !HANGING.has(view.e.rig.m)) return;
    const P = physOf(view), l = Math.hypot(dx, dz) || 1, L = Math.max(0.8, (view.e.rig.l || 1) + 0.9);
    P.w[0] += dx / l * s * 1.6 / L; P.w[1] += dz / l * s * 1.6 / L;
    P.tv += (Math.random() - 0.5) * s * 1.2;
  }
  /** Corpo solto leva um tranco: desliza com o ragdoll do pacote R (todos os clientes; quem mandou grava). */
  function knock(e, dx, dz, s = 1.2) {
    const l = Math.hypot(dx, dz) || 1;
    app.playFx({ type: 'gore.fall', id: e.id, d: [+(dx / l).toFixed(3), +(dz / l).toFixed(3)], s: +(s * (0.85 + Math.random() * 0.3)).toFixed(2), w: +((Math.random() - 0.5) * 2).toFixed(2) });
  }
  const bodyH = e => +(e.media?.recipe?.body?.height || ((e.size?.[1] || 2.15) / 1.25)) || 1.72;
  function stepHang(view, H, dt, camera) {
    const e = view.e, rig = e.rig, P = physOf(view);
    const bh = bodyH(e), L = Math.max(0.1, +rig.l || 1);
    const feet = rig.m === 'feet';
    const Leff = L + bh * (feet ? 0.5 : 0.45);
    // pêndulo esférico (ângulos pequenos) + torção na corda
    const w2 = 9.8 / Leff, damp = 0.35;
    for (let i = 0; i < 2; i++) { P.w[i] += (-w2 * Math.sin(P.th[i]) - damp * P.w[i]) * dt; P.th[i] += P.w[i] * dt; P.th[i] = Math.max(-1.1, Math.min(1.1, P.th[i])); }
    P.tv += (-1.1 * P.tw - 0.12 * P.tv) * dt; P.tw += P.tv * dt;
    // quem passa perto empurra (10×/s)
    H.pushT -= dt;
    if (H.pushT <= 0) {
      H.pushT = 0.1;
      const cx = (rig.a?.[0] ?? e.position[0]) + Math.sin(P.th[0]) * Leff, cz = (rig.a?.[2] ?? e.position[2]) + Math.sin(P.th[1]) * Leff;
      for (const o of app.scenes._hxMovers || []) {
        if (o === view) continue;
        const p = o.displayPos, dx = cx - p.x, dz = cz - p.z, d2 = dx * dx + dz * dz;
        if (d2 > 0.5 || !o._hxLast) continue;
        const sp = Math.hypot(p.x - o._hxLast[0], p.z - o._hxLast[1]) / 0.1;
        if (sp > 0.3) impulse(view, p.x - o._hxLast[0], p.z - o._hxLast[1], Math.min(1.2, sp * 0.25));
      }
    }
    // giro: o boneco escolhe a vista pelo facing (torção da corda)
    e.facing = H.f0 + P.tw;
    // transformação: gira em volta da âncora (e vira de cabeça para baixo se pelos pés)
    const T = view.displayPos;
    const ax = (rig.a?.[0] ?? T.x) - T.x, ay = (rig.a?.[1] ?? T.y + L + bh) - T.y, az = (rig.a?.[2] ?? T.z) - T.z;
    _ax.set(-P.th[1], 0, P.th[0]);
    const ang = _ax.length();
    if (ang > 1e-5) _qs.setFromAxisAngle(_ax.multiplyScalar(1 / ang), ang); else _qs.identity();
    // ponto da corda no corpo (local) e deslocamento d para que ele fique no fim da corda
    const attachY = feet ? bh : bh * 0.86;
    const dX = ax, dY = ay - L - attachY, dZ = az;
    if (feet) {
      camera.getWorldPosition(_v);
      _d.set(_v.x - T.x, 0, _v.z - T.z); if (_d.lengthSq() < 1e-6) _d.set(0, 0, 1); _d.normalize();
      _qf.setFromAxisAngle(_d, Math.PI);
    } else _qf.identity();
    // p → qs·(qf·(p − c) + c + d − a) + a
    _c.set(0, bh / 2, 0);
    _o.copy(_c).applyQuaternion(_qf).negate().add(_c).add(_a.set(dX - ax, dY - ay, dZ - az)); // c − qf·c + d − a
    _o.applyQuaternion(_qs).add(_a.set(ax, ay, az));
    view.anim.position.copy(_o);
    view.anim.quaternion.copy(_qs).multiply(_qf);
    // corda: da âncora até o ponto de amarração (girado)
    if (H.rope) {
      // amarração: pescoço (0,86 da altura) ou os pés (y 0, que a virada leva para cima): qf·(p − c) + c + d − a
      _c.set(0, bh / 2, 0);
      _v.set(0, feet ? 0 : attachY, 0).sub(_c).applyQuaternion(_qf).add(_c);
      _v.x += dX - ax; _v.y += dY - ay; _v.z += dZ - az;
      _v.applyQuaternion(_qs).add(_a.set(ax, ay, az)); // ponto no espaço do token
      _d.set(ax - _v.x, ay - _v.y, az - _v.z);
      const len = _d.length();
      H.rope.position.copy(_v);
      H.rope.scale.set(1, Math.max(0.01, len), 1);
      H.rope.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / (len || 1)));
    }
  }

  // ---------------------------------------------------------------- efeitos das cenas e atos (perto da câmera)
  const SFX = {
    stab: (p, n) => { playHorrorSynth(app, 'squelch', { position: p, volume: 0.8 }); if (n % 3 === 0) playGush(app, p, 0.5); },
    choke: p => playHorrorSynth(app, 'gurgle', { position: p, volume: 0.7 }),
    feed: (p, n) => { playHorrorSynth(app, n % 2 ? 'squelch' : 'gurgle', { position: p, volume: 0.7 }); if (n % 4 === 0) playCrack(app, p); },
    chop: p => { playGlorySlash(app, p); playCrack(app, p); },
    brawl: (p, n) => { playHorrorSynth(app, n % 2 ? 'growl' : 'shriek', { position: p, volume: 0.6 }); playStomp(app, p); },
  };
  const _sp = new THREE.Vector3(), _sd = new THREE.Vector3();
  function sceneFx(view, H, e, cam) {
    const hs = e.hscene, S = SCENE_BY[hs.k];
    const ro = roleOf(hs.k, hs.r);
    // só o 1º papel cuida dos efeitos (uma vez por cena); a decapitação em espera não sangra
    if (!S || S.roles[0].r !== hs.r || (S.trigger && hs.ph !== 'post')) return;
    const u = ((Math.max(0, now() - (hs.t || 0)) / 1000) / S.period) % 1;
    const last = H.lastU;
    H.lastU = u;
    if (last < 0) return;
    for (const [at, who, amt] of S.hits) {
      const crossed = last <= u ? (at > last && at <= u) : (at > last || at <= u);
      if (!crossed) continue;
      const tv = who === hs.r ? view : H.partners.find(p => p.e.hscene?.r === who);
      if (!tv) continue;
      const tro = roleOf(hs.k, who), lying = tro?.lie || tro?.kind === 'corpse' || isDeadPose(tv.e);
      const th = (tv.e.size?.[1] || 2) / 1.25;
      _sp.set(tv.displayPos.x, tv.displayPos.y + (lying ? 0.15 : th * (hs.k === 'decap' ? 0.62 : 0.6)), tv.displayPos.z);
      _sd.set(tv.displayPos.x - view.displayPos.x, 0.9, tv.displayPos.z - view.displayPos.z).normalize();
      if (amt > 0) app.gore?.spurt?.(_sp, _sd, amt);
      H.hitN = (H.hitN || 0) + 1;
      SFX[S.sound]?.(_sp.toArray(), H.hitN);
    }
    // sem golpe: som periódico (estrangular, devorar)
    if (!S.hits.length && (H.sfxT -= 1 / 60) <= 0) { H.sfxT = 1.6 + Math.random() * 1.5; SFX[S.sound]?.(view.displayPos.toArray(), 0); }
    void ro; void cam;
  }
  function actFx(view, H, e, dt) {
    const A = ACT_BY[e.hact.k];
    if (A.hit) {
      const def = { thud: [16 / 9, 0.6], dig: [24 / 10, 0.3] }[A.hit];
      if (def) {
        const u = ((performance.now() / 1000 + (H.ph ||= Math.random() * 5)) / def[0]) % 1;
        if (H.lastU >= 0 && H.lastU < def[1] && u >= def[1]) A.hit === 'thud' ? playStomp(app, view.displayPos.toArray()) : playHorrorSynth(app, 'scrape', { position: view.displayPos.toArray(), volume: 0.5 });
        H.lastU = u;
      }
    }
    if (A.sfx && (H.sfxT -= dt) <= 0) {
      H.sfxT = A.sfx[2] * (0.7 + Math.random() * 0.8);
      _sp.set(view.displayPos.x, view.displayPos.y + 1.2, view.displayPos.z);
      playHorrorSynth(app, A.sfx[0], { position: _sp.toArray(), volume: A.sfx[1] });
    }
  }

  // ---------------------------------------------------------------- andar sem rumo (deslocamento visual)
  function wander(view, H, e, dt) {
    const w = e.hact.w;
    if (!w) return;
    const v = 0.75, pause = 2.4, len = w[2];
    const T = 2 * len / v + 2 * pause;
    const t = ((now() / 1000 + (hashStr(e.id || 'x') % 1000) / 37) % T + T) % T;
    let s;
    if (t < pause) s = 0;
    else if (t < pause + len / v) s = (t - pause) * v;
    else if (t < 2 * pause + len / v) s = len;
    else s = len - (t - 2 * pause - len / v) * v;
    // V9 (3.1): só anda até onde a reta está livre de móvel e caixa; nunca salta (alcança o relógio a 1,3x)
    const W = H.w || (H.w = { moving: false, s: 0, m: 0, lo: 0, hi: 0, chk: 0 });
    if ((W.chk -= dt) <= 0) { const p = view.displayPos, c = e.collider || {}; W.chk = 0.5; reachOf(gridOf(app.physics), { pts: [[p.x, p.z], [p.x + w[0] * len, p.z + w[1] * len]], len }, W.s, { y: p.y, r: Math.min(0.3, c.radius ?? 0.25), h: c.height ?? 1.7 }, 0, W); }
    const d = stepAlong(W, s, dt, v * 1.3); W.moving = Math.abs(d) > 0.15 * dt;
    view.root.position.x += w[0] * W.s;
    view.root.position.z += w[1] * W.s;
    if (d) e.facing = Math.atan2(d < 0 ? -w[1] : w[1], d < 0 ? -w[0] : w[0]);
  }

  // ---------------------------------------------------------------- complemento de token
  registerTokenAddon({
    create(view) {
      // fallback: um monstro pedido (hxSpawn) que chegou sem passar por dressGenerated vira monstro aqui (só o mestre)
      if (view.e?.hxSpawn && st.isGM && !view._hxFix) { view._hxFix = true; setTimeout(() => fixSpawn(view.e), 0); }
      if (view.e?.hact || view.e?.hscene || view.e?.rig) sync(view);
    },
    update(view, e, changes) {
      if (!changes) { if (e?.hact || e?.hscene || e?.rig || view._hxScn) sync(view); return; }
      if ('hact' in changes || 'hscene' in changes || 'rig' in changes || 'pose' in changes || 'facing' in changes || Object.keys(changes).some(k => /^(hact|hscene|rig)\./.test(k))) sync(view, changes);
    },
    tick(view, dt, t0, camera) {
      const H = view._hxScn;
      if (!H) return;
      const e = view.e, t = performance.now() / 1000;
      camera.getWorldPosition(camPos);
      const p = view.displayPos;
      const d2 = (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2;
      if (e.rig && HANGING.has(e.rig.m)) {
        if (d2 < NEAR * NEAR || !H.phys) stepHang(view, H, Math.min(dt, 1 / 30), camera);
        return;
      }
      if (H.phys) { view.anim.position.set(0, 0, 0); view.anim.quaternion.identity(); H.phys = null; }
      if (e.hact && !e.react && actOk(view, e)) { // V9 (3.1): reagindo, o corpo é do mods/npcReact.js
        if (e.hact.k === 'wander') wander(view, H, e, dt);
        else if (H.w) { e.facing = H.f0; H.w = null; }
        if (d2 < FX_NEAR * FX_NEAR) actFx(view, H, e, dt);
        return;
      }
      if (H.w) { e.facing = H.f0; H.w = null; }
      if (H.lifted) { view.anim.position.y = 0; H.lifted = false; }
      if (e.hscene) {
        if (!sceneOk(view, H, t)) { H.lastU = -1; return; }
        const ro = roleOf(e.hscene.k, e.hscene.r);
        if (ro?.lift && !isDeadPose(e)) { view.anim.position.y = ro.lift + 0.04 * Math.sin(t * 9); H.lifted = true; }
        if (d2 < FX_NEAR * FX_NEAR) sceneFx(view, H, e, camera); else H.lastU = -1;
        // decapitação: o golpe dispara quando um token de jogador (o meu) chega perto
        const S = SCENE_BY[e.hscene.k];
        if (S?.trigger && e.hscene.ph !== 'post' && e.hscene.r === 'victim' && (H.trigT = (H.trigT || 0) - dt) <= 0) {
          H.trigT = 0.5;
          if (!st.isGM && mineNear(p, S.trigger)) trigger(e.hscene.id);
        }
      }
    },
    dispose(view) { drop(view); },
  });
  // quem se mexe (tokens soltos) perto dos pendurados: lista refeita 1×/s, posições anteriores 10×/s (empurrões)
  let listT = 0, moverT = 0, anyHang = false;
  app.frameHooks.push(dt => {
    if ((listT -= dt) <= 0) {
      listT = 1;
      anyHang = false;
      for (const v of views) if (v.e?.rig && HANGING.has(v.e.rig.m)) { anyHang = true; break; }
      app.scenes._hxMovers = anyHang ? app.scenes.tokens().filter(v => !v.e?.rig && !isDeadPose(v.e)) : [];
    }
    if (!anyHang || (moverT -= dt) > 0) return;
    moverT = 0.1;
    for (const o of app.scenes._hxMovers) { const p = o.displayPos; (o._hxLast ||= [0, 0]); o._hxLast[0] = p.x; o._hxLast[1] = p.z; }
  });
  function mineNear(p, r) {
    for (const e of st.myTokens?.() || []) { if (!e?.position) continue; if ((e.position[0] - p.x) ** 2 + (e.position[2] - p.z) ** 2 < r * r) return true; }
    return false;
  }
  let trigAt = 0;
  function trigger(id) {
    if (Date.now() - trigAt < 2500) return;
    trigAt = Date.now();
    app.socket.request('hx.scene.trigger', { sceneId: st.viewSceneId, id }).catch(err => logLimited('warn', 'terror gatilho', err));
  }

  // efeitos sincronizados do servidor
  app.registerFx('hx.chop', fx => { if (Array.isArray(fx.p)) { playGlorySlash(app, fx.p); playCrack(app, fx.p); playHorrorSynth(app, 'scream', { position: fx.p, volume: 0.8 }); } });
  app.registerFx('hx.push', fx => { const v = app.scenes.view(fx.id); if (v && Array.isArray(fx.d)) impulse(v, fx.d[0], fx.d[1], Math.min(2.5, Number(fx.s) || 1)); });

  // ---------------------------------------------------------------- ações (mestre)
  const req = (t, m) => app.socket.request(t, { sceneId: st.viewSceneId, ...m });
  async function setAct(ids, k) {
    const ups = ids.map(id => { const e = st.entity(id); return { id, changes: { hact: k ? { k, t: now(), p: e?.position || [0, 0, 0], ...(k === 'wander' ? { w: [1, 0, 3] } : {}) } : null } }; });
    if (k === 'wander') for (const u of ups) { const a = Math.random() * Math.PI * 2; u.changes.hact.w = [+Math.cos(a).toFixed(3), +Math.sin(a).toFixed(3), 3]; }
    await st.updateEntities(ups);
  }
  async function makeScene(kind, ids) {
    const S = SCENE_BY[kind];
    if (!S) return;
    const id = 'hs' + Math.random().toString(36).slice(2, 9);
    const t = now();
    const list = ids.map(i => st.entity(i)).filter(Boolean);
    const ups = [];
    S.roles.forEach((ro, i) => {
      const e = list[i];
      if (!e) return;
      const ch = { hscene: { id, k: kind, r: ro.r, t } };
      if (ro.kind === 'corpse' && !isDeadPose(e)) { ch.pose = 'dead'; ch.effects = [{ conditionId: 'dead', name: 'Morto' }]; ch.deathStyle = { k: 'back', v: 0 }; }
      if (i > 0 && list[0]) {
        // posiciona em relação ao 1º
        const b = list[0], f = b.facing || 0, c = Math.cos(f), s = Math.sin(f);
        ch.position = [+(b.position[0] + ro.dx * c - ro.dz * s).toFixed(3), b.position[1], +(b.position[2] + ro.dx * s + ro.dz * c).toFixed(3)];
        ch.facing = +(f + (ro.face || 0)).toFixed(3);
      }
      ups.push({ id: e.id, changes: ch });
    });
    await st.updateEntities(ups);
  }
  async function stopScene(e) {
    const id = e.hscene?.id;
    const ups = Object.values(st.scene?.entities || {}).filter(x => x.hscene?.id === id).map(x => ({ id: x.id, changes: { hscene: null } }));
    if (ups.length) await st.updateEntities(ups);
  }
  async function newScene(kind, point, facing = Math.random() * Math.PI * 2) {
    const R = rngOf(Date.now());
    const ents = sceneTokens(kind, point[0], point[1] || 0, point[2], facing, R, { t: now(), level: app.levels?.viewLevel ?? 0 });
    await prepare(ents);
    try { const f = await import('../npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch (err) { logLimited('warn', 'terror vestir', err); }
    const r = await st.createEntities(ents);
    return r?.ids || [];
  }
  async function pin(e, m) {
    const p = e.position, ch = {};
    const v = app.scenes.view(e.id);
    const bh = v ? bodyH(e) : 1.72;
    const ground = app.scenes.surfaceHeightAt?.(p[0], p[2], p[1] + 0.5, e.id) ?? p[1];
    if (m === 'hang' || m === 'feet') {
      const top = ground + 2.9;
      const len = m === 'hang' ? Math.max(0.3, top - (ground + 0.45 + bh * 0.86)) : Math.max(0.25, top - (ground + 0.3 + bh));
      Object.assign(ch, { rig: { m, a: [p[0], +top.toFixed(3), p[2]], l: +len.toFixed(3) }, pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }], position: [p[0], +ground.toFixed(3), p[2]] });
    } else if (m === 'table') {
      // superfície embaixo (mesa, maca, altar): raio de cima para baixo ignorando o próprio corpo
      const top = app.scenes.surfaceHeightAt?.(p[0], p[2], p[1] + 2.5, e.id) ?? ground;
      Object.assign(ch, { rig: { m }, pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }], position: [p[0], +top.toFixed(3), p[2]], deathStyle: { k: 'back', v: 1 } });
    } else Object.assign(ch, { rig: { m: 'floor' }, pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }] });
    await st.updateEntity(e.id, ch);
  }
  async function release(e) {
    const hanging = e.rig && HANGING.has(e.rig.m);
    const v = app.scenes.view(e.id);
    await st.updateEntity(e.id, { rig: null });
    if (hanging && v) {
      // cai: o pacote R faz o corpo deslizar e grava onde parou
      setTimeout(() => knock(st.entity(e.id) || e, Math.random() - 0.5, Math.random() - 0.5, 1), 120);
      playHorrorSynth(app, 'squelch', { position: v.displayPos.toArray(), volume: 0.5 });
    }
  }
  async function hangedAt(point, by = 'hang') {
    const R = rngOf(Date.now());
    const e = hangedToken(point[0], point[1] || 0, point[2], (point[1] || 0) + 2.9, R, { by });
    const ents = [e];
    try { const f = await import('../npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch (err) { logLimited('warn', 'terror vestir', err); }
    return st.createEntities(ents);
  }

  // ---------------------------------------------------------------- menus
  window.addEventListener('pointerup', ev => { lastPointer = [ev.clientX, ev.clientY]; }, true);
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.state || st.isSpectator) return [];
    const items = [];
    if (!e && point && st.isGM) {
      const P = point.toArray ? point.toArray() : point;
      items.push({ header: '🩸 Terror' });
      items.push(sub('🎬', 'Cena macabra aqui…', [{ header: '🎬 Cena em loop (cria os participantes)' }, ...SCENES.map(S => ({ icon: S.icon, label: S.label, action: () => newScene(S.id, P).then(ids => app.toast?.(`${S.icon} ${S.label}: ${ids.length} tokens`, 'ok')).catch(err => app.toast?.(err.message, 'error')) }))]));
      items.push(sub('🪢', 'Corpo pendurado aqui…', [{ header: '🪢 Corpo pendurado (token com física)' }, { icon: '🪢', label: 'Pelo pescoço (corda)', action: () => hangedAt(P, 'hang') }, { icon: '🪝', label: 'Pelos pés (gancho)', action: () => hangedAt(P, 'feet') }]));
      items.push({ icon: '💀', label: 'Corpo no chão aqui', action: async () => { const R = rngOf(Date.now()); const ents = [corpseToken(P[0], P[1] || 0, P[2], R)]; try { const f = await import('../npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch { } st.createEntities(ents); } });
      return items;
    }
    if (e?.kind !== 'token') return [];
    const dead = isDeadPose(e) || app.scenes.isDead?.(e);
    // qualquer um perto: empurrar o corpo (pendurado balança; solto desliza)
    if (dead) {
      const mine = (st.myTokens?.() || []).find(t => t.position && Math.hypot(t.position[0] - e.position[0], t.position[2] - e.position[2]) < 2.5);
      if (mine || st.isGM) {
        const from = mine?.position || app.engine.camera.position.toArray();
        items.push({ icon: '🦶', label: e.rig && HANGING.has(e.rig.m) ? 'Empurrar o corpo pendurado' : 'Empurrar/chutar o corpo', action: () => {
          const dx = e.position[0] - from[0], dz = e.position[2] - from[2];
          if (e.rig && HANGING.has(e.rig.m)) req('hx.push', { id: e.id, d: [dx, dz], s: 1.4 }).catch(err => app.toast?.(err.message, 'error'));
          else if (!e.rig) knock(e, dx, dz, 1.4);
          else app.toast?.('📌 O corpo está preso.', 'info');
        } });
      }
    }
    if (!st.isGM) return items.length ? [{ header: '🩸 Terror' }, ...items] : [];
    const it = app.interaction;
    const sel = (it?.selectedEntities?.() || []).filter(x => x.kind === 'token');
    const ids = sel.some(x => x.id === e.id) ? sel.map(x => x.id) : [e.id];
    if (dead) {
      items.push(sub('🪢', 'Prender o corpo…', [{ header: '🪢 Prender o corpo (física no lugar)' }, ...RIGS.map(r => ({ icon: e.rig?.m === r.id ? '✔️' : r.icon, label: r.label, action: () => pin(e, r.id).catch(err => app.toast?.(err.message, 'error')) }))]));
      if (e.rig) items.push({ icon: HANGING.has(e.rig.m) ? '✂️' : '🔓', label: HANGING.has(e.rig.m) ? 'Cortar a corda (o corpo cai)' : 'Soltar o corpo', action: () => release(e) });
    } else {
      items.push(sub('🎭', `Comportamento perturbado${ids.length > 1 ? ` · ${ids.length} tokens` : ''}…`, [{ header: '🎭 Comportamento (fica até o token andar)' },
        ...(e.hact ? [{ icon: '⏹️', label: 'Nenhum (parar)', action: () => setAct(ids, null) }] : []),
        ...ACTS.map(a => ({ icon: e.hact?.k === a.id ? '✔️' : a.icon, label: a.label, action: () => setAct(ids, a.id) }))]));
    }
    if (sel.length >= 2 && sel.some(x => x.id === e.id) && !e.hscene) {
      const first = sel.find(x => x.id === e.id), rest = sel.filter(x => x.id !== e.id);
      items.push(sub('🎬', `Cena em loop com o selecionado (${sel.length})…`, [{ header: `🎬 ${e.name || 'Este'} é o 1º papel (atacante/monstro)` }, ...SCENES.map(S => ({ icon: S.icon, label: `${S.label} — ${S.roles.map(r => r.r).join(' × ')}`, action: () => makeScene(S.id, [first.id, ...rest.map(x => x.id)]) }))]));
    }
    if (e.hscene) {
      items.push({ icon: '⏹️', label: 'Parar a cena em loop', action: () => stopScene(e) });
      if (SCENE_BY[e.hscene.k]?.trigger && e.hscene.ph !== 'post') items.push({ icon: '▶️', label: 'Disparar o golpe agora', action: () => req('hx.scene.trigger', { id: e.hscene.id }).catch(err => app.toast?.(err.message, 'error')) });
    }
    return items.length ? [{ header: '🩸 Terror' }, ...items] : [];
  });

  st.on?.('load', () => { if (st.isGM) setTimeout(warmRope, 3000); });
  app.horrorScenes = { prepare, setAct, makeScene, stopScene, newScene, pin, release, hangedAt, impulse: (id, dx, dz, s) => impulse(app.scenes.view(id), dx, dz, s), trigger, views, ACTS, SCENES, RIGS };
}
