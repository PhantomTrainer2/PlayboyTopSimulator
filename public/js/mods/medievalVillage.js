// V8 (D3a, 5.3) — Vila medieval imersiva (cliente). O gerador e os objetos ficam em build/medievalVillage.js (+ villageHouses/villageAssets/villageProps);
// importar o módulo já substitui o tipo de mapa 'village' (o 'horror-village' segue no gerador antigo). Chave de segurança para A/B:
// `globalThis.__legacyVillage = true` devolve o gerador antigo sem recarregar.
import '../build/medievalVillage.js';

export function install(app) {
  void app;
}
