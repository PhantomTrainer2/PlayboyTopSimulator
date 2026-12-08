// V8 (U-A) — registra para TODOS os clientes (mestre e jogadores) as primitivas do mobiliário urbano da cidade moderna
// (placa de rua, semáforos/placas do cruzamento, pintura de vagas, borda de canteiro) e a faixa de pedestres, para que mapas
// salvos e cidades geradas abram sem depender do diálogo de geradores. Não instala nada além do registro.
import '../build/streetFurniture.js';
import '../build/assetsAsia.js'; // 'pack:crosswalk' (faixa de pedestres) vem daqui
export function install() { /* só o registro */ }
