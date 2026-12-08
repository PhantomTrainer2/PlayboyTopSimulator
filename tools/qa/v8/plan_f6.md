# Plano da Fase 6 (V8) — cidade moderna (A6b), padrão urbano (6.1) e os 18 estabelecimentos (6.2)

Texto: `CLAUDE V5 - UPDATE.txt` linhas 92-96 (A6b) e 289-316 (6.1, 6.2). Regras globais do topo (1-14).
Triagem (resumo): cidade em build/city.js genCityV5 644-922 (pátio comercial = piso de concreto inteiro ~805-813; apartment
floors=6 fixo l.141; sem faixas/semáforos/placas/hidrantes; 'crosswalk' em assetsAsia.js:375 e 'traffic-light' em
assetPack.js:458 reaproveitáveis); tetos em engine/generators.js 1098-1112 (laje sem platibanda/HVAC); estabelecimentos via
establishments.js assemble 492-541, frontDecor 542, facades.js (FACADES/applyFacade); sem interiores falsos; boate já tem
spatialSource com oclusão (audio.js) — falta plugar paredes/raio. Loja 24h NÃO existe.

## Pacotes (arquivos disjuntos)
- **U-A cidade/urbanismo (A6b + 6.1 mobiliário/placas)**: build/city.js, build/curbs.js, mods/curbs.js, build/flowerField.js
  (só leitura de preferência), novo build/streetFurniture.js (+ assets: placa de rua/esquina, hidrante, vaga pintada, lixeira e
  sacola interativas, ponto de ônibus), ui/generatorDialog.js (contadores, relendo antes). Adiciona 'store24' em
  CITY_KINDS/AUTO_CITY (o gerador vem do U-C).
- **U-B prédios + institucionais/grandes (6.1 tetos/fachadas + 3 camadas PBR; 6.2 itens 1-7, 9, 10)**: engine/generators.js
  (SÓ teto 1098-1112 e janelas), build/facades.js, build/establishments.js, build/hospital.js, build/school.js, build/church.js,
  build/cyberRoofs.js, places/{assetsHospital,assetsSchool,assetsMall,assetsSuper,superFloor,diningSet,assetsDining}.js,
  build/schoolAssets.js, novos build/rooftops.js, engine/fakeInterior.js (interior falso com profundidade — 1 material
  compartilhado, sem variantes), engine/buildingDirt.js (faixa de sujeira 0,4 m nas paredes externas).
- **U-C comércio pequeno/noturno + garagens (6.2 itens 8, 11-18)**: places/gen.js, places/foodTypes.js, places/assetsFood.js,
  places/assetsClub.js, places/assetsNightclub.js, places/clubMusic.js, build/garage.js, build/garageAssets.js,
  build/cyberGarage.js, novo build/store24.js (registerEstablishment importado de establishments.js sem editá-lo +
  EXTRA_BUILDINGS). Fachadas novas: aplicar localmente (não editar facades.js) ou pedir ao U-B via relatório.
  Usa engine/fakeInterior.js e buildingDirt.js do U-B quando estiverem prontos (rodar depois do U-B ou integrar no fim).

## Decisões
- Emissivos: letreiros/neon/vitrais/telas com emissive + intensidade alta para o bloom existente; nenhum pass novo.
- Interior falso: shader de interior mapping (parallax de caixa) num material único compartilhado com atlas procedural de
  cômodos em cache; janelas altas dos 18 prédios e dos prédios de apartamento. 0 programas novos em jogo (warmObject).
- Escola: varredura/teste garantindo nenhum item/entidade de arma na escola (inclui loot automático de armários e NPCs).
- Alturas 2-12 andares nos prédios de apartamento/comerciais da cidade moderna (conferir limites em generateHouse).
- Nada de caixa placeholder; malhas mescladas/instâncias para repetidos.
