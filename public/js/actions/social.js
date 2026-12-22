// V5 (pacote K) — animações sociais e de postura do token: dançar (101), encostar na parede / descansar na árvore e
// posturas nos assentos (98), sentar no chão por classe ou do jeito escolhido (97), estilos de andar (99) e conversa
// em grupo (59). O estado fica no token e é validado no servidor (server/mods/social.js):
//   token.social = { k: 'dance'|'lean'|'talk', s: estilo, t: início (ms do servidor), p: [x,y,z] onde começou,
//                    id?: parede/árvore, g?: grupo da conversa, m?: tipo, n?: índice, N?: participantes, c?: [x,z] }
//   token.walkStyle / sitStyle / seatStyle — preferências do dono, salvas no token.
// Boneco pintado e personagem de PNG pedem a animação a app.social.animFor (quadros próprios); o token comum (imagem,
// spritesheet, modelo) ganha balanço/pulos/inclinações procedurais na camada de pose (só transformações — nenhum
// material ou shader muda). As reações da conversa ciclam pelo relógio do servidor: todos os clientes veem o mesmo
// sem mensagens extras. Andar para longe de onde começou encerra (aqui na hora; o servidor limpa ao gravar).
import * as THREE from 'three';
import { B, RESTING, flatDist, r3, updateToken, inVehicle, flushMove } from './util.js';
import { structureBetween } from '../shared/reach.js'; // V9 (2.1f)
import { showBubble } from './poses.js';
import { localBox } from './furniture.js';
import { DANCES, WALK_STYLES, FLOOR_SITS, CLASS_FLOOR_SIT, SEAT_STYLES, LEAN_STYLES, TALK_MOODS, TALK_REACTIONS, REACTION_EMOJI, seatTalkAnim } from '../characters/socialAnims.js';

export { DANCES, WALK_STYLES, FLOOR_SITS, CLASS_FLOOR_SIT, SEAT_STYLES, LEAN_STYLES, TALK_MOODS, TALK_REACTIONS };
const DANCE_ANIM = Object.fromEntries(DANCES.map(d => [d.id, 'dance_' + d.id]));
const LEAN_BY = Object.fromEntries(LEAN_STYLES.map(l => [l.id, l]));
export const TALK_CYCLE = 3600;     // ms por "rodada" de falas/reações
const MOVED = 0.45;                 // m: saiu de onde começou → acabou (na tela)
const REACH = 3.5;                  // m: alcance para achar parede/árvore

export const serverNow = app => (app.socket?.serverNow ? app.socket.serverNow() : Date.now());
/** Hash inteiro rápido (determinístico em todos os clientes). */
function mix(a) { a |= 0; a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); return (a ^ (a >>> 16)) >>> 0; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** A atividade social do token está valendo agora (parado onde começou, sem pose/veículo/escalada, vivo)? */
export function socialActive(app, v, e) {
  const s = e?.social;
  if (!s || typeof s !== 'object') return false;
  // V6 (13): conversa vale também sentado (cadeira, sofá, banco, chão); dançar/encostar só de pé
  if ((e.pose && e.pose !== 'stand' && !(s.k === 'talk' && SEATED_TALK.has(e.pose))) || inVehicle(e) || e.climbing || (e.drunk || 0) >= 0.95 || B.carriers.has(e.id)) return false;
  if (app.scenes.isDead(e)) return false;
  const p = v?.displayPos;
  if (p && Array.isArray(s.p) && Math.hypot(p.x - s.p[0], p.z - s.p[2]) > MOVED) return false;
  return true;
}

