// V5 (S, pedido 12) — natação e fôlego (servidor, autoritativo).
//  - Fôlego (token.needs.breath, barra "Fôlego" registrada em public/js/water/breath.js pela base do pacote N):
//    simulado aqui 1×/s em TEMPO REAL (não no relógio do jogo): cabeça abaixo da superfície de uma água da cena →
//    esvazia (mais rápido para quem nada mal; tanque/snorkel/máscara ajudam); fora d'água enche de novo.
//  - Fôlego zerado: afogamento pela regra da mesa (room.state.settings.swim): 'hp' = perde `dmg` PV a cada
//    `every` s · 'down' = cai a 0 PV de uma vez · 'none' = só o aviso.
//  - token.swim (0..100, quão bem nada) só o MESTRE escreve (fora de PLAYER_TOKEN_KEYS); token.dive (metros
//    mergulhado) o DONO escreve (validado: 0..60).
// Mensagens: water.swim.cfg { changes: { drown, dmg, every, on } } (mestre) → { ok, cfg }
//            water.swim.set { sceneId, tokenIds, swim } (mestre) → { ok }
import { allLiveRooms } from '../rooms.js';
import { waterInfo } from '../../public/js/engine/water.js';
import { swimSkill, diveGear, breathRate, drownCfg } from '../../public/js/water/breath.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export async function register(api) {
  const { handlers, isGM, applyEntityChanges, PLAYER_TOKEN_KEYS, permissionHooks, broadcast, scheduleSave, isDeadToken } = api;
  if (!PLAYER_TOKEN_KEYS.includes('dive')) PLAYER_TOKEN_KEYS.push('dive');
  // dive: número pequeno (ou nulo); swim: só o mestre (já fica de fora das chaves do jogador)
  permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token' || !changes) return undefined;
    if ('dive' in changes) {
      const v = changes.dive;
      if (v === null || v === undefined || v === 0) changes.dive = null;
      else if (!Number.isFinite(Number(v))) return false;
      else changes.dive = Math.round(Math.max(0, Math.min(60, Number(v))) * 100) / 100;
    }
    if ('swim' in changes && changes.swim !== null) {
      if (!Number.isFinite(Number(changes.swim))) return false;
      changes.swim = Math.round(Math.max(0, Math.min(100, Number(changes.swim))));
    }
    return undefined;
  });

  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  const drownAcc = new Map(); // token → segundos sem ar
  const dead = (room, tok) => { try { return isDeadToken ? !!isDeadToken(room, tok) : false; } catch { return false; } };

  function changeHp(room, sceneId, tok, delta) {
    if (api.items?.changeHp) return api.items.changeHp(SYS, room, sceneId, tok, delta);
    const hp = tok.stats?.hp || { value: 10, max: 10 };
    const v = Math.max(-99, Math.min(hp.max ?? 9999, (hp.value ?? 10) + delta));
    applyEntityChanges(SYS, room, sceneId, tok, { 'stats.hp': { value: v, max: hp.max ?? 10 } });
    return v - (hp.value ?? 10);
  }

  /** Profundidade (m) da cabeça abaixo da superfície da água mais alta onde o token está (≤ 0 = respirando). */
  function headDepth(waters, tok) {
    const [x, y, z] = tok.position || [0, 0, 0];
    const h = Math.max(0.4, num(tok.size?.[1], 1.6));
    let best = -1;
    for (const w of waters) {
      let info = null;
      try { info = waterInfo(w, x, z); } catch { info = null; }
      if (!info) continue;
      const bottom = info.level - Math.max(info.bed, num(w.depth, 0), 0.5) - 0.6;
      if (y > info.level + 0.3 || y < bottom) continue;
      best = Math.max(best, info.level - (y + h * 0.9));
    }
    return best;
  }

  function tickRoom(room) {
    const cfg = drownCfg(room.state.settings);
    if (!cfg.on) return;
    for (const [sceneId, sc] of Object.entries(room.state.scenes || {})) {
      const ents = Object.values(sc.entities || {});
      const waters = ents.filter(e => e.kind === 'water' && !e.hidden && Array.isArray(e.position));
      for (const tok of ents) {
        if (tok.kind !== 'token' || !Array.isArray(tok.position)) continue;
        const cur = Number.isFinite(tok.needs?.breath) ? tok.needs.breath : 100;
        if (!waters.length && cur >= 100) continue;
        if (tok.vehicleId || tok.seat || tok.mountId || tok.carriedBy || dead(room, tok)) { drownAcc.delete(tok.id); continue; }
        const hd = waters.length ? headDepth(waters, tok) : -1;
        if (hd <= 0.02 && cur >= 100) { drownAcc.delete(tok.id); continue; }
        const rate = breathRate(tok, hd, diveGear(tok));
        const v = Math.max(0, Math.min(100, cur + rate));
        if (Math.abs(v - cur) >= 0.05 || (v === 0 && cur !== 0)) {
          if (api.needs?.set) api.needs.set(room, sceneId, tok, { values: { breath: Math.round(v * 10) / 10 } });
          else applyEntityChanges(SYS, room, sceneId, tok, { 'needs.breath': Math.round(v * 10) / 10 });
        }
        // sem ar: afogamento pela regra da mesa
        if (v <= 0.5 && hd > 0.02) {
          const acc = (drownAcc.get(tok.id) || 0) + 1;
          drownAcc.set(tok.id, acc);
          if (cfg.drown === 'none') continue;
          if (cfg.drown === 'down') {
            const hp = num(tok.stats?.hp?.value, 0);
            if (hp > 0) { changeHp(room, sceneId, tok, -hp); fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: '🌊', text: 'afogou' }); }
          } else if (acc % cfg.every < 1) {
            changeHp(room, sceneId, tok, -cfg.dmg);
            fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: '🫧', text: '-' + cfg.dmg });
          }
        } else drownAcc.delete(tok.id);
      }
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room); } catch (err) { console.warn('[natação]', err); }
    }
  }, 1000);
  timer.unref?.();

  handlers['water.swim.cfg'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre muda a regra de afogamento');
    const cur = room.state.settings.swim && typeof room.state.settings.swim === 'object' ? room.state.settings.swim : {};
    const ch = msg.changes && typeof msg.changes === 'object' ? msg.changes : {};
    const next = { ...cur };
    if ('drown' in ch && ['hp', 'down', 'none'].includes(ch.drown)) next.drown = ch.drown;
    if ('dmg' in ch) next.dmg = Math.max(1, Math.min(100, Math.round(num(ch.dmg, 2))));
    if ('every' in ch) next.every = Math.max(1, Math.min(60, num(ch.every, 3)));
    if ('on' in ch) next.on = !!ch.on;
    room.state.settings.swim = next;
    scheduleSave(room);
    broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
    return { ok: true, cfg: drownCfg(room.state.settings) };
  };

  handlers['water.swim.set'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre define quão bem um token nada');
    const sceneId = msg.sceneId || room.state.activeSceneId;
    const sc = room.state.scenes[sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const v = msg.swim === null ? null : Math.round(Math.max(0, Math.min(100, num(msg.swim, 50))));
    let n = 0;
    for (const id of [].concat(msg.tokenIds || [])) {
      const tok = sc.entities[id];
      if (tok?.kind !== 'token') continue;
      applyEntityChanges(client, room, sceneId, tok, { swim: v });
      n++;
    }
    return { ok: true, n };
  };

  api.swim = { tick: tickRoom, headDepth, skill: swimSkill };
}
