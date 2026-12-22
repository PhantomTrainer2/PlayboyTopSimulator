// V6 (item 6) — água congelada no cliente: com a neve no máximo (ou o mestre mandando), toda água da cena (mar, rio,
// lago, piscina, pântano, volume) vira gelo aos poucos:
//  - visual por uniform (uIce/uIceSnow no shader da água, sempre o mesmo programa — sem recompilar);
//  - gelo firme (≥ 60%): o chão passa a ser a superfície do gelo (gancho de altura do núcleo) — ninguém nada nem afunda;
//    quem estava nadando sobe para cima do gelo; barcos ficam parados na superfície lisa (sem ondas);
//  - em 3ª pessoa no gelo: inércia (arranca devagar, continua deslizando ao soltar) e chance de escorregar e cair
//    (tombo das ações, app.actions.trip) — maior correndo e virando de repente;
//  - passos soam como piso duro (ou neve, com neve acumulada); quando derrete abaixo de 60%, volta a ser água.
// Estado e regras: water/iceModel.js (servidor: server/mods/ice.js). Mestre: water.freeze { mode } (conferido lá).
import * as THREE from 'three';
import { ICE_STATE, iceAmount, iceSolid, freezeMode, ICE_MODES } from './iceModel.js';

const ICE_TOP = 0.02;        // espessura acima do nível calmo
const DEPTH_REACH = 2.4;     // quem está até esta profundidade é levantado para cima do gelo

