// V5 (pacote O, item 95) — pele PERDENDO A COR no frio (pálida/azulada) e corada no calor, em qualquer token
// (boneco pintado, personagem de PNG, imagem, spritesheet, modelo 3D): remendo no shader do material do token
// aplicado UMA vez quando a mídia fica pronta (mesmo momento do molhado/neve de water/wetness.js, antes do 1º
// quadro); depois só muda o uniform uTpTint (x = frio, y = calor). O tom de pele é estimado pela cor (a roupa
// quase não muda). O tremor vem do estado "com frio" do pacote N (animação composta / camada do token comum).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';

const KEY = '|tp1';
const HEAD = /* glsl */`
uniform vec2 uTpTint;
`;
const APPLY = /* glsl */`
if (uTpTint.x + uTpTint.y > 0.003) {
  vec3 tpC = diffuseColor.rgb;
  float tpSkin = smoothstep(0.015, 0.07, tpC.r - tpC.g) * smoothstep(0.005, 0.05, tpC.g - tpC.b) * (1.0 - smoothstep(0.93, 1.0, (tpC.r - tpC.b) / max(tpC.r, 1e-3)));
  float tpL = dot(tpC, vec3(0.299, 0.587, 0.114));
  // frio: pele pálida e azulada (lábios/rosto perdem o vermelho); a roupa só um pouco
  vec3 tpCold = vec3(tpL * 0.76, tpL * 0.92, tpL * 1.32 + 0.03);
  float tpKc = uTpTint.x * (0.12 + 0.88 * tpSkin);
  diffuseColor.rgb = mix(tpC, tpCold, clamp(tpKc * 0.95, 0.0, 1.0));
  // calor: corado
  float tpKh = uTpTint.y * tpSkin;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 0.88, 0.84), clamp(tpKh * 0.85, 0.0, 1.0));
}
`;

function patch(mat, U) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.tpU) return false;
  mat.userData.tpU = U;
  const prev = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevSrc = prev ? prev.toString() : '';
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.uTpTint = this.userData.tpU;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + APPLY);
  };
  mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + KEY; };
  mat.needsUpdate = true;
  return true;
}

/** app: cliente; enabled() = mesa com tingimento ligado. */
export function installTint(app, enabled) {
  const stateOf = v => v._tp || (v._tp = { U: { value: new THREE.Vector2(0, 0) }, c: 0, h: 0, model: null });
  function ensure(v) {
    const s = stateOf(v);
    if (v.mesh?.material) patch(v.mesh.material, s.U);
    if (v.model && s.model !== v.model) {
      s.model = v.model;
      v.model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) patch(m, s.U); });
    }
  }
  // mídia/modelo prontos → remendo antes do primeiro quadro (sem trocar a variante de um material na tela depois)
  app.scenes.on('token.media', v => { try { ensure(v); } catch { } });
  app.scenes.on('model.loaded', v => { try { if (v?.e?.kind === 'token') ensure(v); } catch { } });

  registerTokenAddon({
    create(v) { stateOf(v); },
    tick(v, dt) {
      const s = v._tp;
      if (!s) return;
      const e = v.e;
      const on = enabled();
      const tc = on ? Math.max(0, Math.min(1, ((e?.needs?.cold ?? 0) - 20) / 65)) : 0;
      const th = on ? Math.max(0, Math.min(1, ((e?.needs?.heat ?? 0) - 25) / 60)) : 0;
      if (s.c === tc && s.h === th) return;
      const k = Math.min(1, dt * 0.8); // muda devagar (alguns segundos)
      s.c += (tc - s.c) * k; s.h += (th - s.h) * k;
      if (Math.abs(s.c - tc) < 0.004) s.c = tc;
      if (Math.abs(s.h - th) < 0.004) s.h = th;
      s.U.value.set(s.c, s.h);
    },
  });
  return { ensure, stateOf };
}
