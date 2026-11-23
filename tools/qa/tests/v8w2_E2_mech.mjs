// V8 pacote E2 (mecânicos): gera uma oficina tradicional ('garage') e uma cyberpunk ('cybergarage') no cenário,
// enquadra cada mecânico de perto e tira print. Registra a animação de serviço (social.animFor) e o item na mão.
// Prints: v8w2E2-mech-trad.png, v8w2E2-mech-cyber.png, v8w2E2-mech-cyber-far.png
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const PART = process.env.PART || 'trad';
  const made0 = await mainEval(page, `
    const t = window.__t, st = t.app.store, G = await t.mods();
    const type = ${JSON.stringify(PART === 'cyber' ? 'cybergarage' : 'garage')};
    const map = G.generateMap(type, { size: 'medium', seed: 3 });
    const ents = structuredClone(map.entities);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await t.sleep(9000);
    const names = ents.filter(e => e.kind === 'token' && e.npc?.role === 'mechanic').map(e => e.name);
    return { names };`, 300000);
  const made = { trad: made0.r?.names || [], cyber: made0.r?.names || [], err: made0.e || null };
  const out = { made };
  const info = async (name, prefix) => ev(page, `
    const app = window.vtt, st = app.store;
    const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === ${JSON.stringify(name)} && e.npc?.role === 'mechanic');
    if (!tok) return { miss: true };
    const v = app.scenes.view(tok.id);
    let anim = null; try { anim = app.social?.animFor?.(v, tok)?.anim ?? null; } catch (err) { anim = 'err ' + err; }
    return { id: tok.id, pos: tok.position, anim, handItem: tok.handItem || null, cyberarm: tok.media?.recipe?.acc?.cyberarm?.id ?? null };`, 60000);
  const frame = async (tok, dx, dy, dz, name, far = false) => {
    const f = far ? 1 : 0;
    await mainEval(page, `
      const app = window.vtt, p = ${JSON.stringify(tok.pos)};
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(p[0] + ${dx}, p[1] + ${dy}, p[2] + ${dz});
      app.cameras.controls.target.set(p[0] + ${f ? 0 : 0}, p[1] + ${far ? 1.0 : 1.05}, p[2]);
      await window.__t.sleep(2500); return 1;`, 120000);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };
  const tr = await info(made.trad[0], 'trad');
  if (made.err) return { ...out, err: made.err };
  out.trad = tr;
  const tag = PART === 'cyber' ? 'cyber' : 'trad';
  const cur = Object.assign({}, tr);
  if (!tr.miss) await frame(tr, 1.3, 1.3, 1.6, 'v8w2E2-mech-' + tag + '-inspect');
  // svc_repair (gesto de conserto, com a chave da chave de ferramenta): o print mostra a ferramenta na mão
  if (!tr.miss) {
    out.repairOverride = await ev(page, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(tr.id)}); v._svcName = 'svc_repair'; v._svcOut = undefined; await window.__t.sleep(2500); let a = null; try { a = app.social.animFor(v, v.e)?.anim ?? null; } catch (err) { a = 'err ' + err; } return a;`, 60000);
    await frame(tr, 1.3, 1.3, 1.6, 'v8w2E2-mech-' + tag + '-repair');
    await page.screenshot({ path: `${outDir}/v8w2E2-mech-${tag}-repair-wide.png` });
  }
  if (!tr.miss && PART === 'cyber') await frame(tr, 3.5, 3.0, 4.5, 'v8w2E2-mech-cyber-far', true);
  out.cur = cur;
  return out;
};
