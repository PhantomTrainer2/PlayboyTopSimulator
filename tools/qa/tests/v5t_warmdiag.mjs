// V5 pacote T1 — diagnóstico: a variante (sombra ligada?) que o warmObject compila × a que a cena usa.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = (await mainEval(page, `const app = window.vtt, R = app.engine.renderer, THREE = await import('three');
    const bit = m => { const pr = R.properties.get(m)?.currentProgram; if (!pr) return 'sem programa'; const k = String(pr.cacheKey).split(','); const big = k.map(Number).filter(x => x > 1e6); return big.length ? big.map(x => (x >> 10) & 1).join('') + ' ' + big.join('/') : k.slice(-8).join(','); };
    const mk = c => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: c }));
    const a = mk(0xff0000); a.castShadow = true; await app.scenes.warmObject(a);
    const b = mk(0x00ff00); const g = new THREE.Group(); g.add(b); await R.compileAsync(g, app.engine.camera, app.engine.scene);
    const c = mk(0x0000ff); c.position.set(0, 1, 0); app.engine.scene.add(c); await new Promise(r => setTimeout(r, 800)); app.engine.scene.remove(c);
    const proxy = app.scenes._lightProxy(); const lights = []; proxy.traverseVisible(o => lights.push(o.type + (o.castShadow ? '*' : '')));
    return { warmObject: bit(a.material), compileScene: bit(b.material), rendered: bit(c.material), proxyLights: lights };`, 120000)).r;
  return { r, pass: true };
};
