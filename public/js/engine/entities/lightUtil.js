// Criação e animação procedural de luzes (tocha, pulso mágico, falha elétrica).
import * as THREE from 'three';
import { kelvinToRGB } from '../../core/util.js';

/** Converte a intensidade para candela (unidade do three.js para luzes pontuais/spot). */
export function toCandela(spec) {
  const I = Number(spec.intensity) || 0;
  if (spec.unit !== 'lm') return I;
  if (spec.type === 'spot') {
    const half = (spec.angle ?? 0.6) / 2;
    return I / (2 * Math.PI * (1 - Math.cos(half)));
  }
  if (spec.type === 'directional') return I; // lux
  return I / (4 * Math.PI);
}

export function lightColor(spec, out = new THREE.Color()) {
  if (spec.useKelvin) return out.setRGB(...kelvinToRGB(spec.kelvin || 3000));
  return out.set(spec.color || '#ffffff');
}

/** Raio efetivo (m) usado para visão/névoa de guerra. */
export function effectiveRadius(spec) {
  if (spec.distance > 0) return spec.distance;
  const cd = toCandela(spec);
  return Math.min(60, Math.sqrt(Math.max(cd, 0) / 0.35));
}

export function createThreeLight(spec) {
  let l;
  if (spec.type === 'spot') {
    l = new THREE.SpotLight();
    l.add(l.target);
  } else if (spec.type === 'directional') {
    l = new THREE.DirectionalLight();
    l.add(l.target);
  } else l = new THREE.PointLight();
  configureLight(l, spec);
  return l;
}

export function configureLight(l, spec) {
  lightColor(spec, l.color);
  l.userData.baseIntensity = spec.off ? 0 : toCandela(spec); // desligada por vínculo/alavanca/mestre
  l.intensity = l.userData.baseIntensity;
  if (!l.isDirectionalLight) {
    l.distance = spec.distance || 0;
    l.decay = spec.decay ?? 2;
  }
  if (l.isSpotLight) {
    l.angle = Math.min(Math.PI / 2 - 0.01, (spec.angle ?? 0.6) / 2);
    l.penumbra = spec.penumbra ?? 0.4;
  }
  const res = Number(spec.shadowRes) || 512;
  l.userData.wantsShadow = !!spec.castShadow;
  if (l.shadow) {
    if (l.shadow.mapSize.x !== res) {
      l.shadow.mapSize.set(res, res);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    l.shadow.radius = spec.shadowRadius ?? 3;
    l.shadow.blurSamples = 12;
    l.shadow.bias = -0.002;
    l.shadow.normalBias = 0.02;
    if (l.isPointLight || l.isSpotLight) { l.shadow.camera.near = 0.1; l.shadow.camera.far = Math.max(5, l.distance || 30); }
  }
  l.userData.spec = { animation: spec.animation || 'none', animSpeed: spec.animSpeed ?? 1, animStrength: spec.animStrength ?? 0.5 };
  l.userData.seed = l.userData.seed ?? Math.random() * 1000;
}

function noise1(x) {
  const i = Math.floor(x), f = x - i;
  const h = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/** Aplica o perfil de animação procedural. */
export function animateLight(l, t) {
  // fade do orçamento de luzes (sceneManager._applyLightBudget): aproxima budgetDim do alvo
  const u = l.userData;
  const dt = Math.min(0.1, Math.max(0, t - (u._bt ?? t)));
  u._bt = t;
  const tgt = u.budgetDimT ?? 1;
  u.budgetDim = (u.budgetDim ?? tgt) + (tgt - (u.budgetDim ?? tgt)) * Math.min(1, dt * 4);
  const s = u.spec;
  if (!s || s.animation === 'none') { l.intensity = u.baseIntensity * (u.dim ?? 1) * u.budgetDim; return; }
  const base = u.baseIntensity * (u.dim ?? 1) * u.budgetDim;
  const k = s.animStrength;
  const sp = s.animSpeed;
  const x = t * sp + l.userData.seed;
  let f = 1;
  if (s.animation === 'flicker') {
    // tremulação de tocha: ruído em várias frequências
    const n = noise1(x * 7) * 0.5 + noise1(x * 17) * 0.3 + noise1(x * 31) * 0.2;
    f = 1 - k * 0.6 + n * k * 0.9;
  } else if (s.animation === 'pulse') {
    f = 1 - k * 0.5 + Math.sin(x * 2.5) * 0.5 * k + 0.5 * k * 0.5;
  } else if (s.animation === 'strobe') {
    // falha elétrica / fluorescente quebrada
    const burst = noise1(x * 0.8);
    if (burst > 0.72) f = noise1(x * 60) > 0.5 ? 1 : 0.05;
    else if (burst > 0.62) f = 0.6 + noise1(x * 25) * 0.4;
    else f = 1;
    f = 1 - k + f * k;
  }
  l.intensity = Math.max(0, base * f);
}
