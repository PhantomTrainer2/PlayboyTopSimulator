// V7 (U-atmosfera2, item 2): isola QUAL etapa dispara os avisos "GL_INVALID_VALUE: glGetProgramiv" (o relato eram 12).
// Etapas, com a contagem de avisos do console e as pilhas de getProgramParameter com programa inválido em cada uma:
// entrar na sala -> qualidade alta -> importar temas -> gerar cidade cyberpunk média (insere na cena inicial) -> 15 s parado.
// ATENÇÃO: t.gen insere as entidades na cena inicial (inclusive props da atmosfera), então um aviso aqui NÃO exclui a
// atmosfera. O nome 5_gera_cidade_sem_cena está errado: é gera cidade e insere na cena inicial.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const WRAP = `
  if (!window.__glWrap) {
    window.__glWrap = { stacks: {}, n: 0 };
    const P = WebGL2RenderingContext.prototype, orig = P.getProgramParameter;
    P.getProgramParameter = function (p, pname) {
      if (!p || !this.isProgram(p)) {
        window.__glWrap.n++;
        const s = (new Error().stack || '').split('\\n').slice(2, 7).map(x => x.trim().replace(/https?:\\/\\/[^/]+\\/js\\//, '')).join(' <- ');
        window.__glWrap.stacks[s] = (window.__glWrap.stacks[s] || 0) + 1;
      }
      return orig.call(this, p, pname);
    };
  }
  return 1;`;
export default async ({ page, base, msgs }) => {
  const out = { steps: {} };
  const gl = () => msgs.filter(m => /GL_INVALID_VALUE|glGetProgramiv/.test(m)).length;
  const mark = async (label, before) => {
    const w = (await mainEval(page, `return { n: window.__glWrap?.n ?? null, stacks: window.__glWrap?.stacks ?? null };`, 30000)).r || {};
    out.steps[label] = { consoleGl: gl() - before, wrapN: w.n, stacks: w.stacks };
  };
  let g0 = gl();
  await joinAsGM(page, base);
  await mainEval(page, WRAP, 30000);
  await mark('1_entrou_na_sala', g0);
  g0 = gl();
  await mainEval(page, T_HELPERS);
  await mark('2_helpers', g0);
  g0 = gl();
  await mainEval(page, `await window.__t.quality('alta'); return 1;`, 120000);
  await mark('3_qualidade_alta', g0);
  g0 = gl();
  await mainEval(page, `await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  await mark('4_importa_temas', g0);
  g0 = gl();
  const gen = await mainEval(page, `const g = await window.__t.gen('cyberpunk', { size: 'medium', seed: 1 }); return { n: g.map.entities.length };`, 300000);
  out.gen = gen.r || String(gen.e || '').slice(0, 200);
  await mark('5_gera_cidade_sem_cena', g0);
  g0 = gl();
  await new Promise(r => setTimeout(r, 15000));
  await mark('6_parado_15s', g0);
  out.consoleGlTotal = gl();
  out.pass = true;
  return out;
};
