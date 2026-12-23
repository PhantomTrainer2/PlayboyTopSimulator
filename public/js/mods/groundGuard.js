// V9 (2.1b / 2.1c / 2.1d): piso de segurança — nunca ficar abaixo do relevo (ladeiras, "andar até o objeto", terreno levantado sob o token).
// Piso de segurança contra entrar no relevo:
//   1) gancho de altura (app.scenes.heightHooks): a altura achada nunca fica abaixo do terreno (heightfield) no ponto — o raio
//      do surfaceHeightAt que começa DENTRO do morro não acerta o terreno (engine/terrain.js _raycast: "começa abaixo do chão") e
//      caía no chão escondido sob o terreno. Sobre água o gancho não age (nado/vadear decidem: bloco 2.2).
//   2) cão de guarda: a cada 0,3 s, os tokens pelos quais ESTE cliente responde (jogador: os seus; mestre: os sem dono jogador
//      online) que estiverem > 5 cm abaixo do relevo voltam à última posição válida (≤ 4 m dali) ou sobem para a superfície.
import { playerOwners } from '../actions/util.js';

export function install(app) {
  const sc = app.scenes, st = app.store;
  if (!sc?.heightHooks) return;
  const r3 = n => Math.round(n * 1000) / 1000;
  const terrainAt = (x, z) => {
    let best = null;
    for (const tv of sc.viewsOf('terrain')) { const h = tv.surfaceHeightAt?.(x, z); if (h != null && (best === null || h > best)) best = h; }
    return best;
  };
  const wet = (x, z, y) => { try { return !!app.water?.world?.query?.(x, z, y); } catch { return false; } };
  // Discriminador: só corrige quando a altura achada é a do chão escondido do núcleo (sob o terreno: terrain.js _syncWorld põe em
  // hOffset − 0,08), a do plano da imagem de fundo (0,001) ou o padrão 0 sem acerto — ou seja, não há piso/laje/degrau sob o pé.
  // Porão/caverna feitos com lajes dentro do morro continuam valendo.
  const bare = y => Math.abs(y - (sc.ground ? sc.ground.position.y : 0)) < 0.02 || Math.abs(y) < 0.003;
  sc.heightHooks.push((x, z, fromY, y) => {
    if (!bare(y)) return y;
    const th = terrainAt(x, z);
    if (th === null || y >= th - 0.005 || wet(x, z, th)) return y;
    return th;
  });
  const keep = new Map(); // id → [x, y, z] última posição com o pé no relevo (ou acima)
  const responsible = e => {
    // o dono pode vir só da ficha (token de PC posto pelo mestre não tem ownerIds); entre várias abas do mestre, só a anfitriã corrige
    if (st.isGM) return st.isAutomationHost !== false && !playerOwners(app, e).some(u => st.state?.users?.[u]?.online);
    return !!st.ownsEntity?.(e);
  };
  let acc = 0;
  app.frameHooks?.push(dt => {
    acc += dt;
    if (acc < 0.3) return;
    acc = 0;
    if (!sc.viewsOf('terrain').length) return;
    for (const v of sc.tokens()) {
      const e = v.e;
      if (!e || e.hidden || e.rig || v.dragging || v.fall || v.displayPos.distanceToSquared(v.targetPos) > 0.0025 // ainda deslizando até o destino
        || e.vehicleId || e.mountId || e.climbing || e.ride || e.pose === 'swim' || e.dive) continue; // escondido pelo mestre / pendurado (horror/acts.js: a corda decide): fica onde está
      if (sc.isDead?.(e) ? !(st.isGM && st.isAutomationHost !== false) : !responsible(e)) continue; // corpo: só o mestre anfitrião
      const p = v.displayPos, th = terrainAt(p.x, p.z);
      if (th === null || wet(p.x, p.z, th)) continue;
      if (p.y >= th - 0.05) { keep.set(e.id, [p.x, p.y, p.z]); continue; }
      // abaixo do relevo: em pé num piso (porão/caverna dentro do morro)? o surfaceHeightAt já passa pelo gancho acima
      const sup = sc.surfaceHeightAt(p.x, p.z, p.y + 0.3, e.id);
      if (!(sup > p.y + 0.05)) { keep.set(e.id, [p.x, p.y, p.z]); continue; }
      const k = keep.get(e.id);
      const kt = k ? terrainAt(k[0], k[2]) : null;
      const to = k && Math.hypot(k[0] - p.x, k[2] - p.z) < 4 && (kt === null || k[1] >= kt - 0.05) ? k.slice() : [p.x, th, p.z];
      v.displayPos.set(to[0], to[1], to[2]);
      v.targetPos?.copy(v.displayPos);
      keep.set(e.id, to);
      // direto no socket (como o settle do nado): a correção automática não entra no Ctrl+Z
      app.socket.request('token.move', { sceneId: st.viewSceneId, id: e.id, position: to.map(r3), facing: e.facing }).catch(() => { });
    }
  });
}
