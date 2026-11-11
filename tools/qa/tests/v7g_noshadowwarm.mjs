// V7 (G): A/B de causa: como o glprobe, mas com o aquecimento das variantes de sombra (warmObject) desligado por routeSwap.
import { routeSwap } from './v6d_lib.mjs';
import probe from './v7g_glprobe.mjs';
export default async (ctx) => {
  await routeSwap(ctx.page, { 'engine/sceneManager.js': [[
    'if (!o.castShadow || !o.isMesh || !m.visible) continue;',
    'continue;',
  ]] });
  return probe(ctx);
};
