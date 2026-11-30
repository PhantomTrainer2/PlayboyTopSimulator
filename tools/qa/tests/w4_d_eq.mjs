// W4 D (14): equivalência com o HEAD — copia public/js para uma pasta temporária com conditionAnims.js e horrorSceneAnims.js do HEAD
// e compara a pose de todos os quadros de todos os clipes. Esperado: só mudam os clipes do pacote D (mancar andando + hn_cower,
// hn_listen_void, hn_whisper). Uso: node tools/qa/tests/w4_d_eq.mjs [pastaTemporaria]
import { execSync } from 'node:child_process';
import { mkdirSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const tmp = process.argv[2] || join(tmpdir(), 'w4_d_head');
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
cpSync(join(root, 'public/js'), join(tmp, 'js'), { recursive: true });
for (const f of ['conditionAnims.js', 'horrorSceneAnims.js']) writeFileSync(join(tmp, 'js/characters', f), execSync('git show HEAD:public/js/characters/' + f, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }));
const cur = pathToFileURL(join(root, 'public/js/characters/')).href, head = pathToFileURL(join(tmp, 'js/characters/')).href;
const A1 = await import(cur + 'anims.js'), A0 = await import(head + 'anims.js');
const C = await import(cur + 'catalog.js'), R = await import(cur + 'rig.js');
const D = R.measure(C.normalize(C.DEFAULT_RECIPE));
const extra = [];
for (const b of ['idle', 'walk', 'run', 'sneak', 'crouch_walk', 'drunk', 'drunk_idle', 'walk_feminine', 'walk_swagger']) for (const c of ['L___', 'M___', 'L_A_', 'M_A_', 'LW__', 'D___', 'X___', '_W__', '__B_', '___S', 'L__S']) extra.push(b + '~' + c);
for (const n of extra) { A0.resolveAnim(n); A1.resolveAnim(n); }
const changed = {};
let nClips = 0;
for (const name of Object.keys(A1.ANIMS)) {
  const a = A0.ANIMS[name], b = A1.ANIMS[name];
  if (!a) { changed[name] = 'novo'; continue; }
  nClips++;
  let maxd = 0, meta = a.frames !== b.frames || a.fps !== b.fps;
  for (let f = 0; f < a.frames; f++) {
    const t = a.loop ? f / a.frames : a.frames <= 1 ? 1 : f / (a.frames - 1);
    for (const armed of [null, 'blade']) {
      const ja = JSON.stringify(R.solve(D, a.pose(t, { D, armed }))), jb = JSON.stringify(R.solve(D, b.pose(t, { D, armed })));
      if (ja !== jb) maxd = Math.max(maxd, 1);
    }
    if (JSON.stringify(a.face ? a.face(t) : {}) !== JSON.stringify(b.face ? b.face(t) : {})) meta = true;
  }
  if (maxd || meta) changed[name] = maxd ? 'pose' : 'meta';
}
console.log('clipes comparados:', nClips); console.log('mudaram:', JSON.stringify(changed, null, 1));
const unexpected = Object.keys(changed).filter(n => !/^(hn_cower|hn_listen_void|hn_whisper)$/.test(n) && !/^(idle|walk|run|sneak|crouch_walk|drunk|drunk_idle|walk_feminine|walk_swagger)~(L|M)/.test(n));
console.log('inesperados:', unexpected.length ? unexpected.join(', ') : 'nenhum');
process.exit(unexpected.length ? 1 : 0);