/** Reação de conversa deste participante agora: out = { anim, speaking, k } (sem alocar). */
export function talkReaction(s, now, out) {
  const R = TALK_REACTIONS[s.m] || TALK_REACTIONS.pleasant;
  const N = Math.max(1, s.N | 0), n = (s.n | 0) % N;
  const k = Math.floor(Math.max(0, now - (s.t || 0)) / TALK_CYCLE);
  const h = hashStr(String(s.g || ''));
  out.k = k;
  if (N < 2) { out.anim = R.speak[0]; out.speaking = true; out.spk = n; return out; } // chamando quem foi convidado
  const spk = mix(h + k * 7919) % N; // quem fala nesta rodada
  out.spk = spk; // V8 (2.1h): índice de quem fala (a cabeça dos outros vira para ele)
  if (n === spk) { out.anim = R.speak[mix(h ^ (k * 31 + 7)) % R.speak.length]; out.speaking = true; return out; }
  // cada ouvinte numa reação diferente (índices vizinhos), mudando a cada rodada
  out.anim = R.listen[(mix(h + k * 104729) + n) % R.listen.length];
  out.speaking = false;
  return out;
}

const SEATED_TALK = new Set(['sit', 'sit_floor']);

// V8 (2.1h) — olhar da conversa sentada. A cada ~0,25 s (chamado de mods/aim.js): quem escuta olha para quem fala e quem fala olha
// para um ouvinte (trocando a cada ~1,2 s). out: Map tokenId → vista alvo. Reaproveita mapas/listas (sem alocar por quadro).
const _grp = new Map(), _tg = { anim: '', speaking: false, k: 0, spk: 0 };
const GAZE_MS = 1200;
export function talkGazeScan(app, out) {
  out.clear();
  for (const list of _grp.values()) list.length = 0;
  for (const v of app.scenes.tokens()) {
    const e = v.e, s = e.social;
    if (!s || s.k !== 'talk' || !SEATED_TALK.has(e.pose) || !s.g || !socialActive(app, v, e)) continue;
    let list = _grp.get(s.g);
    if (!list) _grp.set(s.g, list = []);
    list.push(v);
  }
  const now = serverNow(app);
  for (const [g, list] of _grp) {
    if (list.length < 2) { if (!list.length) _grp.delete(g); continue; }
    const s0 = list[0].e.social;
    talkReaction(s0, now, _tg);
    const N = Math.max(1, s0.N | 0);
    let spkV = null;
    for (const v of list) if (((v.e.social.n | 0) % N) === _tg.spk) { spkV = v; break; }
    if (!spkV) continue;
    const sub = Math.floor(Math.max(0, now - (s0.t || 0)) % TALK_CYCLE / GAZE_MS);
    for (const v of list) {
      if (v === spkV) {
        // quem fala olha para um ouvinte (muda a cada ~1,2 s)
        const pick = (mix(hashStr(String(g)) + _tg.k * 131 + sub * 17) % (list.length - 1));
        let j = 0, tgt = null;
        for (const o of list) { if (o === spkV) continue; if (j++ === pick) { tgt = o; break; } }
        if (tgt) out.set(v.e.id, tgt);
      } else out.set(v.e.id, spkV);
    }
  }
}
/** V6 (13): animação sentada com a reação da conversa ("<sentado>~T<reação>") — ou a própria base. Por quadro, sem alocar. */
export function seatAnim(app, v, e, base) {
  if (e?.social?.k !== 'talk' || !SEATED_TALK.has(e.pose) || !socialActive(app, v, e)) return base;
  const o = v._socSeat || (v._socSeat = { anim: '', speaking: false, k: 0 });
  talkReaction(e.social, serverNow(app), o);
  return seatTalkAnim(base, o.anim);
}

/** Animação de boneco/PNG para a atividade social ({ anim, t? }) ou null. Chamado por quadro: não aloca. */
export function animFor(app, v, e) {
  if (!socialActive(app, v, e)) return null;
  const s = e.social;
  const o = v._socAnim || (v._socAnim = { anim: '', t: null, speaking: false, k: 0 });
  o.t = null;
  if (s.k === 'dance') { o.anim = DANCE_ANIM[s.s] || 'dance_groove'; o.t = serverNow(app) / 1000; return o; } // todos no mesmo ritmo
  if (s.k === 'lean') { o.anim = LEAN_BY[s.s]?.anim || 'lean_wall'; return o; }
  if (s.k === 'talk') { talkReaction(s, serverNow(app), o); o.t = null; return o; }
  return null;
}

