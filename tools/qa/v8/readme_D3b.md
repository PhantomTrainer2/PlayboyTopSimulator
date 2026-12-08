# Cidade medieval monumental (V8, D3b)

## Levantamento inicial (o que a cidade medieval JA tinha antes deste pacote)
Texto do pedido: `CLAUDE V5 - UPDATE.txt` linhas 278 e 283-286. Gerador: `build/medieval.js` (tipo `medieval-city`).

| Item do pedido | Antes | Lacuna |
|---|---|---|
| 3 niveis (porto 0 m / cidade baixa +2..+8 / colina +18..+30) | relevo "colinas" (+-3,6 m) com o castelo num platô de +3 m; rio fora da muralha | **faltava**: colina da cidadela e cidade alta alta, avenidas subindo |
| Avenidas de granito 6-8 m, ruas com sarjeta 3,5-5 m, vielas 1,5-2,5 m, placas | ruas de pedra de 5,6 / 4,8 m, vielas de terra de 3,6 m; sem sarjeta; sem placas | **faltava**: larguras, sarjeta, placas de orientacao |
| (1) Muralha 10-12 m, talude, adarve, ameias, mata-caes, torres 16 m, barbaca com fosso, ponte levadica, portcullis | muralha 7 m + ameias, torres 2-4 andares (6-12 m), fosso opcional com ponte levadica, portao de duas folhas | **faltava**: altura, talude, mata-caes, adarve, barbaca, portcullis |
| (2) Praca 40x50 com salao arcado, torre do sino, chafariz/pelourinho, tendas, casas geminadas 3-4 andares com jettying e polias | praca 30x24 com chafariz e 4-8 tendas (ja com mercadorias 3D); casas de 1-2 andares | **faltava**: praca maior, salao de comercio, campanario, pelourinho, casas geminadas altas |
| (3) Porto: cais, piers, guindastes treadwheel, armazens 3 andares, barcos, ponte habitada | rio fora da muralha, ponte de pedra simples e um troll | **faltava**: tudo (cais, piers, guindastes, armazens, barcos, ponte com lojas) |
| (4) Cidade alta: catedral gotica em cruz latina, torres gemeas, rosacea emissiva, arcobotantes, gargulas, cobre oxidado, mansoes ashlar com jardins | igreja pequena/media (nave + 1 torre do sino, contrafortes, rosacea) | **faltava**: catedral monumental, mansoes com jardim |
| (5) Cidadela: muralha interna, fosso, torre de menagem com estandartes, patio com quarteis, estabulos, alvos | castelo completo (muralha interna 6 m, 4+2 torres, torreao de 2-3 andares, estabulo, treino, ferraria, jardim) | parcial: estandartes externos, quartel no patio, platô alto |
| Agua: rio verde-escuro #1d2e28 com correnteza e espuma nas pilastras | rio azul-esverdeado (#4a9a8e/#0f3536), flowSpeed 0,8, foam | cor; pilastras |
| Estandartes, varais, aves, casa em obra com andaimes, braseiros | braseiros em 3 pontos; sem varais, aves nem obra | **faltavam** varais, aves, obra |
| Predefinicoes Dia (Golden Hour) e Noite (#0f192b, 2200 K) | `skyPreset day`, 10,5 h | **faltava** (opcao `preset`) |
| 5.3 geral: sem espaco vazio, assimetria, jardins, estradas, terra organica, fumaca, poeira dourada | casas 1-2 andares com folga de 1,8 m | **faltavam** fumaca de chamine/forja, poeira dourada, jardins |
