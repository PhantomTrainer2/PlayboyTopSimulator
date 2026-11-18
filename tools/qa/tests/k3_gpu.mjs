// K3: confirma se o renderer REAL do jogo usa GPU (não SwiftShader). Lê o contexto WebGL do three e o debug info.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = (await mainEval(page, `
    const gl = window.vtt.engine.renderer.getContext();
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), vendor: d ? gl.getParameter(d.UNMASKED_VENDOR_WEBGL) : null, version: gl.getParameter(gl.VERSION), programs: window.vtt.engine.renderer.info.programs.length };`, 30000)).r;
  return { ...r, isSwiftShader: /swiftshader/i.test(r.renderer) };
};