// ---------------------------------------------------------------- achar parede / árvore
const TREE_SPECIES = { 'tree-pine': ['pine', 9], 'tree-birch': ['birch', 7], 'tree-sakura': ['sakura', 5], 'tree-autumn': ['oak', 6], 'tree-willow': ['willow', 6], 'tree-palm': ['palm', 7], 'tree-dead': ['dead', 5], 'tree-winter': ['oak', 6], 'tree-apple': ['oak', 5], 'tree-orange': ['oak', 4.5], 'tree-cherry': ['sakura', 5] };
const TRUNK_R = { oak: 0.055, birch: 0.028, sakura: 0.05, willow: 0.05, pine: 0.035, palm: 0.032, dead: 0.045 };
const SPECIES_H = { oak: 6, birch: 7, sakura: 5, willow: 6, pine: 9, palm: 7, dead: 5 };
export const isTree = e => e?.kind === 'prop' && (/^tree(-|$)/.test(e.primitive || '') || /(^|[:\-_ ])(tree|arvore|árvore)/i.test(`${e.primitive || ''}`));
/** Tronco da árvore: centro e raio (m) na altura das costas. */
export function trunkOf(e) {
  const p = e.params || {};
  const [sp0, h0] = TREE_SPECIES[e.primitive] || [p.species || 'oak', 0];
  const sp = TRUNK_R[p.species || sp0] ? (p.species || sp0) : 'oak';
  const H = Math.max(1, Math.min(40, Number(p.height) || h0 || SPECIES_H[sp] || 6));
  const sc = Array.isArray(e.scale) ? Math.max(Math.abs(e.scale[0] || 1), Math.abs(e.scale[2] || 1)) : 1;
  const r = /^tree/.test(e.primitive || '') ? TRUNK_R[sp] * H * sc * 0.95 : 0.22 * sc;
  return { x: e.position[0], z: e.position[2], r: Math.max(0.08, Math.min(1.5, r)) };
}

/** Quanto as costas ficam atrás do centro do token (m) na pose de encostar. */
function leanDist(app, e, style) {
  const anim = LEAN_BY[style]?.anim || 'lean_wall';
  const v = app.scenes.view(e.id);
  const rig = v?.custom?.controller && (v.custom.controller.isDoll || v.custom.controller.isPuppet);
  if (!rig) return 0.24; // imagem comum: o plano fica a um palmo da parede
  const bodyM = (e.size?.[1] ?? 2.2) / 1.25;
  const k = { lean_wall: 0.135, lean_wall_foot: 0.17, sit_tree: 0.2, sit_tree_rest: 0.21 }[anim] ?? 0.14;
  return k * bodyM;
}

