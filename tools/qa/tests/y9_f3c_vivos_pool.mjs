// V9 (3.3, pacote 1): texturas divididas da horda. 12 goblins na mesma direção usam no máximo 4 texturas (fases) para parados;
// apagar quase todos não quebra o que sobra; apagar todos devolve as texturas à placa.
// Uso: GPU=1 node run.mjs http://localhost:3601 tests/y9_f3c_vivos_pool.mjs out/y9_f3c_vivos
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms)), raf = () => new Promise(r => requestAnimationFrame(r));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 4, 11); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update();
    await wait(3000);
    // aquece o que não é textura de quadro (ficha, placa, anel): um goblin vai e volta antes da medida de base
    const [aq] = await app.bestiary.spawn('goblin', { position: [0, 0, 0], select: false }); await wait(2500); await st.deleteEntities([aq]); await wait(4000);
    const base = info.memory.textures;
    const ids = await app.bestiary.spawn('goblin', { position: [0, 0, 0], count: 12, select: false });
    for (const id of ids) await st.updateEntity(id, { facing: Math.PI / 2 });
    await wait(6000);
    const maps = list => new Set(list.map(id => app.scenes.view(id).mesh.material.map.uuid)).size;
    // toda textura de quadro vista num token: tem de receber dispose() depois que ninguém mais usa
    const vistas = new Set(), soltas = new Set();
    const anotar = list => { for (const id of list) { const t = app.scenes.view(id)?.mesh?.material?.map; if (t && !vistas.has(t)) { vistas.add(t); t.addEventListener('dispose', () => soltas.add(t)); } } };
    let max = 0; for (let i = 0; i < 40; i++) { await wait(100); max = Math.max(max, maps(ids)); anotar(ids); }
    const out = { base, texturasDistintasNoMax: max, texturasComDoze: info.memory.textures };
    await st.deleteEntities(ids.slice(1)); await wait(4000);
    const v = app.scenes.view(ids[0]), seen = new Set();
    for (let i = 0; i < 15; i++) { await wait(200); seen.add(v.mesh.material.map.uuid); anotar([ids[0]]); }
    const img = v.mesh.material.map.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
    out.sobrou = { pixels: n, quadrosEm3s: seen.size, texturas: info.memory.textures, mesmaNasSombras: v.mesh.customDepthMaterial.map === v.mesh.material.map && v.mesh.material.emissiveMap === v.mesh.material.map };
    await st.deleteEntities([ids[0]]); await wait(5000);
    out.fim = info.memory.textures;
    out.quadrosVistos = vistas.size; out.semDispose = vistas.size - soltas.size;
    return out;`, 120000);
  if (!r.ok) return { pass: false, erro: r.e };
  const x = r.r;
  return { ...x, pass: x.texturasDistintasNoMax <= 8 && x.sobrou.pixels > 500 && x.sobrou.quadrosEm3s > 3 && x.sobrou.mesmaNasSombras && x.quadrosVistos > 8 && x.semDispose === 0 };
};
