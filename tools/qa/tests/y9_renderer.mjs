// Qual placa desenha os testes? Imprime o renderer do WebGL (com e sem GPU=1).
export default async ({ page }) => page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); });