/** Parede (ou objeto alto de lado reto) mais perto: { kind, id, x, z (ponto na face), nx, nz, dist } ou null. */
export function findWall(app, pos, { id = null, reach = REACH, from = null } = {}) {
  let best = null;
  const y = pos[1];
  const P = from || pos; // V9 (2.1f): o lado e a distância são do TOKEN (`from`); o ponto clicado (`pos`) só diz em que trecho da parede
  for (const v of app.scenes.viewsOf('wall')) {
    const e = v.e;
    if (id && e.id !== id) continue;
    if (!e.a || !e.b || (e.hidden && !app.store.isGM)) continue;
    const [ax, az] = e.a, [bx, bz] = e.b;
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const ux = dx / len, uz = dz / len;
    const t = (pos[0] - ax) * ux + (pos[2] - az) * uz;
    if (t < -0.35 || t > len + 0.35) continue;
    const tc = Math.max(0.25, Math.min(len - 0.25, t)); // V9 (2.1f): junta de paredes
    const bottom = e.bottom || 0, top = bottom + (e.height ?? 3);
    if (bottom > y + 0.3 || top < y + 1.4) continue; // a parede tem que estar atrás das costas
    const side = Math.sign((P[0] - ax) * -uz + (P[2] - az) * ux) || 1;
    const nx = -uz * side, nz = ux * side, th = e.thickness ?? 0.2;
    const d = (P[0] - ax) * nx + (P[2] - az) * nz - th / 2;
    if (d < -0.3 || d > reach) continue;
    const ops = app.scenes.openingsFor?.(e) || [];
    if (ops.some(o => tc > Math.min(o.t0, o.t1) - 0.35 && tc < Math.max(o.t0, o.t1) + 0.35 && o.bottom < y + 1.5)) continue; // porta/janela
    if (!best || d < best.dist) best = { kind: 'wall', id: e.id, x: ax + ux * tc + nx * th / 2, z: az + uz * tc + nz * th / 2, nx, nz, dist: d };
  }
  // objetos altos de lado reto (estante, armário, contêiner, muro do pacote): face da caixa orientada
  for (const v of app.scenes.viewsOf('prop')) {
    const e = v.e;
    if (id && e.id !== id) continue;
    if (!v.content || !v.root.visible || isTree(e) || /^(veh|mount):/.test(e.primitive || '') || e.collider === 'none' || B.carriers.has(e.id)) continue;
    if (flatDist(e.position, P) > 12) continue;
    const f = propFace(v, P);
    if (!f || f.top < y + 1.4 || f.bottom > y + 0.3 || f.len < 0.6 || f.dist < -0.3 || f.dist > reach) continue;
    if (!best || f.dist < best.dist) best = f;
  }
  return best;
}
const _m4 = new THREE.Matrix4(), _cen = new THREE.Vector3(), _bx = new THREE.Vector3(), _bz = new THREE.Vector3(), _sc = new THREE.Vector3(), _qq = new THREE.Quaternion();
function propFace(v, p) {
  const box = localBox(v);
  if (box.isEmpty()) return null;
  v.root.updateMatrixWorld();
  v.root.matrixWorld.decompose(_cen, _qq, _sc);
  _bx.set(1, 0, 0).applyQuaternion(_qq); _bx.y = 0; _bx.normalize();
  _bz.set(0, 0, 1).applyQuaternion(_qq); _bz.y = 0; _bz.normalize();
  box.getCenter(_cen).applyMatrix4(v.root.matrixWorld);
  const hx = (box.max.x - box.min.x) / 2 * Math.abs(_sc.x), hz = (box.max.z - box.min.z) / 2 * Math.abs(_sc.z), hy = (box.max.y - box.min.y) / 2 * Math.abs(_sc.y);
  if (hy * 2 < 1.4 || hx > 20 || hz > 20 || hx < 0.15 || hz < 0.15) return null;
  const dx = p[0] - _cen.x, dz = p[2] - _cen.z;
  const lx = dx * _bx.x + dz * _bx.z, lz = dx * _bz.x + dz * _bz.z;
  const ox = Math.abs(lx) - hx, oz = Math.abs(lz) - hz;
  let nx, nz, half, t, cx, cz;
  if (ox >= oz) { const s = Math.sign(lx) || 1; nx = _bx.x * s; nz = _bx.z * s; half = hz; t = Math.max(-hz + 0.2, Math.min(hz - 0.2, lz)); cx = _cen.x + nx * hx + _bz.x * t; cz = _cen.z + nz * hx + _bz.z * t; }
  else { const s = Math.sign(lz) || 1; nx = _bz.x * s; nz = _bz.z * s; half = hx; t = Math.max(-hx + 0.2, Math.min(hx - 0.2, lx)); cx = _cen.x + nx * hz + _bx.x * t; cz = _cen.z + nz * hz + _bx.z * t; }
  return { kind: 'prop', id: v.e.id, x: cx, z: cz, nx, nz, len: half * 2, dist: Math.max(ox, oz), top: _cen.y + hy, bottom: _cen.y - hy };
}
/** Árvore mais perto (tronco a até `reach` m da borda). */
export function findTree(app, pos, { id = null, reach = REACH } = {}) {
  let best = null;
  for (const v of app.scenes.viewsOf('prop')) {
    const e = v.e;
    if (id ? e.id !== id : !isTree(e)) continue;
    if (e.hidden && !app.store.isGM) continue;
    const T = trunkOf(e);
    const d = Math.hypot(pos[0] - T.x, pos[2] - T.z) - T.r;
    if (d > reach && !id) continue;
    if (!best || d < best.dist) best = { kind: 'tree', id: e.id, ...T, dist: d };
  }
  return best;
}

