// V9 (3.3, pacote 6): folhas de contato e medidas dos amorfos (olho, mímico, cubo, 4 elementais), sem mesa — cópia da
// y9_f3c_nucleo_folha com lista fixa, limiar de vistas 0,06 só no cubo e uma folha extra de parado e de morte (_vida).
// Uso: GPU=1 node run.mjs http://localhost:3691 tests/y9_f3c_amorfos_folha.mjs out/y9_f3c_amorfos   (ONLY=mimico · SHEETS=0 · TIMING=0)
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const ALL = ['olho-flutuante', 'mimico', 'cubo-gelatinoso', 'elemental-fogo', 'elemental-agua', 'elemental-terra', 'elemental-ar'];
  const only = process.env.ONLY ? process.env.ONLY.split(',') : ALL;
  const out = await page.evaluate(async ({ only, sheets, timing }) => {
    const { paintCreature } = await import('/js/characters/creatures/index.js');
    const { creatureFor, creatureRecipe, CREATURE_ANIMS } = await import('/js/characters/creatures/spec.js');
    const { solidify } = await import('/js/characters/painter.js').catch(() => ({ solidify: (g, c) => { g.globalCompositeOperation = 'destination-over'; g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-over'; } }));
    const { MONSTERS } = await import('/js/dnd/monsters.js');
    const list = MONSTERS.filter(m => creatureFor(m) && only.includes(m.id));
    const res = { criaturas: {}, folhas: {} };
    const TH = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
    const NOMES = ['frente', '3/4 frente-esq', 'lado esq', '3/4 costas-esq', 'costas', '3/4 costas-dir', 'lado dir', '3/4 frente-dir'];
    for (const m of list) {
      const data = creatureFor(m), sp = data.spec, r = creatureRecipe(m), asp = sp.w / sp.u;
      const make = H => { const c = document.createElement('canvas'); c.height = H; c.width = Math.round(H * asp); return c; };
      const paint = (cv, o) => { const g = cv.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); paintCreature(g, r, { W: cv.width, H: cv.height, ...o }); solidify(g, cv); return g.getImageData(0, 0, cv.width, cv.height).data; };
      const q = { borda: [], quadros: 0 };
      const small = make(256), W = small.width, H = small.height;
      for (const [anim, def] of Object.entries(CREATURE_ANIMS)) {
        for (let d = 0; d < 8; d++) for (let f = 0; f < def.frames; f++) {
          const px = paint(small, { theta: TH[d], anim, frame: f });
          q.quadros++;
          const E = [0, 0, 0, 0]; // cima, baixo, esquerda, direita
          for (let x = 0; x < W; x++) { if (px[x * 4 + 3] > 127) E[0]++; if (px[((H - 1) * W + x) * 4 + 3] > 127) E[1]++; }
          for (let y = 0; y < H; y++) { if (px[y * W * 4 + 3] > 127) E[2]++; if (px[(y * W + W - 1) * 4 + 3] > 127) E[3]++; }
          if (E.some(Boolean) && q.borda.length < 12) q.borda.push(`${anim} d${d} f${f} (cima ${E[0]} baixo ${E[1]} esq ${E[2]} dir ${E[3]})`);
        }
      }
      // topo e pés em repouso (unidades do corpo)
      const big = make(512), k = 512 / sp.u;
      const extent = px => { let top = 1e9, bot = -1; const w = big.width; for (let i = 3, n = 0; i < px.length; i += 4, n++) if (px[i] > 127) { const y = n / w | 0; if (y < top) top = y; if (y > bot) bot = y; } return [(512 - sp.g * k - top) / k, (512 - sp.g * k - (bot + 1)) / k]; };
      const tops = [], feet = [];
      for (let d = 0; d < 8; d++) { const [a, b] = extent(paint(big, { theta: TH[d], anim: 'cr_idle', frame: 0 })); tops.push(a); feet.push(b); }
      q.topo = [+Math.min(...tops).toFixed(3), +Math.max(...tops).toFixed(3)];
      q.pes = [+Math.min(...feet).toFixed(3), +Math.max(...feet).toFixed(3)];
      // diferença entre vistas / detalhe assimétrico / idle
      const reduce = cv => { const k2 = 128 / Math.max(cv.width, cv.height), o = document.createElement('canvas'); o.width = o.height = 128; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, (128 - cv.width * k2) / 2, 128 - cv.height * k2, cv.width * k2, cv.height * k2); return g.getImageData(0, 0, 128, 128).data; };
      const dif = (a, b) => { let u = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const pa = a[i + 3] > 127, pb = b[i + 3] > 127; if (!pa && !pb) continue; u++; if (pa !== pb || Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++; } return u ? n / u : 0; };
      const mid = make(448);
      const view = (o) => { paint(mid, { anim: 'cr_idle', frame: 0, ...o }); return reduce(mid); };
      const V = [0, 2, 4, 6].map(d => view({ theta: TH[d] }));
      q.vistas = { frenteCostas: +dif(V[0], V[2]).toFixed(3), frenteLado: +Math.min(dif(V[0], V[1]), dif(V[0], V[3])).toFixed(3), costasLado: +Math.min(dif(V[2], V[1]), dif(V[2], V[3])).toFixed(3) };
      q.asym = { ladoEsq: +dif(V[1], view({ theta: TH[2], plain: true })).toFixed(4), ladoDir: +dif(V[3], view({ theta: TH[6], plain: true })).toFixed(4) };
      const idle = [];
      for (const d of [0, 2]) { const F = [0, 3, 5, 8, 11, 13].map(f => view({ theta: TH[d], frame: f })); for (let i = 1; i < F.length; i++) idle.push(dif(F[i - 1], F[i])); }
      q.idle = { media: +(idle.reduce((a, b) => a + b, 0) / idle.length).toFixed(3), max: +Math.max(...idle).toFixed(3) };
      // determinismo e golpe/dano partindo do repouso
      const a0 = view({ theta: TH[1] }), a1 = view({ theta: TH[1] });
      q.determinista = dif(a0, a1) === 0;
      // só a silhueta: fora dela qualquer deslocamento de 1 px já conta como pixel diferente
      const sil = (a, b2) => { let u = 0, n = 0; for (let i = 3; i < a.length; i += 4) { const pa = a[i] > 127, pb = b2[i] > 127; if (pa || pb) u++; if (pa !== pb) n++; } return u ? n / u : 0; };
      q.golpeParte = Object.fromEntries(['cr_attack', 'cr_attack2', 'cr_hurt'].map(anim => [anim, [+sil(a0, view({ theta: TH[1], anim, frame: 0 })).toFixed(3), +sil(a0, view({ theta: TH[1], anim, frame: CREATURE_ANIMS[anim].frames - 1 })).toFixed(3)]]));
      if (timing) {
        q.ms = {};
        for (const h of [256, 448, 768]) {
          const cv = make(h), g = cv.getContext('2d', { willReadFrequently: true }), T = [];
          for (let i = 0; i < 40; i++) { const t0 = performance.now(); g.clearRect(0, 0, cv.width, cv.height); paintCreature(g, r, { W: cv.width, H: cv.height, theta: TH[i % 8], anim: i % 3 ? 'cr_idle' : 'cr_walk', frame: i % 16 }); g.getImageData(0, 0, 1, 1); T.push(performance.now() - t0); }
          T.sort((a, b) => a - b);
          q.ms[h] = { mediana: +T[20].toFixed(1), p95: +T[37].toFixed(1) };
        }
      }
      res.criaturas[m.id] = q;
      if (!sheets) continue;
      // ------------------------------------------------------------ folhas de contato
      const CH = 460, CW = Math.round(CH * asp);
      const sheet = (cells, cols, silhouette = false) => {
        const c = document.createElement('canvas'); c.width = cols * CW; c.height = Math.ceil(cells.length / cols) * CH;
        const g = c.getContext('2d'); g.fillStyle = silhouette ? '#ffffff' : '#8d949c'; g.fillRect(0, 0, c.width, c.height);
        cells.forEach((cell, i) => {
          const x = (i % cols) * CW, y = (i / cols | 0) * CH, tmp = make(CH);
          paint(tmp, cell);
          if (silhouette) { const t = tmp.getContext('2d'); t.globalCompositeOperation = 'source-in'; t.fillStyle = '#000'; t.fillRect(0, 0, tmp.width, tmp.height); t.globalCompositeOperation = 'source-over'; }
          else { g.fillStyle = '#777e86'; g.fillRect(x, y + CH - sp.g * CH / sp.u, CW, 2); }
          g.drawImage(tmp, x, y);
          g.fillStyle = silhouette ? '#000' : '#101418'; g.font = '16px sans-serif'; g.fillText(cell.label, x + 8, y + 20);
          g.strokeStyle = '#555'; g.strokeRect(x + 0.5, y + 0.5, CW - 1, CH - 1);
        });
        return c.toDataURL('image/png');
      };
      const dirs = TH.map((theta, i) => ({ theta, anim: 'cr_idle', frame: 0, label: NOMES[i] }));
      const acts = theta => [['cr_walk', 2, 'andar a'], ['cr_walk', 10, 'andar b'], ['cr_attack', 3, 'atacar: preparo'], ['cr_attack', 6, 'atacar: contato'], ['cr_attack2', 4, 'golpe 2: preparo'], ['cr_attack2', 8, 'golpe 2: contato'], ['cr_hurt', 2, 'dano'], ['cr_dead', 0, 'morto']].map(([anim, frame, label]) => ({ theta, anim, frame, label }));
      res.folhas[m.id + '_direcoes'] = sheet(dirs, 4);
      res.folhas[m.id + '_acoes_34'] = sheet(acts(TH[1]), 4);
      res.folhas[m.id + '_acoes_lado'] = sheet(acts(TH[2]), 4);
      res.folhas[m.id + '_acoes_frente'] = sheet(acts(TH[0]), 4);
      res.folhas[m.id + '_silhueta'] = sheet(dirs, 4, true);
      res.folhas[m.id + '_vida'] = sheet([...[0, 3, 5, 8, 11, 13].map(frame => ({ theta: TH[1], anim: 'cr_idle', frame, label: 'parado ' + frame })), ...[2, 4, 6, 7, 9].map(frame => ({ theta: 0, anim: 'cr_death', frame, label: 'morte ' + frame })), { theta: 0, anim: 'cr_dead', frame: 0, label: 'morto (visto de cima)' }], 6);
    }
    return res;
  }, { only, sheets: process.env.SHEETS !== '0', timing: process.env.TIMING !== '0' });

  for (const [name, url] of Object.entries(out.folhas)) writeFileSync(path.join(outDir, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  const ids = Object.keys(out.criaturas);
  const falhas = [];
  for (const [id, q] of Object.entries(out.criaturas)) {
    if (q.borda.length) falhas.push(id + ': pixels na borda ' + q.borda.slice(0, 4).join('; '));
    if (q.topo[0] < 1.05 || q.topo[1] > 1.25) falhas.push(id + ': topo em repouso ' + q.topo);
    if (q.pes[0] < -0.02 || q.pes[1] > 0.02) falhas.push(id + ': pés ' + q.pes);
    if (Math.min(q.vistas.frenteCostas, q.vistas.frenteLado, q.vistas.costasLado) < (id === 'cubo-gelatinoso' ? 0.06 : 0.2)) falhas.push(id + ': vistas parecidas ' + JSON.stringify(q.vistas));
    if (Math.max(q.asym.ladoEsq, q.asym.ladoDir) < 0.004) falhas.push(id + ': sem detalhe assimétrico ' + JSON.stringify(q.asym));
    if (q.idle.media < 0.05 || q.idle.max < 0.1) falhas.push(id + ': idle parado ' + JSON.stringify(q.idle));
    if (!q.determinista) falhas.push(id + ': quadro muda entre pinturas');
    if (Object.values(q.golpeParte).some(([a, b]) => a > 0.2 || b > 0.2)) falhas.push(id + ': golpe não parte/volta do repouso ' + JSON.stringify(q.golpeParte));
    if (q.ms && q.ms[448].mediana > 20) falhas.push(id + ': pintura a 448 px ' + q.ms[448].mediana + ' ms');
  }
  if (ids.length < only.length) falhas.push('criaturas prontas: ' + ids.join(','));
  return { criaturas: out.criaturas, folhas: Object.keys(out.folhas).map(n => path.join(outDir, n + '.png')), falhas, pass: falhas.length === 0 };
};
