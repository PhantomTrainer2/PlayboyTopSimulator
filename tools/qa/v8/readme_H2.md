# H2 — Vila assombrada (8.2.2) e Cidade fantasma estilo Pripyat (8.2.3) — porta 3940

## O que o jogador/mestre vê
**Vila assombrada** (tipo de mapa `horror-village`, mesmos rótulo/opções, gerador novo):
- Vila decrépita ao longo de uma estrada de LAMA (terra larga e escura, sulcos de carroça, poças que espelham a lua) que SOBE uma colina até um casarão sombrio de 3 andares OU uma igreja de madeira abandonada (pelo contador do diálogo; sem preferência a semente decide), com cemitério ao lado: grades de ferro tortas, lápides musgosas tortas, covas, árvores mortas e coveiro.
- Casas com variante "podre": madeira cinza-esverdeada (rugosidade 0,95), portas velhas, janelas tapadas com tábuas/quebradas.
- Lua cheia GIGANTE #b8c9e6 (preset de céu novo `fullmoon`, disco ~16x o normal), neblina rasteira de 1,3 m, chão molhado.
- Janelas distantes com brilho âmbar ou espectral #3a7d7c que APAGAM quando um personagem chega a menos de 14 m e voltam a acender depois de 20 m (histerese).
- Árvores mortas retorcidas, espantalhos com corvos, poço lacrado com tábuas, corvos nos telhados e árvores, lanternas que balançam, portões que rangem (som `door-gate-open` quando a câmera está a menos de 26 m).
- 1–3 portas de casa fechadas com um monstro atrás (só o mestre sabe: nota oculta + `gmNote` na porta e no monstro). Portas são do tipo `old`: olho mágico e batidas funcionam; nada dispara sozinho.
- A vila nova MANTÉM todo o conteúdo da antiga: igreja da vila (altar, bancos) além do prédio da colina, cemitério com mausoléu e sarcófago, lápides/cruzes, covas e coveiro (levado para o platô da colina), catacumbas (masmorra), círculo ritual, árvore dos enforcados, vala comum, forca, casas destruídas com sujeira/sangue e monstros, moradores dentro das casas e as cenas em loop. As lápides musgosas tortas (`pack:h3-tomb`) substituem parte das lápides comuns.
- Para voltar à vila antiga sem recarregar: `globalThis.__legacyHorrorVillage = true`.

**Cidade fantasma** (`horror-city`): o seletor de formato agora oferece "Pripyat (dia nublado) — formato automático" (padrão), "Neblina / noite (antigo)" (idêntico ao de antes) e os formatos antigos como variantes de Pripyat.
- Pripyat: avenidas VAZIAS (sem funcionários, corpos nem gente na rua; só ficam alguns moradores parados DENTRO das casas e os monstros), blocos de 4 a 8 andares, escola/hospital/igreja/loja vazios, vidros sujos (tinta cinza) e quebrados, concreto com ferrugem escorrida, tinta descascando e manchas de umidade (decalques), asfalto rachado com mato e mudas, hera nas paredes, carros enferrujados de portas abertas, carrinhos tombados, placas tortas, fios arrebentados nas fachadas.
- Uma quadra vira PARQUE DE DIVERSÕES enferrujado (roda-gigante parada com cabine caída + carrossel inclinado), outra POSTO DE GASOLINA abandonado; as demais sobras viram terreno tomado pelo mato.
- Céu cinza-chumbo #6e7b8b (preset `pripyat`), névoa cinza-esverdeada, sem energia (luzes apagadas), sem sangue.
- 1–3 portas de entrada de casas (madeira, aceitam olho mágico) com monstro atrás, marcadas só para o mestre.

## Arquivos
- NOVOS: `public/js/build/horrorVillageV8.js`, `build/ghostCity.js`, `build/horrorProps3.js` (primitivas `pack:h3-*`), `public/js/mods/horrorV8.js` (importa os 3 e faz as janelas apagarem; carregado sozinho pela lista de mods).
- `build/villageHouses.js`: opção aditiva `decay` (padrão inalterado).
- `build/horrorCity.js`: `o.pripyat` zera cenas/enforcados/corpos em `horrorAfter` (só no Pripyat).
- `build/city.js` (ganchos mínimos, 4 linhas): `o.floorBag` (andares do prédio), `blood: !o.pripyat` no `haunt`, e a exportação `cityLib` (a `LIB` existente) para o gancho de terror da vila nova.
- Testes: `tools/qa/tests/x5_h2_hash.mjs` (hash legado), `x5_h2_horror_node.mjs`, `x5_h2_horror.mjs` (navegador).

## Limitações conhecidas
- Rugosidade 0,65 do vidro e interiores falsos escuros: não há controle no `windowView` (fora do meu escopo); o "vidro quebrado/sujo" usa estados da janela e um tom (`glass`) único.
- Cada porta marcada é só dica ao mestre; a batida forte é do mod existente (`mods/knock.js`).
- O gerador da vila antiga continua no `city.js` (acionável por `__legacyHorrorVillage`).
- Teste `v7q_horror.mjs` com `HMAP=horror-city`: o jogador entra e o servidor pode estourar o tempo de uma requisição (`Tempo esgotado`) logo depois; acontece também no formato antigo `silent` (gerador antigo inalterado), então é carga do ambiente (cidade grande + 2 clientes sob o limite de 25 % de CPU), não do gerador. Com uma pausa de 25 s antes do passo da jogadora passa em `pripyat` e em `silent`.
- Primeiro quadro do v7q na vila: o nível de detalhe esconde o interior de casas longe da câmera inicial até o token ser seguido; por isso os moradores dentro de casas vêm ordenados do centro para fora na lista de entidades (o teste pega o primeiro).
- O conteúdo legado reaproveitado (cenas, monstros, corpos, covas) foi escrito para chão plano em y = 0: o gerador novo o ajusta ao relevo (cemitério sobe até o platô da colina; fichas/objetos/luzes ao ar livre são encostados no chão). Catacumbas e cenas macabras ficam em platôs planos ao nível 0.