/** Posição e direção para encostar o token `e` no alvo (parede ou árvore). near = ponto clicado (opcional). */
export function leanSpot(app, e, style, { targetId = null, near = null } = {}) {
  const st = LEAN_BY[style] || LEAN_BY.wall;
  const cur = app.scenes.view(e.id)?.displayPos?.toArray() || e.position, from = near || cur;
  const dist = st.on === 'tree' ? leanDist(app, e, st.id) : Math.max(leanDist(app, e, st.id), (app.physics?.radiusOf?.(e) ?? 0.25) + 0.03); // V9 (2.1f): o centro fica a raio + 3 cm da face
  let x, z, nx, nz, target;
  if (st.on === 'tree') {
    target = findTree(app, from, { id: targetId });
    if (!target) return null;
    let dx = from[0] - target.x, dz = from[2] - target.z, L = Math.hypot(dx, dz);
    if (L < 0.05) { const f = (e.facing || 0) + Math.PI; dx = Math.cos(f); dz = Math.sin(f); L = 1; }
    nx = dx / L; nz = dz / L;
    x = target.x + nx * (target.r + dist); z = target.z + nz * (target.r + dist);
  } else {
    target = findWall(app, from, { id: targetId, from: cur });
    if (!target) return null;
    nx = target.nx; nz = target.nz;
    x = target.x + nx * dist; z = target.z + nz * dist;
  }
  if (Math.hypot(x - e.position[0], z - e.position[2]) > 3.9) return null; // longe demais (o servidor limita a 4 m)
  const y = app.scenes.surfaceHeightAt(x, z, (e.position[1] || 0) + 0.6, e.id);
  if (structureBetween(Object.values(app.store.scene?.entities || {}), [cur[0], (cur[1] || 0) + 1, cur[2]], [x, y + 1, z], new Set([e.id]))) return null; // V9 (2.1f): nunca do outro lado da parede
  return { pos: [r3(x), r3(y), r3(z)], facing: r3(Math.atan2(nz, nx)), target, dist };
}

