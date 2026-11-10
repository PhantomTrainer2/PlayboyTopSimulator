// V7 (pacote T, itens 3, 20 e 22) — mapas de terror no servidor.
//   Campos do token só do mestre/servidor: hact (comportamento perturbado), hscene (cena em loop), rig (corpo preso),
//   hxSpawn (pedido de monstro do gerador). Já ficam fora de PLAYER_TOKEN_KEYS; aqui a guarda recusa também o
//   entity.create de jogador que traga esses campos, e o mestre tem os valores normalizados (public/js/horror/acts.js).
//   hx.scene.trigger { sceneId, id }   decapitação em espera: o mestre ou um jogador com token a ≤ 8 m da vítima
//                                      dispara o golpe — o monstro passa a 'post' (golpear), a cabeça voa no instante do
//                                      golpe (gore.limb do pacote E), jorro do pescoço e a vítima morre ali.
//   hx.push { sceneId, id, d:[x,z], s } corpo pendurado: o mestre ou quem tem token a ≤ 3 m empurra (fx para todos).
import { HX_KEYS, normAct, normScene, normRig, SCENE_BY, roleOf } from '../../public/js/horror/acts.js';

const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } };

export function register(api) {
  const { handlers: H, isGM, broadcast, applyEntityChanges, messageGuards } = api;
  const fx = (room, sid, f) => broadcast(room, { t: 'fx', sceneId: sid, fx: f, by: 'sistema' });
  const sceneOf = (room, sid) => room.state.scenes?.[sid] || null;
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const ownsNear = (client, room, sc, p, r) => Object.values(sc.entities || {}).some(t => t.kind === 'token' && (t.ownerIds || []).includes(client.user?.id) && t.position && flat(t.position, p) <= r);
  const touches = obj => obj && typeof obj === 'object' && Object.keys(obj).some(k => HX_KEYS.includes(k.split('.')[0]));

  // ---------------------------------------------------------------- guarda: jogador não mexe; mestre normalizado
  messageGuards?.push((client, room, msg) => {
    if (!msg) return undefined;
    const t = String(msg.t || '');
    if (t !== 'entity.create' && t !== 'entity.update') return undefined;
    const list = t === 'entity.create' ? (msg.entities || [msg.entity]) : (msg.updates || [{ changes: msg.changes }]).map(u => u?.changes);
    if (!isGM(client)) {
      if (list.some(touches)) throw new Error('Só o mestre controla as cenas de terror');
      return undefined;
    }
    for (const o of list) {
      if (!o || typeof o !== 'object') continue;
      if (o.hact) o.hact = normAct(o.hact);
      if (o.hscene) o.hscene = normScene(o.hscene);
      if (o.rig) o.rig = normRig(o.rig);
      if (o.hxSpawn && typeof o.hxSpawn !== 'object') delete o.hxSpawn;
    }
    return undefined;
  });

  // ---------------------------------------------------------------- decapitação (a cena em espera dispara)
  const busy = new Set();
  H['hx.scene.trigger'] = (client, room, msg) => {
    const sid = msg?.sceneId, sc = sceneOf(room, sid);
    if (!sc) throw new Error('Cena não encontrada');
    const id = String(msg.id || '');
    const parts = Object.values(sc.entities || {}).filter(e => e.kind === 'token' && e.hscene?.id === id);
    const victim = parts.find(e => e.hscene.r === 'victim'), killer = parts.find(e => e.hscene.r !== 'victim');
    const S = SCENE_BY[victim?.hscene?.k];
    if (!victim || !killer || !S?.trigger) return { ok: false };
    if (victim.hscene.ph === 'post' || victim.pose === 'dead') return { ok: false, done: true };
    if (!isGM(client) && !ownsNear(client, room, sc, victim.position, S.trigger + 1)) throw new Error('Longe demais');
    const key = room.state.id + '|' + id;
    if (busy.has(key)) return { ok: false, busy: true };
    busy.add(key);
    const t = Date.now();
    // o monstro começa a golpear agora; o golpe acerta em hits[0] do ciclo
    applyEntityChanges(SYS, room, sid, killer, { hscene: { ...killer.hscene, ph: 'post', t } });
    const hitMs = Math.round((S.hits[0]?.[0] ?? 0.4) * S.period * 1000);
    setTimeout(() => {
      try {
        const v = sceneOf(room, sid)?.entities?.[victim.id];
        if (!v) return;
        const from = killer.position;
        // cabeça voando (efeito e estado do pacote E: gore.limb do mestre, mesmo com desmembramento desligado)
        try { H['gore.limb']?.(SYS, room, { sceneId: sid, tokenId: v.id, limbs: ['head'], force: true, from, power: 1.6 }); } catch (err) { console.warn('[terror] cabeça', err.message); }
        const p = v.position;
        fx(room, sid, { type: 'hx.chop', p: [p[0], p[1] + 0.9, p[2]] });
        fx(room, sid, { type: 'gore.gush', id: v.id, dur: 3.5, at: 0.62, n: 1.4 });
        applyEntityChanges(SYS, room, sid, v, { pose: 'dead', effects: [{ conditionId: 'dead', name: 'Morto' }], deathStyle: { k: 'prone', v: 0 }, hscene: { ...v.hscene, ph: 'post', t }, noSheet: true, corpse: true });
      } finally { busy.delete(key); }
    }, hitMs);
    return { ok: true, at: t + hitMs };
  };

  // ---------------------------------------------------------------- empurrar corpo pendurado
  const pushAt = new Map();
  H['hx.push'] = (client, room, msg) => {
    const sid = msg?.sceneId, sc = sceneOf(room, sid);
    const e = sc?.entities?.[msg?.id];
    if (!e || e.kind !== 'token' || !e.rig || !['hang', 'feet'].includes(e.rig.m)) throw new Error('Corpo pendurado não encontrado');
    if (!isGM(client) && !ownsNear(client, room, sc, e.position, 3)) throw new Error('Longe demais');
    const k = client.user?.id + '|' + e.id, now = Date.now();
    if (now - (pushAt.get(k) || 0) < 400) return { ok: false };
    pushAt.set(k, now);
    const d = Array.isArray(msg.d) ? [Number(msg.d[0]) || 0, Number(msg.d[1]) || 0] : [1, 0];
    fx(room, sid, { type: 'hx.push', id: e.id, d, s: Math.max(0.2, Math.min(2.5, Number(msg.s) || 1)) });
    return { ok: true };
  };
  void roleOf;
}
