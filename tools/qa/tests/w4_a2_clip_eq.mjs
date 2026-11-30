// W4 A2 — compara os clipes de anims.js (HEAD × atual) quadro a quadro; lista os que mudaram. Uso: node w4_a2_clip_eq.mjs <pastaComCopiaDoHEAD>
import { pathToFileURL } from 'node:url';
const headDir = process.argv[2];
const H = await import(pathToFileURL(headDir + '/public/js/characters/anims.js').href);
const N = await import(new URL('../../../public/js/characters/anims.js', import.meta.url).href);
const changed = [], same = [];
for (const name of Object.keys(N.ANIMS)) {
  const a = H.ANIMS[name], b = N.ANIMS[name];
  if (!a) { changed.push(name + '(novo)'); continue; }
  let diff = a.frames !== b.frames || a.fps !== b.fps;
  for (let f = 0; f < b.frames && !diff; f++) for (const armed of [null, 'blade']) {
    const pa = H.frameData(name, f, { armed }).pose, pb = N.frameData(name, f, { armed }).pose;
    if (JSON.stringify(pa) !== JSON.stringify(pb)) { diff = true; break; }
  }
  (diff ? changed : same).push(name);
}
console.log('idênticos ao HEAD:', same.length, '| alterados:', changed.length, '\n', changed.join(', '));
for (const n of Object.keys(H.ANIMS)) if (!N.ANIMS[n]) console.log('REMOVIDO', n);