// ---------------------------------------------------------------- comandos
function usable(app, e, quiet = false) {
  if (!e || e.kind !== 'token' || !app.interaction.canControl(e)) return false;
  if (app.scenes.isDead(e)) { if (!quiet) app.toast('☠️ Morto não dança, não encosta e não conversa.', 'error'); return false; }
  if ((e.drunk || 0) >= 0.95) { if (!quiet) app.toast('🥴 Caído de bêbado…', 'error'); return false; }
  if (inVehicle(e) || B.carriers.has(e.id)) { if (!quiet) app.toast('Saia do veículo / solte-se primeiro.', 'info'); return false; }
  return true;
}
/** Mudanças para "ficar de pé" antes de uma atividade (sai do assento/chão/agachado; escalada solta). */
function standChanges(e) {
  const ch = {};
  if (e.pose && e.pose !== 'stand') ch.pose = null;
  if (e.furniture) ch.furniture = null;
  if (e.concealed) ch.concealed = null;
  if (e.expression === 'sleep') ch.expression = null;
  if (Array.isArray(e.furniture?.stand)) ch.position = e.furniture.stand.map(r3);
  if (e.anim) ch.anim = null;
  return ch;
}
export async function dance(app, ids, style = 'groove') {
  if (!DANCE_ANIM[style]) style = 'groove';
  let n = 0;
  for (const id of [].concat(ids)) {
    const e = app.store.entity(id);
    if (!usable(app, e)) continue;
    if (B.climbs.has(id)) B.hooks.letGo?.(id);
    if (e.social?.k === 'talk') await leave(app, id);
    await flushMove(app, id); // V9 (2.1h)
    const ch = standChanges(e);
    const p = ch.position || app.scenes.view(id)?.displayPos?.toArray().map(r3) || e.position;
    ch.social = { k: 'dance', s: style, t: serverNow(app), p };
    await updateToken(app, id, ch).then(() => n++, err => app.toast(err.message, 'error'));
  }
  if (n) { const d = DANCES.find(x => x.id === style); app.toast(`${d.icon} Dançando: ${d.label} — ande para parar`, 'info', 1800); }
  return n;
}
export async function lean(app, id, style = 'wall', opts = {}) {
  const e = app.store.entity(id);
  if (!usable(app, e)) return false;
  await flushMove(app, id); // V9 (2.1h): antes de procurar a parede (o limite de 4 m e o lado dela contam da posição ATUAL)
  const st = LEAN_BY[style] || LEAN_BY.wall;
  const spot = leanSpot(app, e, st.id, opts);
  if (!spot) { app.toast(st.on === 'tree' ? '🌳 Nenhuma árvore perto — chegue mais perto do tronco.' : '🧱 Nenhuma parede perto — chegue mais perto (de costas para ela).', 'info'); return false; }
  if (e.social?.k === 'talk') await leave(app, id);
  const ch = standChanges(e);
  Object.assign(ch, { position: spot.pos, facing: spot.facing, social: { k: 'lean', s: st.id, id: spot.target.id, t: serverNow(app), p: spot.pos } });
  try { await updateToken(app, id, ch); return true; } catch (err) { app.toast(err.message, 'error'); return false; }
}
export async function leave(app, id) {
  try { await app.socket.request('social.leave', { sceneId: app.store.viewSceneId, tokenId: id }); } catch (err) { app.toast(err.message, 'error'); }
}
export async function stop(app, ids) {
  for (const id of [].concat(ids)) {
    const e = app.store.entity(id);
    if (!e?.social || !app.interaction.canControl(e)) continue;
    if (e.social.k === 'talk') await leave(app, id);
    else await updateToken(app, id, { social: null }).catch(err => app.toast(err.message, 'error'));
  }
}
/** Conversa: o primeiro id puxa (precisa ser meu); os outros entram (meus/NPCs) ou recebem convite (de outro jogador). */
export async function talk(app, ids, mood = 'pleasant') {
  ids = [...new Set([].concat(ids).filter(Boolean))];
  const a = app.store.entity(ids[0]);
  if (!usable(app, a)) return null;
  try {
    const r = await app.socket.request('social.talk', { sceneId: app.store.viewSceneId, ids, mood });
    const m = TALK_MOODS.find(x => x.id === mood);
    app.toast(`${m.icon} Conversa ${m.label.toLowerCase()} — ${r.joined.length} participando${r.invited.length ? `, ${r.invited.length} convidado(s)` : ''}. Ande para sair.`, 'info', 2600);
    return r;
  } catch (err) { app.toast(err.message, 'error'); return null; }
}
export async function join(app, g, tokenId) {
  try { return await app.socket.request('social.join', { sceneId: app.store.viewSceneId, g, tokenId }); } catch (err) { app.toast(err.message, 'error'); return null; }
}
/** Preferências do token (estilo de andar, jeito de sentar no chão, postura nos assentos). */
export async function setPref(app, ids, key, value) {
  let n = 0;
  for (const id of [].concat(ids)) {
    const e = app.store.entity(id);
    if (!e || !app.interaction.canControl(e)) continue;
    await updateToken(app, id, { [key]: value || null }).then(() => n++, err => app.toast(err.message, 'error'));
  }
  return n;
}
export const floorSitOf = e => e?.sitStyle || CLASS_FLOOR_SIT[e?.class?.id] || 'classic';

