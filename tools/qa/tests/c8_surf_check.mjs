// Cyber 8: confere o índice espacial de superfícies (surfaces(id, [x,z]) do sceneManager) contra a lista completa
// (surfaces(id) + raio). Para cada escada de incêndio do mapa, amostra pontos sobre cada degrau (faixas de dentro e de
// fora, em passos de 0,1 m) e compara a altura do chão pelos dois caminhos. Diferença = superfície que o índice perdeu.
// Mesmo mapa nos dois caminhos (uma geração só), então não depende da variação entre páginas.
import { joinAsGM } from '../lib.mjs';
import { ev, setup } from './v5s_lib.mjs';

export default async ({ page, base, msgs }) => {
  const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { seed: SEED, size: SIZE };
  out.check = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const { escapeLayout } = await import('/js/build/cyberBlockAssets.js');
    const THREE = await import('three');
    const m = generateMap('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: true });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    app.cityLod?.set({ on: false });
    await st.createEntities([createEntity('token', { name: 'Andarilho QA', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 9000));
    const tk = Object.values(st.state?.scenes?.[st.viewSceneId]?.entities || {}).find(e => e.name === 'Andarilho QA');
    const tokenId = tk?.id;
    const FE = m.entities.filter(e => e.primitive === 'pack:cy-fire-escape').slice(0, 12);
    const fullHeight = (x, z, fromY) => {
      const rc = new THREE.Raycaster(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0), 0, fromY + 10);
      const hits = rc.intersectObjects(app.scenes.surfaces(tokenId), true);
      let y = 0; for (const h of hits) if (h.object === app.scenes.ground || app.scenes.isVisibleObject(h.object)) { y = h.point.y; break; }
      return y;
    };
    const res = { escadas: 0, pontos: 0, diferencas: 0, exemplos: [] };
    for (const f of FE) {
      res.escadas++;
      const L = escapeLayout(f.params.H), p = f.position, ry = f.rotation[1], c = Math.cos(ry), s = Math.sin(ry);
      const W = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c];
      for (const t of L.treads) {
        for (let x = t.x0 + 0.05; x <= t.x1 - 0.05; x += 0.1) {
          const [wx, wz] = W(x, t.z);
          const fromY = t.y + 0.6;
          const a = app.scenes.surfaceHeightAt(wx, wz, fromY, tokenId);
          const b = fullHeight(wx, wz, fromY);
          res.pontos++;
          if (Math.abs(a - b) > 0.02 && a <= t.y + 0.02) {
            res.diferencas++;
            if (res.exemplos.length < 6) res.exemplos.push({ at: [+wx.toFixed(2), +wz.toFixed(2)], degrau: +t.y.toFixed(2), indexado: +a.toFixed(2), completo: +b.toFixed(2) });
          }
        }
      }
    }
    return res;`, 900000);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  return out;
};
