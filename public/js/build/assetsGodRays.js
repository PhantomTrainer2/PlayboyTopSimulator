// V8 (J-A, mapa 3) — raios de luz falsos (god rays) para a manhã com neblina: quadros verticais com gradiente aditivo, inclinados na direção do sol,
// perto de bambuzais e telhados. UM desenho (geometria fundida), sem passes novos, sem luz: um único ShaderMaterial aditivo (depthWrite off, depth test
// ligado — árvores e telhados cobrem os raios) com cintilação lenta por uniform de tempo (a única coisa que a tick escreve).
// pack:god-rays { rays: [[x, z, largura, altura, giro, fase]…], slant: [dx, dz], color, intensity }.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';

const VERT = /* glsl */`
  attribute vec2 aRay; // x = fase, y = largura relativa
  varying vec2 vUv; varying float vPh;
  void main() {
    vUv = uv; vPh = aRay.x;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;
const FRAG = /* glsl */`
  uniform float uTime; uniform vec3 uColor; uniform float uIntensity;
  varying vec2 vUv; varying float vPh;
  void main() {
    // gradiente vertical: nasce acima do chão, mais forte no meio-alto e some no topo; bordas laterais macias
    float v = vUv.y;
    float vert = smoothstep(0.0, 0.18, v) * (1.0 - smoothstep(0.55, 1.0, v));
    float side = 1.0 - abs(vUv.x * 2.0 - 1.0);
    side = side * side * (3.0 - 2.0 * side);
    // cintilação lenta (dois senos defasados por raio)
    float fl = 0.72 + 0.28 * sin(uTime * 0.55 + vPh * 6.2831) * sin(uTime * 0.23 + vPh * 11.0 + 1.3);
    float a = vert * side * fl * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

registerPrimitive('pack:god-rays', {
  label: 'Raios de luz (neblina)', category: 'Japão', icon: '🌤️', collider: 'none', hidden: true, defaults: { rays: [], slant: [0.45, -0.3], color: '#fff0d2', intensity: 0.5 },
  build: p => {
    const rays = Array.isArray(p.rays) ? p.rays : [], pos = [], uv = [], aRay = [], idx = [], sl = Array.isArray(p.slant) ? p.slant : [0.45, -0.3];
    let n = 0;
    for (const [x, z, w, h, rot, ph] of rays) {
      // 3 quadros cruzados por feixe (60° entre eles): de qualquer ângulo há um que mostra o raio
      for (let q = 0; q < 3; q++) {
        const a = (rot || 0) + q * Math.PI / 3, cx = Math.cos(a) * w / 2, cz = Math.sin(a) * w / 2;
        const sx = sl[0] * h, sz = sl[1] * h; // o topo do raio desloca na direção da luz (sol baixo)
        pos.push(x - cx, 0.15, z - cz, x + cx, 0.15, z + cz, x + cx + sx, h, z + cz + sz, x - cx + sx, h, z - cz + sz);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        for (let k = 0; k < 4; k++) aRay.push((ph || 0) + q * 0.31, w);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aRay', new THREE.Float32BufferAttribute(aRay, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(p.color || '#fff0d2') }, uIntensity: { value: Number(p.intensity) || 0.5 } };
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.renderOrder = 3;
    mesh.raycast = () => { };
    mesh.userData.noPick = true; mesh.userData.noAO = true;
    const grp = new THREE.Group(); grp.add(mesh); grp.userData.animated = true;
    return { object: grp, tick: (dt, t) => { u.uTime.value = Number.isFinite(t) ? t : performance.now() / 1000; }, dispose: () => { g.dispose(); m.dispose(); } };
  },
});
