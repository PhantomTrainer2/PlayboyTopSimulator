// V7-P6: linha de base = código atual MENOS as três mudanças do P6 (laço de tick com props fora da cena,
// sombra sem views fora da cena, seleção de props fora do instanciamento). Uso: TEST=<teste>.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const pub = rel => fileURLToPath(new URL('../../../public/js/' + rel, import.meta.url));
const rd = rel => readFileSync(pub(rel), 'utf8');
const rev = (s, now, old) => { if (!s.includes(now)) throw new Error('base: trecho não achado'); return s.split(now).join(old); };
export default async (ctx) => {
  let sm = rd('engine/sceneManager.js').split('\r\n').join('\n');
  sm = rev(sm, "        // V7 (P6): prop tirado da cena pelo LOD não é desenhado; anda só a cada ~0,5 s, com o tempo acumulado (a volta\n        // à vista recebe o estado certo de uma vez). Antes, ~2.100 props fora da cena eram chamados todo quadro.\n        let d = dt;\n        // (fase inicial aleatória: sem ela, todos os props saídos juntos batiam no mesmo quadro — um pico de chamadas)\n        if (v._lodDetached && v.e?.kind === 'prop') { if ((v._lodAcc = (v._lodAcc ?? Math.random() * 0.5) + dt) < 0.5) continue; d = v._lodAcc; v._lodAcc = 0; }\n        try { v.tick(d, t, cam);", "        try { v.tick(dt, t, cam);");
  sm = rev(sm, "if (!v.tick || k === 'light' || k === 'note' || v._lodDetached) continue; // V7 (P6): fora da cena não projeta sombra", "if (!v.tick || k === 'light' || k === 'note') continue;");
  let it = rd('engine/interaction.js');
  it = rev(it, "    this.scenes.selection = this.selected; // V7 (P6): props selecionados saem do grupo de instâncias (engine/instancing.js)\n", '');
  let ins = rd('engine/instancing.js');
  ins = rev(ins, ' && !this.scenes.selection?.has(e.id)', '');
  const map = { '**/js/engine/sceneManager.js*': sm, '**/js/engine/interaction.js*': it, '**/js/engine/instancing.js*': ins };
  for (const [glob, body] of Object.entries(map)) await ctx.page.route(glob, route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  const mod = await import(new URL(process.env.TEST, import.meta.url).href);
  return { base: true, ...(await mod.default(ctx)) };
};
