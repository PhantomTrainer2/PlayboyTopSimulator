# Plano da Fase 8 (V8) — mundo-fortaleza gótico em guerra + 3 mapas de terror

Texto: `CLAUDE V5 - UPDATE.txt` linhas 333-343. Triagem (2026-12-08):
- 8.1 não existe: só 'war' (themeWar.js) e war_cidade/industrial/deserto (warMaps.js). Sem sacos de areia, arame farpado, estrados, estátuas gigantes, crânios, vitrais quebrados, blindados destruídos, holofotes. Catedral gótica reaproveitável em build/medievalCity.js (~211-260) + build/cityKit.js.
- Olho mágico (mods/peephole.js, portas wood/old/metal fechadas ≥ 0,6 m) e batidas (mods/knock.js, menu do mestre) JÁ existem — "integrar" = os mapas usam portas compatíveis e trazem pontos prontos (ex.: porta com monstro atrás marcada para o menu de batidas).
- 'horror' (build/horror.js: mansão/casa/linear) não tem enfermaria/porão inundado/sala de espelhos nem corredores em L de 2,2 m.
- 'horror-village' (city.js genVillageV5 horror) ~40%: falta estrada lamacenta até mansão vitoriana/igreja de madeira na colina, madeira podre cinza-esverdeada, lápides musgosas, lua cheia gigante #b8c9e6 refletida em poças, neblina rasteira 0,8–1,5 m, janelas que apagam ao aproximar, poço lacrado com tábuas, lanternas balançando, portões rangendo.
- 'horror-city' ("Cidade fantasma") ~35%, clima noite/cinzas (Silent Hill), não Pripyat de dia: faltam blocos 4–8 andares com vidro quebrado/empoeirado, parque de diversões (roda-gigante, carrossel inclinado), posto, chuva ácida/ferrugem escorrida, asfalto rachado com mato, céu #6e7b8b, carros de portas abertas, placas tortas, fios arrebentados, hera nos prédios.

## Decisões
- 8.1 = tipo NOVO 'war-fortress' ("Mundo-fortaleza gótico", cat da guerra); 'war' e variantes não mudam.
- 8.2.1 = novo layout 'psycho' no tipo 'horror' (re-registrar 'horror' a partir de arquivo novo envolvendo o gerador antigo, padrão do medievalVillage.js); mansão/casa/linear inalterados.
- 8.2.2 = 'horror-village' passa a ser a vila assombrada nova (arquivo novo; __legacyHorrorVillage), reaproveitando build/villageHouses.js com variação "podre".
- 8.2.3 = 'horror-city' ganha o visual Pripyat como padrão; o clima antigo (neblina/noite com cinzas) continua escolhível (layout/variante) — nada some.
- Mapas de terror: portas wood/old/metal (olho mágico funciona) e 1–3 portas com monstro atrás marcadas para o mestre (dica no nome/gmNote), sem disparo automático.

## Pacotes (arquivos disjuntos)
- **W (8.1)**: novos build/warFortress.js, build/warGothicAssets.js; import onde warMaps.js é importado (warFactionsMap.js ou generatorDialog.js — 1 linha). Reusa createArmies, cityKit, roundTower, glowKit.
- **H1 (8.2.1)**: novos build/horrorPsycho.js, build/horrorProps2.js (TV com estática azul animada, janela com tábuas diagonais + frestas de luar, sala de espelhos, quadros tortos, arranhões, papel de parede rasgado/azulejo rachado); 1 linha de import.
- **H2 (8.2.2 + 8.2.3)**: novos build/horrorVillageV8.js, build/ghostCity.js, build/horrorProps3.js; dono único de build/horrorCity.js, build/horrorDecor.js, build/assetsHorror.js; build/villageHouses.js só para a opção de "podre"; build/city.js só ganchos mínimos.
Ordem: quando J-A/J-B/J-C liberarem vagas (máx. ~3 agentes).
