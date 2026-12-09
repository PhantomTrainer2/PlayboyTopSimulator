# Cidade medieval monumental (V8, D3b)

Pedido: `CLAUDE V5 - UPDATE.txt` linhas 278 e 283-286. Gerador: `build/medieval.js` (tipo `medieval-city`).
Modo novo ("MON") = padrão. `globalThis.__legacyMedCity = true` devolve o gerador antigo, **idêntico byte a byte**
(`tools/qa/tests/x5_d3b_sig.mjs` com `LEGACY=1` contra a assinatura salva antes da edição: small/medium/large x sementes 1-3 iguais; reconferido depois da última edição).

## Levantamento do que já existia e o que foi feito

Legenda: FEITO = novo neste pacote; JA EXISTIA = reaproveitado sem mexer; PARCIAL = feito em parte.

| Item do pedido | Antes | Situação agora |
|---|---|---|
| 3 níveis (porto 0 m / cidade baixa +2..+8 / colina +18..+30) | relevo "colinas" +-3,6 m, castelo num platô de +3 m | **FEITO**: relevo macro (`makeMacro`): cidadela 20/24/28 m (small/medium/large), cidade alta (terraço NO) 16/20/24 m, cidade baixa 5/6/6 m, porto 0,9 m (leito do rio -1,0 m, água 0,15 m). Inclinação média 0,62. Níveis medidos no terreno gerado: cidadela 19,95/24,04/28,01, praça 5,5-6,8, porto 0,86-0,95, terraço 16,1/20,1/24,2 |
| Avenidas de granito 6-8 m, ruas com sarjeta 3,5-5 m, vielas 1,5-2,5 m, placas | pedra 5,6/4,8 m, vielas 3,6 m, sem sarjeta, sem placas | **FEITO**: avenida 7,2 m, rua 4,4 m com sarjeta central de terra, viela 2,2 m (`STREET_HALF_MON`), 8 placas de orientação (`pack:city-signpost`) |
| (1) Muralha 10-12 m, talude, adarve, ameias, mata-cães, torres 16 m, barbacã com fosso, ponte levadiça, grade | muralha 7 m + ameias, torres 6-12 m, fosso opcional com ponte levadiça, portão | **FEITO**: muralha 11 m, talude (`pack:city-talus`) ao longo de cada lanço, ameias com mata-cães (`mach`), 16 m nas torres de canto/guarita (maciças), torres do portão mantêm 2 andares entráveis com um estágio de 16 m por cima, barbacã larga de 27 m (`pack:city-barbican`, livra as duas torres do portão) com fosso local e ponte levadiça mesmo com fosso do anel desligado. **PARCIAL**: o adarve é visual (sem escada para o topo da muralha); a grade (portcullis) é do desenho da barbacã (peça visual, não colide) |
| (2) Praça 40x50 com salão arcado, torre do sino, chafariz/pelourinho, tendas, casas geminadas 3-4 andares com jettying e polias | praça 30x24, chafariz, tendas já com mercadoria 3D | **FEITO**: praça 34x30 / 50x40 / 50x40 (small/medium/large), salão de comércio arcado (`pack:city-tradehall`), campanário com relógio, pelourinho, tendas e chafariz (já existiam, mantidos), casas geminadas (`pack:city-rowhouse`, 3-4 andares, balanço de andar, polia de sótão): 15/27/52 colocadas por ruas e praça |
| (3) Porto: cais, píeres, guindastes de roda, armazéns 3 andares, barcos, ponte habitada | só um rio fora da muralha, ponte simples e um troll | **FEITO**: tudo (`cityPort.js`): cais, 2-3 píeres, 1-2 guindastes, 2-4 armazéns de 3 andares, 5 barcos, ponte habitada com lojas (`pack:city-bridge`); porto fora da muralha leste, em cota absoluta 0 m |
| (4) Cidade alta: catedral gótica em cruz latina, torres gêmeas, rosácea emissiva, arcobotantes, gárgulas, cobre oxidado, mansões ashlar com jardins | igreja pequena (nave + 1 torre) | **FEITO**: catedral de verdade (paredes de pedra de 12 m com portais, interior com bancos/altar/candelabros/púlpito/pia batismal/3 luzes de 2200 K, padre e fiéis; `pack:city-cathedral-deco` = torres gêmeas, fachada com rosácea emissiva, arcobotantes, gárgulas; `pack:city-cathedral-roof` = telhado de cobre oxidado, entidade `roof` que some ao entrar). Colocada nos 3 tamanhos. **PARCIAL**: mansões de pedra com jardim (sebes, canteiros, chafariz, árvores frutíferas): 0 em small, 1-3 em medium, 2 em large (o terraço fica apertado entre a catedral e as ruas) |
| (5) Cidadela: muralha interna, fosso, menagem com estandartes, pátio com quartéis, estábulos, alvos | castelo completo (muralha interna 6 m, torres, torreão, estábulo, treino, ferraria, jardim) | **JA EXISTIA** o castelo; **FEITO**: platô alto (colina), talude na muralha interna, estandartes (`pack:city-banner`/castle-banner, 4+). **PARCIAL**: o fosso da cidadela virou escarpa da colina (o fosso do anel externo continua opcional) |
| Água: rio verde-escuro #1d2e28 com correnteza e espuma nas pilastras | rio azul-esverdeado | **FEITO**: cores #2d4a40/#1d2e28/#2a2a22, `flowSpeed` 1,1, `foam: true` no rio e quebra-mares nas pilastras da ponte; leito aprofundado (vale do rio) |
| Estandartes, varais, aves, casa em obra com andaimes, braseiros | braseiros em 3 pontos | **FEITO**: varais (5), bandos de aves (2), braseiros (4, 2200 K), estandartes (11); casa em obra com andaime (`pack:city-scaffold`) aparece conforme a semente (não apareceu na medium semente 1) |
| Predefinições Dia (Golden Hour) e Noite (#0f192b, 2200 K) | `skyPreset day`, 10,5 h | **FEITO** em `envPreset('day'\|'night')`: dia 12 h, sol 24°, 3200 K, céu #6e8bb5; noite 23 h, céu/neblina #0f192b; luzes de brasa e catedral a 2200 K. O gerador lê `o.preset` (`'night'`; padrão dia). **Falta** a opção no `ui/generatorDialog.js` (arquivo fora do meu escopo; ver Riscos) |
| 5.3 geral: sem espaço vazio, assimetria, jardins, estradas, terra, fumaça de chaminé/forja, poeira dourada | casas 1-2 andares, folga de 1,8 m | **FEITO**: casas geminadas coladas, pomares e sebes na encosta (`monSlope`: 44 árvores e 24 sebes na média), ruas de terra em volta, emissores `smoke` (5) e `dust` dourada (4). **PARCIAL**: a densidade da cidade baixa melhorou mas segue moderada (casas: 15/27/52 por tamanho) |

## Arquivos
Novos: `public/js/build/medievalCity.js` (lógica pura dos distritos), `cityKit.js`, `cityAssets.js` (torre, talude, barbacã, placa, varal, estandarte, bando de aves, andaime), `cityBuildings.js` (casa geminada, salão, campanário, pelourinho, armazém, mansão, catedral), `cityPort.js` (cais, píer, guindaste, barco, ponte).
Editados: `public/js/build/medieval.js` (gancho `MON` em torno do gerador; o ramo antigo permanece intacto), `medievalRelief.js` (talude, torres maciças, peças de porto em altura absoluta, `castleFall`), `relief.js` (parâmetro `macro` opcional), `castleAssets.js` (ameia com `mach`, padrão inalterado).
Testes: `tools/qa/tests/x5_d3b_medcity_node.mjs`, `x5_d3b_medcity.mjs`, `x5_d3b_sig.mjs`, `x5_d3b_assets.mjs`.

## Testes e números (porta 3934, um navegador por vez)
- **Node** (`x5_d3b_medcity_node.mjs`, small/medium/large x sementes 1-2): 6/6 PASS. Determinismo (mesma semente = mesmo mapa), 0 sobreposições de pegadas, desvio do terreno sob as peças 0,14-0,78 m (limite do teste 1,0), níveis acima, muralha 11 m, praça 34x30 / 50x40. Geração 1,1 s (small), 3,0 s (medium), 4,6-5,4 s (large).
- **Navegador `STEPS=runs`** (6 mapas): 0 erros de console, 0 pendentes, determinismo true. Entidades 1729/1748 (small), 2397/2423 (medium), 2888/2938 (large). Programas de shader 186-225.
- **`STEPS=walk`** (token real com a física do motor, passo 0,12 m, do rio leste, pela ponte, porto, portão leste, anel, até o pátio da cidadela): bloqueios 0, degraus altos (> 0,62 m) 0, altura de -0,48 m a 26,3 m, chega ao topo (24 m). A rota original cruzava a torre do portão do castelo (que já fica em cima do anel 1 no gerador antigo também: mesmo layout em modo legado); o teste desvia 3,9 m dela.
- **`STEPS=ab`** (câmera de visão geral, mesma sessão, outros agentes usando a CPU ao mesmo tempo): medium: chamadas de desenho **1259 vs 1532 (0,82x)**, perto 992 vs 1326 (0,75x), triângulos 2,18 M vs 1,73 M (+26 %), quadro 48,4 ms vs 68,5 ms, programas 209 vs 204. Large: chamadas **1549 vs 1951 (0,79x)**, perto 0,74x, triângulos 2,39 M vs 1,99 M (+20 %), quadro 54,4 vs 78,6 ms, programas 226 vs 228. Meta (≤ +20 % de chamadas na média): cumprida com folga (a cidade nova tem menos entidades: 2403 vs 3796 na medium).
- **Fotos** (`tools/qa/out/d3b/shots/`, dia e noite, visão geral, praça, rua, muralha, barbacã, porto, ponte, cidade alta, catedral frente/fundos, cidadela, níveis): revisadas. Achado e corrigido: o telhado da catedral flutuava 12 m acima das paredes (altura contada duas vezes).
- Existentes: ver a seção "Testes existentes" logo abaixo.

## Testes existentes (porta 3934)
- **smoke.mjs** com `MAP=medieval-city` (small, semente 7, 1601 entidades): **PASS** na repetição final (gera em 29,5 s, 0 erros, 26 fps, abas 36/30, microfone ok). A primeira execução veio sem o resultado de geração (`gen` ausente, pass false): o teste tem prazo fixo de 120 s e a máquina estava dividida com outros agentes; uma cópia com prazo de 300 s (`x5_d3b_smoke.mjs`) também passou (48 s). Não consegui provar a causa da primeira falha; as duas repetições passaram.
- **v7y3_tower.mjs** (torre avulsa): **PASS**.
- **v8w2_C_towers.mjs** (original): **FALHA** por critério do próprio teste: a altura do chão inicial é lida com origem fixa em 10 m e as torres da cidadela ficam a 24 m (token em -6,35 m em vez de 24 m); 5 de 14 torres chegam ao topo. Cópia `x5_d3b_towers.mjs` (origem em 80 m): **14/14 no topo, 0 bloqueios, todas com conteúdo, 28 baús**. Antes de alargar a barbacã eram 12/14: os muros laterais de 15 m dela cortavam a escada das duas torres enteráveis do portão (bug real, corrigido).
- **w4_torres_subida.mjs** (original): **FALHA** pela mesma origem fixa em 10 m (torres da cidadela). Cópia `x5_d3b_towers_w4.mjs`: **PASS, 14/14, 0 quedas** (sondagem de pisos: 0; o indexador antigo ainda cai, como o teste exige).
- **w3_torres_bau.mjs** (Node): **FALHA em MON** só pelo critério de luzes (semente 1: +1 luz real, 160 contra 159 da linha de base do gerador antigo; entidades -1,8 a -2,5 %); todas as 14 torres de dois andares têm baú (14/14). Com `__legacyMedCity = true` o teste passa (pass: true).
- **v7y8_node.mjs**: **FALHA** nas duas versões: 72 de 72 combinações com sobreposição/desvio no gerador antigo (`__legacyMedCity`), e também em MON (pior sobreposição 0,222 m, muralha do castelo × torre). Não é regressão.
- Reconferência final: `x5_d3b_medcity_node.mjs` PASS (sementes 1-2 após a última edição de código no Node; semente 1 depois do coroamento), assinatura do modo legado igual (cmp byte a byte), `STEPS=runs` 6/6 sem erros, fotos refeitas depois da correção do coroamento (`day_wall`/`day_barbican`: torre do portão contínua com o telhado no topo; barbacã larga encostada na muralha e nas torres).
- Limite da revisão visual: as fotos `day_cathedral_front` e as noturnas da catedral são closes de parede; a rosácea e as torres gêmeas não foram confirmadas em foto (vistas só de longe, em `day_overview`/`day_upper`).

## Desvios e limitações (para revisão)
- Raio da cidade maior que o antigo (`monRadius` 88/104/124 m) para caber os 3 níveis, a praça e o porto.
- Porto fora da muralha leste (a cota 0 m exige o vale do rio); a ponte do troll antiga (`water:bridge`) é substituída pela ponte habitada na cidade nova (testes que exijam `water:bridge` em `medieval-city` falham em MON, passam com `__legacyMedCity`).
- Torres de 16 m são maciças (sem interior), exceto as do portão e do castelo. Muralha e adarve só visuais.
- A igreja antiga é substituída pela catedral no modo novo.
- Casa em obra e mansões dependem da semente/espaço (small: 0 mansões).
- A torre do portão do castelo fica sobre o anel de rua 1 (herdado do gerador antigo).
- Coroamento de 16 m da torre do portão (`stage`) é só visual e sem colisão; o tambor (r 4 m) cobre o topo andável do vigia.
- Achados e corrigidos na revisão das fotos/testes: telhado da catedral e coroamento do portão com a altura contada duas vezes (flutuavam 12 m / 6 m); muros laterais da barbacã (15 m) atravessavam as escadas das torres do portão (agora 27 m).

## Riscos para o Opus
- `ui/generatorDialog.js` não foi tocado: faltam o campo `preset` (dia/noite) e o fosso com padrão `off` (a barbacã tem fosso local mesmo assim).
- `environment.sunKelvin = 3200` do preset dia segue o mesmo risco de vazamento de chaves de cena já descrito em D3a.
- `v7y8_node` (validador de torres/sobreposição, tipo fosso_caverna large) já falhava na linha de base (muralha do castelo x torre, 0,222 m) e segue com a mesma assinatura; não é regressão.
