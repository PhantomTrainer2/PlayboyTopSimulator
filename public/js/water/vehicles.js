// V8 (C3) — veículos terrestres na água: afundam até o leito real (terreno escavado, ou o leito virtual onde não há terreno) em
// alguns segundos, o motor morre abaixo de ~1 m, o respingo e as ondulações da entrada seguem a velocidade e o tamanho.
// Barcos, aviões, helicópteros, montarias e pranchas não passam por aqui. Quem dirige simula (vehicles/manager.js chama
// app.water.vehStep depois do passo da física); o servidor (server/mods/buoy.js) afunda os que ficam parados sem ocupantes.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function installVehicleWater(app, world, fx) {
  const st = app.store;
  /** Chamado pelo manager a cada quadro do veículo que EU simulo (depois de `step`). Mexe só em sim.y/sim.speed e rt.flooded. */
  function vehStep(rt, e, view, meta, sim, dt) {
    if (!(meta.type === 'car' || meta.type === 'bike') || meta.hover) return;
    const q = world.query(sim.x, sim.z, sim.y + 0.4);
    if (!q || !(q.info.bed > 0.25)) { rt.wy = undefined; rt.wvy = 0; rt.flooded = false; return; }
    const level = q.info.level;
    const raw = world.rawFloor(sim.x, sim.z, level, sim.y, e.id);
    if (raw > level - 0.02 || sim.y > level + 0.25) { rt.wy = undefined; rt.wvy = 0; rt.flooded = false; return; } // em cima de ponte/píer ou no ar
    const bed = world.floorAt(raw, q.info);
    if (bed >= level - 0.12) { rt.wy = undefined; rt.wvy = 0; rt.flooded = false; return; } // vau raso: passa
    if (rt.wy === undefined) {
      // entrada: respingo e ondas proporcionais à velocidade e ao tamanho
      rt.wy = sim.y; rt.wvy = 0.25;
      const sp = Math.abs(sim.speed || 0), len = meta.size?.[2] || 4;
      const k = clamp(0.5 + sp * 0.12 + len * 0.08, 0.5, 2);
      const y = level + world.wave(q.e, sim.x, sim.z).y;
      fx?.splash(sim.x, y, sim.z, k, q.e);
      fx?.ring(sim.x, level, sim.z, { water: q.e, r0: 0.5, r1: 2.6 + len * 0.4, dur: 2.2, alpha: 0.5 });
      app.audio?.playOneShot?.('step-water', { position: [sim.x, y, sim.z], volume: Math.min(1, 0.55 + k * 0.25) });
      rt.wRing = 0;
    }
    // afunda: acelera até ~1,1 m/s; não passa do leito
    rt.wvy = Math.min(1.1, (rt.wvy || 0.25) + 0.5 * dt);
    rt.wy = Math.max(bed, Math.min(rt.wy, sim.y) - rt.wvy * dt);
    sim.y = rt.wy;
    const sub = level - rt.wy;
    // quanto mais fundo, mais a água segura o carro
    if (sub > 0.3) { const k = Math.exp(-(sub > 1 ? 2.2 : 0.8) * dt); sim.speed *= k; if (sim.vx !== undefined) { sim.vx *= k; sim.vz *= k; } }
    // marolas enquanto se mexe
    if (Math.abs(sim.speed) > 1 && (rt.wRing -= dt) <= 0) { rt.wRing = 0.45; fx?.ring(sim.x, level, sim.z, { water: q.e, r0: 0.4, r1: 1.8, dur: 1.4, alpha: 0.35 }); }
    // motor: morre com a água acima de ~1 m do chassi (e não religa enquanto estiver assim)
    if (sub >= 1.0 && !rt.flooded) {
      rt.flooded = true;
      app.toast?.('💦 O motor morreu: o veículo está alagado.', 'error', 4500);
      if (e.vehicle?.engine !== false) st.interact?.(e.id, 'engine').catch?.(() => { });
    } else if (sub < 0.6 && rt.flooded) rt.flooded = false;
  }
  return { vehStep };
}
