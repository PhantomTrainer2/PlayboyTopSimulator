// V8 (V1, A4.3) — Partículas da flora: PÓLEN subindo das flores e SEMENTES de dente-de-leão voando com o vento, de dia, perto da
// câmera. As pétalas de sakura e as folhas de momiji (bordo) já vêm do driver grass.fall de mods/nature.js (mesmo emissor 'np'
// com cor por instância): aqui NÃO se duplica (o mapa japonês já traz grass.fall; ver build/themeFeudal.js).
// Custo: tudo no emissor NatureParticles já existente (pólen/semente = 2 InstancedMesh pequenos, mesmo programa da gota). Sem alocação por
// quadro: o ponto de emissão é sorteado direto nos buffers da flora (instâncias de flor perto da câmera) e o teto é de poucas dezenas vivas.
import { NATURE_U, seasonFactors } from '../engine/nature.js';

const RADIUS = 14;          // m ao redor da câmera
const POLLEN_RATE = 5;      // /s com flor, sol e verão cheios
const SEED_RATE = 0.9;      // /s com dente-de-leão em semente à vista
const POLLEN_MAX = 70, SEED_MAX = 28;
const FLOWER_LAYERS = ['cup', 'spike', 'bouquet', 'small', 'jp'];
const DEAD = 1e6;

export function install(app) {
  const st = app.store;
  let pollenAcc = 0, seedAcc = 0, seaT = 0, flk = 0;
  const stat = app.floraFx = { pollen: 0, seeds: 0, last: 0 };

  app.frameHooks.push(dt => {
    const np = app.nature?.particles;
    const tv = app.scenes?.viewsOf?.('terrain')?.[0];
    const ring = tv?.flora;
    if (!np || !ring || !st.scene) return;
    dt = Math.min(dt, 0.1);
    const pm = app.engine?.settings?.particles ?? 1;
    if (!(pm > 0)) return;
    // condições: dia, sem chuva nem neve, estação com flor
    const lk = app.environment?.lightK ?? 1, gc = app.groundCover;
    const dry = 1 - Math.min(1, ((gc?.wetAmount || 0) + (gc?.snowAmount || 0)) * 2);
    if ((seaT -= dt) <= 0) { seaT = 1; flk = seasonFactors(NATURE_U.uNatSeason.value).flowers; }
    const k = Math.max(0, (lk - 0.35) / 0.65) * dry * Math.min(1, flk * 1.2) * pm;
    if (k <= 0.02) return;
    const cam = app.engine.camera.position;
    pollenAcc = Math.min(pollenAcc + dt * POLLEN_RATE * k, 3);
    seedAcc = Math.min(seedAcc + dt * SEED_RATE * k, 2);
    const pollenSet = np.sets.pollen, seedSet = np.sets.seed;
    if (!pollenSet || !seedSet) return;
    // sorteia instâncias de flor ao acaso nos buffers da flora (O(1) por tentativa; poucas tentativas por quadro)
    let tries = 12;
    while (tries-- > 0 && (pollenAcc >= 1 || seedAcc >= 1)) {
      const L = ring.layers.find(l => l.name === FLOWER_LAYERS[(Math.random() * FLOWER_LAYERS.length) | 0]);
      if (!L || !L.hwm) continue;
      const i = (Math.random() * L.hwm * 32) | 0, A = L.off.array, x = A[i * 4], z = A[i * 4 + 1];
      if (!(x < DEAD) || !(A[i * 4 + 3] !== 0)) continue;
      if (Math.abs(x - cam.x) > RADIUS || Math.abs(z - cam.z) > RADIUS) continue;
      const y = A[i * 4 + 2] > -9000 ? A[i * 4 + 2] : (tv.surfaceHeightAt(x, z) ?? 0);
      if (L.name === 'small' && L.tin.array[i * 4 + 3] === 1) {
        if (seedAcc >= 1 && seedSet.n < SEED_MAX) { seedAcc--; np.spawn('seed', x, y + 0.45, z, { vy: 0.15 }); stat.seeds++; }
      } else if (pollenAcc >= 1 && pollenSet.n < POLLEN_MAX) {
        pollenAcc--; np.spawn('pollen', x + (Math.random() - 0.5) * 0.2, y + 0.35 + Math.random() * 0.25, z + (Math.random() - 0.5) * 0.2, { vy: 0.05 }); stat.pollen++;
      } else if (pollenSet.n >= POLLEN_MAX) pollenAcc = 0;
    }
    stat.last = pollenSet.n + seedSet.n;
  });
}
