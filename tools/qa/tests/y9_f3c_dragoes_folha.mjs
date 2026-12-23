// V9 (3.3, pacote 3): folhas e medidas do filhote, dragão jovem, serpe, hidra, troll, ogro e gigante, sem mesa (importa o pintor
// no navegador). Mede: nada na borda (todas as animações × 8 direções × quadros, 256 px), topo e pés em repouso, vistas diferentes,
// detalhe assimétrico, idle vivo, golpes partindo do repouso, morte terminando em cr_dead, membro perdido e tempo de pintura.
// Grava em <out>: <id>_direcoes.png, _acoes_34, _acoes_lado, _acoes_frente, _morte, _membros, _rosto, _tira_cr_attack(2), _silhueta e resumo.json.
// Uso: GPU=1 node run.mjs http://localhost:3661 tests/y9_f3c_dragoes_folha.mjs out/y9_f3c_dragoes
//   ONLY=ogro,hidra  SHEETS=0 (só mede)  SHEETS=direcoes,morte  TIMING=0  MEASURE=0 (só folhas)
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const IDS = ['filhote-dragao-vermelho', 'dragao-vermelho-jovem', 'serpe', 'hidra', 'troll', 'ogro', 'gigante-colina'];

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const sheetsEnv = process.env.SHEETS ?? '';
  const opts = { ids: only.length ? only : IDS, sheets: sheetsEnv === '0' ? [] : sheetsEnv ? sheetsEnv.split(',') : null, timing: process.env.TIMING !== '0', measure: process.env.MEASURE !== '0' };
  const res = { criaturas: {}, folhas: [], falhas: [] };
  for (const id of opts.ids) { // uma criatura por avaliação: um erro não perde as outras
    let out;
    try { out = await page.evaluate(run, { id, ...opts }); }
    catch (e) { res.falhas.push(id + ': erro ' + String(e.message).slice(0, 600)); continue; }
    if (out.pulada) { res.falhas.push(id + ': não está pronta'); continue; }
    for (const [name, url] of Object.entries(out.folhas)) { writeFileSync(path.join(outDir, name + '.png'), Buffer.from(url.split(',')[1], 'base64')); res.folhas.push(name + '.png'); }
    if (!opts.measure) continue;
    const q = res.criaturas[id] = out.q, f = m => res.falhas.push(id + ': ' + m);
    if (q.borda.length) f('pixels na borda ' + q.borda.slice(0, 6).join('; '));
    if (q.topo[0] < 1.05 || q.topo[1] > 1.25) f('topo em repouso ' + q.topo);
    if (q.pes[0] < -0.02 || q.pes[1] > 0.02) f('pés ' + q.pes);
    if (Math.min(q.vistas.frenteCostas, q.vistas.frenteLado, q.vistas.costasLado) < 0.2) f('vistas parecidas ' + JSON.stringify(q.vistas));
    if (Math.max(q.asym.ladoEsq, q.asym.ladoDir) < 0.004) f('sem detalhe assimétrico ' + JSON.stringify(q.asym));
    if (q.idle.media < 0.05 || q.idle.max < 0.1) f('idle parado ' + JSON.stringify(q.idle));
    if (!q.determinista) f('quadro muda entre pinturas');
    if (Object.values(q.golpeParte).some(([a, b]) => a > 0.2 || b > 0.2)) f('golpe não parte/volta do repouso ' + JSON.stringify(q.golpeParte));
    if (q.morte.fim > 0.002) f('cr_death não termina em cr_dead ' + q.morte.fim);
    if (q.morte.dePe < 0.35) f('morto parecido com o de pé ' + q.morte.dePe);
    for (const [l, d] of Object.entries(q.membros)) if (d < 0.02) f('membro perdido sem efeito ' + l + ' ' + d);
    if (q.ms && q.ms[448].mediana > 20) f('pintura a 448 px ' + q.ms[448].mediana + ' ms');
  }
  res.pass = res.falhas.length === 0;
  writeFileSync(path.join(outDir, 'resumo.json'), JSON.stringify(res, null, 1));
  return res;
};

