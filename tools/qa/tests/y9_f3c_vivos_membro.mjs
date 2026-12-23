// V9 (3.3, pacote 1): monstro-boneco com membro perdido. destruction/wounds.js recorta por máscara toda mídia que não é 'doll'; o
// monstro continua com media.type 'monster' mas já é boneco (que não desenha o membro) e leva os dois recortes. Este teste mede quanto
// da silhueta a máscara some. FIX=1 serve wounds.js com a correção proposta (não altera o arquivo): 0 pixel recortado.
// Uso: GPU=1 node run.mjs http://localhost:3601 tests/y9_f3c_vivos_membro.mjs out/y9_f3c_vivos
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

export default async ({ page, base, outDir }) => {
  const FIX = process.env.FIX === '1';
  const now = "const useCut = !!lost && view.e.media?.type !== 'doll';";
  if (FIX) await routeSwap(page, { 'destruction/wounds.js': [[now, "const useCut = !!lost && view.e.media?.type !== 'doll' && !view.custom?.controller?.isDoll;"]] });
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 2.2, 6); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update();
    const out = {};
    let x = -2;
    for (const mon of ['orc', 'zumbi', 'bandido']) {
      const [id] = await app.bestiary.spawn(mon, { position: [x, 0, 0], select: false }); x += 2;
      await wait(2500);
      await st.updateEntity(id, { 'limbs': { armL: true } });
      await wait(2500);
      const u = app.scenes.view(id).mesh.material.userData;
      out[mon] = { recorteLigado: u.cutOnU?.value === 1 };
    }
    await wait(1000);
    return out;`, 90000);
  await page.screenshot({ path: path.join(outDir, FIX ? 'membro_com_correcao.png' : 'membro_atual.png'), clip: { x: 350, y: 180, width: 800, height: 520 } });
  return { fix: FIX, ...(r.ok ? r.r : { erro: r.e }), pass: r.ok && Object.values(r.r).every(v => !v.recorteLigado) };
};
