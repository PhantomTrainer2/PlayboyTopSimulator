// V8 (D1) — ajudantes dos testes das masmorras (teto/anti-burla, zonas, construtor de puzzles).
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';
export { joinGMsys, joinAsPlayer, mainEval, T2 };

export async function ev(page, code, timeout = 60000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/** Instala window.__d1 na página (ajudantes de geometria/consulta). */
export const D1 = `
  window.__d1 = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    ents() { return Object.values(window.vtt.store.scene.entities); },
    floors() {
      return this.ents().filter(e => e.kind === 'prop' && e.primitive === 'floor' && /^Piso/.test(e.name || '') && !(e.position[1] > 1.0)).map(e => {
        const ry = e.rotation?.[1] || 0, q = Math.abs(Math.sin(ry)) > 0.5, w = e.params.w, d = e.params.d;
        return { x: e.position[0], z: e.position[2], hw: (q ? d : w) / 2, hd: (q ? w : d) / 2 };
      });
    },
    inside(x, z, m = 0) { return this.floors().some(f => Math.abs(x - f.x) <= f.hw - m && Math.abs(z - f.z) <= f.hd - m); },
    isCeil(e) { return e.kind === 'prop' && /teto|ceiling|abóbada|vault/i.test((e.name || '') + ' ' + (e.primitive || '')); },
    ceilViews() { return window.vtt.scenes.viewsOf('prop').filter(v => v.content && this.isCeil(v.e)); },
    /** y do primeiro teto acima de (x, y0, z) — Infinity se livre. */
    ceilAt(x, z, y0 = 1.2) {
      const THREE = window.__THREE;
      const rc = new THREE.Raycaster(new THREE.Vector3(x, y0, z), new THREE.Vector3(0, 1, 0), 0, 12);
      const hits = rc.intersectObjects(this.ceilViews().map(v => v.content), true);
      return hits.length ? hits[0].point.y : Infinity;
    },
    /** Pontos dentro da masmorra encostados numa parede (n por tipo) com a normal para dentro. */
    wallSpots(n = 6, off = 0.62, nameRe = null) {
      const out = [];
      const walls = this.ents().filter(e => e.kind === 'wall' && e.state !== 'destroyed' && !((e.bottom || 0) > 0) && (!nameRe || new RegExp(nameRe, 'i').test(e.name || '')));
      for (const w of walls) {
        const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
        if (len < 2.2) continue;
        const ux = dx / len, uz = dz / len;
        for (const s of [1, -1]) {
          const nx = -uz * s, nz = ux * s;
          for (let t = 1.0; t < len - 1.0; t += 1.1) {
            const x = w.a[0] + ux * t + nx * off, z = w.a[1] + uz * t + nz * off;
            if (!this.inside(x, z, 0.1)) continue;
            // livre de objetos até 1,2 m
            if (this.ents().some(e => e.kind === 'prop' && !/floor|dungeon-ceiling|vault|moss|drain|web|rubble|puddle/.test(e.primitive || '') && e.collider !== 'none' && Math.hypot(e.position[0] - x, e.position[2] - z) < 1.2 && e.position[1] < 2)) continue;
            out.push({ wall: w.id, x, z, n: [nx, nz] });
            break;
          }
          if (out.length >= n) return out;
        }
      }
      return out;
    },
  };
  window.__THREE = await import('three');
  return 1;`;

/** Gera um mapa na cena atual e espera as malhas. */
export async function genMap(page, type, opts = {}, timeout = 180000) {
  return ev(page, `
    const r = await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    return { n: r.n, genMs: r.genMs, createMs: r.createMs, viewsMs: r.viewsMs, worstFrame: r.worstFrame, kinds: __t2.count(r.map.entities), scene: r.map.scene, ids: r.ids.length };`, timeout);
}
