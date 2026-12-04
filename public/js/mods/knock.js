// V8 (2.4g) — Batidas fortes em portas e janelas (o mestre e monstros/NPCs hostis dele a ≤ 2 m).
// Menu: "👊 Bater forte" (3 pancadas), "👊 Bater forte ×3 (sequência)", repetir em loop (terror) e parar.
// O servidor (server/mods/knock.js) só aceita do mestre e manda o fx 'door.knock' para todos: som grave sintetizado e
// posicional (madeira/metal/vidro), tremor da folha/vidro (DoorView/WindowView.shake), poeira e tremor de câmera de quem
// está perto. Nada de material novo: só deslocamento transitório e partículas que já existem.
import { playG, warmSounds } from '../build/sounds.js';
import { doorTypeOf } from '../build/doorTypes.js';

const HITS = [0, 0.45, 0.95];      // instantes (s) das 3 pancadas
const MONSTER_REACH = 2.0;         // m entre o monstro e a porta

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const isPropDoor = e => e?.kind === 'prop' && (e.interact?.type === 'door' || /^door:/.test(e.primitive || ''));
  const isKnockable = e => !!e && (e.kind === 'door' || e.kind === 'window' || isPropDoor(e));
  const pointOf = e => {
    if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + (e.kind === 'window' ? (e.sill ?? 0.9) + (e.height ?? 1.2) / 2 : 1.2), (e.a[1] + e.b[1]) / 2];
    return [e.position[0], e.position[1] + 1.2, e.position[2]];
  };
  const matOf = e => {
    if (e.kind === 'window') return 'glass';
    if (e.kind === 'door') { const id = doorTypeOf(e).id; return ['metal', 'cell', 'gate', 'rollup'].includes(id) ? 'metal' : ['glass', 'auto'].includes(id) ? 'glass' : 'wood'; }
    return /metal|steel|iron|cell|gate/i.test(`${e.primitive || ''} ${e.name || ''}`) ? 'metal' : /glass|vidro/i.test(`${e.primitive || ''} ${e.name || ''}`) ? 'glass' : 'wood';
  };

  // ---------------------------------------------------------------- efeito (todos os clientes)
  app.registerFx('door.knock', fx => {
    const e = st.entity(fx.id);
    const p = fx.p || (e ? pointOf(e) : null);
    if (!p) return;
    const power = Math.max(0.2, Math.min(3, fx.power || 1));
    const mat = e ? matOf(e) : 'wood';
    const n = Math.max(1, Math.min(3, fx.n || 3));
    const hits = HITS.slice(0, n);
    // tremor da folha/vidro durante a sequência inteira
    const v = app.scenes.view(fx.id);
    try { v?.shake?.(power, hits); } catch { /* sem tremor */ }
    // o monstro dá o golpe (animação local; não grava nada)
    if (fx.tokenId) { try { app.arms?.animate?.(fx.tokenId, 'attack-thrust', { targetPoint: p }); } catch { /* ignora */ } }
    hits.forEach((t, i) => setTimeout(() => {
      const vol = Math.min(1.8, (0.85 + 0.15 * i) * (0.6 + 0.5 * power));
      playG(app, `knock-${mat}`, { position: p, volume: vol, refDistance: 4, maxDistance: 90, rate: 0.92 + Math.random() * 0.16 });
      app.vfx?.spawn('dust-impact', { position: [p[0], p[1] - 0.2 + (Math.random() - 0.5) * 0.6, p[2]], color: mat === 'metal' ? '#9aa1a8' : '#a89f94' });
      const cam = app.engine?.camera?.position;
      if (cam) {
        const d = Math.hypot(cam.x - p[0], cam.z - p[2]);
        if (d < 14) app.cameras?.shake?.(0.06 * power * (1 - d / 14) + 0.012, 0.28);
      }
    }, t * 1000));
  });
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => warmSounds(['knock-wood', 'knock-metal', 'knock-glass', 'kitchen-boom']), { timeout: 8000 });

  // ---------------------------------------------------------------- menu (mestre)
  const knock = (e, extra = {}) => app.socket.request('door.knock', { sceneId: st.viewSceneId, id: e.id, ...extra }).catch(toastErr);
  const sequence = async e => {
    for (let i = 0; i < 3; i++) { await knock(e, { power: 1 + i * 0.35 }); await new Promise(r => setTimeout(r, 1900)); }
  };
  const menu = ({ entity: e }) => {
    if (!st.isGM || !isKnockable(e) || e.state === 'destroyed') return null;
    const items = [
      { icon: '👊', label: 'Bater forte', group: 'Mestre', action: () => knock(e) },
      { icon: '👊', label: 'Bater forte ×3 (sequência)', group: 'Mestre', action: () => sequence(e) },
      { icon: '🔁', label: 'Bater em loop (terror) até parar', group: 'Mestre', action: () => knock(e, { loop: true }) },
      { icon: '⏹️', label: 'Parar as batidas', group: 'Mestre', action: () => knock(e, { stop: true }) },
    ];
    // monstros/NPCs hostis do mestre a ≤ 2 m também podem bater
    const p = pointOf(e);
    const near = Object.values(st.scene?.entities || {}).filter(t => t.kind === 'token' && t.disposition === 'hostile' && !app.scenes.isDead(t) && Math.hypot(t.position[0] - p[0], t.position[2] - p[2]) <= MONSTER_REACH).slice(0, 3);
    for (const t of near) items.push({ icon: '👹', label: `${t.name || 'Monstro'} bate forte na ${e.kind === 'window' ? 'janela' : 'porta'}`, group: 'Mestre', action: () => knock(e, { tokenId: t.id }) });
    return items;
  };
  menu.menuGroup = 'Mestre';
  app.contextMenuProviders.push(menu);

  app.knock = { knock, sequence, matOf };
}