// ---------------------------------------------------------------- token comum: movimento procedural (só transformações)
const _c = new THREE.Vector3(), _toCam = new THREE.Vector3(), _right = new THREE.Vector3(), _qr = new THREE.Quaternion();
const _R = { anim: '', speaking: false, k: 0 };
// gestos da conversa para quem não tem quadros: [pulo, balanço lateral (rad), inclinação, achatamento]
const TALK_FX = {
  talk: [0.012, 0.03, 0, 0], talk_happy: [0.02, 0.04, 0, 0], talk_tense: [0.008, 0.02, 0, 0.01], talk_angry: [0.02, 0.05, 0, 0.02],
  nod: [0.025, 0, 0, 0.015], laugh: [0.04, 0.06, 0, 0.03], listen: [0.004, 0.02, 0, 0], listen_tense: [0.004, 0.015, 0, 0], think: [0.004, 0.05, 0, 0],
  shrug: [0.03, 0.02, 0, 0.02], cross_arms: [0.003, 0.035, 0, 0], cross_arms_angry: [0.01, 0.04, 0, 0], hands_hips: [0.003, 0.03, 0, 0],
  hands_hips_angry: [0.012, 0.04, 0, 0], scratch_head: [0.01, 0.05, 0, 0], shake_head: [0.004, 0.08, 0, 0], point: [0.015, 0.03, 0, 0.01], facepalm: [0.01, 0.03, 0, 0.04],
};
// dança no token comum: [batidas/s, pulo, balanço (rad), deslocamento lateral, achatamento]
const DANCE_FX = { groove: [2, 0.05, 0.08, 0.03, 0.04], disco: [2, 0.04, 0.12, 0.04, 0.02], samba: [3, 0.035, 0.14, 0.05, 0.03], robot: [2, 0.02, 0.1, 0, 0], club: [2.2, 0.16, 0.05, 0, 0.06], ballet: [0.8, 0.06, 0.06, 0.02, -0.04], macarena: [2, 0.03, 0.1, 0.04, 0.02], slow: [0.7, 0.01, 0.06, 0.03, 0] };
// estilo de andar no token comum: [pulo por passo, balanço do quadril (rad), deslocamento lateral, esticar]
const WALK_FX = { delicate: [0.012, 0.02, 0.005, 0], feminine: [0.015, 0.055, 0.015, 0], swagger: [0.02, 0.1, 0.03, 0], brute: [0.05, 0.05, 0.02, -0.03], clumsy: [0.04, 0.09, 0.03, 0], elegant: [0.005, 0.015, 0.004, 0.02], upright: [0.008, 0.008, 0, 0.03], tired: [0.02, 0.03, 0.01, -0.05], cool: [0.04, 0.05, 0.01, 0] };

