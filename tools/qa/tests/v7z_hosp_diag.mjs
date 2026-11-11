// V7 pacote Z (hospital, desempenho): sonda de draw calls com cena NOVA por configuração (o v7w2_perf antigo gerava
// as configurações na mesma cena: a cidade ficava dentro da medição do hospital). Para cada config (type:size:people):
// calls = chamadas de desenho por quadro inteiro (pré-passe, sombras e composição; delta de R.info entre eventos
// 'rendered'), mediana de N quadros; tris = mesma coisa em triângulos; attr = malhas visíveis e no frustum por dono.
// Env: CONFIGS="city:medium:1,hospital:large:0,hospital:large:1" SEED=4 N=30 ORDER=1 (ORDER repete a lista ao contrário)
import { mainEval, joinAsGM } from '../lib.mjs';
import { genMap, RETRY } from './v5l_lib.mjs';

const RAW = (process.env.CONFIGS || 'city:medium:1,hospital:large:0,hospital:large:1').split(',');
const CONFIGS = RAW.map(s => { const [type, size, people] = s.split(':'); return { type, size, people: people === '1' }; });
const SEED = +(process.env.SEED || 4), N = +(process.env.N || 30);

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const rows = [];
  for (const c of CONFIGS) {
    const r = await mainEval(page, `
      const app = window.vtt, st = app.store;
      ${RETRY}
      const { createScene } = await import('/js/shared/entities.js');
      const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
      st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
      ${genMap(c.type, SEED, c.size, '')}
      ${c.people ? '' : `const gone = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc).map(e => e.id); await retry(() => st.deleteEntities(gone));`}
      await new Promise(r => setTimeout(r, 7000));
      const C = app.cameras; C.setMode('orbit');
      app.engine.camera.position.set(0, 1.6, 0); C.controls.target.set(6, 1.6, 0); C.controls.update();
      await new Promise(r => setTimeout(r, 4000));
      const R = app.engine.renderer, info = R.info, P = app.engine.postfx;
      info.autoReset = false; info.reset();
      const calls = [], tris = [], frame = [], post = [];
      let c0 = info.render.calls, t0 = info.render.triangles, last = performance.now();
      // chamadas só dentro de postfx.render (como T_HELPERS.measure), para comparar com os números antigos
      const origPR = P.render; let pc = 0;
      P.render = function (...a) { const b = info.render.calls; try { return origPR.apply(this, a); } finally { pc += info.render.calls - b; } };
      const off = app.engine.on('rendered', () => {
        calls.push(info.render.calls - c0); tris.push(info.render.triangles - t0); post.push(pc); pc = 0;
        const now = performance.now(); frame.push(now - last); last = now;
        c0 = info.render.calls; t0 = info.render.triangles;
      });
      await new Promise(res => { const iv = setInterval(() => { if (calls.length >= ${N}) { clearInterval(iv); res(); } }, 50); });
      off(); P.render = origPR; info.autoReset = true;
      const med = a => { const b = a.slice(1).sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
      const worst = a => Math.max(...a.slice(1));
      const THREE = await import('three');
      const cam = app.engine.camera, scn = app.engine.scene, E = st.scene?.entities || {};
      cam.updateMatrixWorld();
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const by = {}; let total = 0; const sph = new THREE.Sphere();
      scn.updateMatrixWorld();
      const visit = (o, owner) => {
        if (o.userData && o.userData.entityId !== undefined) owner = o.userData.entityId;
        if (o.isMesh && o.visible !== false && o.layers.test(cam.layers) && o.frustumCulled !== false) {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
          if (fr.intersectsSphere(sph)) {
            total++;
            const e = owner != null ? E[owner] : null;
            const k = e ? (e.npc ? 'NPC:' + e.npc.role : (e.primitive || e.kind)) : (o.parent?.name || o.type || 'sem-dono');
            by[k] = (by[k] || 0) + 1;
          }
        }
        for (const ch of o.children) if (ch.visible !== false) visit(ch, owner);
      };
      visit(scn, null);
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 30);
      return { calls: med(calls), post: med(post), callsWorst: worst(calls), tris: med(tris), frameMed: med(frame), frameWorst: worst(frame), n: calls.length - 1,
        ents: Object.keys(E).length, npc: Object.values(E).filter(e => e.kind === 'token' && e.npc).length, meshesInFrustum: total, top: top.slice(0, 12),
        lod: app.cityLod?.stats || null };
    `, 900000);
    rows.push({ cfg: `${c.type}:${c.size}:${c.people ? 'gente' : 'vazio'}`, ...(r.ok ? { r: r.r } : { e: String(r.e).slice(0, 300) }) });
  }
  return { pass: rows.every(x => !x.e), rows };
};
