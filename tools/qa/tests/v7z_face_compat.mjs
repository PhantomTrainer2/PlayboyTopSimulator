// V7 Z (rostos): compatibilidade. Receitas ANTIGAS (sem face.fv, só com ids que já existiam) têm que sair
// pixel a pixel iguais ao código de antes da V7 Z (snapshot em scratchpad/face_before, servido por page.route).
// Exceção conhecida e intencional: a expressão 'dead' (olhos fechados) e 'smirk' (nova), que ficam fora.
// Passa se todos os hashes baterem. node run.mjs http://localhost:3473 tests/v7z_face_compat.mjs out/v7face
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';

const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/face_before';
// V7 face10: catalog.js NÃO é mais servido do snapshot (o snapshot é de antes de war_helmet e das bocas/sobrancelhas novas;
// as listas novas são filtradas nas receitas de 14, e as receitas de chapéu usam listas fixas). + gear.js, war.js, cyber.js (japan.js não existe: kabuto e chapéus japoneses estão em gear.js). A base de gear/war/cyber é a cópia de
// face_before feita no início da rodada face10 (estado antes dos desenhos desta rodada), não o HEAD do git.
const LEG_HATS = ['cap', 'cap_back', 'beanie', 'fedora', 'cowboy', 'tophat', 'beret', 'bucket', 'straw', 'police_cap', 'wizard', 'witch', 'hood', 'bandana', 'headband', 'helmet_knight', 'helmet_open', 'helmet_viking', 'helmet_tactical', 'crown', 'tiara', 'hijab', 'turban', 'hood_beak', 'war_helmet', 'war_helmet_officer', 'panama', 'touca', 'led_headband', 'chef_hat', 'baker_hat', 'surgical_cap', 'head_bandage', 'kabuto', 'jingasa', 'hachimaki'];
const LEG_HAIRS = ['bald', 'shaved', 'buzz', 'crew', 'messy', 'sidepart', 'slick', 'undercut', 'spiky', 'mohawk', 'fauxhawk', 'curly_short', 'afro', 'afro_puff', 'cornrows', 'pixie', 'mullet', 'bob', 'bob_side', 'shoulder', 'long', 'long_bangs', 'long_wavy', 'long_curly', 'very_long', 'club_spiky', 'club_curtain', 'club_wolf', 'emo', 'ponytail', 'ponytail_bangs', 'high_ponytail', 'bun', 'topknot', 'manbun', 'twinbuns', 'pigtails', 'braid', 'twinbraids', 'boxbraids', 'dreads_short', 'dreads', 'dreads_tied', 'hime', 'chonmage', 'samurai_long', 'cyber_undercut', 'textured', 'side_swept', 'medium_wavy', 'curly_medium', 'pompadour', 'receding_short', 'balding', 'ponytail_low', 'half_up', 'long_layered', 'bob_wavy', 'wolf', 'bun_messy', 'curtain_short', 'low_bun', 'kid_bowl', 'side_braid'];
const LEG_COLS = ['#8e1d22', '#3aa6a0', '#e0a32e', '#2e3038', '#f1efe9', '#7a5a3a'];
const FILES = ['characters/paint/toonFace.js', 'characters/paint/head.js', 'characters/anims.js', 'characters/paint/hair.js', 'characters/paint/club.js', 'characters/paint/health.js', 'characters/paint/gear.js', 'characters/paint/war.js', 'characters/paint/cyber.js'];

