// V9 (3.3, pacote 5): folhas e medidas da aranha, do morcego e do esqueleto. Roda a folha do núcleo (troll junto, como régua de
// qualidade e de ms) e acrescenta, por criatura, a morte quadro a quadro (vista deadDir, a única usada em jogo), o morto visto de
// cima em tamanho grande, o ciclo de andar e as caras de perto.
// Uso: GPU=1 node run.mjs http://localhost:3681 tests/y9_f3c_aranhas_folha.mjs out/y9_f3c_aranhas
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import folha from './y9_f3c_nucleo_folha.mjs';

export default async ctx => {
  const { page, outDir } = ctx;
  process.env.ONLY ||= 'troll,aranha-gigante,morcego-gigante,esqueleto';
  const res = await folha(ctx);
  const sheets = await page.evaluate(async () => {
    const { paintCreature } = await import('/js/characters/creatures/index.js');
    const { creatureRecipe, creatureFor } = await import('/js/characters/creatures/spec.js');
    const { MONSTERS } = await import('/js/dnd/monsters.js');
    const out = {}, D = Math.PI / 180;
    const HEAD = { 'aranha-gigante': [-0.45, 0.45, 0.05, 0.95], 'morcego-gigante': [-0.4, 0.4, 0.55, 1.25], esqueleto: [-0.35, 0.35, 0.8, 1.25] };
    for (const id of Object.keys(HEAD)) {
      const m = MONSTERS.find(x => x.id === id), data = creatureFor(m);
      if (!data) continue;
      const sp = data.spec, r = creatureRecipe(m);
      const one = (H, o) => { const c = document.createElement('canvas'); c.height = H; c.width = Math.round(H * sp.w / sp.u); paintCreature(c.getContext('2d'), r, { W: c.width, H, ...o }); return c; };
      const sheet = (cells, cols, cw, ch, draw) => {
        const c = document.createElement('canvas'); c.width = cols * cw; c.height = Math.ceil(cells.length / cols) * ch;
        const g = c.getContext('2d'); g.fillStyle = '#8d949c'; g.fillRect(0, 0, c.width, c.height);
        cells.forEach((cell, i) => {
          const x = (i % cols) * cw, y = (i / cols | 0) * ch;
          g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); draw(g, cell, x, y); g.restore();
          g.fillStyle = '#101418'; g.font = '16px sans-serif'; g.fillText(cell.label, x + 8, y + 20);
          g.strokeStyle = '#555'; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
        });
        return c.toDataURL('image/png');
      };
      const full = H => (g, cell, x, y) => g.drawImage(one(H, cell), x, y);
      const cw = H => Math.round(H * sp.w / sp.u);
      out[id + '_morte'] = sheet([0, 2, 4, 6, 8, 11].map(f => ({ theta: 0, anim: 'cr_death', frame: f, label: 'morte ' + f })), 3, cw(400), 400, full(400));
      out[id + '_morto'] = sheet([{ theta: 0, anim: 'cr_dead', frame: 0, label: 'morto (o plano deita)' }, { theta: 0, anim: 'cr_idle', frame: 0, label: 'em pe' }], 2, cw(700), 700, full(700));
      out[id + '_andar'] = sheet([0, 2, 4, 6, 8, 10, 12, 14].map(f => ({ theta: 45 * D, anim: 'cr_walk', frame: f, label: 'andar ' + f })), 4, cw(380), 380, full(380));
      const [x0, x1, y0, y1] = HEAD[id], H = 1400, k = H / sp.u;
      const caras = [[0, 'cr_idle', 0, 'frente'], [45, 'cr_idle', 0, '3/4'], [90, 'cr_idle', 0, 'lado'], [0, 'cr_attack', 6, 'frente: ataque']].map(([d, anim, frame, label]) => ({ theta: d * D, anim, frame, label }));
      out[id + '_caras'] = sheet(caras, 4, Math.round((x1 - x0) * k), Math.round((y1 - y0) * k), (g, cell, x, y) => {
        const img = one(H, cell);
        g.drawImage(img, x - (img.width / 2 + x0 * k), y - (H - sp.g * k - y1 * k));
      });
    }
    return out;
  });
  for (const [name, url] of Object.entries(sheets)) writeFileSync(path.join(outDir, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  return { ...res, extras: Object.keys(sheets) };
};