async function run({ id, sheets, timing, measure }) {
  const { paintCreature } = await import('/js/characters/creatures/index.js');
  const { creatureFor, creatureRecipe, CREATURE_ANIMS } = await import('/js/characters/creatures/spec.js');
  const { monsterById } = await import('/js/dnd/monsters.js');
  const solidify = (g, c) => { g.globalCompositeOperation = 'destination-over'; g.drawImage(c, 0, 0); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-over'; };
  const m = monsterById(id), data = creatureFor(m);
  if (!data) return { pulada: true };
  const sp = data.spec, r = creatureRecipe(m), asp = sp.w / sp.u;
  const TH = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
  const NOMES = ['frente', '3/4 frente-esq', 'lado esq', '3/4 costas-esq', 'costas', '3/4 costas-dir', 'lado dir', '3/4 frente-dir'];
  const make = H => { const c = document.createElement('canvas'); c.height = H; c.width = Math.round(H * asp); return c; };
  const draw = (cv, o) => { const g = cv.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); paintCreature(g, r, { W: cv.width, H: cv.height, ...o }); solidify(g, cv); return g; };
  const paint = (cv, o) => draw(cv, o).getImageData(0, 0, cv.width, cv.height).data;
  const folhas = {};
  let q = null;
  if (measure) {
    q = { borda: [], quadros: 0 };
    const small = make(256), W = small.width, H = small.height, piores = {};
    for (const [anim, def] of Object.entries(CREATURE_ANIMS)) {
      for (let d = 0; d < 8; d++) for (let f = 0; f < def.frames; f++) {
        const px = paint(small, { theta: TH[d], anim, frame: f });
        q.quadros++;
        const lados = { cima: 0, baixo: 0, esq: 0, dir: 0 };
        for (let x = 0; x < W; x++) { if (px[x * 4 + 3] > 127) lados.cima++; if (px[((H - 1) * W + x) * 4 + 3] > 127) lados.baixo++; }
        for (let y = 0; y < H; y++) { if (px[y * W * 4 + 3] > 127) lados.esq++; if (px[(y * W + W - 1) * 4 + 3] > 127) lados.dir++; }
        for (const [k, n] of Object.entries(lados)) if (n) { const key = anim + ' ' + k; if (!piores[key] || piores[key].n < n) piores[key] = { d, f, n }; }
      }
    }
    q.borda = Object.entries(piores).map(([k, v]) => `${k} d${v.d} f${v.f} (${v.n} px)`);
    const big = make(512), k = 512 / sp.u;
    const extent = px => { let top = 1e9, bot = -1; const w = big.width; for (let i = 3, n = 0; i < px.length; i += 4, n++) if (px[i] > 127) { const y = n / w | 0; if (y < top) top = y; if (y > bot) bot = y; } return [(512 - sp.g * k - top) / k, (512 - sp.g * k - (bot + 1)) / k]; };
    const tops = [], feet = [];
    for (let d = 0; d < 8; d++) { const [a, b] = extent(paint(big, { theta: TH[d], anim: 'cr_idle', frame: 0 })); tops.push(a); feet.push(b); }
    q.topo = [+Math.min(...tops).toFixed(3), +Math.max(...tops).toFixed(3)];
    q.pes = [+Math.min(...feet).toFixed(3), +Math.max(...feet).toFixed(3)];
    const reduce = cv => { const k2 = 128 / Math.max(cv.width, cv.height), o = document.createElement('canvas'); o.width = o.height = 128; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, (128 - cv.width * k2) / 2, 128 - cv.height * k2, cv.width * k2, cv.height * k2); return g.getImageData(0, 0, 128, 128).data; };
    const dif = (a, b) => { let u = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const pa = a[i + 3] > 127, pb = b[i + 3] > 127; if (!pa && !pb) continue; u++; if (pa !== pb || Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++; } return u ? n / u : 0; };
    const mid = make(448);
    const view = o => { draw(mid, { anim: 'cr_idle', frame: 0, ...o }); return reduce(mid); };
    const V = [0, 2, 4, 6].map(d => view({ theta: TH[d] }));
    q.vistas = { frenteCostas: +dif(V[0], V[2]).toFixed(3), frenteLado: +Math.min(dif(V[0], V[1]), dif(V[0], V[3])).toFixed(3), costasLado: +Math.min(dif(V[2], V[1]), dif(V[2], V[3])).toFixed(3) };
    q.asym = { ladoEsq: +dif(V[1], view({ theta: TH[2], plain: true })).toFixed(4), ladoDir: +dif(V[3], view({ theta: TH[6], plain: true })).toFixed(4) };
    const idle = [];
    for (const d of [0, 2]) { const F = [0, 3, 5, 8, 11, 13].map(f => view({ theta: TH[d], frame: f })); for (let i = 1; i < F.length; i++) idle.push(dif(F[i - 1], F[i])); }
    q.idle = { media: +(idle.reduce((a, b) => a + b, 0) / idle.length).toFixed(3), max: +Math.max(...idle).toFixed(3) };
    const a0 = view({ theta: TH[1] });
    q.determinista = dif(a0, view({ theta: TH[1] })) === 0;
    const sil = (a, b) => { let u = 0, n = 0; for (let i = 3; i < a.length; i += 4) { const pa = a[i] > 127, pb = b[i] > 127; if (pa || pb) u++; if (pa !== pb) n++; } return u ? n / u : 0; };
    q.golpeParte = Object.fromEntries(['cr_attack', 'cr_attack2', 'cr_hurt'].map(anim => [anim, [+sil(a0, view({ theta: TH[1], anim, frame: 0 })).toFixed(3), +sil(a0, view({ theta: TH[1], anim, frame: CREATURE_ANIMS[anim].frames - 1 })).toFixed(3)]]));
    const dd = TH[sp.deadDir], vivo = view({ theta: dd }), morto = view({ theta: dd, anim: 'cr_dead' });
    q.morte = { fim: +dif(morto, view({ theta: dd, anim: 'cr_death', frame: CREATURE_ANIMS.cr_death.frames - 1 })).toFixed(4), dePe: +dif(vivo, morto).toFixed(3) };
    q.membros = {};
    const lados = [0, 2, 6].map(d => ({ theta: TH[d], inteiro: view({ theta: TH[d] }) })); // a maior diferença entre frente e os dois lados
    for (const [n, l] of [['bracoE', 'aL'], ['bracoD', 'aR'], ['pernaE', 'lL'], ['pernaD', 'lR'], ['cabeca', 'h']]) q.membros[n] = +Math.max(...lados.map(v => dif(v.inteiro, view({ theta: v.theta, limbs: l })))).toFixed(3);
    if (timing) {
      q.ms = {};
      for (const h of [256, 448, 768]) {
        const cv = make(h), g = cv.getContext('2d', { willReadFrequently: true }), T = [];
        for (let i = 0; i < 40; i++) { const t0 = performance.now(); g.clearRect(0, 0, cv.width, cv.height); paintCreature(g, r, { W: cv.width, H: cv.height, theta: TH[i % 8], anim: i % 3 ? 'cr_idle' : 'cr_walk', frame: i % 16 }); g.getImageData(0, 0, 1, 1); T.push(performance.now() - t0); }
        T.sort((a, b) => a - b);
        q.ms[h] = { mediana: +T[20].toFixed(1), p95: +T[37].toFixed(1) };
      }
    }
  }
  // ------------------------------------------------------------ folhas de contato
  const CH = 460, CW = Math.round(CH * asp);
  const sheet = (cells, cols, silhouette = false) => {
    const c = document.createElement('canvas'); c.width = cols * CW; c.height = Math.ceil(cells.length / cols) * CH;
    const g = c.getContext('2d'); g.fillStyle = silhouette ? '#ffffff' : '#8d949c'; g.fillRect(0, 0, c.width, c.height);
    cells.forEach((cell, i) => {
      const x = (i % cols) * CW, y = (i / cols | 0) * CH, tmp = make(CH);
      draw(tmp, cell);
      if (silhouette) { const t = tmp.getContext('2d'); t.globalCompositeOperation = 'source-in'; t.fillStyle = '#000'; t.fillRect(0, 0, tmp.width, tmp.height); t.globalCompositeOperation = 'source-over'; }
      else { g.fillStyle = '#777e86'; g.fillRect(x, y + CH - sp.g * CH / sp.u, CW, 2); }
      g.drawImage(tmp, x, y);
      g.fillStyle = silhouette ? '#000' : '#101418'; g.font = '16px sans-serif'; g.fillText(cell.label, x + 8, y + 20);
      g.strokeStyle = '#555'; g.strokeRect(x + 0.5, y + 0.5, CW - 1, CH - 1);
    });
    return c.toDataURL('image/png');
  };
  const want = n => !sheets || sheets.includes(n);
  const dirs = TH.map((theta, i) => ({ theta, anim: 'cr_idle', frame: 0, label: NOMES[i] }));
  const acts = theta => [['cr_walk', 2, 'andar a'], ['cr_walk', 10, 'andar b'], ['cr_run', 3, 'correr'], ['cr_hurt', 2, 'dano'], ['cr_attack', 3, 'atacar: preparo'], ['cr_attack', 6, 'atacar: contato'], ['cr_attack2', 4, 'golpe 2: preparo'], ['cr_attack2', 8, 'golpe 2: contato']].map(([anim, frame, label]) => ({ theta, anim, frame, label }));
  if (want('direcoes')) folhas[id + '_direcoes'] = sheet(dirs, 4);
  if (want('acoes_34')) folhas[id + '_acoes_34'] = sheet(acts(TH[1]), 4);
  if (want('acoes_lado')) folhas[id + '_acoes_lado'] = sheet(acts(TH[2]), 4);
  if (want('acoes_frente')) folhas[id + '_acoes_frente'] = sheet(acts(TH[0]), 4);
  if (want('morte')) {
    const dd = TH[sp.deadDir];
    folhas[id + '_morte'] = sheet([['cr_death', 3, dd, 'morrendo 3'], ['cr_death', 6, dd, 'morrendo 6'], ['cr_death', 9, dd, 'morrendo 9'], ['cr_dead', 0, dd, 'morto (vista da mesa)']].map(([anim, frame, theta, label]) => ({ anim, frame, theta, label })), 4);
  }
  if (want('golpes')) { // todos os quadros dos dois golpes, de lado
    for (const anim of ['cr_attack', 'cr_attack2']) folhas[id + '_tira_' + anim] = sheet(Array.from({ length: CREATURE_ANIMS[anim].frames }, (_, frame) => ({ anim, frame, theta: TH[2], label: anim + ' ' + frame })), 8);
  }
  if (want('membros')) folhas[id + '_membros'] = sheet([['aL', 'sem braço E'], ['aR', 'sem braço D'], ['lL', 'sem perna E'], ['lR', 'sem perna D'], ['h', 'sem cabeça'], ['nL', 'sem mão E'], ['nR', 'sem mão D'], ['aL,h', 'braço E + cabeça']].map(([limbs, label], i) => ({ theta: TH[i % 2], anim: 'cr_idle', frame: 0, limbs, label })), 4);
  if (want('rosto')) { // recorte da cabeça, ampliado
    const c = document.createElement('canvas'); c.width = 2000; c.height = 500;
    const g = c.getContext('2d'); g.fillStyle = '#8d949c'; g.fillRect(0, 0, c.width, c.height);
    [0, 1, 2, 7].forEach((d, i) => {
      const tmp = make(1100), px = paint(tmp, { theta: TH[d], anim: 'cr_idle', frame: 0 }), w = tmp.width, k = 1100 / sp.u;
      let top = 1e9; for (let j = 3, n = 0; j < px.length; j += 4, n++) if (px[j] > 127) { top = n / w | 0; break; }
      const h = Math.round((id === 'hidra' ? 0.62 : 0.4) * k);
      let x0 = 1e9, x1 = 0; for (let y = top; y < top + h * 0.8; y += 2) for (let x = 0; x < w; x += 2) if (px[(y * w + x) * 4 + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
      if (id.includes('dragao') || id === 'serpe') { const mid = d === 2 ? x0 + 0.2 * k : d === 0 ? w / 2 : d === 1 ? x0 + 0.24 * k : x1 - 0.24 * k; x0 = mid - 0.24 * k; x1 = mid + 0.24 * k; }
      const side = Math.max(x1 - x0, h), s = 500 / side;
      g.drawImage(tmp, (x0 + x1) / 2 - side / 2, top - 6, side, side, i * 500, 0, side * s, side * s);
    });
    folhas[id + '_rosto'] = c.toDataURL('image/png');
  }
  if (want('silhueta')) folhas[id + '_silhueta'] = sheet(dirs, 4, true);
  return { q, folhas };
}
