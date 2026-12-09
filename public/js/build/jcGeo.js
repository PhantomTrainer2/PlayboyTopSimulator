// V8 (J-C) — acumulador de geometria com cor por vértice para peças grandes e finas (treliça da Torre de Tóquio, viaduto,
// prédios): hastes de seção quadrada e caixas numa BufferGeometry só, sem alocação por peça além dos arrays. Roda no navegador
// (usa three); o resultado vai num único Mesh por material.
import * as THREE from 'three';

const _c = new THREE.Color();
export class Acc {
  constructor() { this.P = []; this.N = []; this.C = []; this.U = []; }
  _quad(a, b, c, d, n, col) { // a,b,c,d anti-horário visto de fora
    _c.set(col);
    for (const q of [a, b, c, a, c, d]) { this.P.push(q[0], q[1], q[2]); this.N.push(n[0], n[1], n[2]); this.C.push(_c.r, _c.g, _c.b); }
  }
  /** Haste de seção quadrada (4 faces, sem tampas) de a até b, meia-espessura r. */
  rod(a, b, r, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1e-6;
    const d = [dx / L, dy / L, dz / L];
    const u = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let n1 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const l1 = Math.hypot(...n1) || 1; n1 = n1.map(v => v / l1);
    const n2 = [d[1] * n1[2] - d[2] * n1[1], d[2] * n1[0] - d[0] * n1[2], d[0] * n1[1] - d[1] * n1[0]];
    const k = (p, s1, s2) => [p[0] + n1[0] * r * s1 + n2[0] * r * s2, p[1] + n1[1] * r * s1 + n2[1] * r * s2, p[2] + n1[2] * r * s1 + n2[2] * r * s2];
    const A = [k(a, -1, -1), k(a, 1, -1), k(a, 1, 1), k(a, -1, 1)], B = [k(b, -1, -1), k(b, 1, -1), k(b, 1, 1), k(b, -1, 1)];
    const nn = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, s = nn[i]; // a face i vai do canto i ao canto i+1; normal = deslocamento do lado
      this._quad(A[i], A[j], B[j], B[i], [n1[0] * s[0] + n2[0] * s[1], n1[1] * s[0] + n2[1] * s[1], n1[2] * s[0] + n2[2] * s[1]], col);
    }
  }
  /** Caixa centrada em (cx,cy,cz) com tamanho sx,sy,sz; skip = faces a omitir ('+x','-x','+y','-y','+z','-z'). */
  box(cx, cy, cz, sx, sy, sz, col, skip = null) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const F = {
      '+x': [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
      '-x': [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      '+y': [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
      '-y': [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
      '+z': [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      '-z': [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    };
    for (const k of Object.keys(F)) if (!skip || !skip.includes(k)) { const f = F[k]; this._quad(f[0], f[1], f[2], f[3], f[4], col); }
  }
  /** Caixa girada em Y (ry) em volta de (cx,cz). */
  boxRy(cx, cy, cz, sx, sy, sz, ry, col, skip = null) {
    const s = new Acc(); s.box(0, cy, 0, sx, sy, sz, col, skip);
    const co = Math.cos(ry), si = Math.sin(ry);
    for (let i = 0; i < s.P.length; i += 3) {
      const x = s.P[i], z = s.P[i + 2]; this.P.push(cx + x * co + z * si, s.P[i + 1], cz - x * si + z * co);
      const nx = s.N[i], nz = s.N[i + 2]; this.N.push(nx * co + nz * si, s.N[i + 1], -nx * si + nz * co);
      this.C.push(s.C[i], s.C[i + 1], s.C[i + 2]);
    }
  }
  get tris() { return this.P.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.computeBoundingSphere();
    return g;
  }
}
