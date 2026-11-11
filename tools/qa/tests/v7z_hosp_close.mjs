// V7 pacote Z (item 30, bloco 2: uniformes): fotos de CLOSE em coordenadas de cena. Gera o hospital (moderno), acha
// os NPCs pelo papel e tira, para cada alvo, duas fotos (_a e _b: a câmera fica a 1,3 m do boneco em duas convenções
// de frente, porque o campo `facing` do token e o rotation.y do desenho não são o mesmo eixo). Alvos: jaleco e
// estetoscópio (médico), touca e scrub (cirurgião), scrub de enfermagem, curativo na cabeça (paciente com seed % 3 = 0),
// avental de paciente deitado no leito com soro, paramédico ao lado da van, maca, óculos (laboratório) e avental de
// chumbo (raio-X). Saída: out/.../v7z_close_<alvo>_<a|b>.png e JSON. pass = todo alvo achado e foto gravada.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

const SEED = +(process.env.SEED || 4), SIZE = process.env.SIZE || 'medium';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('hospital', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    return true;`, 300000);
  // alvos: escolhidos pelo papel (e pela semente, no caso do curativo) — coordenadas da própria cena
  const targets = await mainEval(page, `
    const st = window.vtt.store;
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc);
    const first = (role, pred = () => true) => toks.find(t => t.npc.role === role && pred(t));
    const pick = {
      jaleco_estetoscopio: first('doctor'),
      touca_cirurgiao: first('surgeon'),
      scrub_enfermeira: first('nurse'),
      curativo_paciente: first('patient', t => t.npc.seed % 3 === 0),
      paciente_soro: first('patient', t => t.pose === 'lie'),
      paramedico_van: first('paramedic'),
      laboratorio_oculos: first('lab'),
      raiox_avental: first('xray'),
    };
    const maca = Object.values(st.scene.entities).find(e => e.primitive === 'pack:stretcher');
    const out = [];
    for (const [k, t] of Object.entries(pick)) if (t) out.push({ k, id: t.id, x: t.position[0], y: t.position[1], z: t.position[2], facing: t.facing ?? 0, role: t.npc.role, pose: t.pose || null, level: t.level || 0 });
    if (maca) out.push({ k: 'maca', id: maca.id, x: maca.position[0], y: maca.position[1], z: maca.position[2], facing: maca.rotation?.[1] ?? 0, role: 'stretcher', pose: null, level: maca.level || 0 });
    return out;
  `, 120000);
  const r = targets.r || [];
  const shots = [];
  for (const t of r) {
    // a câmera fica a 1,3 m do alvo, à altura da cabeça (corpo em pé: 1,45 m; deitado: 1,0 m; maca: 1,0 m)
    const lying = t.pose === 'lie' || t.k === 'maca';
    // uniformes de perto (0,8 m, peito/cabeça); o resto a 1,3 m
    const near = ['jaleco_estetoscopio', 'touca_cirurgiao', 'curativo_paciente', 'scrub_enfermeira'].includes(t.k);
    const D = near ? 0.8 : 1.3;
    const h = lying ? 1.1 : (near ? 1.35 : 1.45), tgt = lying ? 0.7 : (near ? 1.3 : 1.25);
    for (const [tag, dir] of [['a', [Math.cos(t.facing), Math.sin(t.facing)]], ['b', [Math.sin(t.facing), Math.cos(t.facing)]]]) {
      await mainEval(page, `
        const f = window.__f;
        f.cam(${t.x} + ${dir[0].toFixed(4)} * ${D}, ${t.y} + ${h}, ${t.z} + ${dir[1].toFixed(4)} * ${D}, ${t.x}, ${t.y} + ${tgt}, ${t.z});
        await f.frames(40);
        return true;`, 120000);
      const file = `${outDir}/v7z_close_${t.k}_${tag}.png`;
      await page.screenshot({ path: file });
      shots.push(file);
    }
  }
  const found = new Set(r.map(t => t.k));
  const want = ['jaleco_estetoscopio', 'touca_cirurgiao', 'scrub_enfermeira', 'curativo_paciente', 'paciente_soro', 'paramedico_van', 'laboratorio_oculos', 'raiox_avental', 'maca'];
  const missing = want.filter(k => !found.has(k));
  return { pass: missing.length === 0 && shots.length === r.length * 2, missing, targets: r, shots };
};