/** Depois da camada de pose do pacote B (mesmo quadro): soma pulos/balanços ao grupo da pose. */
export function tickBillboard(app, v, dt, camera) {
  const P = v.act, e = v.e;
  if (!P || !P.group || dt <= 0) return;
  const s = e.social, ws = e.walkStyle;
  const sitT = s?.k === 'lean' && (s.s === 'tree_sit' || s.s === 'tree_rest');
  if (!s && !ws && !P.socSit) return;
  // o boneco e o PNG desenham tudo nos quadros; aqui só balões da conversa
  const custom = !!(v.custom?.controller?.isDoll || v.custom?.controller?.isPuppet);
  const active = !!s && socialActive(app, v, e);
  if (active && s.k === 'talk') {
    talkReaction(s, serverNow(app), _R);
    if (P.socK !== _R.k || P.socAnim !== _R.anim) {
      const first = P.socAnim == null;
      P.socK = _R.k; P.socAnim = _R.anim;
      // balão: quem fala (sempre) e as reações de quem escuta no token comum
      if (!first && (_R.speaking || !custom)) showBubble(v, REACTION_EMOJI[_R.anim] || '💬', 2.4);
    }
  } else if (P.socAnim != null) { P.socAnim = null; P.socK = -1; }
  if (custom || P.lie > 0.05 || B.carriers.has(e.id)) { P.socSit = 0; return; }
  const h = e.size?.[1] ?? 1.6;
  let dy = 0, dx = 0, roll = 0, sy = 1;
  // sentado no pé da árvore: abaixa como "sentar no chão"
  const sitK = active && sitT ? 1 : 0;
  P.socSit = (P.socSit || 0) + (sitK - (P.socSit || 0)) * Math.min(1, dt * 6);
  if (P.socSit < 0.002) P.socSit = 0;
  if (P.socSit) { sy *= 1 - 0.2 * P.socSit; dy -= h * 0.36 * P.socSit; }
  const T = serverNow(app) / 1000;
  if (active && s.k === 'dance') {
    const F = DANCE_FX[s.s] || DANCE_FX.groove;
    const ph = T * F[0] * Math.PI;
    if (s.s === 'robot') { const step = Math.floor(T * F[0]) % 4; roll = [-1, 0, 1, 0][step] * F[2]; dy = (step % 2) * F[1]; }
    else {
      dy = F[1] * Math.abs(Math.sin(ph));
      roll = F[2] * Math.sin(ph * 0.5);
      dx = F[3] * Math.sin(ph * 0.5);
      sy *= 1 - F[4] * Math.abs(Math.cos(ph));
    }
  } else if (active && s.k === 'talk') {
    const F = TALK_FX[_R.anim] || TALK_FX.talk;
    const ph = T * Math.PI * 2;
    dy = F[0] * Math.abs(Math.sin(ph * (_R.anim === 'nod' ? 2 : 1.3)));
    roll = F[1] * Math.sin(ph * (_R.anim === 'shake_head' ? 1.6 : 0.5) + (s.n | 0));
    sy *= 1 - F[3] * Math.abs(Math.sin(ph));
  } else if (ws && WALK_FX[ws] && (P.speed || 0) > 0.3 && !e.pose) {
    const F = WALK_FX[ws];
    P.socStep = ((P.socStep || 0) + dt * Math.min(6, P.speed) * 1.25) % 1000; // ~1 passada a cada 0,8 m
    const ph = P.socStep * Math.PI * 2;
    dy = F[0] * Math.abs(Math.sin(ph));
    roll = F[1] * Math.sin(ph * 0.5) + (ws === 'clumsy' ? 0.04 * Math.sin(ph * 1.37 + 1) : 0);
    dx = F[2] * Math.sin(ph * 0.5);
    sy *= 1 + F[3];
  }
  if (!dy && !dx && !roll && sy === 1) { if (P.socFx) P.socFx.roll = P.socFx.dy = 0; return; }
  camera.getWorldPosition(_c);
  const dp = v.displayPos;
  _toCam.set(_c.x - dp.x, 0, _c.z - dp.z);
  if (_toCam.lengthSq() < 1e-4) _toCam.set(0, 0, 1);
  _toCam.normalize();
  _right.set(_toCam.z, 0, -_toCam.x);
  const g = P.group;
  g.position.y += dy;
  if (dx) { g.position.x += _right.x * dx; g.position.z += _right.z * dx; }
  if (sy !== 1) g.scale.y *= sy;
  if (roll) g.quaternion.premultiply(_qr.setFromAxisAngle(_toCam, roll));
  if (v.plate && P.top != null) v.plate.position.y = P.top + 0.12 + dy + (sy - 1) * h;
  // medidas para os testes (amplitude do balanço/pulo do token comum)
  P.socFx = P.socFx || { roll: 0, dy: 0 };
  P.socFx.roll = roll; P.socFx.dy = dy;
}

export { RESTING };
