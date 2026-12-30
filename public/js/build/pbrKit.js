// V9 (5.1) — kit de material em METROS para as peças novas da Fase 5 (torres, sino, moinho, prédios).
// A UV sai do tamanho real da peça (metros / escala da superfície): a textura e o relevo (normal map) têm a mesma densidade numa face de 1 m e
// numa de 10 m. O material é o MESMO das peças do castelo e da cidade (chave 'castlev:<superfície>' do cache do kit3d): nenhum programa novo.
//  - Faces planas: t = eixo horizontal da face (cross(cima, normal); face horizontal: +X), b = cross(normal, t), u = p·t/escala, v = p·b/escala.
//    As fiadas de telha acompanham a água do telhado.
//  - Cilindros e cones: u = θ·R/escala, v = altura/escala (a regra por face recomeçaria a textura em cada gomo). Para inclinar um cilindro, use o
//    giro do add/k.cyl (rx, rz), nunca rotate na geometria: a altura é lida do Y local dela.
// Limites: no cone, u usa o raio MÉDIO (num cone de ponta fechada a textura fica ~2x esticada na base e aperta na ponta; para telhado cônico
// grande, faça em faces planas); lathe, sph e torus usam a regra por face (a textura recomeça a cada gomo).
import * as THREE from 'three';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js';
import { PI, mat, M, colored, trimBox } from './kit3d.js';

// cópia do texV de cityKit.js (não exportado lá): mesma chave → mesmo objeto de material
const texV = id => mat('castlev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const scaleOf = surf => { const s = surfaceInfo(surf)?.scale; if (!s) throw new Error('pbrKit: superfície desconhecida: ' + surf); return s; };
const isCyl = g => g.type === 'CylinderGeometry' || g.type === 'ConeGeometry';
const tmp = g => { g.userData.temp = true; return g; };

/**
 * Cilindro/cone do three (indexado, antes de virar triângulos soltos): UV em metros. Usa a ordem dos vértices do tronco (linhas de
 * radialSegments+1), não o `uv` original — assim vale mesmo para quem já reescreveu a UV ou inverteu a face. `dy` = altura da peça (só em pé).
 */
function cylUV(g, s, dy, sx, sy) {
  const P = g.parameters, pos = g.attributes.position, uv = g.attributes.uv;
  const rs = Math.max(3, Math.floor(P.radialSegments ?? 32)), hs = Math.max(1, Math.floor(P.heightSegments ?? 1));
  const rt = P.radiusTop ?? 0, rb = P.radiusBottom ?? P.radius ?? 1, h = P.height || 1;
  const th0 = P.thetaStart ?? 0, len = P.thetaLength ?? PI * 2, rm = (rt + rb) / 2;
  const arc = rs * 2 * rm * Math.sin(len / (2 * rs));          // comprimento real (soma das cordas), não o do arco ideal
  const slant = Math.hypot(h, rb - rt) / h;                    // cone: a textura corre pela inclinação
  const torso = (rs + 1) * (hs + 1);
  for (let i = 0; i < pos.count; i++) {
    if (i < torso) uv.setXY(i, (th0 * rm + (i % (rs + 1)) / rs * arc) * sx / s, (pos.getY(i) * sy * slant + dy) / s);
    else uv.setXY(i, pos.getX(i) * sx / s, pos.getZ(i) * sx / s);   // tampas: regra plana
  }
}

/** Regra por face em triângulos soltos (posições já no lugar final). */
function faceUV(g, s) {
  const pos = g.attributes.position;
  let uv = g.attributes.uv;
  if (!uv || uv.count !== pos.count) g.setAttribute('uv', uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), bt = new THREE.Vector3(), e = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), p = [a, b, c];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
    if (Math.abs(n.y) > 0.999 || n.lengthSq() < 0.5) t.set(1, 0, 0); else t.crossVectors(UP, n).normalize();
    bt.crossVectors(n, t);
    for (let q = 0; q < 3; q++) uv.setXY(i + q, p[q].dot(t) / s, p[q].dot(bt) / s);
  }
}

/** UV = metros / surfaceInfo(surf).scale. Devolve a geometria (triângulos soltos: outra, se a de entrada era indexada). */
export function metricUV(geo, surf) {
  const s = scaleOf(surf), cyl = isCyl(geo) && geo.parameters;
  if (cyl) cylUV(geo, s, 0, 1, 1);
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!cyl) faceUV(g, s);
  return g;
}

/**
 * Malha de cor por vértice com UV em metros: mesmo contrato do CM/SM do cityKit — fill(add, k) com as mesmas assinaturas do kit3d.colored.
 * A UV é calculada peça a peça ANTES da fusão (depois não se sabe mais o que era cilindro). Geometria em cache pela chave + superfície.
 */
export const PBR = (parent, key, fill, surf) => {
  const s = scaleOf(surf);
  const geo = colored(`pbr:${surf}:${key}`, add => {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const padd = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
      const src = g.clone(), cyl = isCyl(g) && g.parameters;   // o clone de cilindro mantém type/parameters
      if (cyl) cylUV(src, s, !rx && !rz ? y : 0, sx, sy);
      const out = src.index ? src.toNonIndexed() : src;
      if (out !== src) src.dispose();
      out.applyMatrix4(m4.compose(v.set(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), sc.set(sx, sy, sz)));
      if (!cyl) faceUV(out, s);
      add(tmp(out), color);
      if (g.userData?.temp) g.dispose();
    };
    const k = {
      box: (w, h, d, color, x = 0, y0 = 0, z = 0, ry = 0, rx = 0, rz = 0, skip = null) => padd(tmp(skip ? trimBox(w, h, d, skip) : new THREE.BoxGeometry(w, h, d)), color, x, y0 + h / 2, z, rx, ry, rz),
      cyl: (rt, rb, h, color, x = 0, y0 = 0, z = 0, seg = 12, rx = 0, rz = 0) => padd(tmp(new THREE.CylinderGeometry(rt, rb, h, seg)), color, x, y0 + h / 2, z, rx, 0, rz),
      sph: (r, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, ws = 10, hs = 8) => padd(tmp(new THREE.SphereGeometry(r, ws, hs)), color, x, y, z, 0, 0, 0, sx, sy, sz),
      rod: (a, b, r, color, seg = 6) => {
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
        const g = tmp(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), seg));
        const e2 = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
        padd(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e2.x, e2.y, e2.z);
      },
      lathe: (pts, color, x = 0, y = 0, z = 0, seg = 16, k1 = 1) => padd(tmp(new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(r, yy)), seg)), color, x, y, z, 0, 0, 0, k1, k1, k1),
      torus: (r, t, color, x = 0, y = 0, z = 0, rx = PI / 2, ry = 0, arc = PI * 2) => padd(tmp(new THREE.TorusGeometry(r, t, 6, 18, arc)), color, x, y, z, rx, ry, 0),
      cone: (r, h, color, x = 0, y0 = 0, z = 0, seg = 10, rx = 0, rz = 0) => padd(tmp(new THREE.ConeGeometry(r, h, seg)), color, x, y0 + h / 2, z, rx, 0, rz),
    };
    fill(padd, k);
  });
  return M(parent, geo, texV(surf));
};
