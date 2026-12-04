// V8 P-WAR (4.2) — estátuas das 5 facções + monólito: folha de contato (3D de verdade, renderer próprio com luz de sol + hemisfério)
// e medição de programas de shader: esquenta com uma estátua antiga (rei de mármore) e confere que as 6 novas NÃO criam programa novo.
// Saída: <out>/pw-statues.png. pass = 6 tipos novos desenhados, programas novos = 0 depois do aquecimento, sem erro de página.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const THREE = await import('three');
    const S = await import('/js/engine/assetStatues.js');
    const kinds = S.WAR_STATUE_KINDS;
    const TW = 420, TH = 520, cols = 3, rows = Math.ceil(kinds.length / cols);
    const cv = document.createElement('canvas'); cv.width = TW * cols; cv.height = TH * rows; document.body.append(cv);
    const rd = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
    rd.setSize(cv.width, cv.height, false); rd.setScissorTest(true); rd.setClearColor('#4a4640');
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#dfe6ff', '#5a5040', 1.1));
    const sun = new THREE.DirectionalLight('#fff0d8', 2.2); sun.position.set(3, 6, 4); scene.add(sun);
    const cam = new THREE.PerspectiveCamera(32, TW / TH, 0.1, 50);
    const draw = (obj, i) => {
      const x = (i % cols) * TW, y = (rows - 1 - Math.floor(i / cols)) * TH;
      rd.setViewport(x, y, TW, TH); rd.setScissor(x, y, TW, TH);
      scene.add(obj); cam.position.set(3.2, 2.6, 7.2); cam.lookAt(0, 1.5, 0); rd.render(scene, cam); scene.remove(obj);
    };
    // aquecimento: estátua antiga (rei de mármore) — cria os programas que o material de estátua usa
    draw(S.buildStatue({ kind: 'king', material: 'marble' }), 0);
    const before = rd.info.programs.length;
    const t0 = performance.now(), labels = [];
    kinds.forEach((k, i) => { const g = S.buildStatue({ kind: k }); draw(g, i); labels.push(S.STATUE_LABELS[k]); });
    const ms = Math.round(performance.now() - t0);
    const after = rd.info.programs.length;
    // as originais continuam iguais: sorteio por posição só vê os tipos de antes
    const pick = new Set(); for (let i = 0; i < 400; i++) pick.add(S.statueParams(i * 1.7, i * 0.9).kind);
    const pickedWar = [...pick].filter(k => kinds.includes(k));
    window.__st = cv.toDataURL('image/png');
    return { ok: true, kinds, labels, programsBefore: before, programsAfter: after, newPrograms: after - before, ms, calls: rd.info.render.calls, tris: rd.info.render.triangles, pickedWar, origKinds: S.STATUE_KINDS.length };`, 120000);
  if (!r.ok) throw new Error(r.e);
  const url = (await mainEval(page, 'return window.__st;')).r.split(',')[1];
  const f = `${outDir}/pw-statues.png`;
  writeFileSync(f, Buffer.from(url, 'base64'));
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { file: f, ...r.r, errors, pass: r.r.kinds.length === 6 && r.r.newPrograms === 0 && !r.r.pickedWar.length && !errors.length };
};
