// V9 (3.3): criatura sem sangue (esqueleto, cubo gelatinoso, elementais) não respinga nem deixa poça; troll e mímico continuam sangrando.
// Uso: GPU=1 node run.mjs http://localhost:3691 tests/y9_f3c_sangue.mjs out/y9_f3c_sangue
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const { r } = await mainEval(page, `
    const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 200 && !(app.blood && app.bestiary); i++) await wait(100);
    const log = [], req = app.socket.request.bind(app.socket);
    app.socket.request = (t, m) => { if (/^gore\\./.test(t)) log.push([t, m && m.tokenId || null]); return req(t, m); };
    const out = {};
    for (const [mon, x] of [['esqueleto', -6], ['cubo-gelatinoso', -2], ['elemental-agua', 2], ['mimico', 6], ['troll', 10]]) {
      const [id] = await app.bestiary.spawn(mon, { position: [x, 0, 0], select: false });
      for (let i = 0; i < 100 && !app.scenes.view(id)?.mesh; i++) await wait(50);
      await wait(1200); // o vigia de mortes precisa ver o vivo antes
      const n = log.length;
      app.blood.hit(id, { from: [x, 1, 5], type: 'cortante', amount: 1 });
      await st.updateEntity(id, { pose: 'dead' });
      await wait(2600);
      const mine = log.slice(n).filter(l => l[1] === id).map(l => l[0]);
      out[mon] = { golpe: mine.includes('gore.hit'), poca: mine.includes('gore.pool') };
    }
    return out;`, 90000);
  const seco = ['esqueleto', 'cubo-gelatinoso', 'elemental-agua'], falhas = [];
  for (const [k, v] of Object.entries(r)) for (const c of ['golpe', 'poca']) if (v[c] === seco.includes(k)) falhas.push(`${k}: ${c}=${v[c]}`);
  return { r, falhas, pass: Object.keys(r).length === 5 && !falhas.length };
};