async function hashes(page, base) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const NEW_BROWS = ['worried', 'sharp', 'bold'], NEW_MOUTH = ['pout', 'grin'], NEW_SHAPE = ['pear', 'vshape'];
    const shapes = C.OPTIONS.faceShape.map(x => x[0]).filter(x => !NEW_SHAPE.includes(x));
    const brows = C.OPTIONS.brows.map(x => x[0]).filter(x => !NEW_BROWS.includes(x));
    const mouths = C.OPTIONS.mouth.map(x => x[0]).filter(x => !NEW_MOUTH.includes(x));
    const noses = C.OPTIONS.nose.map(x => x[0]), eyes = C.OPTIONS.eyes.map(x => x[0]);
    const EX = C.EXPRESSIONS.map(e => e[0]).filter(e => e !== 'dead' && e !== 'smirk');
    const recs = [];
    for (let i = 0; i < 14; i++) {
      const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      rec.name = 'legado ' + i; rec.seed = 100 + i * 37;
      rec.base = ['masc', 'fem', 'andro'][i % 3];
      rec.body.skin = C.PALETTES.skin[(i * 5) % 12]; rec.body.age = (i % 4) * 0.25; rec.body.height = 1.6 + (i % 5) * 0.06;
      rec.face.shape = shapes[i % shapes.length]; rec.face.eyes = eyes[(i * 3) % eyes.length]; rec.face.brows = brows[i % brows.length];
      rec.face.nose = noses[(i * 5) % noses.length]; rec.face.mouth = mouths[i % mouths.length];
      rec.face.eyeSize = (i * 0.13) % 1; rec.face.eyeSpacing = (i * 0.29) % 1; rec.face.browThick = (i * 0.21) % 1;
      rec.face.noseSize = (i * 0.17) % 1; rec.face.noseWidth = (i * 0.23) % 1; rec.face.mouthWidth = (i * 0.19) % 1;
      rec.face.freckles = i % 3 === 0 ? 0.6 : 0; rec.face.lips = (i * 0.11) % 1;
      rec.marks = i % 4 === 0 ? ['dimples'] : i % 4 === 1 ? ['wrinkles', 'bags'] : i % 4 === 2 ? ['scar_cheek'] : [];
      if (i % 5 === 0) delete rec.face.fv;
      recs.push(C.normalize(rec));
    }
    const fnv = (data) => { let h = 2166136261 >>> 0; for (let i = 0; i < data.length; i += 7) { h ^= data[i]; h = Math.imul(h, 16777619) >>> 0; } return h; };
    const out = [];
    for (const rec of recs) for (const ex of EX) for (const dir of [0, 2]) {
      const cv = I.renderFrame(rec, { dir, anim: 'idle', frame: 0, height: 256, expr: ex });
      out.push(rec.name + '|' + ex + '|' + dir + '|' + fnv(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data));
    }
    // V7 face10: legado com TODOS os chapéus (um penteado cada, em rodízio) e TODOS os penteados (sem chapéu); sem face.fv
    // Listas fixas (não lidas do catálogo): o "antes" roda com catalog.js do snapshot, cujas listas e cores diferem; assim as receitas são iguais nos dois lados.
    const HATS = ${JSON.stringify(LEG_HATS)}, HAIRS = ${JSON.stringify(LEG_HAIRS)}, HCOL = ${JSON.stringify(LEG_COLS)};
    const legacy = [];
    HATS.forEach((id, k) => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.name = 'chapeu ' + id; r.seed = 900 + k; r.base = ['masc', 'fem', 'andro'][k % 3]; r.body.skin = C.PALETTES.skin[(k * 7) % 12]; r.hair.style = HAIRS[(k * 3) % HAIRS.length]; r.acc.hat = { id, color: HCOL[k % HCOL.length] }; delete r.face.fv; legacy.push(C.normalize(r)); });
    HAIRS.forEach((h, k) => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.name = 'cabelo ' + h; r.seed = 1200 + k; r.base = ['masc', 'fem'][k % 2]; r.body.skin = C.PALETTES.skin[(k * 5) % 12]; r.hair.style = h; delete r.face.fv; legacy.push(C.normalize(r)); });
    for (const rec of legacy) for (const dir of [0, 2]) {
      const cv = I.renderFrame(rec, { dir, anim: 'idle', frame: 0, height: 256, expr: 'neutral' });
      out.push(rec.name + '|neutral|' + dir + '|' + fnv(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data));
    }
    return out;
  `, 290000);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

export default async ({ page, base, ctx }) => {
  // V8 QA (determinismo): renderFrame cria o canvas com contexto acelerado (GPU/SwiftShader); a leitura de pixels varia
  // de uma página para outra (mesmo código, mesma receita) em ~1-2% dos ids, sem relação com a pintura. Aqui os DOIS lados
  // (antes e depois) usam o contexto de CPU (willReadFrequently): a comparação passa a ser determinística.
  // Se o trecho do index.js mudar, cpuAnchorOk fica false e o teste NÃO passa (não compara sem o ajuste).
  const IDX = fileURLToPath(new URL('../../../public/js/characters/index.js', import.meta.url));
  const A = "const ctx = c.getContext('2d');";
  const idxBody = readFileSync(IDX, 'utf8');
  const cpuAnchorOk = idxBody.split(A).length === 2;
  const cpuBody = idxBody.replace(A, "const ctx = c.getContext('2d', { willReadFrequently: true });");
  await ctx.route('**/js/characters/index.js', rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: cpuBody }));
  for (const f of FILES) {
    let body = readFileSync(`${SNAP}/${f}`, 'utf8');
    // W4: painter.js (atual) importa drawLegCast de health.js; o snapshot é anterior. Sem leg_cast nas receitas daqui,
    // a função vazia é o comportamento de antes.
    if (f === 'characters/paint/health.js' && !body.includes('drawLegCast')) body += '\nexport function drawLegCast() {}\n';
    await ctx.route(`**/js/${f}`, rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  const before = await hashes(page, base);
  for (const f of FILES) await ctx.unroute(`**/js/${f}`);
  const after = await hashes(page, base);
  const key = x => x.split('|').slice(0, 3).join('|'), hv = x => x.split('|')[3];
  const mb = new Map(before.map(x => [key(x), hv(x)])), ma = new Map(after.map(x => [key(x), hv(x)]));
  const bad = [...mb.keys()].filter(k => mb.get(k) !== ma.get(k)).map(k => k + ' snap=' + mb.get(k) + ' now=' + ma.get(k));
  return { pass: cpuAnchorOk && mb.size > 100 && bad.length === 0 && mb.size === ma.size, cpuAnchorOk, total: mb.size, totalNow: ma.size, mismatches: bad.length, examples: bad.slice(0, 10) };
};
