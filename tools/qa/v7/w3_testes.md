# W3 - testes que falhavam (tools/qa/out/w3fix)

Regra: nada de commit/push/stash. Servidor de teste: porta 3855 (encerrado ao final). Navegador: um teste por vez, lock em tools/qa/out/.browser.lock.

| Teste | Causa medida | Mudança | Antes | Depois |
|---|---|---|---|---|
| v5w_sound (Açougueiro andando) | BUG REAL DO JOGO. `public/js/mods/horrorScenes.js` usava `view._hx` como estado próprio (cena/pendurado). O `sync()` dele chama `drop()` (que zera `view._hx`) em todo update com `facing`/posição sem ação de cena. Isso apagava o estado de som de `horror.js`, então o monstro andava em silêncio. Medido: `_hx` existia no spawn e sumia no 1º `updateEntity` (hxTrace = false em todos os 16 passos). | Renomeado `_hx` -> `_hxScn` em horrorScenes.js (10 linhas, único arquivo fora de horror.js que usa o campo). Teste: diagnóstico de spawn/rastro, sem mudar critério. | stomp 0, chain 0, stillSteps 0, anim hx_sway (FALHA) | stomp 5, chain 5, stillSteps 0 (PASSA) |
| v5v_creative (rotscale_light) | TESTE INSTÁVEL. Após `move_light` a luz caía atrás de outros objetos (1ª vez: porta "Portão da escola"; 2ª: copa de outra árvore). `screenOf` dava ok:false e o clique selecionava o objeto da frente (correto). Medido com diagnóstico em selDiag. | Antes do passo rotscale, a luz é reposta ao lado do prop (prop+2, 2.4, prop+2), que já é clicável. Diagnóstico de seleção (pre/post/hit) mantido. | rotscale_light ok:false, selOk:false | rotscale_light ok:true; teste pass:true |
| v5f_gen (escola bad) | TESTE DESATUALIZADO. As carteiras reprovadas são de sala de artes/música (`rot: 0` fixo, sem lousa própria) com a lousa de uma sala vizinha a <9 m, do outro lado de parede. Medido: 39 das 42 reprovações tinham parede entre carteira e lousa. | Carteira só conta se não houver parede entre ela e a lousa mais próxima (contagem `otherRoom`). Dump de badList. | bad 22 de 162 (comLousa 120) | bad 7 de 81 (otherRoom 39). AINDA FALHA. |
| v7z_traffic (C2_parede) | TESTE INSTÁVEL + física. (a) Parede a 9 m de carro a 12 m/s não é parável (freio 5-7 m/s², ~14 m): cruzamento de carro rápido (rodada 2). (b) Carro que vira numa esquina antes da parede sai da rota (rodada 5: mínimo 15,2 m). Byedge: reuso da lista é semanticamente igual (reconstruída por quadro com length=0; sim recriada por cena), não é a causa. | Escolhe carro com 5 <= v <= 8 m/s (com fallback). Diagnóstico de trajetória (path, wallA/B). | minWall 5,45, tail 5,02 (virou na esquina) | 2 de 3 isoladas passam (run4, run6); run5 falha por rota (esquina). Ainda instável. |

Testes já arrumados em rodadas anteriores (não reexecutados nesta rodada): v6f_geo, v7c2_sheet, v7c2b_sheet, v7p4_guard, v7u3_sound, v7z C9, v5c_time, v6a_ice.

Pendências:
- v5f: 7 carteiras ainda olham para a direção oposta a uma lousa sem parede no meio (4 em x 24-26, z 11,9-13,3 para lousa em 24,6/19,8; 3 com dot ~0,2-0,3). Falta identificar a sala (sem tag de sala nas entidades); pode ser abertura sem parede ou bug de geração em school-art/music.
- v7z C2: critério deveria aceitar "carro não se aproximou" como inconclusivo e sortear outro carro; não implementado.
