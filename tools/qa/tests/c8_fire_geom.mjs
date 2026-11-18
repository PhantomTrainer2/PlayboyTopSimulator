// Cyber 8: verificação estática (Node, sem navegador) da geometria da escada de incêndio andável.
// Regras (centro do token, z local; a face externa da parede fica em z = -0,6):
//  - lances e patamares: centro a ≥ raio do corpo (0,37 = física 0,25 + 0,12) + 0,25 m da parede → z ≥ 0,02;
//  - patamar intermediário: guarda-corpo de colisão em z = FE_LAND_Z0 (raio 0,25) → centro em z ≥ FE_LAND_Z0 + 0,25;
//  - lance de fora: centro a ≥ 0,25 do corrimão (z = FE_RAIL) → z ≤ FE_RAIL - 0,25;
//  - as duas faixas de lance ficam a ≥ 0,4 m (profundidade do degrau): senão o raio de cima vê o degrau de baixo.
// Varre alturas 3,4 a 40 m. Uso: node tools/qa/tests/c8_fire_geom.mjs (código 1 se algo falhar).
import { escapeLayout, FE_RAIL, FE_TREAD_Z_IN, FE_TREAD_Z_OUT, FE_LAND_Z0, FE_LAND_Z1, FE_KERB } from '../../../public/js/build/cyberBlockAssets.js';

const WALL_FACE = -0.6, R = 0.37, MARGIN = 0.25, RAIL_R = 0.25, TREAD_D = 0.4;
const minWallZ = WALL_FACE + R + MARGIN;   // 0,02
const landMinZ = FE_LAND_Z0 + FE_KERB;     // centro mínimo no patamar (guarda-corpo)
const maxOutZ = FE_RAIL - RAIL_R;          // centro máximo do lance de fora
let fails = 0, checked = 0, worstFolga = Infinity;
const fail = msg => { fails++; if (fails <= 8) console.log('FALHA ' + msg); };
for (let H = 3.4; H <= 40.001; H += 0.25) {
  const L = escapeLayout(H);
  for (const t of L.treads) {
    checked++;
    worstFolga = Math.min(worstFolga, t.z - R - WALL_FACE);
    if (t.z < minWallZ - 1e-9) fail(`H=${H.toFixed(2)} lance y${t.y.toFixed(2)}: z=${t.z} < ${minWallZ.toFixed(2)} (parede)`);
    if (t.z > maxOutZ + 1e-9) fail(`H=${H.toFixed(2)} lance y${t.y.toFixed(2)}: z=${t.z} > ${maxOutZ} (corrimão)`);
  }
  const sep = Math.abs(FE_TREAD_Z_OUT - FE_TREAD_Z_IN);
  if (L.K >= 2 && sep < TREAD_D - 1e-9) fail(`H=${H.toFixed(2)}: faixas a ${sep.toFixed(2)} m (< ${TREAD_D})`);
  // patamares intermediários (o último é laje sobre o telhado)
  for (const l of L.landings.slice(0, -1)) {
    checked++;
    worstFolga = Math.min(worstFolga, landMinZ - R - WALL_FACE);
    if (landMinZ < minWallZ - 1e-9) fail(`H=${H.toFixed(2)} patamar y${l.y.toFixed(2)}: centro mínimo ${landMinZ} < ${minWallZ}`);
    if (FE_LAND_Z1 < FE_TREAD_Z_OUT + 0.3) fail(`H=${H.toFixed(2)}: patamar não cobre a faixa de fora`);
  }
}
const out = { heights: '3,4 a 40 m', surfaces: checked, zLanceIn: FE_TREAD_Z_IN, zLanceOut: FE_TREAD_Z_OUT, rail: FE_RAIL, landingMinCentreZ: landMinZ, worstFolga: +worstFolga.toFixed(3), fails, pass: fails === 0 };
console.log(JSON.stringify(out));
process.exit(fails ? 1 : 0);
