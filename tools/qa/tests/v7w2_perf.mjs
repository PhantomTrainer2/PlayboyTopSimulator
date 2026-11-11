// V7 pacote W2j (item 30, bloco 3: desempenho) — custo do hospital por dentro, em draw calls e triângulos por quadro.
// V7 pacote Z (revisão): cada configuração tem CENA NOVA (antes a cidade ficava na cena e entrava na medição do hospital)
// e conta-se o quadro inteiro pelo evento 'rendered' (antes eram 2 quadros por amostra). Dois números de chamadas:
// calls = quadro inteiro (pré-passe, sombras, composição); post = só dentro de postfx.render (como T_HELPERS.measure).
// Dentro = câmera no térreo, no centro do edifício (1,6 m). Espera as views (furgão e props) antes de medir.
// REPS (padrão 3) repetições; mediana das medianas. pass = hospital grande COM gente ≤ cidade média em calls e
// triângulos, e pior quadro < 100 ms nas duas.
import { joinAsGM } from '../lib.mjs';
import { ev, genMap, RETRY } from './v5l_lib.mjs';

const REPS = +(process.env.REPS || 3), N = +(process.env.N || 30), SEED = +(process.env.SEED || 4);
const CONF = [['city', 'medium', true, 'cidade média'], ['hospital', 'large', false, 'hospital grande SEM gente'], ['hospital', 'large', true, 'hospital grande COM 84 pessoas']];

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const rows = {};
  for (const [type, size, people, label] of CONF) {
    rows[label] = [];
    for (let rep = 0; rep < REPS; rep++) {
      const r = await ev(page, `
        const app = window.vtt, st = app.store;
        ${RETRY}
        const { createScene } = await import('/js/shared/entities.js');
        const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
        st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
        await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
        ${genMap(type, SEED, size, '')}
        ${people ? '' : `const gone = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc).map(e => e.id); await retry(() => st.deleteEntities(gone));`}
        // espera as views dos props e veículos (o furgão do hospital é criado depois): até 40 s
        const sm = app.scenes;
        for (let k = 0; k < 80; k++) {
          const miss = Object.values(st.scene.entities).filter(e => (e.kind === 'prop' || e.kind === 'wall') && !sm.view(e.id)).length;
          if (miss === 0) break; await new Promise(r => setTimeout(r, 500));
        }
        await new Promise(r => setTimeout(r, 2500));
        const C = app.cameras; C.setMode('orbit');
        app.engine.camera.position.set(0, 1.6, 0); C.controls.target.set(6, 1.6, 0); C.controls.update();
        await new Promise(r => setTimeout(r, 3000));
        const R = app.engine.renderer, info = R.info, P = app.engine.postfx;
        info.autoReset = false; info.reset();
        const calls = [], tris = [], frame = [], post = [];
        let c0 = info.render.calls, t0 = info.render.triangles, last = performance.now();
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
        return { calls: med(calls), post: med(post), tris: med(tris), frameMed: med(frame), frameWorst: worst(frame),
          npc: Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc).length, lod: app.cityLod?.stats?.hiddenFloor ?? null };
      `, 900000);
      rows[label].push(r);
    }
  }
  const med = (label, k) => { const a = rows[label].map(x => x[k]).sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const city = 'cidade média', E = 'hospital grande SEM gente', H = 'hospital grande COM 84 pessoas';
  const summary = Object.fromEntries(Object.keys(rows).map(l => [l, { calls: med(l, 'calls'), post: med(l, 'post'), tris: med(l, 'tris'), frameMed: med(l, 'frameMed'), frameWorst: Math.max(...rows[l].map(x => x.frameWorst)) }]));
  // pior quadro < 100 ms vale para o hospital (o que mudou); o pico da cidade (1ª criação, compilação) só é informado
  const ok = summary[H].calls <= summary[city].calls && summary[H].tris <= summary[city].tris && summary[H].frameWorst < 100 && summary[E].frameWorst < 100;
  return { pass: !!ok, meta: 'hospital grande COM gente ≤ cidade média (calls e tris); pior quadro do hospital < 100 ms', summary, rows };
};