export function installIce(app, world) {
  const st = app.store;
  const now = () => app.socket?.serverNow?.() ?? Date.now();

  /** Gelo firme sob (x, z) na altura y? Devolve a altura do gelo ou null. */
  function iceTopAt(x, z, y = null) {
    if (!ICE_STATE.solid) return null;
    const q = world.query(x, z, y);
    if (!q) return null;
    return q.info.level + ICE_TOP;
  }

  // ---- por quadro: quantidade de gelo → uniforms das águas e "congelada" para os passos (sem alocar)
  let lastA = -1, lastSnow = -1, tick = 0;
  app.frameHooks.push(() => {
    const sc = st.scene;
    const a = sc ? iceAmount(sc, now()) : 0;
    const snow = Math.min(1, (app.groundCover?.snowAmount || 0) * 1.3);
    ICE_STATE.amount = a; ICE_STATE.solid = iceSolid(a); ICE_STATE.snow = snow;
    // sem mudança: nada (a cada ~30 quadros reaplica — água refeita, com superfície nova, pega o gelo de agora)
    if (Math.abs(a - lastA) < 1e-4 && Math.abs(snow - lastSnow) < 1e-3 && (++tick % 30)) return;
    const views = app.scenes.viewsOf('water');
    lastA = a; lastSnow = snow;
    for (const v of views) {
      const u = v.water?._mat?.uniforms;
      if (u?.uIce) { u.uIce.value = a; u.uIceSnow.value = snow * a; }
      v.frozen = ICE_STATE.solid;
    }
  });

  // ---- chão: a superfície do gelo (vale para andar, pular, soltar token, NPCs, itens largados, carros)
  app.scenes.heightHooks?.push((x, z, fromY, y) => {
    if (!ICE_STATE.solid) return undefined;
    const top = iceTopAt(x, z);
    if (top === null || y >= top || fromY < top - DEPTH_REACH) return undefined;
    return top;
  });

  // ---- passos: piso duro (ou neve por cima), nunca "água"
  app.scenes.surfaceHooks.unshift((x, y, z) => {
    if (!ICE_STATE.solid) return null;
    const top = iceTopAt(x, z, y);
    if (top === null || Math.abs(y - top) > 0.35) return null;
    return ICE_STATE.snow > 0.35 ? 'snow' : 'tile';
  });

  // ---- 3ª pessoa: deslizar e escorregar (último gancho: depois de pulo, escalada, agachar, estilo de andar)
  const SL = new Map(); // tokenId → { vx, vz, cool }
  const _dir = new THREE.Vector3();
  let rulesMod = null, rulesAt = 0;
  const balanceOf = e => {
    // Acrobacia/Atletismo da ficha (pacote K) diminui a chance de cair; sem ficha, neutro
    if (performance.now() - rulesAt > 5000) {
      rulesAt = performance.now();
      try { const r = app.rules?.skill?.(e.id, 'acrobatics') || app.rules?.skill?.(e.id, 'athletics'); rulesMod = Number.isFinite(r?.mod) ? r.mod : 0; } catch { rulesMod = 0; }
    }
    return Math.max(0.35, Math.min(1.5, 1 - (rulesMod || 0) * 0.07));
  };
  app.interaction.followHooks.push(ctx => {
    const v = ctx.view, e = v.e;
    if (!ICE_STATE.solid || e.vehicleId || e.mountId || e.seat || e.pose === 'swim') { if (SL.size) SL.delete(e.id); return; }
    const p = v.displayPos;
    const top = iceTopAt(p.x, p.z, p.y);
    if (top === null || Math.abs(p.y - top) > 0.3) { SL.delete(e.id); return; }
    let s = SL.get(e.id);
    if (!s) SL.set(e.id, s = { vx: 0, vz: 0, cool: 0 });
    const dt = Math.min(ctx.dt || 0.016, 0.05);
    s.cool = Math.max(0, s.cool - dt);
    const wx = ctx.dir ? ctx.dir.x * ctx.speed : 0, wz = ctx.dir ? ctx.dir.z * ctx.speed : 0;
    const k = ctx.dir ? 1.5 : 0.55; // aceleração ao andar / atrito ao soltar (gelo: pouco dos dois)
    const sp0 = Math.hypot(s.vx, s.vz);
    s.vx += (wx - s.vx) * Math.min(1, k * dt);
    s.vz += (wz - s.vz) * Math.min(1, k * dt);
    const sp = Math.hypot(s.vx, s.vz);
    // escorregar: correndo, arrancando forte ou virando de repente com embalo
    if (ctx.dir && s.cool <= 0 && app.interaction.canControl(e)) {
      const dot = sp0 > 0.3 ? (s.vx * ctx.dir.x + s.vz * ctx.dir.z) / Math.max(sp, 1e-3) : 1;
      let rate = (ctx.run ? 0.09 : 0.012) * Math.min(1.5, sp / 3);
      if (sp0 > 1.6 && dot < 0.35) rate += (0.35 - dot) * 2.2;
      if (Math.random() < rate * balanceOf(e) * dt) {
        s.vx *= 0.25; s.vz *= 0.25; s.cool = 4;
        if (app.actions?.trip) { app.actions.trip(e.id); ctx.handled = true; return; }
      }
    }
    // V9: só zera quem está PARANDO; arrancando, a velocidade acumula (acima de ~109 FPS cada quadro soma < 0,04 e ninguém entrava no gelo)
    if (sp < 0.04) { if (!ctx.dir) { s.vx = s.vz = 0; return; } ctx.speed = 0.0001; return; }
    _dir.set(s.vx / sp, 0, s.vz / sp);
    ctx.dir = _dir;
    ctx.speed = sp;
  });

  // ---- mestre: interruptor (conferido no servidor)
  const setMode = mode => app.socket.request('water.freeze', { sceneId: st.viewSceneId, mode }).then(r => { app.toast?.(mode === 'on' ? '🧊 A água da cena está congelando.' : mode === 'off' ? '💧 A água da cena está descongelando.' : '❄️ Gelo automático: congela com a neve no máximo.', 'info'); return r; }).catch(err => app.toast?.(err.message, 'error'));

  app.contextMenuProviders.push(({ entity }) => {
    if (entity?.kind !== 'water' || !st.isGM) return [];
    const m = freezeMode(st.scene);
    const pct = Math.round(ICE_STATE.amount * 100);
    return [
      m !== 'on' ? { icon: '🧊', label: `Congelar a água da cena${pct ? ` (gelo ${pct}%)` : ''}`, action: () => setMode('on') } : null,
      m !== 'off' ? { icon: '💧', label: 'Descongelar (nunca congelar)', action: () => setMode('off') } : null,
      m !== 'auto' ? { icon: '❄️', label: 'Gelo automático (neve no máximo)', action: () => setMode('auto') } : null,
    ].filter(Boolean);
  });

  /** Controle para ⚙️ Ajustes → 🌊 Água (mestre). */
  function settingsRow(h) {
    const sel = h('select', { onchange: e => setMode(e.target.value) }, ...ICE_MODES.map(([id, label]) => h('option', { value: id, selected: freezeMode(st.scene) === id }, label)));
    const info = h('span.hint', { style: { marginLeft: '6px' } }, `gelo agora: ${Math.round(ICE_STATE.amount * 100)}%`);
    return h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } }, h('span', 'Água congelada:'), sel, info);
  }

  return { iceTopAt, setMode, settingsRow, state: ICE_STATE, slide: SL };
}
