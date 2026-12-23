# Plano F3A: Fase 3, seção 3.1 (reações, caminhada, hospital, assentos, louça e soldados)

Leis: `brief.md` (v9 e v8). Código novo leva o comentário "V9 (3.1)". Referência de "código atual" = 126c3ed. Marcas: **[PROVADO]** rodou aqui; **[LIDO]** está no
código, não executado; **[HIPÓTESE]** falta conferir. Nada do jogo foi alterado: as correções foram testadas trocando o texto em memória (`registerHooks`).

## 0. Resumo por item

| Item | Situação medida | Solução | Pacote |
|---|---|---|---|
| A1 reações | [LIDO] não existe nenhuma: `strike()` só mostra balão e tira PV; não há empurrão | servidor sorteia e guarda UMA reação; o cliente de quem agrediu calcula o caminho; todos interpolam. O módulo do servidor (Anexo B) passou em 12 blocos em Node e num servidor real com mestre e 2 jogadores [PROVADO] | P4 |
| A2 caminhada | [PROVADO] 496 de 496 rotas retas de garçom cruzam objeto com colisão | A* local sobre a `SegGrid`, 1 rota por garçom; velocidade constante e passada pelos metros andados | P3 |
| A3 hospital | [PROVADO] 1 paciente FORA por hospital moderno (24 de 24), em cidade a até 69,5 m da maca; 2 por corredor; enfermeira em pé dentro do leito | tirar o paciente da rua e os do corredor; posto ao lado do leito só se couber | P1 |
| A4 assentos | [PROVADO] 276 pares na mesma cadeira (cidade, Japão moderno, cidade de terror); 0 em bancos de praça. Todo gerado sem `slot` fica "invisível" para quem senta em jogo | `F.sit` respeita quem já está sentado + regra única `seatClash` (gerador, cliente, servidor) | P1 |
| A5 louça | [PROVADO] 2.701 de 4.259 itens (63%) dentro da mesa; a louça do próprio modelo da mesa de restaurante também (2 cm) | `tableTopY(mesa)` com a altura real de cada malha | P1 |
| A6 soldados | [PROVADO] 248 flutuando, TODOS na cidade medieval (até 6,20 m) | apoio real da torre, do adarve e do relevo desenhado | P2 |

Validador `y9_f3a_spawn_node.mjs` (Anexo F), 681 mapas (todos os tipos, estilos, formatos e tamanhos, sementes 1 e 2), malha real:
antes = REPROVADO (100 da equipe dentro do leito, 644 pacientes fora de quarto/recepção, corredores de cidade incluídos, 276 pares na mesma cadeira, 328 sentados sem
móvel, 2.701 louças dentro da mesa, 4 modelos de mesa com louça afundada, 248 soldados no ar); com as trocas do Anexo A = 0 em tudo [PROVADO]. Restou 1 enfermeira na cidade de terror, cujo gerador entorta os
móveis depois, de propósito: o validador isenta esse mapa só nessa checagem.
Conferência final: cópia do projeto fora do repositório com os Anexos A, B, C, D e F aplicados por script → validador OK nos 681 mapas, `oneSitterPerSeat` retirou 0, e os 6 outros testes de Node/servidor passam [PROVADO].

## 1. Diagnóstico

### A3 Hospital
- `build/hospital.js:844-858` (`hospitalPlanModern`): cria o paciente ao lado da ambulância com `position: [stX, …, stZ]` **sem `B.P()`** (a maca passa por `B.item`, que transforma). Em cidade, todos os
  hospitais jogam o paciente na coordenada local [16.3, 14.0] do MAPA: rua, quintal ou outra sala. Mesmo transformado ele ficaria na rua, e o texto diz "nunca na rua/fora": o paciente sai. O bloco 944-953 é
  a mesma coisa no caminho antigo, hoje morto (`if (modern) return hospitalPlanModern(o)`).
- `PEOPLE['hosp-corridor']` (520-530): um paciente na maca e um na cadeira de rodas, em cada corredor. É dentro, mas corredor não é "quarto/recepção".
- `clinicNpc` (443-444) prende o NPC na sala com `clamp`: leito encostado na parede → a enfermeira é empurrada para DENTRO do leito (100 casos). Postos: linhas 538-540, 571, 579, 661.
### A4 Assentos
- Duas rotinas sentam gente nas mesmas cadeiras: `places/gen.js:133-150` e `establishments.js:437-449` ("Cliente X") e depois `city.js` `populate()` → `Folk.sit` (~250-270) ("X (cliente)"). `Folk.sit` só consulta o
  próprio `this.taken`. Bancos de praça: um só dono por banco, 0 duplicados em 113 (cidade) + 24 (Japão) ocupantes.
- `actions/furniture.js:79`: ocupado = `t.furniture.slot === slot`. 3.688 tokens gerados (771 mapas) não têm `slot` → `undefined === 0` é falso → jogador senta em cima do NPC. Não há trava no servidor (dois cliques ao mesmo tempo).
- `build/school.js:178`: `id: d.ents[0].id` ainda é `undefined` ali (o id nasce depois) → aluno sem móvel. `school.js:267`: quatro alunos com o mesmo `sit`.
### A5 Louça
- `engine/generators.js:515` (`Furnisher.tableSet`): `const top = o.tableTop ?? 0.76`; quem chama passa 0,37/0,75/0,76. Tampos medidos na malha: restaurante e redonda 0,79 · comprida 0,80 · jantar 0,78 · baixa 0,38 (árabe 0,41) ·
  bistrô 0,75 · xadrez 0,755. Balcão da escola 0,99 (certo).
- `establishments.js:430` põe `table-setting` em 0,76 POR CIMA da louça do modelo e da comida (duas velas; 220 casos a −16 cm).
- `engine/assetPack2.js:818`: pratos/talheres/copos do modelo em 0,77 com a toalha em 0,79. `build/foodAssets.js:240-241`: as fatias do pão furam a tábua e a mesa em 2 cm.
### A6 Soldados
- `medieval.js:482` "Arqueiro da torre": y fixo 12,3, da torre quadrada antiga; a redonda termina a ~6,1 m → 42 de 42 a 6,20 m do piso.
- `medieval.js:953` "Arqueiro da muralha": y 11,3 dentro da coroa da torre do portão → 84 de 84 a 1,54 m.
- Guardas de portão (109 de 168) e do porto (13): y do relevo analítico `rel.at(x,z)`, mas o terreno desenhado é a grade de 8 bits com interpolação (`build/relief.js:140-160`) → até 1,07 m na encosta.
### A2 Caminhada
- `mods/npcWalkers.js:60-75`: linha reta do balcão à mesa. `offsetAt`: curva de cosseno (0 → 1,73 → 0 m/s) com clipe de ritmo fixo → pé desliza. `mods/cyberPedestrians.js:300`: 4 quadros/s fixos, seja qual for a velocidade.
- Pedestres do cyberpunk: 44 de 38.736 trechos de 0,5 m cruzam algo (23 barraca, 21 parede); 30 de 196 anéis têm algum trecho assim, 18 se resolvem deslocando até 0,8 m.
- `mods/horrorScenes.js:366-382` (`wander`, gente perturbada andando sem rumo): reta de 2 a 4,2 m conferida só contra parede e porta (`horror/acts.js:241-251`); 4 de 4 casos gerados encostam em objeto (pegadas).
- **Inventário de quem anda** (busca por quem escreve `position`, `displayPos`, `targetPos` ou `root.position` de token): só esses três andam sozinhos. `cyberResidents.js` são bustos parados na janela, `clinicPeople.js` e
  `activities.js` só trocam o clipe, `horrorPsycho.js` e `easterEggs.js` não movem. Movimentos por evento, não por caminhada: `gore.js:295` (poupado foge, 1 vez), resgatados e `social.js:159`. "NPCs andando" em `posGuard.js:2` é só o comentário: nenhum módulo do servidor caminha NPC hoje [LIDO].
### A1 Reações
- `actions/carry.js:94-140` (`strike`), `engine/actionMode.js:225-258` (`applyHit`, ramo de token) são os pontos em que se sabe QUEM agrediu. O servidor não conhece os contornos dos objetos (vêm da malha, no cliente);
  conhece paredes, portas e janelas (`shared/reach.js`).
- `strike` mira `tv.displayPos`: o garçom que está desenhado na mesa é "acertado" no balcão.

## 2. Opções e escolha

**A1: quem decide e quem move**
| Opção | A favor | Contra |
|---|---|---|
| **A (escolhida).** Servidor sorteia, valida, guarda e encerra; o cliente de quem agrediu calcula a polilinha; 1 mensagem; todos calculam a mesma posição pelo relógio da sala | uma decisão só, com qualquer número de clientes; desvia de objetos com o contorno real; 4 gravações na fuga + volta inteira [PROVADO]; anda/corre sincroniza sozinho (`dollMedia` mede a velocidade) | o servidor confia no cliente para objetos (não para paredes, borda, comprimento e desnível, que ele confere) |
| B. Servidor move com as pegadas dos objetos (`PACK_FOOTPRINTS`) | tudo no servidor | caixa cheia no lugar do contorno, sem altura do chão; NPC no ar em rampa |
| C. Cliente do mestre move com `drag` | pouco código | mestre em outra cena ou fora = NPC parado; 10 mensagens/s por NPC |

**A2**: A* em janela local (média 0,3 ms, p95 1,9, máx. 7,5 ms em 205 rotas) contra malha de navegação por mapa (cara, refeita a cada objeto movido). Escolhido A*, uma rota por quadro para todos os garçons.
**A3-A5**: corrigir na origem + rede de segurança em `generateMap`, contra só a rede: a rede sozinha apagaria 276 clientes e esconderia o defeito.
**A6**: apoio real por caso, contra "raio para baixo" no gerador: o gerador roda sem malha (Node e cliente), então o apoio sai dos números que o construtor já tem.

## 3. Pacotes (nenhum arquivo em dois pacotes)

| Pacote | Arquivos |
|---|---|
| **P1 assentos, hospital e louça** | `build/hospital.js`, `build/school.js`, `build/city.js`, `build/establishments.js`, `engine/generators.js`, `engine/assetPack2.js`, `build/foodAssets.js`, `actions/furniture.js`; novos `shared/seats.js`, `server/mods/seats.js`; testes `y9_f3a_lib.mjs`, `y9_f3a_spawn_node.mjs`, `y9_f3a_seat_node.mjs`, `y9_f3a_seat.mjs` |
| **P2 soldados** | `build/medieval.js`, `build/medievalRelief.js`, `build/medievalVillage.js`, `build/horrorVillageV8.js`, `build/relief.js`, `build/roundTower.js` |
| **P3 caminhada** | novo `shared/npcRoute.js`; `mods/npcWalkers.js`, `mods/cyberPedestrians.js`, `mods/horrorScenes.js`; testes `y9_f3a_route_node.mjs`, `y9_f3a_walk_node.mjs`, `y9_f3a_walk.mjs` |
| **P4 reações** | novos `shared/npcProfiles.js`, `server/mods/npcReact.js`, `mods/npcReact.js`; `actions/carry.js`, `actions/util.js`, `mods/actions.js`, `engine/actionMode.js`; testes `y9_f3a_react_node.mjs`, `y9_f3a_react_cli_node.mjs`, `y9_f3a_react_srv.mjs`, `y9_f3a_react.mjs` |

(`build/`, `engine/`, `actions/`, `mods/`, `shared/` = dentro de `public/js/`.) Ordem: P1, P2 e P3 em paralelo; **P4 precisa de `shared/seats.js` (P1) e `shared/npcRoute.js` (P3)**: criar esses dois arquivos primeiro,
copiados do Anexo B. P2 roda o validador do P1 só com `'^(village|medieval-city|horror-village)$'`.

**Compartilhados com 3.2 e 3.3**: `build/city.js` → o P0 do F3B entra ANTES do P1 (aqui são 4 trocas pequenas, por texto, não por linha). `actions/util.js`, `mods/actions.js` e `engine/actionMode.js`: 1 a 3 linhas cada.
`mods/npcWalkers.js`: o pacote A do F3P já acrescentou nele um ouvinte de `entity.changed` que zera `v._walk.key` (visto na árvore em 22/12). O P3 daqui entra DEPOIS dele e **substitui** essa linha: com a rota nova, zerar a `key` faria o garçom saltar para o balcão; o Anexo C usa `stale`, que só troca de rota no balcão. Consequência: `y9_f3p_push.mjs:89` lê a rota nova logo após o empurrão; o P3 troca essa leitura por uma espera de até 40 s (`r.sx`/`r.sz` continuam existindo). `engine/actionMode.js`: o pacote D do F3P mexe na l.244 e eu acrescento 1 linha após a 258; nunca ao mesmo tempo.
O P0 do F3B já estava sendo aplicado na árvore durante a medição (`city.js`, `physics.js`): as trocas daqui continuaram encaixando.
Não toco `server/handlers.js`, `engine/physics.js`, `sceneManager.js`, `app.js`, `posGuard.js`, `moveLimit.js`, `characters/*` nem `tokenView.js`.
**Contratos**: `api.npcReact(room, sid, npcId, { k:'roubado'|'batida'|'explosao', by, from })` existe com a assinatura que o F3B usa (batida e explosão só dão fuga ou susto); uso `api.livePos` quando existir e respeito `token.ride`.
Tokens com `monster` não reagem sozinhos (3.3). `shared/npcRoute.js` é livre para a 3.3 e a Fase 7. `canWalk` (semáforo) não é usado agora: nenhum NPC da 3.1 atravessa rua.

## 4. P1: assentos, hospital e louça
1. Criar `shared/seats.js` e `server/mods/seats.js` (Anexo B).
2. Aplicar as trocas do Anexo A dos arquivos `hospital.js`, `school.js`, `city.js`, `establishments.js`, `generators.js`, `assetPack2.js`, `foodAssets.js`.
   `hospital.js:844-858`: apagar o `if (st) { … }` inteiro e deixar `if (st && R) R.next(); // V9 (3.1): maca vazia; paciente só em quarto ou recepção (o sorteio continua, para não mudar o resto da planta)`.
   Fazer o mesmo no bloco morto 942-953. A maca vazia e os paramédicos ficam.
3. `generators.js:2309`, logo depois de `keepOutOfWater`: `const dup = oneSitterPerSeat(out.entities || []); if (dup) console.warn(\`[mapa ${type}] ${dup} NPCs no mesmo assento, retirados\`);` + `import { oneSitterPerSeat } from '../shared/seats.js';`
   É rede de segurança: com o passo 2 tem que dar 0 em todos os mapas (critério).
4. `actions/furniture.js:79`: `const occupied = (app, propId, slot, exceptId, w) => Object.values(app.store.scene?.entities || {}).some(t => t.kind === 'token' && t.id !== exceptId && seatClash({ position: [w.x, w.y, w.z], furniture: { id: propId, slot } }, t));`
   e em `pickSlot` (92-93) calcular `const w = toLocal(p);` ANTES e chamar `occupied(app, view.e.id, i, tokenId, w)`. Importar `seatClash`. Isto também conserta as cenas já salvas.
5. Testes do Anexo F. `y9_f3a_seat.mjs` (navegador): restaurante pequeno, jogador clica em "Sentar" numa cadeira com cliente gerado → aviso de ocupado, ninguém no mesmo ponto; dois clientes sentam juntos no mesmo lugar do banco → um só fica.

**Aceite**: validador OK para `'^(?!medieval-city$)'`; `oneSitterPerSeat` = 0 retirados; `y9_f3a_seat_node` OK.
**Muda de propósito**: a mesma semente dá outros NPCs/decoração onde o sorteio depende da quantidade de entidades (cidade de terror muda enfeites; plantas iguais). Hashes de `x8_p17_hash_node.mjs`: regravar, conferindo que os mapas fora
da lista do Anexo E continuam idênticos (176 de 264 iguais).

## 5. P2: soldados
1. Aplicar as trocas do Anexo A de `relief.js`, `medievalRelief.js`, `medievalVillage.js`, `horrorVillageV8.js`, `roundTower.js`, `medieval.js`. Ideia: `reliefTiles` devolve `groundAt(x,z)`, a MESMA conta do terreno desenhado, e
   `snapTokens` põe em `groundAt + 0,02` quem estava apoiado no relevo analítico (diferença < 3,5 cm); quem está em piso, muralha ou móvel não é tocado.
2. `buildRoundTower` devolve `terraceY`. O arqueiro da torre usa o `terraceY` da torre do seu canto; o da muralha vai para o adarve do trecho vizinho, a 1,4 m da ponta, com a altura final da `pack:battlement`.
3. Nas linhas 416 e 569 de `medievalVillage.js` são TRÊS aldeões por conversa: cada um com o `gY` do próprio ponto (o 3º é `gY(x, z + 0.9)`).
**Aceite**: 0 soldado a mais de 12 cm do apoio; nenhum guarda novo enterrado; `x5_d3b_medcity_node.mjs` e `v7p2_npcwater.mjs` continuam passando.

## 6. P3: caminhada
1. Criar `shared/npcRoute.js` (Anexo B).
2. `mods/npcWalkers.js`: manter o cabeçalho (atualizar o texto "Sem colisão"), `hookSocial` e os imports; trocar tudo a partir de `const WALK_ROLES` pelo Anexo C; importar `findRoute, freeLen, reachOf, stepAlong, along, gridOf, trip` de `../shared/npcRoute.js`.
   Regras: mesa do mesmo andar; até 6 mesas tentadas; sem caminho → fica no balcão; objeto posto no caminho, na frente OU atrás dele → anda até o objeto e para; quando sai, alcança o relógio a no
   máximo 1,3x a velocidade (nunca salta); só troca de rota parado no balcão; `e.react` → não encosta no corpo e recomeça do balcão. A posição de cada garçom pode diferir entre jogadores por até um ciclo depois de um bloqueio; volta a coincidir no descanso.
3. `mods/cyberPedestrians.js` (Anexo C2): anel que encosta em objeto parado é deslocado 0,4 ou 0,8 m; sem saída, fica na lista com `off` (o sorteio é pelo índice) e não aparece. Medido em 9 mapas: 196 anéis, 18 deslocados,
   12 retirados, 0 trecho bloqueado depois; 2,4 a 9,8 ms por montagem [PROVADO]. Refaz no máximo a cada 5 s e só se `segments` mudou. Passada pelos metros (1,35 m por ciclo).
4. `mods/horrorScenes.js` (Anexo C2): "andar sem rumo" para antes de móvel ou caixa, com a mesma regra sem salto; passada pelos metros; `e.react` → o corpo é da reação.
**Aceite**: `y9_f3a_route_node` OK (≥ 75% dos garçons com rota, p95 < 8 ms) e `y9_f3a_walk_node` OK (nenhum quadro anda mais que a velocidade permite: caixa com ele na mesa, na ida, retirada, fim de reação, mesa empurrada). `y9_f3a_walk.mjs` (navegador, restaurante e cidade): posição desenhada lida por um ciclo inteiro → 0 amostra dentro de contorno com raio 0,2 m (fora do 1º
trecho); velocidade 1,1 ± 0,15 m/s fora das rampas; metros por ciclo do clipe 1,35 ± 5%; caixa posta no caminho → para antes dela; com o arquivo antigo (`routeSwap`) FALHA. Tempo do addon com 10 garçons < 0,15 ms por quadro.

## 7. P4: reações
1. Criar `shared/npcProfiles.js`, `server/mods/npcReact.js` (Anexo B) e `mods/npcReact.js` (Anexo D).
2. `actions/carry.js`, `strike`: no alvo, trocar `tv.displayPos` por `tv.root.position` (linhas 108-120 e 133: o garçom é acertado onde está desenhado); `anim: { name: kind === 'shove' ? 'punch' : kind, … }`; ramo do tapa vira `else if (kind === 'slap')`, e
   ```js
   else { app.postChat?.({ type: 'system', text: `🫸 **${an}** empurrou **${tn}**!` })?.catch?.(() => { }); }
   // V9 (3.1): o servidor decide se e como o NPC reage (depois do dano: morto não reage)
   let push = null;
   if (kind === 'shove') { const p = tv.root.position, d = Math.hypot(p.x - av.displayPos.x, p.z - av.displayPos.z) || 1, from = [p.x, tv.displayPos.y, p.z], to = [p.x + (p.x - av.displayPos.x) / d * 1.1, from[1], p.z + (p.z - av.displayPos.z) / d * 1.1]; try { push = app.physics.constrain(tv.e, from, to).pos; push[1] = app.scenes.surfaceHeightAt(push[0], push[2], from[1] + 0.4, targetId); } catch { push = null; } }
   app.npcReact?.provoke(targetId, attackerId, kind, push);
   ```
   `registerFx('act.strike')` (270-290): `const shove = fx.kind === 'shove'`; ícones 🫸/💨, som `grab`, balão 😧, animação `attack-thrust`. Empurrar token de JOGADOR só mostra o efeito (não desloca).
3. `mods/actions.js:113`: item `{ icon: '🫸', label: 'Empurrar', action: () => strike(app, actor.id, e.id, 'shove') }`; `:327`: `shove: (a, t) => strike(app, a, t, 'shove'),`.
4. `engine/actionMode.js:258`, linha seguinte: `else app.npcReact?.provoke(target.id, attacker.id, 'hit'); // V9 (3.1)`. Cobre espada, tiro, magia do modo ação, ataque de animal e habilidade de classe (`service.js:497`).
5. `actions/util.js`, `synth`: `case 'yell': tone(t, 0.42, 'sawtooth', 300, 210, 0.2); noise(t, 0.42, 'bandpass', 900, 700, 0.5, 4); noise(t, 0.42, 'bandpass', 2300, 1700, 0.25, 5); break;`

**Regras (já no protótipo)**
- Sorteio por perfil do `npc.role` (tabela em `npcProfiles.js`; os papéis gerados foram levantados em 771 mapas; papel desconhecido = comum). Ex.: cliente = fugir 35, susto 25, perseguir 22, revidar 18 (%); criança nunca persegue nem revida; guarda nunca foge.
- **Fugir** 4,2 m/s, até 16 m, mais 2 vezes se quem agrediu seguir a menos de 9 m. **Assustado** recua a 2 m/s mantendo 3 m e encarando. **Perseguir** 4 m/s por 12 s ou 30 m, gritando. **Revidar** alcança e dá até 3 socos de 1d3, nunca abaixo de 1 PV.
- Fim: acalma (3 a 20 s) e volta a pé só por onde ANDOU (o rastro guarda o trecho percorrido, não o planejado), senta de novo se o lugar estiver livre. A casa é gravada antes do empurrão. Garçom que estava longe do balcão pede ao cliente o caminho de volta (`mode: 'home'`). Caminho de volta fechado → fica onde está.
- **Não se move, só balão**: combate por turnos ativo, deitado/dormindo/paciente, dirigindo/montado, Caído, carregado, escalando, travado, movido pelo mestre há menos de 10 s, ou já há 8 reagindo na sala.
- **Quem é NPC** (`isReactor`): o gerado (`npc`) e o aliado/neutro posto pelo mestre na mão, com perfil comum. Inimigo sem papel ("Inimigo" da biblioteca, criaturas de guerra e terror, que não têm `monster`) só reage se o mestre escolher uma reação no menu.
- **Não reage**: token com dono jogador (nunca age sozinho), `monster`, morto, em finalização, desmaiado, oculto, `npcReact: 'off'`, mesa desligada.
- **Mestre**: Ajustes → "Reação dos NPCs" (`settings.npcReact` on/damage/back); botão direito no NPC → sortear, sempre X, não reage, parar. Arrastar o NPC encerra a reação na hora.
- Abuso: o pedido exige dono do atacante, cena ativa, alvo visível, distância (4 m corpo a corpo, 90 m golpe) e intervalo de 1,5 s. O caminho é recusado se cruza parede, porta ou janela fechada, sai do mapa, sobe degrau grande ou começa longe do NPC.

**Aceite**: `y9_f3a_react_node`, `y9_f3a_react_cli_node` e `y9_f3a_react_srv` OK. `y9_f3a_react.mjs` (navegador, mestre + 2 jogadores, restaurante): as 4 reações forçadas por `npcReact`; mesma posição nos 3 clientes (± 0,3 m) durante a fuga; animação `run` na fuga e `walk` na volta; 0 amostra
dentro de contorno de objeto; empurrão ≤ 1,5 m; mestre arrasta → solta; combate ativo → não anda; `renderer.info.programs.length` igual antes e depois; ≤ 6 `entity.updated` do NPC por reação de fuga. Com o código antigo FALHA (o NPC não sai do lugar).
Sem reação: o gancho de quadro retorna na 1ª linha. 8 reagindo: < 0,1 ms por quadro.

## 8. Comandos (em `tools/qa`)
```
node tests/y9_f3a_spawn_node.mjs 1,2              # ~2,5 min; tem que dar OK           OLD=1 … → REPROVADO
node tests/y9_f3a_spawn_node.mjs 1,2,3,4,5 '^(hospital|city|japan-modern|restaurant|medieval-city)$'
node tests/y9_f3a_seat_node.mjs && node tests/y9_f3a_route_node.mjs && node tests/y9_f3a_walk_node.mjs && node tests/y9_f3a_react_node.mjs && node tests/y9_f3a_react_cli_node.mjs && node tests/y9_f3a_react_srv.mjs 3510
node run.mjs http://localhost:35NN tests/y9_f3a_react.mjs   # idem walk e seat; um por vez, servidor próprio 3510-3519
```
Depois: `node --check` nos arquivos tocados, `smoke` e os testes de vizinhos `y9_f2_seat_node`, `y9_f2c_srv_node`, `v7r_move`, `x5_d3b_medcity_node`, `v7p2_npcwater`.

## 9. Riscos
| Risco | Nível | Tratamento |
|---|---|---|
| Contorno real no jogo diferente da pegada usada em Node (rota existe aqui e não lá, ou o contrário) | médio | o teste de navegador decide; sem rota o garçom fica no balcão (seguro) |
| `e.position` reescrito no cliente a 4 Hz durante a reação confunde algum módulo que guarda a referência | baixo | trocar o array (não mutar), como no Anexo D; smoke |
| Objeto movido DEPOIS de publicado o caminho de uma reação (2 a 5 s) | baixo | aceito; perseguição recalcula a cada 0,7 s |
| Servidor cai no meio | baixo | `roomOpenHooks` limpa `react`; o NPC fica onde estava |
| Cenas salvas mantêm louça afundada e soldado no ar | certo | só mapas novos; assentos passam a valer nas antigas (passo 4 do P1) |

## 10. Decisões do dono (o plano segue com o padrão)
1. **Pacientes no corredor**: saem; ficam maca e cadeira de rodas vazias (letra do texto). 2. **Paciente da ambulância**: sai; fica a maca vazia.
3. **Reações ligadas por padrão**, com chave na mesa e por NPC. 4. **Combate por turnos**: só balão. 5. **Contra-ataque tira PV** (1d3, nunca derruba). 6. **Monstros não reagem sozinhos**; inimigo sem papel só com reação escolhida pelo mestre.
7. **Baristas de café/boate**: hoje não andam (não há mesa da lista perto). Continuam parados; ligar é acrescentar `pack:bistro-table` a `TABLES` (12 de 12 teriam rota).

## 11. Não verificado
- **Nada rodou no navegador.** `mods/npcReact.js` e o novo `npcWalkers.js` rodaram em Node com tela, física e rede de mentira (caminho, desenho pelo relógio, menu). O empurrão (`carry.js`), `horrorScenes.js` e o quadro de `cyberPedestrians.js` só passaram em `node --check` ou nem isso (as trocas de `carry.js`, `mods/actions.js`, `actionMode.js`, `util.js` e `furniture.js` estão só descritas). O servidor de reações e a trava de assento rodaram num servidor real (cópia do projeto com este plano aplicado, porta 3510, já com o `livePos` do F3B), com clientes por WebSocket que respondem linha reta; as rotas, em Node.
- [HIPÓTESE] `social.animFor` com `t` em metros vale igual para `puppetMedia` (li só `dollMedia.js:366`). [HIPÓTESE] `drag` do mestre passa sempre por `handlers.drag` (o P2P pode não passar): conferir no teste de arrastar.
- Dano sem atacante conhecido não provoca reação: item arremessado (`items.js:304`), botão de dano do chat e macros (`app.js:910/945`), atropelamento, fogo e queda.
- Fora de A6 (não são soldados): 3 corpos a 18-28 cm na vila de terror; vigias dentro do sofá (18 na cidade, 12 no cyberpunk) e gente sobre almofadas, não corrigidos.
- `caveLink` e catacumbas chamam `generateMap` por dentro e herdam a rede; `fromDrawing`/`imageMap` não geram NPC sentado [LIDO].

---
# Anexo A: trocas exatas por arquivo (texto do 126c3ed; localizar pelo texto, a linha é só referência)

### `public/js/build/hospital.js`
- linha 527
```diff
-  if (st) lyingOn(ctx, st, 'patient', 0.6);
+  if (st) { fid(st); ctx.R.next(); ctx.R.next(); }
```
- linha 529
```diff
-  if (wc) seatedOn(ctx, wc, 'patient', 'clin_wheel');
+  if (wc) { fid(wc); ctx.R.next(); ctx.R.next(); }
```
- linha 489
```diff
-/** Altura do tampo (m) dos leitos, macas e mesas de cirurgia
+const bedSpot = (ctx, b, d) => {
+  const i = ctx.F.inner, posts = (ctx.F._posts ||= []);
+  for (const p of [side(b, d), side(b, -d), inFront(b, 1.4), side(b, d * 1.3), side(b, -d * 1.3)]) {
+    if (p.x < i.x0 + 0.3 || p.x > i.x1 - 0.3 || p.z < i.z0 + 0.3 || p.z > i.z1 - 0.3) continue;
+    if (posts.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 0.5)) continue;
+    if (ctx.F.items.some(r => r.blocking && r.box && p.x > r.box.x0 - 0.1 && p.x < r.box.x1 + 0.1 && p.z > r.box.z0 - 0.1 && p.z < r.box.z1 + 0.1)) continue;
+    posts.push(p); return p;
+  }
+  return null;
+};
+const atBed = (ctx, b, d, role, anim = null) => { const p = bedSpot(ctx, b, d); if (p) return standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), role, anim); ctx.R.next(); ctx.R.next(); return null; };
+/** Altura do tampo (m) dos leitos, macas e mesas de cirurgia
```
- linha 538
```diff
-{ const p = side(b, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'doctor', 'clin_exam'); }
+atBed(ctx, b, 0.85, 'doctor', 'clin_exam');
```
- linha 539
```diff
-{ const p = side(b, -0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
+atBed(ctx, b, -0.85, 'nurse', 'clin_exam');
```
- linha 540
```diff
-{ const p = side(b, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'visitor'); }
+atBed(ctx, b, 0.85, 'visitor');
```
- linha 571
```diff
-{ const p = side(b, k % 2 ? 0.9 : -0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
+atBed(ctx, b, k % 2 ? 0.9 : -0.9, 'nurse', 'clin_exam');
```
- linha 579
```diff
-{ const p = side(b, 0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
+atBed(ctx, b, 0.9, 'nurse', 'clin_exam');
```
- linha 661
```diff
-{ const p = side(b, 0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_write'); }
+atBed(ctx, b, 0.9, 'nurse', 'clin_write');
```
- 844-858: ver passo 2 do P1 (apagar o bloco `if (st) {…}`).

### `public/js/build/school.js`
- linha 15
```diff
-import { uniqueName } from './npcNames.js';
+import { uid } from '../core/util.js';
+import { uniqueName } from './npcNames.js';
```
- linha 267
```diff
-{ sit, anim: 'svc_eat' }); }
+{ sit, anim: 'svc_eat' }); } }
```
- linha 267
```diff
-if (t0) { const sit = { id: t0.ents[0].id, kind: 'chair', h: 0.48 }; for (const [dx, dz, rot] of [[-0.8, -0.75, 0], [0.8, -0.75, 0], [-0.8, 0.75, Math.PI], [0.8, 0.75, Math.PI]]) schoolNpc(
+if (t0) { const sid = (t0.ents[0].id ||= uid('seat')); for (const [dx, dz, rot, slot] of [[-0.8, -0.75, 0, 0], [0.8, -0.75, 0, 1], [-0.8, 0.75, Math.PI, 2], [0.8, 0.75, Math.PI, 3]]) { const sit = { id: sid, slot, kind: 'chair', h: 0.48 }; schoolNpc(
```
- linha 178
```diff
-sit: { id: d.ents[0].id, kind: 'chair', h: 0.48 }
+sit: { id: (d.ents[0].id ||= uid('seat')), slot: 0, kind: 'chair', h: 0.48 }
```

### `public/js/build/city.js`
- linha 215
```diff
-    this.taken = new Map(); // assento ocupado
+    this.busy = new Set();
+    this.taken = new Map(); // assento ocupado
```
- linha 252
```diff
-    const slot = S.seats.findIndex((_, i) => !used.has(i));
+    const slot = S.seats.findIndex((_, i) => !used.has(i) && !(prop.id && this.busy.has(prop.id + '|' + i)));
```
- linha 314
```diff
-  const R = F.R, ents = res.entities, gid = res.groupId;
-  const rooms = roomsOf(res, baseY);
+  const R = F.R, ents = res.entities, gid = res.groupId;
+  for (const t of ents) if (t.kind === 'token' && t.furniture?.id) F.busy.add(t.furniture.id + '|' + (t.furniture.slot ?? 0));
+  const rooms = roomsOf(res, baseY);
```

### `public/js/build/establishments.js`
- linha 7
```diff
-pickCar, registerFootprints, SIGN_Y_WALL,
+pickCar, registerFootprints, SIGN_Y_WALL, tableTopY,
```
- linha 420
```diff
-const tp = { style: cul };
+const setting = ctx.modern && D.seat !== 'floor-cushion' && !dishes.length, tp = { style: cul, ...(setting ? { set: false } : {}) };
```
- linha 430
```diff
-if (r && ctx.modern && D.seat !== 'floor-cushion') F.deco('table-setting', x, z, trot, { y: m.low ? 0.37 : 0.76 });
+if (r && setting) F.deco('table-setting', x, z, trot, { y: r3(tableTopY(D.table, tp) + 0.008) });
```

### `public/js/engine/generators.js`
- linha 146
```diff
-export const TABLEWARE = new Set(['restaurant-table', 'round-table', 'low-table', 'table-long']);
+export const TABLEWARE = new Set(['restaurant-table', 'round-table', 'low-table', 'table-long']);
+export const TABLE_TOP = { 'restaurant-table': 0.79, 'round-table': 0.79, 'low-table': 0.38, 'table-long': 0.8, 'dining-table': 0.78, 'bistro-table': 0.75, 'uc-checker-table': 0.755 };
+export const tableTopY = (id, p = null) => (id === 'low-table' && p?.style === 'arab' ? 0.41 : TABLE_TOP[id] ?? 0.76);
```
- linha 537
```diff
-const top = o.tableTop ?? 0.76;
+const top = TABLE_TOP[tableId] !== undefined ? tableTopY(tableId, tp) : (o.tableTop ?? 0.76);
```

### `public/js/engine/assetPack2.js`
- linha 818
```diff
-k.cyl(0.13, 0.11, 0.015, '#f8f8f4', x, 0.77, z, 20); k.box(0.015, 0.004, 0.16, '#c9ced6', x + 0.17, 0.772, z); k.cyl(0.03, 0.025, 0.12, '#eaf6fb', x - 0.12, 0.775, z * 0.6, 10); } k.cyl(0.03, 0.03, 0.1, '#f1e9d2', 0, 0.77, 0, 10); k.cyl(0.008, 0.008, 0.03, '#2a1a10', 0, 0.87, 0, 6);
+k.cyl(0.13, 0.11, 0.015, '#f8f8f4', x, 0.79, z, 20); k.box(0.015, 0.004, 0.16, '#c9ced6', x + 0.17, 0.79, z); k.cyl(0.03, 0.025, 0.12, '#eaf6fb', x - 0.12, 0.79, z * 0.6, 10); } k.cyl(0.03, 0.03, 0.1, '#f1e9d2', 0, 0.79, 0, 10); k.cyl(0.008, 0.008, 0.03, '#2a1a10', 0, 0.89, 0, 6);
```
- linha 819
```diff
-glow('#ffb347', 3, '#ffe0a0'), 0, 0.9, 0);
-    }
-    return g;
+glow('#ffb347', 3, '#ffe0a0'), 0, 0.92, 0);
+    }
+    return g;
```

### `public/js/build/foodAssets.js`
- linha 240
```diff
-'#c98a3e', 0.12, 0.02, 0.05, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.12, 0.02, 0.05, 16, PI / 2);
+'#c98a3e', 0.12, 0.075, 0.05, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.12, 0.075, 0.05, 16, PI / 2);
```
- linha 241
```diff
-'#c98a3e', 0.1, 0.02, -0.04, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.1, 0.02, -0.04, 16, PI / 2);
+'#c98a3e', 0.1, 0.075, -0.04, 16, PI / 2); k.cyl(0.045, 0.045, 0.016, '#f1dfb0', 0.1, 0.075, -0.04, 16, PI / 2);
```

### `public/js/build/relief.js`
- linha 146
```diff
-const mh = Math.max(3, hi + 0.3, -lo * 4 + 0.3);
+const Q = new Float32Array(res * res);
+  const mh = Math.max(3, hi + 0.3, -lo * 4 + 0.3);
```
- linha 154
```diff
-hb[jj * TILE + ii] = Math.round(Math.min(1, Math.max(0, (Y[j * res + i] - hO) / hR)) * 255);
+const v = hb[jj * TILE + ii] = Math.round(Math.min(1, Math.max(0, (Y[j * res + i] - hO) / hR)) * 255); Q[j * res + i] = hO + hR * v / 255;
```
- linha 158
```diff
-  return { maxHeight: mh, tiles };
-}
+  const groundAt = (x, z) => {
+    const fx = (x - minX) / step, fz = (z - minZ) / step;
+    if (fx < 0 || fz < 0 || fx > res - 1 || fz > res - 1) return null;
+    const i = Math.min(res - 2, Math.floor(fx)), j = Math.min(res - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
+    const a = Q[j * res + i], b = Q[j * res + i + 1], c = Q[(j + 1) * res + i], d = Q[(j + 1) * res + i + 1];
+    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
+  };
+  return { maxHeight: mh, tiles, groundAt };
+}
+export function snapTokens(ents, T, yAt) {
+  let n = 0;
+  for (const e of ents) {
+    if (e.kind !== 'token' || !Array.isArray(e.position) || e.furniture || e.vehicleId || e.mountId) continue;
+    const [x, y, z] = e.position;
+    if (Math.abs(y - (yAt(x, z) + 0.02)) > 0.035) continue;
+    const g = T.groundAt(x, z);
+    if (g !== null) { e.position[1] = Math.round((g + 0.02) * 1000) / 1000; n++; }
+  }
+  return n;
+}
```

### `public/js/build/medievalRelief.js`
- linha 9
```diff
-import { reliefTiles } from './relief.js';
+import { reliefTiles, snapTokens } from './relief.js';
```
- linha 149
```diff
-  terr.tiles = T.tiles;
-  return T;
+  terr.tiles = T.tiles;
+  snapTokens(ents, T, rel.at);
+  return T;
```

### `public/js/build/medievalVillage.js`
- linhas 416 e 569 (as duas conversas de aldeões): a altura de CADA um no próprio ponto
```diff
-F.add(x - 0.5, gY(x, z), z, …), F.add(x + 0.5, gY(x, z), z, …), R.chance(0.3) ? F.add(x, gY(x, z), z + 0.9, …) : null
+F.add(x - 0.5, gY(x - 0.5, z), z, …), F.add(x + 0.5, gY(x + 0.5, z), z, …), R.chance(0.3) ? F.add(x, gY(x, z + 0.9), z + 0.9, …) : null
```
- linha 13
```diff
-import { makeRelief, reliefTiles, RELIEF_AMP } from './relief.js';
+import { makeRelief, reliefTiles, snapTokens, RELIEF_AMP } from './relief.js';
```
- linha 311
```diff
-  const ents = [];
+  let reliefT = null;
+  const ents = [];
```
- linha 490
```diff
-terr.maxHeight = T.maxHeight; terr.tiles = T.tiles;
+terr.maxHeight = T.maxHeight; terr.tiles = T.tiles; reliefT = T;
```
- linha 589
```diff
-  const B = size + 20;
-  return {
-    entities: ents,
+  if (reliefT) snapTokens(ents, reliefT, gY);
+  const B = size + 20;
+  return {
+    entities: ents,
```

### `public/js/build/horrorVillageV8.js`
- linha 12
```diff
-import { makeRelief, reliefTiles, RELIEF_AMP } from './relief.js';
+import { makeRelief, reliefTiles, snapTokens, RELIEF_AMP } from './relief.js';
```
- linha 446
```diff
-terr.maxHeight = T.maxHeight; terr.tiles = T.tiles; }
+terr.maxHeight = T.maxHeight; terr.tiles = T.tiles; snapTokens(ents, T, gY); }
```

### `public/js/build/roundTower.js`
- linha 345
```diff
-return { ents, W: R * 2, D: R * 2, H: D.yPar + 1.2, floors: n, door, groupId, kind, shape: 'round', R };
+return { ents, W: R * 2, D: R * 2, H: D.yPar + 1.2, floors: n, door, groupId, kind, shape: 'round', R, terraceY: y0(n) };
```

### `public/js/build/medieval.js`
- linha 401
```diff
-  sides.forEach(([a, b], i) => {
-    // torre de canto
+  const cornerT = [];
+  sides.forEach(([a, b], i) => {
+    // torre de canto
```
- linha 405
```diff
-P.add(px, py, pz, { ...po, force: true }) });
-    ents.push(...t.ents);
-  });
+P.add(px, py, pz, { ...po, force: true }) });
+    ents.push(...t.ents);
+    cornerT.push({ x: a[0], z: a[1], t });
+  });
```
- linha 482
```diff
-  for (const [x, z] of [[-ch, ch], [ch, ch]]) P.add(x, 12.3, z, { role: 'guard', dress: 'guard', name: 'Arqueiro da torre', facing: PI / 2, force: true });
+  for (const [x, z] of [[-ch, ch], [ch, ch]]) { const c = cornerT.find(q => Math.hypot(q.x - x, q.z - z) < 1), t = c?.t; P.add(x, t?.terraceY ?? 12.3, z, { role: 'guard', dress: 'guard', name: 'Arqueiro da torre', facing: PI / 2, force: true, ...(t ? { groupId: t.groupId, level: t.floors } : {}) }); }
```
- linha 953
```diff
-    P.add(g.x + side[0] * 7.5, 11.3, g.z + side[1] * 7.5, {
+    { const s = wallSpot(g, side); archers.push([P.add(s.x, WH + 0.18, s.z, {
```
- linha 953
```diff
-name: 'Arqueiro da muralha', facing: Math.atan2(g.out[1], g.out[0]), force: true });
+name: 'Arqueiro da muralha', facing: Math.atan2(g.out[1], g.out[0]), force: true }), s.batt]); }
```
- linha 949
```diff
-  for (const g of gates) {
-    const side = [-g.out[1], g.out[0]];
+  const archers = [];
+  const wallSpot = (g, side) => {
+    const ax = g.x + side[0] * 7.5, az = g.z + side[1] * 7.5; let best = null, bd = 1e9;
+    for (const w of walks) { if (w.L < 3) continue; for (const [p, q] of [[w.A, w.B], [w.B, w.A]]) { const d = Math.hypot(p[0] - ax, p[1] - az); if (d < bd) { bd = d; best = { x: p[0] + (q[0] - p[0]) / w.L * 1.4, z: p[1] + (q[1] - p[1]) / w.L * 1.4, batt: w.e }; } } }
+    return best || { x: ax, z: az, batt: null };
+  };
+  for (const g of gates) {
+    const side = [-g.out[1], g.out[0]];
```
- linha 668
```diff
-  const wallTowerObbs = [];
+  const wallTowerObbs = [], walks = [];
```
- linha 682
```diff
-battRot, { params: battP, collider: 'none' });
+battRot, { params: battP, collider: 'none' });
+      if (!gateSeg) walks.push({ A, B: Bp, L: Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), e: battE });
```
- linha 1288
```diff
-    if (MON) X.adarve = monAdarve(
+    for (const [t, b] of archers) if (t && b) t.position[1] = r3(b.position[1] + 0.2);
+    if (MON) X.adarve = monAdarve(
```

# Anexo B: arquivos novos (copiar; testados em Node)

### `public/js/shared/seats.js`
```js
// V9 (3.1): um lugar, uma pessoa. Puro (gerador, cliente e servidor).
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Dois tokens no MESMO lugar do mesmo móvel? Sem `slot` (mapas gerados e cenas salvas), vale a distância entre os corpos. */
export function seatClash(a, b) {
  const f = a?.furniture, g = b?.furniture; if (!f?.id || f.id !== g?.id || /^hide/.test(f.mode || '') || /^hide/.test(g.mode || '')) return false; // embaixo da cama não ocupa a cama
  if (f.slot != null && g.slot != null) return f.slot === g.slot;
  return !!a.position && !!b.position && flat(a.position, b.position) < 0.45;
}
/** Rede de segurança do gerador: o segundo do mesmo lugar sai do mapa. → nº de retirados */
export function oneSitterPerSeat(ents) {
  const by = new Map(), gone = new Set();
  for (const t of ents) { if (t.kind !== 'token' || !t.furniture?.id) continue; const l = by.get(t.furniture.id) || by.set(t.furniture.id, []).get(t.furniture.id); if (l.some(o => seatClash(o, t))) gone.add(t); else l.push(t); }
  if (gone.size) for (let i = ents.length - 1; i >= 0; i--) if (gone.has(ents[i])) ents.splice(i, 1);
  return gone.size;
}
```

### `server/mods/seats.js`
```js
// V9 (3.1): um lugar, uma pessoa. Dois clientes que sentam no mesmo banco ao mesmo tempo: o segundo é recusado (vale para o mestre também).
import { seatClash } from '../../public/js/shared/seats.js';

export function register(api) {
  api.messageGuards.push((client, room, msg) => {
    if (msg?.t !== 'entity.update' || !room) return undefined;
    const sc = room.state.scenes[msg.sceneId]; if (!sc) return undefined;
    for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
      const f = u?.changes?.furniture, t = f?.id ? sc.entities[u.id] : null; if (t?.kind !== 'token') continue;
      const me = { position: Array.isArray(u.changes.position) ? u.changes.position : t.position, furniture: f };
      const o = Object.values(sc.entities).find(x => x.kind === 'token' && x.id !== t.id && seatClash(me, x));
      if (o) throw new Error(`🪑 Lugar ocupado por ${o.name || 'outra pessoa'}.`);
    }
    return undefined;
  });
}
```

### `public/js/shared/npcRoute.js`
```js
// V9 (3.1): rota de NPC em volta de objetos e paredes. Puro (cliente, servidor e Node), sem alocar por quadro: é chamado
// UMA vez por decisão (garçom que vai sair, NPC que reagiu), nunca a cada quadro.
//   findRoute(grid, from, to, o)  → { pts: [[x, z]…], len, reached } | null     A* numa janela local de células
//   fleeRoute(grid, from, threat, o) → idem: o ponto alcançável mais longe da ameaça
//   along(R, s, out) → posição e rumo a s metros do começo          freeLen(grid, pts, o) → metros ainda livres
//   reachOf(grid, R, s, o, skip) → { lo, hi } até onde dá para andar  stepAlong(w, want, dt, vmax) → um quadro, sem salto
// grid = SegGrid só com o que bloqueia o passo (filtro s.move). o = { r, y, h, cell, half, goalR, startR, maxNodes, max }.
import { sweepCircle } from './geometry.js';

const SQ2 = Math.SQRT2;

function field(grid, cx, cz, H, o) {
  const r = o.r ?? 0.25, y = o.y ?? 0, h = o.h ?? 1.7, cell = o.cell ?? 0.25;
  const x0 = cx - H, z0 = cz - H, n = Math.ceil(2 * H / cell) + 1, B = new Uint8Array(n * n);
  const segs = grid.near(cx - H, cz - H, cx + H, cz + H, r + 0.5, []).filter(s => s.move && !(s.top !== undefined && (s.top <= y + 0.05 || (s.bottom ?? 0) >= y + h)));
  for (const s of segs) {
    const R = (s.thickness || 0) / 2 + r + 0.02, ax = s.a[0], az = s.a[1], dx = s.b[0] - ax, dz = s.b[1] - az, l2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.floor((Math.min(ax, s.b[0]) - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, s.b[0]) + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, s.b[1]) - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, s.b[1]) + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ex = x0 + i * cell - ax, ez = z0 + j * cell - az, t = Math.min(1, Math.max(0, (ex * dx + ez * dz) / l2)), a = ex - dx * t, b = ez - dz * t;
      if (a * a + b * b < R * R) B[j * n + i] = 1;
    }
  }
  const idx = p => { const i = Math.round((p[0] - x0) / cell), j = Math.round((p[1] - z0) / cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const nearFree = (k, R) => {
    if (k < 0 || !B[k]) return k;
    const ci = k % n, cj = (k / n) | 0, q = Math.ceil(R / cell); let b = -1, bd = q * q + 0.01;
    for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) { const a = ci + i, c = cj + j, d = i * i + j * j; if (a >= 0 && c >= 0 && a < n && c < n && !B[c * n + a] && d < bd) { bd = d; b = c * n + a; } }
    return b;
  };
  return { B, n, x0, z0, cell, segs, r, y, h, idx, nearFree, at: k => [x0 + (k % n) * cell, z0 + ((k / n) | 0) * cell] };
}

/** Busca: h(k) = estimativa (0 = inundação), done(k, g) = para aqui. Devolve { par, g, end, seen }. */
function search(F, S, hf, stop, maxG, maxNodes, extra = null) {
  const { B, n } = F, g = new Float32Array(n * n).fill(1e9), par = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n), heap = [], hv = [], seen = [];
  const push = (k, f) => { let i = heap.length; heap.push(k); hv.push(f); while (i) { const p = (i - 1) >> 1; if (hv[p] <= f) break; heap[i] = heap[p]; hv[i] = hv[p]; i = p; } heap[i] = k; hv[i] = f; };
  const pop = () => { const k = heap[0], lk = heap.pop(), lf = hv.pop(), m = heap.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hv[c + 1] < hv[c]) c++; if (hv[c] >= lf) break; heap[i] = heap[c]; hv[i] = hv[c]; i = c; } heap[i] = lk; hv[i] = lf; } return k; };
  g[S] = 0; push(S, hf(S)); let end = -1;
  while (heap.length && seen.length < maxNodes) {
    const k = pop(); if (done[k]) continue; done[k] = 1; seen.push(k);
    if (stop(k)) { end = k; break; }
    const ci = k % n, cj = (k / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const a = ci + di, c = cj + dj; if (a < 0 || c < 0 || a >= n || c >= n) continue;
      const q = c * n + a; if (B[q] || done[q] || (di && dj && (B[cj * n + a] || B[c * n + ci]))) continue; // sem cortar quina
      const ng = g[k] + (di && dj ? SQ2 : 1) + (extra ? extra(q) : 0); if (ng < g[q] && ng <= maxG) { g[q] = ng; par[q] = k; push(q, ng + hf(q)); }
    }
  }
  return { par, g, end, seen };
}

/** Caminho de células → polilinha com o maior trecho reto livre a cada passo. null se algum trecho encostar em algo. */
function pull(F, par, end, from, reached) {
  const raw = []; for (let k = end; k >= 0; k = par[k]) raw.push(F.at(k)); raw.reverse();
  const free = (a, b) => !sweepCircle(a[0], a[1], b[0], b[1], F.r, F.segs, F.y, F.y + F.h).blocked;
  const pts = [[from[0], from[1]]], first = raw[0], off = Math.hypot(first[0] - from[0], first[1] - from[1]);
  if (off > F.cell) pts.push(first); else raw[0] = pts[0]; // saiu de dentro de um móvel (cadeira, balcão): 1º trecho até a célula livre
  let c = 0; while (c < raw.length - 1) { let e = raw.length - 1; while (e > c + 1 && !free(raw[c], raw[e])) e--; if (e === c + 1 && c && !free(raw[c], raw[e])) return null; pts.push(raw[e]); c = e; }
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, len, reached };
}

export function findRoute(grid, from, to, o = {}) {
  const span = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) / 2, H = Math.max(5, span + 4); if (H > (o.half ?? 14)) return null;
  const F = field(grid, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, H, o), { n } = F;
  const S = F.nearFree(F.idx(from), o.startR ?? 0.9), G = F.nearFree(F.idx(to), o.goalR ?? 0.75); if (S < 0 || G < 0) return null;
  const gi = G % n, gj = (G / n) | 0, hf = k => { const a = Math.abs(k % n - gi), b = Math.abs(((k / n) | 0) - gj); return Math.max(a, b) + (SQ2 - 1) * Math.min(a, b); };
  const R = search(F, S, hf, k => k === G, 1e8, o.maxNodes ?? 6000); if (R.end < 0) return null;
  return pull(F, R.par, R.end, from, true);
}

export function fleeRoute(grid, from, threat, o = {}) {
  const max = o.max ?? 12, cell = o.cell ?? (max > 12 ? 0.45 : 0.35), F = field(grid, from[0], from[1], max + 1, { ...o, cell });
  const S = F.nearFree(F.idx(from), o.startR ?? 0.9); if (S < 0) return null;
  const dT = k => { const p = F.at(k); return Math.hypot(p[0] - threat[0], p[1] - threat[1]); };
  const d0 = dT(S) - 0.1, R = search(F, S, () => 0, () => false, max / cell, o.maxNodes ?? 6000, k => { const d = dT(k); return d < 1.6 && d < d0 ? 6 : 0; }); // não passa rente à ameaça
  let best = S, bs = -1e9; for (const k of R.seen) { const s = dT(k) - R.g[k] * cell * 0.15; if (s > bs) { bs = s; best = k; } }
  const out = best === S ? null : pull(F, R.par, best, from, false);
  return out && out.len >= (o.min ?? 1.5) ? out : null;
}

/** Posição a s metros do começo: out = { x, z, heading (atan2(dz, dx) = facing do token), i, k, end }. */
export function along(R, s, out = {}) {
  const P = R.pts; let d = Math.max(0, s);
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][1], dx = P[i][0] - ax, dz = P[i][1] - az, l = Math.hypot(dx, dz);
    if (d <= l || i === P.length - 1) { const k = l ? Math.min(1, d / l) : 1; out.x = ax + dx * k; out.z = az + dz * k; out.heading = Math.atan2(dz, dx); out.i = i; out.k = k; out.end = i === P.length - 1 && d >= l; return out; }
    d -= l;
  }
  out.x = P[0][0]; out.z = P[0][1]; out.heading = 0; out.i = 0; out.k = 1; out.end = true; return out;
}

/** Quantos metros do caminho seguem livres (objeto ou carro movido depois do cálculo); Infinity = todo. skip = nº do 1º trecho a conferir. */
export function freeLen(grid, pts, o = {}, skip = 1) {
  const r = o.r ?? 0.25, y = o.y ?? 0, h = o.h ?? 1.7, list = o.list || []; let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (i >= skip) {
      const S = grid.near(a[0], a[1], b[0], b[1], r + 0.5, list), hit = k => sweepCircle(a[0], a[1], a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, r - 0.02, S, y, y + h).blocked;
      if (hit(1)) { let lo = 0, hi = 1; while ((hi - lo) * l > 0.02) { const k = (lo + hi) / 2; if (hit(k)) hi = k; else lo = k; } return d + lo * l; } // sweepCircle desliza: o ponto do toque sai por bisseção
    }
    d += l;
  }
  return Infinity;
}

const cut = (P, a, b) => { // pedaço da polilinha entre a e b metros
  const out = []; let d = 0; const at = (i, s) => { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), k = l ? (s - d) / l : 0; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k]; };
  for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), e = d + l; if (e > a && !out.length) out.push(at(i, a)); if (out.length) { if (e >= b - 1e-6) { out.push(at(i, Math.min(b, e))); return out; } out.push([P[i][0], P[i][1]]); } d = e; }
  return out;
};
/** Quem está a s metros do começo pode ir de lo a hi sem encostar em nada (caixa posta na frente OU atrás). skip = metros do começo que não contam (saída do balcão). */
export function reachOf(grid, R, s, o = {}, skip = 0, out = {}) {
  const a = Math.max(s, skip), f = a < R.len - 1e-3 ? freeLen(grid, cut(R.pts, a, R.len), o) : Infinity, b = s > skip + 1e-3 ? freeLen(grid, cut(R.pts, skip, s).reverse(), o) : Infinity;
  out.hi = f === Infinity ? R.len : Math.max(s, a + f - 0.05); out.lo = b === Infinity ? 0 : Math.min(s, s - b + 0.05); return out;
}
/** Um quadro: leva w.s até `want` sem sair de [w.lo, w.hi] nem passar de vmax; w.m soma os metros andados (fase da passada). Devolve o avanço com sinal. */
export function stepAlong(w, want, dt, vmax) {
  const d = Math.max(-vmax * dt, Math.min(vmax * dt, Math.min(w.hi, Math.max(w.lo, want)) - w.s)); w.s += d; w.m += Math.abs(d); return d;
}

/** SegGrid da física do cliente (engine/physics.js near) com a assinatura da grade. */
export const gridOf = physics => ({ near: (x0, z0, x1, z1, pad = 0, out = []) => physics.near((x0 + x1) / 2, (z0 + z1) / 2, Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2 + pad, out) });

/** Ida de `len` metros a v m/s, com rampa de `a` s para sair e parar: { T: duração, at: t → metros }. */
export function trip(len, v, a = 0.35) {
  a = Math.min(a, len / v); const T = len / v + a;
  return { T, at: t => (t <= 0 ? 0 : t >= T ? len : t < a ? v * t * t / (2 * a) : t < T - a ? v * (t - a / 2) : len - v * (T - t) * (T - t) / (2 * a)) };
}
```

### `public/js/shared/npcProfiles.js`
```js
// V9 (3.1): perfis de reação dos NPCs (sorteio com pesos). Puro: o servidor sorteia; o cliente só usa os nomes no menu do mestre.
export const REACTIONS = { flee: '🏃 Fugir correndo', scared: '😨 Manter distância, assustado', chase: '😡 Perseguir gritando', counter: '👊 Contra-atacar' };
const W = (flee, scared, chase, counter) => ({ flee, scared, chase, counter });
export const PROFILES = {
  crianca: W(70, 30, 0, 0), fragil: W(35, 60, 5, 0), medroso: W(45, 35, 12, 8), comum: W(35, 25, 22, 18),
  bravo: W(15, 20, 35, 30), nobre: W(30, 45, 20, 5), armado: W(0, 8, 37, 55), preso: W(0, 100, 0, 0),
};
const G = (p, s) => s.split(' ').map(r => [r, p]);
const BY_ROLE = new Map([
  ...G('crianca', 'child'),
  ...G('fragil', 'patient bather monk miko priest washer'),
  ...G('medroso', 'visitor student librarian teacher faithful tourist receptionist secretary nurse lab xray anesthetist pharmacist jeweler tailor scholar bard herald guest dancer harajuku salaryman herbalist servant'),
  ...G('bravo', 'butcher blacksmith smith gunsmith mechanic dockworker mason farmer fisherman fisher angler stablehand shepherd cook innkeeper gravedigger coach delivery potter cobbler driver'),
  ...G('nobre', 'noble king queen prince vip'),
  ...G('armado', 'guard security soldier sergeant sniper heavy officer medic samurai cultist killer executioner beast'),
  ...G('preso', 'prisoner victim'),
]);
/** Papéis que nunca reagem (corpo). */
export const NEVER = new Set(['corpse', 'morgue']);
export const profileOf = role => BY_ROLE.get(role) || 'comum';
/** Sorteio com pesos; allow = reações possíveis; rnd() em [0, 1). */
export function pickReaction(role, rnd, allow = null) {
  const w = PROFILES[profileOf(role)], ks = Object.keys(w).filter(k => w[k] > 0 && (!allow || allow.includes(k))), sum = ks.reduce((a, k) => a + w[k], 0);
  if (!sum) return allow?.includes('scared') === false ? null : 'scared';
  let x = rnd() * sum; for (const k of ks) { x -= w[k]; if (x < 0) return k; }
  return ks.at(-1);
}
/** NPC que pode reagir: o gerado (tem `npc`) ou o que o mestre pôs na mão. Inimigo sem papel (criatura de guerra/terror, "Inimigo" da biblioteca) só com reação escolhida no menu. */
export const isReactor = t => !!t && t.kind === 'token' && !t.monster && !t.hxSpawn && (t.npc ? !NEVER.has(t.npc.role) : t.disposition !== 'hostile' || !!REACTIONS[t.npcReact]);
```

### `server/mods/npcReact.js`
```js
// V9 (3.1): reação dos NPCs a tapa, soco, empurrão, golpe e tiro. O SERVIDOR decide uma vez só (sorteio por perfil), guarda e encerra;
// o cliente de quem agrediu só calcula o caminho (ele tem os contornos dos objetos) e o servidor confere e publica.
//   npc.provoke { sceneId, id, by, kind: 'slap'|'punch'|'shove'|'hit', push? }  → { ok, k } (k = 'face' quando só reage no lugar)
//   → npc.react.ask { sceneId, id, by, n, k, mode: 'to'|'away'|'home', threat, max } para UM cliente  → npc.react.path { sceneId, id, n, pts: [[x,y,z]…] }
//   token.react = { k, n, by, pts, v, t0 } andando | { k, n, by } parado | null. Todos interpolam pelo relógio da sala (mods/npcReact.js).
// O mestre desliga em Ajustes (settings.npcReact = { on, damage, back }) ou por token (token.npcReact = 'off' ou uma das reações).
import { structureBetween } from '../../public/js/shared/reach.js';
import { walkRect, inRect } from '../../public/js/shared/mapEdge.js';
import { seatClash } from '../../public/js/shared/seats.js';
import { REACTIONS, isReactor, pickReaction } from '../../public/js/shared/npcProfiles.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

const V = { flee: 4.2, scared: 2, chase: 4, counter: 4, back: 1.35 };           // m/s
const MAXLEN = { flee: 24, scared: 9, chase: 34, counter: 34, back: 120 };      // m por trecho
const TICK = 250, ASK_MS = 2500, COOL = 1500, MAX_ACTIVE = 8, GM_HOLD = 10000;
const HOLD = { flee: 20000, scared: 8000, chase: 4000, counter: 3000 };         // parado antes de voltar
const CHASE_MS = 12000, TOUCH = 1.3, BLOWS = 3, BLOW_MS = 1600;
const KINDS = new Set(['slap', 'punch', 'shove', 'hit']);
const WALKERS = new Set(['waiter', 'barista']);
/** NPC desenhado longe de position (mods/npcWalkers.js; "andar sem rumo" em mods/horrorScenes.js): folga em metros. */
const drift = t => (WALKERS.has(t.npc?.role) ? 13 : t.hact?.k === 'wander' ? (Number(t.hact.w?.[2]) || 0) + 0.6 : 0);

export function register(api, { rnd = Math.random, now = Date.now, timers = true } = {}) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, sendActorChange, canSeeEntity, entityChangeHooks, roomOpenHooks, clone, scheduleSave, postSystem } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const r3 = n => Math.round(n * 1000) / 1000, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const live = new Map();    // `${sala}|${cena}|${token}` → reação
  const cool = new Map(), gmHeld = new Map();
  let timer = null, seq = 0;
  const keyOf = (room, sid, id) => `${room.state.id}|${sid}|${id}`;
  const cfg = room => ({ on: true, damage: true, back: true, ...(room.state.settings?.npcReact || {}) });
  const posOf = (room, sid, t) => api.livePos?.(room, sid, t) || t.position;       // livePos: plano F3B, P0
  const playerOwned = (room, t) => [...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])].some(u => room.state.users[u]?.role === 'player');
  const carried = (sc, id) => Object.values(sc.entities).some(t => t.kind === 'token' && t.carry?.id === id);

  /** 'no' = não reage; 'face' = só no lugar (balão); 'move' = tudo. */
  function able(room, sid, t) {
    const sc = room.state.scenes[sid], c = cfg(room);
    if (!c.on || !isReactor(t) || t.npcReact === 'off' || t.hidden || playerOwned(room, t)) return 'no';
    if (api.isDeadTok?.(room, t) || t.pose === 'dead' || t.glory || t.ko) return 'no';
    if (api.isDownTok?.(room, t) || ['lie', 'sleep', 'swim'].includes(t.pose) || t.vehicleId || t.mountId || t.climbing || t.ride || t.locked || (Number(t.drunk) || 0) >= 0.95) return 'face';
    if (room.state.combat?.active || sid !== room.state.activeSceneId || now() - (gmHeld.get(keyOf(room, sid, t.id)) || -1e9) < GM_HOLD || carried(sc, t.id)) return 'face';
    return 'move';
  }
  const fxTo = (room, sid, t, fx) => broadcast(room, null, c => (canSeeEntity(c, t) && (isGM(c) || sid === room.state.activeSceneId) ? { t: 'fx', sceneId: sid, by: null, fx } : null));
  const bubble = (room, sid, t, icon, dur = 2.5) => fxTo(room, sid, t, { type: 'act.bubble', id: t.id, icon, dur });

  /** Quem calcula o caminho: o cliente dono de quem agrediu; senão o mestre mais antigo; senão qualquer jogador. */
  function executor(room, by, first = null) {
    const cs = [...room.clients].filter(c => c.user && !c.isStream);
    if (first && cs.includes(first)) return first;
    return (by && cs.find(c => !isGM(c) && ownsEntity(c, room, by))) || cs.filter(isGM).sort((a, b) => a.joinedAt - b.joinedAt)[0] || cs[0] || null;
  }
  const tokOf = R => R.room.state.scenes[R.sid]?.entities[R.id];
  const byOf = R => (R.by ? R.room.state.scenes[R.sid]?.entities[R.by] : null);
  const threatOf = R => { const b = byOf(R); return b ? posOf(R.room, R.sid, b) : R.from; };
  function run() { if (!timers || timer) return; timer = setInterval(tick, TICK); timer.unref?.(); }

  function ask(R, mode, max) {
    const threat = mode === 'home' ? R.home.position : threatOf(R), ex = executor(R.room, byOf(R), R.exec);
    if (!ex || !threat) return false;
    R.exec = ex; R.n = ++seq; R.askAt = now(); R.goal = threat.slice();
    send(ex, { t: 'npc.react.ask', sceneId: R.sid, id: R.id, by: R.by, n: R.n, k: R.k, mode, threat, max });
    return true;
  }
  const askFor = R => (R.k === 'flee' ? ask(R, 'away', 16) : R.k === 'scared' ? ask(R, 'away', 5) : ask(R, 'to', 30));

  const add = (L, p) => { if (!L.length || flat(L.at(-1), p) > 0.05) L.push(p.slice()); };
  /** Fecha o trecho em curso (até o ponto q, ou até agora). O rastro só guarda o que foi ANDADO: é por ele que o NPC volta para casa. */
  function settle(R, q = null) {
    const P = R.pts; let go = R.v * (now() - R.t0) / 1000, d = 0, i = 1;
    if (q) { let b = 1e9, s = 0; for (let j = 1; j < P.length; j++) { const a = P[j - 1], l = flat(a, P[j]), k = l ? Math.min(1, Math.max(0, ((q[0] - a[0]) * (P[j][0] - a[0]) + (q[2] - a[2]) * (P[j][2] - a[2])) / (l * l))) : 0, e = Math.hypot(a[0] + (P[j][0] - a[0]) * k - q[0], a[2] + (P[j][2] - a[2]) * k - q[2]); if (e < b - 1e-6) { b = e; go = s + l * k; } s += l; } }
    const p = q || posAt(R); while (i < P.length && d + flat(P[i - 1], P[i]) <= go) { d += flat(P[i - 1], P[i]); i++; }
    if (R.moving === 'back') { R.trail = []; R.drift = false; for (const v of P.slice(i).reverse()) add(R.trail, v); } else for (const v of P.slice(0, i)) add(R.trail, v); // na volta: o que FALTAVA dela
    add(R.trail, p); R.pts = null; return p.slice();
  }
  /** Empurrão: até 1,5 m, no mesmo piso, sem atravessar parede. */
  const pushOk = (sc, a, p) => num3(p) && flat(p, a) <= 1.5 && Math.abs(p[1] - a[1]) < 0.5 && !structureBetween(Object.values(sc.entities).filter(e => e.a && e.b), [a[0], a[1] + 0.9, a[2]], [p[0], p[1] + 0.9, p[2]]);

  function start(room, sid, t, { by = null, from = null, client = null, allow = null, push = null } = {}) {
    const a = able(room, sid, t), key = keyOf(room, sid, t.id), old = live.get(key);
    if (a === 'no') return null;
    if (now() - (cool.get(key) || -1e9) < COOL) return old?.k || 'face';
    cool.set(key, now()); if (cool.size > 400) for (const [k, v] of cool) if (now() - v > 60000) cool.delete(k);
    const forced = REACTIONS[t.npcReact] ? t.npcReact : null;
    const k = forced || pickReaction(t.npc?.role, rnd, allow);
    if (!k) return null;
    if (a === 'face' || (!old && [...live.values()].filter(R => R.room === room).length >= MAX_ACTIVE)) { bubble(room, sid, t, k === 'chase' || k === 'counter' ? '😠' : '😨'); return 'face'; }
    const R = { room, sid, id: t.id, k, by: by?.id || null, from: from || (by ? posOf(room, sid, by).slice() : t.position.slice()), exec: client, state: 'ask', t: now(), legs: 0, blows: 0, blowAt: 0, pts: null, drift: !!old?.drift,
      // a casa é de ANTES do empurrão: quem estava sentado volta para a cadeira
      home: old?.home || { position: t.position.slice(), facing: t.facing ?? 0, pose: t.pose ?? null, furniture: t.furniture ?? null }, trail: old?.trail || [t.position.slice()] };
    if (push && pushOk(room.state.scenes[sid], old?.pts ? posAt(old) : t.position, push)) {
      if (old?.pts) { settle(old); R.trail = old.trail; R.drift = old.drift; }
      const p = push.map(r3); add(R.trail, p);
      applyEntityChanges(SYS, room, sid, t, { position: p, ...(t.react ? { react: null } : {}), ...(t.pose ? { pose: null } : {}), ...(t.furniture ? { furniture: null } : {}) });
    } else if (old?.pts) Object.assign(R, { state: 'move', pts: old.pts, v: old.v, t0: old.t0, len: old.len, moving: old.moving }); // segue o trecho antigo até o caminho novo chegar
    live.set(key, R); run();
    if (!askFor(R)) { live.delete(key); bubble(room, sid, t, '😨'); return 'face'; }
    return k;
  }

  /** Caminho pedido ao cliente: medidas, borda do mapa e nenhuma parede/porta/janela fechada no meio. */
  function validPath(R, t, pts, k) {
    const sc = R.room.state.scenes[R.sid];
    if (!Array.isArray(pts) || pts.length < 2 || pts.length > 64 || !pts.every(num3)) return false;
    const gap = flat(pts[0], t.position);
    if (gap > (R.legs || R.pts ? 2.5 : Math.max(1.2, drift(t))) || Math.abs(pts[0][1] - t.position[1]) > 1) return false;
    const all = Object.values(sc.entities), rect = walkRect(sc, all.filter(e => e.kind === 'terrain')), st = all.filter(e => e.kind === 'wall' || e.kind === 'door' || e.kind === 'window');
    const hit = (a, b) => structureBetween(st, [a[0], a[1] + 0.9, a[2]], [b[0], b[1] + 0.9, b[2]]);
    if (gap > 0.05 && (R.legs || !drift(t)) && hit(t.position, pts[0])) return false;
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = flat(a, b); len += l;
      if (l > 40 || Math.abs(b[1] - a[1]) > 0.45 + l || !inRect(rect, b[0], b[2]) || hit(a, b)) return false;
    }
    return len >= 0.2 && len <= MAXLEN[k] ? len : false;
  }
  function walk(R, t, pts, len, k = R.k) {
    pts = pts.map(p => p.map(r3)); if (R.pts) settle(R, pts[0]);
    if (k !== 'back' && !R.legs && flat(pts[0], t.position) > 1.2) { R.drift = true; R.trail = []; } // estava desenhado longe do lugar: a volta pede caminho
    if (k !== 'back') add(R.trail, pts[0]);
    Object.assign(R, { state: 'move', pts, len, v: V[k], t0: now(), n: R.n || ++seq, moving: k }); R.legs++;
    const ch = { react: { k, n: R.n, by: R.by, pts, v: R.v, t0: R.t0 }, position: pts[0].slice() };
    if (t.pose) ch.pose = null; if (t.furniture) ch.furniture = null; if (t.social) ch.social = null; if (t.concealed) ch.concealed = null;
    applyEntityChanges(SYS, R.room, R.sid, t, ch);
    if (k !== 'back' && R.legs === 1) bubble(R.room, R.sid, t, { flee: '😱', scared: '😨', chase: '🤬', counter: '😡' }[k], 3);
  }
  function posAt(R) {
    let d = R.v * (now() - R.t0) / 1000; const P = R.pts;
    for (let i = 1; i < P.length; i++) { const l = flat(P[i - 1], P[i]); if (d <= l && l > 0) { const k = d / l; return P[i - 1].map((v, j) => r3(v + (P[i][j] - v) * k)); } d -= l; }
    return P.at(-1).slice();
  }
  function stand(R, t, extra = {}) {                                               // para onde está e olha para a ameaça
    const p = R.pts ? settle(R) : t.position.slice(), th = threatOf(R); R.state = 'hold'; R.holdAt = now();
    applyEntityChanges(SYS, R.room, R.sid, t, { react: { k: R.k, n: R.n, by: R.by }, position: p, ...(th ? { facing: r3(Math.atan2(th[2] - p[2], th[0] - p[0])) } : {}), ...extra });
  }
  /** Acaba: grava a posição e solta o NPC. keep = quem mexeu já gravou a posição (mestre). */
  function finish(R, { keep = false, home = false } = {}) {
    live.delete(keyOf(R.room, R.sid, R.id)); const t = tokOf(R); if (!t) return;
    const ch = { react: null }; if (!keep) ch.position = R.pts ? posAt(R) : t.position.slice();
    if (home) {
      const sc = R.room.state.scenes[R.sid], h = R.home, f = h.furniture; ch.position = h.position.slice(); ch.facing = h.facing;
      const free = !f?.id || (sc.entities[f.id] && !Object.values(sc.entities).some(o => o.id !== t.id && seatClash({ position: h.position, furniture: f }, o)));
      if (f && free) { ch.furniture = f; ch.pose = h.pose; } else if (!f && h.pose) ch.pose = h.pose;
    }
    applyEntityChanges(SYS, R.room, R.sid, t, ch);
  }
  function goHome(R, t) {
    if (!cfg(R.room).back) return finish(R, { home: flat(t.position, R.home.position) < 0.3 });
    const pts = [t.position.slice()]; for (let i = R.trail.length - 1; i >= 0; i--) add(pts, R.trail[i]);
    if (R.drift || pts.length > 64) { if (ask(R, 'home', 30)) R.state = 'home'; else finish(R); return; }
    const len = pts.length > 1 ? validPath({ ...R, legs: 1 }, t, pts, 'back') : 0;
    if (!len) return finish(R, { home: flat(t.position, R.home.position) < 0.3 });
    R.n = ++seq; walk(R, t, pts, len, 'back');
  }

  /** Soco do NPC: 1d3 na ficha (ou no PV do token). Nunca derruba: para em 1 PV; quem mata é o mestre. */
  function blow(R, t, foe) {
    R.blows++; R.blowAt = now();
    fxTo(R.room, R.sid, t, { type: 'act.strike', a: t.id, t: foe.id, kind: 'punch' });
    const room = R.room, dmg = 1 + Math.floor(rnd() * 3), actor = foe.actorId && room.state.actors[foe.actorId]; let took = 0;
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId], res = sys?.damageResource || 'pv';
      const o = res.split('.').reduce((v, k) => (v == null ? v : v[k]), actor.data), cur = Number(o?.value);
      if (/^[\w.]+$/.test(res) && Number.isFinite(cur) && cur > 1) { const next = Math.max(1, cur - dmg), before = clone(actor); took = cur - next; o.value = next; scheduleSave(room); sendActorChange(room, before, actor, { [`data.${res}.value`]: next }); }
    } else { const h = foe.stats?.hp, cur = Number(h?.value); if (cur > 1) { const next = Math.max(1, cur - dmg); took = cur - next; applyEntityChanges(SYS, room, R.sid, foe, { 'stats.hp': { ...h, value: next } }); } }
    postSystem?.(room, `👊 **${t.name || 'NPC'}** revidou em **${foe.name || 'alguém'}**${took ? ` (${took} de dano)` : ''}.`);
  }

  function step(R) {
    const t = tokOf(R); if (!t) return live.delete(keyOf(R.room, R.sid, R.id));
    if (able(R.room, R.sid, t) !== 'move') return finish(R);
    const T = now(), foe = byOf(R), th = threatOf(R);
    if (R.state === 'home') { if (T - R.askAt > ASK_MS) finish(R); return; }
    if (R.state === 'ask') { if (T - R.askAt > ASK_MS) { if (R.trail.length > 1) { stand(R, t); return bubble(R.room, R.sid, t, '😨'); } live.delete(keyOf(R.room, R.sid, R.id)); if (t.react) applyEntityChanges(SYS, R.room, R.sid, t, { react: null }); bubble(R.room, R.sid, t, '😨'); } return; }
    if (R.state === 'move') t.position = posAt(R);                                 // sem aviso: os clientes calculam a mesma conta
    if (R.moving === 'back' && R.state === 'move') { if (R.v * (T - R.t0) / 1000 >= R.len) finish(R, { home: true }); return; }
    const arrived = R.state === 'move' && R.v * (T - R.t0) / 1000 >= R.len, d = th ? flat(th, t.position) : 99;
    if (R.k === 'chase' || R.k === 'counter') {
      const over = T - R.t > CHASE_MS || !foe || (api.isDeadTok?.(R.room, foe)) || api.isDownTok?.(R.room, foe) || foe.vehicleId || foe.hidden || flat(t.position, R.home.position) > 30 || R.blows >= BLOWS;
      if (over) { if (R.state === 'move') stand(R, t); else if (T - R.holdAt > HOLD[R.k]) goHome(R, t); return; }
      if (d <= TOUCH && Math.abs(th[1] - t.position[1]) < 1.2) {
        if (R.state === 'move') stand(R, t);
        if (R.k === 'counter' && cfg(R.room).damage && T - R.blowAt >= BLOW_MS) blow(R, t, foe);
        return;
      }
      if (T - R.askAt > 700 && (arrived || R.state === 'hold' || flat(th, R.goal) > 1.5)) askFor(R); // segue andando enquanto espera o caminho novo
      if (arrived) stand(R, t);
      return;
    }
    if (arrived) stand(R, t);
    if (R.state !== 'hold') return;
    const near = R.k === 'flee' ? 9 : 3;
    if (d < near && R.legs < (R.k === 'flee' ? 3 : 5) && T - R.askAt > 700) return void askFor(R);
    if (T - R.holdAt > HOLD[R.k] && d > near) goHome(R, t); else if (T - R.holdAt > 60000) finish(R);
  }
  function tick() {
    for (const R of [...live.values()]) { try { step(R); } catch (err) { console.warn('[npcReact]', err); live.delete(keyOf(R.room, R.sid, R.id)); } }
    if (!live.size && timer) { clearInterval(timer); timer = null; }
  }

  handlers['npc.provoke'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId], t = sc?.entities[msg.id], by = sc?.entities[msg.by];
    if (t?.kind !== 'token' || by?.kind !== 'token' || t === by || !KINDS.has(msg.kind)) throw new Error('Pedido inválido');
    if (!isGM(client) && (!ownsEntity(client, room, by) || msg.sceneId !== room.state.activeSceneId || !canSeeEntity(client, t))) throw new Error('Você não controla este token');
    if (api.isDeadTok?.(room, by)) return { ok: false };
    const a = posOf(room, msg.sceneId, by), d = flat(a, t.position), slack = drift(t);
    if (d > (msg.kind === 'hit' ? 90 : 4) + slack) return { ok: false, reason: 'longe' };
    const k = start(room, msg.sceneId, t, { by, client, push: msg.kind === 'shove' && d < 2.6 ? msg.push : null });
    return { ok: !!k, k };
  };
  handlers['npc.react.path'] = (client, room, msg) => {
    const R = live.get(keyOf(room, msg.sceneId, msg.id)); if (!R || R.exec !== client || R.n !== msg.n || !R.askAt) return { ok: false };
    const t = tokOf(R); if (!t || able(room, R.sid, t) !== 'move') { finish(R); return { ok: false }; }
    if (R.state === 'home') {                                                       // volta de quem estava desenhado longe do lugar (garçom)
      const pts = Array.isArray(msg.pts) && msg.pts.length < 64 && msg.pts.every(num3) && flat(msg.pts.at(-1), R.home.position) < 1.3 ? [...msg.pts, R.home.position.slice()] : null, l = pts && validPath(R, t, pts, 'back');
      if (l) walk(R, t, pts, l, 'back'); else finish(R); return { ok: !!l };
    }
    const len = msg.pts ? validPath(R, t, msg.pts, R.k) : false;
    if (len) { walk(R, t, msg.pts, len); return { ok: true }; }
    if (R.state === 'ask') { if (drift(t) && !R.legs) live.delete(keyOf(room, R.sid, R.id)); else stand(R, t); bubble(room, R.sid, t, R.k === 'chase' || R.k === 'counter' ? '😠' : '😨'); }  // sem saída: encolhe e encara
    return { ok: false };
  };
  handlers['npc.react.stop'] = (client, room, msg) => { if (!isGM(client)) throw new Error('Apenas o mestre'); const R = live.get(keyOf(room, msg.sceneId, msg.id)); if (R) finish(R); return { ok: !!R }; };

  /** Outros módulos (3.2): { k: 'roubado'|'batida'|'explosao', by (id), from [x,y,z] } */
  api.npcReact = (room, sid, id, { k, by = null, from = null } = {}) => {
    const sc = room.state.scenes[sid], t = sc?.entities[id]; if (!t) return null;
    return start(room, sid, t, { by: by ? sc.entities[by] : null, from, allow: k === 'roubado' ? null : ['flee', 'scared'] });
  };
  api.npcReact.active = (room, sid, id) => live.has(keyOf(room, sid, id));

  // o mestre (ou qualquer outra regra) mexeu no NPC: a mão dele manda
  const taken = (client, room, sid, t) => { if (client === SYS || t?.kind !== 'token') return; const key = keyOf(room, sid, t.id); if (isGM(client) && isReactor(t)) { gmHeld.set(key, now()); if (gmHeld.size > 400) gmHeld.clear(); } const R = live.get(key); if (R) finish(R, { keep: true }); };
  entityChangeHooks.push((client, room, sid, e, ch) => { if (ch && 'position' in ch) taken(client, room, sid, e); });
  const drag = handlers.drag; if (drag) handlers.drag = (client, room, msg) => { const t = room.state.scenes[msg?.sceneId]?.entities[msg?.id]; if (isReactor(t) && isGM(client)) taken(client, room, msg.sceneId, t); return drag(client, room, msg); };
  roomOpenHooks.push(room => { for (const sc of Object.values(room.state.scenes || {})) for (const t of Object.values(sc.entities || {})) if (t.react) delete t.react; });
  return { tick, live, start, able }; // para o teste em Node
}
```

# Anexo C: `public/js/mods/npcWalkers.js`, de `const WALK_ROLES` até o fim (rodou em Node com tela de mentira)
```js
const WALK_ROLES = new Set(['waiter', 'barista']);
const TABLES = new Set(['pack:restaurant-table', 'pack:table-long', 'pack:round-table', 'pack:dining-table', 'pack:low-table']);
const NEAR2 = 40 * 40;        // só anda com a câmera a menos de 40 m
const TABLE_RANGE = 12;       // mesa procurada a até 12 m do balcão
const SPEED = 1.1;            // m/s (constante: V9 3.1, a passada acompanha)
const SERVE = 6;              // s parado na mesa com a bandeja
const REST = 4;               // s parado no balcão antes de sair de novo
const CYCLE = 1.35;           // m por ciclo de passada (A.walk: 16 quadros a 16 q/s = 1,35 m/s)
const CLIP = 16 / 13;         // s do clipe svc_walk_tray (16 quadros a 13 q/s)
const RETRY = 15;             // s até procurar mesa de novo quando nenhuma teve caminho
const TRIES = 6;              // mesas tentadas por garçom (uma por quadro, para todos)
const CHECK = 0.25;           // s entre conferências do caminho (cadeira, caixa ou carro movido)
const CATCH = SPEED * 1.3;    // m/s no máximo, para alcançar o relógio da sala depois de um bloqueio (nunca salta)

function hashId(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** V9 (3.1): mesas do MESMO andar, a até TABLE_RANGE do balcão; a fixa do garçom (pelo id) primeiro, depois as outras. */
function tablesNear(app, view, p) {
  const out = [];
  for (const e of Object.values(app.store?.scene?.entities || {})) {
    if (e?.kind !== 'prop' || !TABLES.has(e.primitive) || !e.position || Math.abs(e.position[1] - p.y) > 0.6) continue;
    const d = Math.hypot(e.position[0] - p.x, e.position[2] - p.z);
    if (d <= TABLE_RANGE && d > 1.5) out.push({ x: e.position[0], z: e.position[2], d });
  }
  out.sort((a, b) => a.d - b.d);
  const far = out.filter(t => t.d >= 3), pool = far.length ? far : out, k = pool.length ? hashId(String(view.e?.id || '')) % pool.length : 0;
  return [...pool.slice(k), ...pool.slice(0, k)].slice(0, TRIES);
}

/** V9 (3.1): caminho em volta dos móveis até a borda da mesa (A* em shared/npcRoute.js), ou null. */
function planTo(app, view, p, tbl) {
  const c = view.e.collider || {}, o = { y: p.y, r: Math.min(0.3, c.radius ?? 0.25), h: c.height ?? 1.7, goalR: 1 }, L = Math.hypot(p.x - tbl.x, p.z - tbl.z) || 1;
  const R = findRoute(gridOf(app.physics), [p.x, p.z], [tbl.x + (p.x - tbl.x) / L, tbl.z + (p.z - tbl.z) / L], o);
  if (!R || R.len < 1 || R.len > 30) return null;
  const go = trip(R.len, SPEED), period = go.T * 2 + SERVE + REST;
  // nasceu encostado no balcão: o 1º trecho (até a célula livre) sai de dentro do contorno e não conta como bloqueio
  const skip = freeLen(gridOf(app.physics), R.pts, o) < Infinity ? Math.hypot(R.pts[1][0] - R.pts[0][0], R.pts[1][1] - R.pts[0][1]) : 0;
  return { R, o, go, period, skip, sx: R.pts.at(-1)[0] - p.x, sz: R.pts.at(-1)[1] - p.z, phase: hashId(String(view.e?.id || '')) % 1000 / 1000 * period };
}

function resetTurn(view) { view.root.rotation.set(0, 0, 0); if (view._walk) view._walk.turned = false; }
function stop(view) { const w = view._walk; if (!w) return; w.walking = false; w.amp = 0; if (w.s) { w.s = 0; w.chk = 0; } if (w.turned) resetTurn(view); }

let planAt = -1; // instante do quadro que já calculou uma rota (uma por quadro)

export function install(app) {
  const now = () => (app.socket?.serverNow ? app.socket.serverNow() : Date.now()), at = {};
  // mesa empurrada (F3P, pacote A): refaz a rota de quem servia ali
  app.scenes.on('entity.changed', (e, ch) => { if (ch?.position && e?.kind === 'prop' && TABLES.has(e.primitive)) for (const v of app.scenes.tokens()) if (v._walk) v._walk.stale = true; }); // só troca de rota no balcão: nunca salta
  registerTokenAddon({
    tick(view, dt, t, camera) {
      const e = view.e;
      if (!e?.npc || !WALK_ROLES.has(e.npc.role)) return;
      const p = view.targetPos, c = camera.position, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      if (dx * dx + dy * dy + dz * dz > NEAR2) return stop(view);
      // sentado, carregado, caído, arrastado, em veículo, morto ou REAGINDO (mods/npcReact.js manda no corpo) não anda
      if (e.react || view.dragging || view.fall || e.pose === 'sit' || e.pose === 'sit_floor' || e.pose === 'lie' || e.pose === 'sleep' || e.furniture || e.carry || e.vehicleId || e.mountId || e.climbing || e.social || app.scenes.isDead?.(e)) return stop(view);
      const w = view._walk || (view._walk = { key: '', r: null, cand: null, walking: false, turned: false, stale: false, back: false, s: 0, m: 0, lo: 0, hi: 0, chk: 0, again: RETRY, amp: 0, h: 0 }), key = `${p.x.toFixed(2)},${p.y.toFixed(1)},${p.z.toFixed(2)}`;
      if (w.key !== key) { w.key = key; w.r = null; w.cand = tablesNear(app, view, p); }
      if (!w.r) {
        if (!w.cand.length && (w.stale || (w.again -= dt) <= 0)) { w.again = RETRY; w.stale = false; w.cand = tablesNear(app, view, p); } // sem saída: tenta de novo mais tarde
        if (w.cand.length && planAt !== t) { planAt = t; w.r = planTo(app, view, p, w.cand.shift()); }
        stop(view); if (!w.r) return; w.stale = false; w.chk = 0;
      }
      const r = w.r, len = r.R.len, T = r.go.T, u = ((now() / 1000 + r.phase) % r.period + r.period) % r.period, rest = u >= T * 2 + SERVE;
      if ((w.chk -= dt) <= 0) { w.chk = CHECK; reachOf(gridOf(app.physics), r.R, w.s, r.o, r.skip, w); }
      if (rest && w.s < 0.01 && w.amp < 0.1) { if (w.stale || w.hi < len - 0.1) { w.r = null; w.cand = tablesNear(app, view, p); } return stop(view); } // no balcão: caminho fechado ou mesa movida → procura outro
      const want = u < T ? r.go.at(u) : u < T + SERVE ? len : rest ? 0 : len - r.go.at(u - T - SERVE), d = stepAlong(w, want, dt, CATCH), walk = Math.abs(d) > 0.15 * dt;
      if (d) w.back = d < 0; const back = w.back;
      along(r.R, w.s, at);
      if (walk && !hooked) hookSocial(app);
      w.walking = walk; (view._walkOut || (view._walkOut = { anim: 'svc_walk_tray', t: null })).t = w.m / CYCLE * CLIP; // V9 (3.1): a passada segue os metros andados
      const rp = view.root.position, sw = Math.sin(w.m / CYCLE * Math.PI * 2) * w.amp, dir = Math.PI / 2 - at.heading + (back ? Math.PI : 0);
      w.amp += ((walk ? Math.max(0, Math.cos(dir - w.h)) : 0) - w.amp) * Math.min(1, dt * 8); // balanço some enquanto vira ou para
      if (!w.turned) w.h = dir; else w.h += Math.atan2(Math.sin(dir - w.h), Math.cos(dir - w.h)) * Math.min(1, dt * 10); // vira nas quinas sem estalo
      rp.x += at.x - p.x + Math.cos(w.h) * sw * 0.04; rp.z += at.z - p.z - Math.sin(w.h) * sw * 0.04; rp.y += Math.abs(sw) * 0.035;
      const billboardY = view.mesh && (e.billboard || 'y') === 'y';
      if (billboardY || view.model) {
        view.root.rotation.y = w.h; view.root.rotation.z = sw * 0.05; w.turned = true;
        if (billboardY) view.mesh.rotation.y = Math.atan2(c.x - rp.x, c.z - rp.z) - w.h; // mira a câmera a partir da posição desenhada
      }
    },
    dispose(view) { view._walk = null; },
  });
}
```

# Anexo C2: trocas exatas nos outros dois caminhantes

### `public/js/mods/cyberPedestrians.js`
- linha 15
```diff
-import { logLimited } from '../core/util.js';
+import { logLimited } from '../core/util.js';
+import { freeLen, gridOf } from '../shared/npcRoute.js';
```
- linha 158
```diff
-/** Lista de pedestres da cena: anel, posição inicial no anel, velocidade, quadro, cor (fixos por índice). */
-function buildList(walks) {
-  const rings = walks.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, per: 2 * ((x1 - x0) + (z1 - z0)) }));
+/** V9 (3.1): anel livre de objetos parados: o da calçada, ou 0,4 / 0,8 m para dentro ou para fora; nenhum → null. Lados em pedaços de até 4 m (a grade consulta quadrados). */
+function freeRing(grid, [x0, z0, x1, z1]) {
+  for (const d of [0, 0.4, -0.4, 0.8, -0.8]) {
+    const a = x0 + d, b = z0 + d, c = x1 - d, e = z1 - d, C = [[a, b], [c, b], [c, e], [a, e], [a, b]], P = [C[0]]; if (c <= a || e <= b) continue;
+    for (let i = 1; i < 5; i++) { const p = C[i - 1], q = C[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4)); for (let k = 1; k <= n; k++) P.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }
+    if (freeLen(grid, P, { r: 0.24, y: FLOOR_Y, h: 1.7 }) === Infinity) return [a, b, c, e];
+  }
+  return null;
+}
+
+/** Lista de pedestres da cena: anel, posição inicial no anel, velocidade, quadro, cor (fixos por índice). Anel sem saída (off) fica na lista: o sorteio é por índice. */
+function buildList(walks, physics) {
+  const g = gridOf(physics), still = { near: (x0, z0, x1, z1, pad) => g.near(x0, z0, x1, z1, pad, []).filter(s => !s.vehicle && !s.dyn) }; // carro em movimento não fecha a calçada
+  const rings = walks.map(w => { const f = freeRing(still, w), [x0, z0, x1, z1] = f || w; return { x0, z0, x1, z1, per: 2 * ((x1 - x0) + (z1 - z0)), off: !f }; });
```
- linha 174
```diff
-export function install(app) {
-  const S = {
-    sid: null, key: '', list: null,
+export function install(app) {
+  app.scenes.on('segments', () => { S.dirty = true; }); // V9 (3.1): objeto movido: confere as calçadas de novo (no máx. a cada 5 s)
+  const S = {
+    sid: null, key: '', list: null, dirty: false, builtAt: -1e9,
```
- linha 275
```diff
-    if (key !== S.key) { S.key = key; S.list = buildList(walks); }
+    if (key !== S.key || (S.dirty && performance.now() - S.builtAt > 5000)) { S.key = key; S.dirty = false; S.builtAt = performance.now(); S.list = buildList(walks, app.physics); }
```
- linha 294
```diff
-      const s = d > CULL ? 0 : 1;
+      const s = d > CULL || R.off ? 0 : 1;
```
- linha 300
```diff
-(Math.floor(t * FRAME_HZ + p.ph) % FRAMES);
+(Math.floor(p.v * t / STEP_M + p.ph) % FRAMES); // V9 (3.1): a passada segue os metros andados
```
- linha 25
```diff
-const FRAME_HZ = 4;                   // troca de quadro de passada (vezes por segundo; 4 quadros = ciclo de 1 s)
+const STEP_M = 0.3375;                // V9 (3.1): metros por quadro de passada (4 quadros = 1,35 m, como A.walk)
```

### `public/js/mods/horrorScenes.js`
- linha 17
```diff
-import { logLimited } from '../core/util.js';
+import { logLimited } from '../core/util.js';
+import { reachOf, stepAlong, gridOf } from '../shared/npcRoute.js';
```
- linha 196
```diff
-    if (e.hact && actOk(view, e)) {
-      const A = ACT_BY[e.hact.k];
-      o.t = null;
-      if (A.path) { o.anim = H.w?.moving ? 'walk_tired' : 'hn_stare'; return o; }
+    if (e.hact && !e.react && actOk(view, e)) {
+      const A = ACT_BY[e.hact.k];
+      o.t = null;
+      if (A.path) { o.anim = H.w?.moving ? 'walk_tired' : 'hn_stare'; if (H.w?.moving) o.t = H.w.m / 1.003; return o; } // V9 (3.1): passada pelos metros (walk_tired = 1,003 m/s)
```
- linha 366
```diff
-  function wander(view, H, e) {
+  function wander(view, H, e, dt) {
```
- linha 372
```diff
-    let s, moving = false, back = false;
-    if (t < pause) s = 0;
-    else if (t < pause + len / v) { s = (t - pause) * v; moving = true; }
-    else if (t < 2 * pause + len / v) { s = len; back = true; }
-    else { s = len - (t - 2 * pause - len / v) * v; moving = true; back = true; }
-    const W = H.w || (H.w = { moving: false });
-    W.moving = moving;
-    view.root.position.x += w[0] * s;
-    view.root.position.z += w[1] * s;
-    if (moving) e.facing = Math.atan2(back ? -w[1] : w[1], back ? -w[0] : w[0]);
+    let s;
+    if (t < pause) s = 0;
+    else if (t < pause + len / v) s = (t - pause) * v;
+    else if (t < 2 * pause + len / v) s = len;
+    else s = len - (t - 2 * pause - len / v) * v;
+    // V9 (3.1): só anda até onde a reta está livre de móvel e caixa; nunca salta (alcança o relógio a 1,3x)
+    const W = H.w || (H.w = { moving: false, s: 0, m: 0, lo: 0, hi: 0, chk: 0 });
+    if ((W.chk -= dt) <= 0) { const p = view.displayPos, c = e.collider || {}; W.chk = 0.5; reachOf(gridOf(app.physics), { pts: [[p.x, p.z], [p.x + w[0] * len, p.z + w[1] * len]], len }, W.s, { y: p.y, r: Math.min(0.3, c.radius ?? 0.25), h: c.height ?? 1.7 }, 0, W); }
+    const d = stepAlong(W, s, dt, v * 1.3); W.moving = Math.abs(d) > 0.15 * dt;
+    view.root.position.x += w[0] * W.s;
+    view.root.position.z += w[1] * W.s;
+    if (d) e.facing = Math.atan2(d < 0 ? -w[1] : w[1], d < 0 ? -w[0] : w[0]);
```
- linha 407
```diff
-      if (e.hact && actOk(view, e)) {
-        if (e.hact.k === 'wander') wander(view, H, e);
+      if (e.hact && !e.react && actOk(view, e)) { // V9 (3.1): reagindo, o corpo é do mods/npcReact.js
+        if (e.hact.k === 'wander') wander(view, H, e, dt);
```

# Anexo D: `public/js/mods/npcReact.js` (rodou em Node com tela de mentira)
```js
// V9 (3.1): reação dos NPCs, lado do cliente. Desenha o caminho publicado pelo servidor (token.react) pelo relógio da sala e, quando o
// servidor pede ('npc.react.ask'), calcula o caminho com os contornos reais dos objetos. Sem reação em andamento: custo zero por quadro.
import { findRoute, fleeRoute, along, gridOf } from '../shared/npcRoute.js';
import { REACTIONS, isReactor } from '../shared/npcProfiles.js';
import { h, contextMenu } from '../ui/dom.js';
import { synth } from '../actions/util.js';
import { logLimited } from '../core/util.js';

const r3 = n => Math.round(n * 1000) / 1000;

/** Altura do chão ao longo do caminho: corta onde há degrau, buraco, queda ou água; devolve [[x, y, z]…] só com os pontos que mudam a rampa. */
export function groundPath(app, id, R, y0) {
  const out = [], o = {}, n = Math.max(1, Math.ceil(R.len / 0.5)); let y = y0;
  for (let i = 0; i <= n; i++) {
    along(R, R.len * i / n, o); const g = app.scenes.surfaceHeightAt(o.x, o.z, y + 0.5, id);
    if (i && (!Number.isFinite(g) || Math.abs(g - y) > 0.45 || app.npcReact?.wet?.(o.x, o.z, g))) break;
    y = i ? g : y0; out.push([r3(o.x), r3(y), r3(o.z)]);
  }
  // os cantos da rota entram exatos; ponto no meio de um trecho reto e de rampa igual sai
  const keep = [], line = (a, b, c) => { const l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1, k = Math.hypot(b[0] - a[0], b[2] - a[2]) / l; return Math.hypot(a[0] + (c[0] - a[0]) * k - b[0], a[2] + (c[2] - a[2]) * k - b[2]) < 0.01 && Math.abs(a[1] + (c[1] - a[1]) * k - b[1]) < 0.03; };
  for (const p of out) { while (keep.length > 1 && line(keep.at(-2), keep.at(-1), p)) keep.pop(); keep.push(p); }
  return keep.length > 1 ? keep : null;
}

export function install(app) {
  const st = app.store, live = new Map(), o = {}, fail = err => app.toast(err?.message || String(err), 'error');
  const now = () => (app.socket.serverNow ? app.socket.serverNow() : Date.now());

  function sync(e) {
    if (e?.kind !== 'token') return;
    const R = e.react, old = live.get(e.id); if (!R?.pts) { if (old) live.delete(e.id); return; }
    if (old?.n === R.n && old.t0 === R.t0) return;
    const v = app.scenes.view(e.id), pts = R.pts.map(p => [p[0], p[2]]); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const L = { n: R.n, t0: R.t0, v: R.v, k: R.k, pts, ys: R.pts.map(p => p[1]), len, off: null, at: 0, save: 0, yell: 0 }; live.set(e.id, L);
    if (v) { const s = Math.min(len, Math.max(0, R.v * (now() - R.t0) / 1000)); along(L, s, o); const p = v.root.position; L.off = [p.x - o.x, p.z - o.z]; if (Math.hypot(...L.off) > 4) L.off = null; }
  }
  app.scenes.on('entity.added', sync); app.scenes.on('entity.changed', sync); app.scenes.on('entity.removed', id => live.delete(typeof id === 'string' ? id : id?.id));

  app.frameHooks.push(dt => {
    if (!live.size) return;
    const T = now();
    for (const [id, L] of live) {
      const v = app.scenes.view(id); if (!v || v.dragging) continue;
      const s = Math.max(0, L.v * (T - L.t0) / 1000); along(L, s, o); const y = L.ys[Math.max(0, o.i - 1)] + (L.ys[o.i] - L.ys[Math.max(0, o.i - 1)]) * o.k;
      L.at += dt; const f = L.off && L.at < 0.3 ? 1 - L.at / 0.3 : 0;            // emenda suave com o que estava desenhado (atraso da rede, garçom andando)
      v.displayPos.set(o.x + (f ? L.off[0] * f : 0), y, o.z + (f ? L.off[1] * f : 0)); v.targetPos.copy(v.displayPos); v.lastMoveTime = app.engine.elapsed;
      if (!o.end) v.e.facing = o.heading;
      if ((L.save -= dt) <= 0) { L.save = 0.25; v.e.position = [r3(o.x), r3(y), r3(o.z)]; }   // alcance, menu e câmera leem position
      if (L.k === 'chase' && !o.end && (L.yell -= dt) <= 0) { L.yell = 1.8 + Math.random(); synth(app, 'yell', [o.x, y + 1.6, o.z], 0.9); }
    }
  });

  // ---- caminho pedido pelo servidor (só este cliente responde)
  app.socket.on('npc.react.ask', m => {
    let pts = null;
    try {
      const v = m.sceneId === st.viewSceneId && app.scenes.view(m.id);
      if (v) {
        const p = v.root.position, from = [p.x, p.z], y = v.displayPos.y, c = v.e.collider || {}, opt = { y, r: Math.min(0.4, c.radius ?? 0.25), h: c.height ?? 1.7 }, grid = gridOf(app.physics);
        const foe = m.by && app.scenes.view(m.by)?.displayPos, th = foe ? [foe.x, foe.z] : [m.threat[0], m.threat[2]];
        let R = m.mode === 'away' ? fleeRoute(grid, from, th, { ...opt, max: m.max }) : null;
        if (m.mode === 'home') R = findRoute(grid, from, [m.threat[0], m.threat[2]], { ...opt, goalR: 1 });
        if (m.mode === 'to') { const d = Math.hypot(from[0] - th[0], from[1] - th[1]) || 1, stop = [th[0] + (from[0] - th[0]) / d * 0.9, th[1] + (from[1] - th[1]) / d * 0.9]; R = findRoute(grid, from, stop, { ...opt, goalR: 1 }); }
        if (R) pts = groundPath(app, m.id, R, y);
      }
    } catch (err) { logLimited('warn', '[npcReact] rota', err); }
    app.socket.request('npc.react.path', { sceneId: m.sceneId, id: m.id, n: m.n, pts }).catch(() => { });
  });

  app.npcReact = {
    active: id => live.has(id),
    /** Depois do golpe (actions/carry.js strike, engine/actionMode.js applyHit). O servidor decide se e como o NPC reage. */
    provoke(id, by, kind, push = null) {
      const e = st.entity(id); if (!isReactor(e) || !by) return Promise.resolve(null);
      return app.socket.request('npc.provoke', { sceneId: st.viewSceneId, id, by, kind, ...(push ? { push } : {}) }).catch(err => { logLimited('warn', '[npcReact]', err); return null; });
    },
    /** Água funda o bastante para não entrar correndo. */
    wet: (x, z, g) => { try { const w = app.water?.surfaceAt?.(x, z, { y: g + 1 }); return !!w && w.depth > 0.4 && w.y > g; } catch { return false; } },
  };

  // ---- mestre: por token e na mesa
  let ptr = [0, 0]; addEventListener('pointerdown', ev => { ptr = [ev.clientX, ev.clientY]; }, true);
  const set = (e, v) => st.updateEntity(e.id, { npcReact: v }).catch(fail);
  const menu = ({ entity: e }) => {
    if (!st.isGM || e?.kind !== 'token' || e.monster || (e.ownerIds || []).some(u => st.state.users?.[u]?.role === 'player')) return null;
    const cur = e.npcReact || null, mark = v => (cur === v ? '✅ ' : ''), items = [
      { icon: '🎲', label: mark(null) + 'Sortear pelo perfil', action: () => set(e, null) },
      ...Object.entries(REACTIONS).map(([k, l]) => ({ icon: l.split(' ')[0], label: mark(k) + 'Sempre: ' + l.slice(l.indexOf(' ') + 1), action: () => set(e, k) })),
      { icon: '🚫', label: mark('off') + 'Não reage', action: () => set(e, 'off') }];
    const out = [{ icon: '😠', label: 'Reação a agressão…', group: 'Mestre', action: () => setTimeout(() => contextMenu(ptr[0], ptr[1], items), 0) }];
    if (live.has(e.id) || e.react) out.push({ icon: '⏹️', label: 'Parar a reação', group: 'Mestre', action: () => app.socket.request('npc.react.stop', { sceneId: st.viewSceneId, id: e.id }).catch(fail) });
    return out;
  };
  menu.menuGroup = 'Mestre'; app.contextMenuProviders.push(menu);
  app.settingsSections.push({
    title: '😠 Reação dos NPCs a agressões', gm: true,
    render(el) {
      const c = { on: true, damage: true, back: true, ...(st.state.settings.npcReact || {}) }, room = (k, v) => app.socket.request('room.settings', { changes: { ['npcReact.' + k]: v } }).catch(fail);
      const row = (k, label) => h('label.check-row', h('input', { type: 'checkbox', checked: c[k], onchange: ev => room(k, ev.target.checked) }), ' ' + label);
      el.append(row('on', 'NPCs reagem a tapa, soco, empurrão, golpe e tiro (fogem, se assustam, perseguem ou revidam)'), row('damage', 'O contra-ataque tira PV (1d3 por soco, nunca abaixo de 1 PV)'), row('back', 'Depois de se acalmar, o NPC volta ao lugar'),
        h('div.hint', 'Em combate por turnos o NPC só mostra a reação, sem andar nem bater. Monstros, NPCs com dono jogador e os que você acabou de mover não agem sozinhos. Por token: botão direito → Reação a agressão.'));
    },
  });
}
```

# Anexo E: mapas que mudam com as trocas (sementes 1 e 2, 3 tamanhos; os outros 176 de 264 ficam idênticos)
`city`, `cyberpunk`, `japan-modern`, `japan-feudal*` (chá 2 cm), `hospital`, `school`, `restaurant`, `mall`, `village`, `medieval-city`, `horror-village`, `horror-city` (este troca enfeites, notas, carros e lápides: o sorteio dele percorre a lista de entidades).
Contagem depois: `city` perde 17 de 70 fregueses repetidos, `japan-modern` 33 de 41; parte vira outro cliente em lugar livre.

# Anexo F: testes (em `tools/qa/tests/`; rodaram aqui com os caminhos do rascunho)

### `tools/qa/tests/y9_f3a_lib.mjs`
```js
// V9 F3A: gerar mapas e montar objetos em Node (sem navegador). OLD=1 → usa o código de 126c3ed (ou OLD=<commit>), para o "antes".
import { registerHooks } from 'node:module'; import { execFileSync } from 'node:child_process'; import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url'; import path from 'node:path';
export const ROOT = process.env.F3A_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'); const PUB = path.join(ROOT, 'public/js');
const OLD = process.env.OLD === '1' ? '126c3ed' : process.env.OLD;
if (OLD) registerHooks({ load(url, ctx, next) {
  if (!url.startsWith('file:') || !/\/public\/js\//.test(url)) return next(url, ctx);
  const rel = path.relative(ROOT, fileURLToPath(url.split('?')[0])).replace(/\\/g, '/');
  try { return { format: 'module', shortCircuit: true, source: execFileSync('git', ['-C', ROOT, 'show', OLD + ':' + rel], { maxBuffer: 6e7, stdio: ['ignore', 'pipe', 'ignore'] }) }; } catch { return next(url, ctx); } // arquivo novo: não existe no commit
} });
const c2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : /^create(Linear|Radial)Gradient$|^createPattern$/.test(k) ? () => ({ addColorStop() { } }) : /ImageData$/.test(k) && k !== 'putImageData' ? (a, b, w, h) => ({ data: new Uint8ClampedArray((w || a || 1) * (h || b || 1) * 4), width: w || a, height: h || b }) : () => { }), set: (t, k, v) => { t[k] = v; return true; } });
const cv = () => ({ width: 1, height: 1, style: {}, getContext: () => c2d, addEventListener() { }, toDataURL: () => '' });
globalThis.document ??= { createElement: t => (t === 'canvas' ? cv() : { style: {}, appendChild() { }, append() { }, classList: { add() { } }, addEventListener() { } }), createElementNS: () => cv(), head: { appendChild() { } }, body: { appendChild() { } }, getElementById: () => null, addEventListener() { } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => { }; globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return c2d; } };
export const imp = f => import(pathToFileURL(path.join(PUB, f)).href);
export const THREE = await import(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href);
export async function loadGen() {
  const G = await imp('engine/generators.js');
  for (const f of ['establishments', 'city', 'church', 'tavern', 'medieval', 'medievalVillage', 'horror', 'horrorPsycho', 'horrorVillageV8', 'ghostCity', 'themes', 'themeCity', 'themeFeudal', 'themeWar', 'warFortress', 'warMaps', 'monsterCamp', 'dungeonPuzzles', 'dungeonModular', 'dungeonShell', 'school', 'hospital', 'garage', 'towers', 'caveLink', 'medievalCity']) await imp('build/' + f + '.js');
  for (const f of ['places/onsenMap.js', 'places/gen.js']) await imp(f);
  return G;
}
export const gen = (G, type, size, seed, x = {}) => { const w = console.warn; console.warn = () => { }; try { return G.generateMap(type, { size, seed, ...x }); } finally { console.warn = w; } };
/** Todas as primitivas registradas (malha real), como no jogo: arquivos com registerPrimitive/def + catálogos de places/ (mods/places.js). */
export async function loadPrims() {
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(x => (x.isDirectory() ? walk(path.join(d, x.name)) : x.name.endsWith('.js') ? [path.join(d, x.name)] : []));
  for (const f of walk(PUB)) { if (!/registerPrimitive\(|\bdef\('/.test(readFileSync(f, 'utf8')) || /[\\/]ui\.js$|[\\/]mods[\\/]/.test(f)) continue; try { await import(pathToFileURL(f).href); } catch { /* precisa do navegador: não é móvel */ } }
  const A = await imp('places/assets.js'), D = {};
  for (const f of ['Club', 'Onsen', 'Shops', 'Dining', 'Mall', 'Food', 'Super', 'Nightclub', 'School', 'Hospital', 'UC', 'UB']) { if (!existsSync(path.join(PUB, `places/assets${f}.js`))) continue; const m = await imp(`places/assets${f}.js`), v = Object.entries(m).find(([k, x]) => /_DEFS$/.test(k) && x)?.[1] || Object.values(m).find(x => x && typeof x === 'object' && Object.values(x)[0]?.build); if (v) Object.assign(D, v); }
  A.registerPlaces(D); return imp('engine/primitives.js');
}
/** Altura da malha embaixo de um ponto: { of(prop) → { o, b }, down(prop, x, z, yTopo, alcance) → [y…] } */
export function meshes(P) {
  const cache = new Map(), ray = new THREE.Raycaster(), D = new THREE.Vector3(0, -1, 0);
  const of = e => { const k = e.primitive + JSON.stringify(e.params || {}); let g = cache.get(k); if (g !== undefined) return g; let o = null; try { o = P.buildPrimitive(e.primitive, e.params || {})?.object; } catch { } g = null; if (o) { o.updateMatrixWorld(true); o.traverse(q => { for (const m of [].concat(q.material || [])) m.side = THREE.DoubleSide; }); g = { o, b: new THREE.Box3().setFromObject(o) }; if (g.b.isEmpty()) g = null; } cache.set(k, g); return g; };
  const mat = e => new THREE.Matrix4().compose(new THREE.Vector3(...e.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e.rotation || [0, 0, 0]))), new THREE.Vector3(...(e.scale || [1, 1, 1])));
  const down = (e, x, z, y, far = 80) => { const g = of(e); if (!g) return []; const m = mat(e), inv = m.clone().invert(); ray.set(new THREE.Vector3(x, y, z).applyMatrix4(inv), D.clone().transformDirection(inv)); ray.far = far; return ray.intersectObject(g.o, true).map(h => h.point.applyMatrix4(m).y); };
  const reach = e => { const g = of(e); return g ? Math.max(Math.abs(g.b.min.x), Math.abs(g.b.max.x), Math.abs(g.b.min.z), Math.abs(g.b.max.z)) * 1.42 * Math.max(...(e.scale || [1, 1, 1])) : 0; };
  /** Grade de props por célula de `c` metros. */
  const grid = (props, c, max) => { const m = new Map(); for (const e of props) { const r = reach(e); if (!(r > 0 && r < max)) continue; for (let i = Math.floor((e.position[0] - r) / c); i <= Math.floor((e.position[0] + r) / c); i++) for (let j = Math.floor((e.position[2] - r) / c); j <= Math.floor((e.position[2] + r) / c); j++) { const k = i + ',' + j; (m.get(k) || m.set(k, []).get(k)).push(e); } } return (x, z) => m.get(Math.floor(x / c) + ',' + Math.floor(z / c)) || []; };
  return { of, down, grid };
}
/** Relevo como o jogo desenha: ladrilhos de 8 bits, interpolação bilinear (engine/terrain). */
export function terrainAt(ents) {
  const t = ents.find(e => e.kind === 'terrain'); if (!t?.res || !Object.keys(t.tiles || {}).length) return () => 0;
  const R = t.res, step = t.size / (R - 1), minX = t.center[0] - t.size / 2, minZ = t.center[1] - t.size / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R).fill(-hO / hR);
  for (const [key, tl] of Object.entries(t.tiles)) { if (!tl.h) continue; const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let q = 0; q < 1024; q++) { const i = ti * 32 + q % 32, j = tj * 32 + (q >> 5); if (i < R && j < R) H[j * R + i] = hb[q] / 255; } }
  return (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), u = fx - i, v = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return hO + hR * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v); };
}
```

### `tools/qa/tests/y9_f3a_spawn_node.mjs`
```js
// V9 F3A (3.1): validador de nascimento em TODOS os mapas, estilos, formatos e tamanhos, com a malha real dos objetos. Node puro.
//   node tests/y9_f3a_spawn_node.mjs [sementes=1,2] [regex de tipos]        OLD=1 → código de 126c3ed (tem que FALHAR)
// A3 paciente só em quarto/recepção (piso interno do próprio prédio) e equipe fora de cima dos leitos · A4 um NPC por lugar ·
// A5 comida e mesa posta sobre o tampo · A6 soldado em pé no chão (±12 cm).
import { loadGen, loadPrims, gen, meshes, terrainAt, imp } from './y9_f3a_lib.mjs';
const seeds = (process.argv[2] || '1,2').split(',').map(Number), only = process.argv[3] && new RegExp(process.argv[3]);
const M = meshes(await loadPrims()), G = await loadGen(), T0 = Date.now();
const N = { mapas: 0, erros: 0, pacientes: 0, equipe: 0, sentados: 0, loucas: 0, soldados: 0 }, F = {};
const bad = (k, ex) => { const f = F[k] ??= { n: 0, ex }; f.n++; };
const inBox = (p, x, z, hw, hd) => { const r = p.rotation?.[1] || 0, c = Math.cos(r), s = Math.sin(r), dx = x - p.position[0], dz = z - p.position[2]; return Math.abs(dx * c - dz * s) <= hw && Math.abs(dx * s + dz * c) <= hd; };
const OUT = /Calçada|Rua|Pátio|Praça|Estacion|Laje|Telhado|Terraço/i;
const BED = { 'pack:hospital-bed': [0.42, 0.95], 'pack:bed-medieval': [0.6, 0.95], 'pack:stretcher': [0.28, 0.9], 'pack:operating-table': [0.28, 0.9] };
const GUARD = /guarda|vigia|arqueiro|sentinela|sir |cavaleir|soldad|escudeir|sargento|cabo/i;
const TW = /^pack:(food-|table-setting)/;

// corredor = vão de 3 m entre paredes (medido em 'hospital', onde a planta diz o tipo da sala: todo corredor tem 3,0 m; nenhum quarto tem menos de 3,5). Vale em cidade, onde a planta não vem junto.
const cache = new WeakMap();
const barrier = (E, t) => { let m = cache.get(E); if (!m) { m = new Map(); for (const e of E) if (e.a && e.b && /^(wall|door|window)$/.test(e.kind)) { const l = m.get(e.groupId) || m.set(e.groupId, []).get(e.groupId); l.push(e); } cache.set(E, m); } const y = t.position[1]; return (m.get(t.groupId) || []).filter(e => { const b = e.bottom ?? 0; return b < y + 1.6 && b + (e.kind === 'wall' ? e.height ?? 3 : 2) > y + 0.2; }); };
const span = (E, t) => { const [x, , z] = t.position, B = barrier(E, t); let n = null, nd = 1e9; for (const s of B) { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l2 = dx * dx + dz * dz || 1e-9, k = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l2)), d = Math.hypot(s.a[0] + dx * k - x, s.a[1] + dz * k - z); if (d < nd) { nd = d; n = [dx / Math.sqrt(l2), dz / Math.sqrt(l2)]; } } if (!n) return [99, 99];
  const ray = (ux, uz) => { let m = 60; for (const s of B) { const ex = s.b[0] - s.a[0], ez = s.b[1] - s.a[1], D = ux * ez - uz * ex; if (Math.abs(D) < 1e-9) continue; const qx = s.a[0] - x, qz = s.a[1] - z, r = (qx * ez - qz * ex) / D, u = (qx * uz - qz * ux) / D; if (r > 0 && r < m && u > -0.05 && u < 1.05) m = r; } return m; };
  return [ray(n[0], n[1]) + ray(-n[0], -n[1]), ray(-n[1], n[0]) + ray(n[1], -n[0])].sort((a, b) => a - b); };
function check(m, tag) {
  const E = m.entities, by = new Map(E.map(e => [e.id, e])), props = E.filter(e => e.kind === 'prop' && e.primitive && e.position), toks = E.filter(e => e.kind === 'token' && e.position);
  // A3
  const floors = new Map(); for (const f of props) if (f.primitive === 'floor') (floors.get(f.groupId) || floors.set(f.groupId, []).get(f.groupId)).push(f);
  const beds = props.filter(p => BED[p.primitive]);
  for (const t of toks) {
    const [x, y, z] = t.position;
    if (t.npc?.role === 'patient') { N.pacientes++; const inn = (floors.get(t.groupId) || []).filter(f => Math.abs(f.position[1] - y) < 0.35 && inBox(f, x, z, (f.params.w || 1) / 2, (f.params.d || 1) / 2)); const rm = (m.building?.rooms || []).filter(r => (r.L ?? 0) === (t.level ?? 0) && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1); if (!inn.some(f => !OUT.test(f.name || '') && !/corredor/i.test(f.name || '') && !f.outdoor) || span(E, t)[0] < 3.2 || (rm.length && rm.every(r => /corridor|stock|admin|stairs/.test(r.type)))) bad('A3 paciente fora de quarto/recepção', `${tag} ${t.name} (${t.position}) piso: ${inn.map(f => f.name).join('+') || 'nenhum'} ${rm.map(r => r.type)} vão ${span(E, t)[0].toFixed(1)} m`); }
    if (t.clinic && !t.furniture && !/^horror/.test(tag)) { // cidade de terror entorta os móveis depois, de propósito
      N.equipe++; if (beds.some(b => Math.abs(b.position[1] - y) < 1 && inBox(b, x, z, ...BED[b.primitive]))) bad('A3 equipe em pé dentro do leito', `${tag} ${t.npc?.role} (${t.position})`); }
  }
  // A4
  const S = toks.filter(t => t.furniture || t.pose === 'sit'), used = new Map(), cell = new Map(); N.sentados += S.length;
  for (const t of S) {
    const f = t.furniture; if (f && !f.id) bad('A4 móvel sem id', `${tag} ${t.name}`); if (f?.id && !by.has(f.id)) bad('A4 móvel não existe', `${tag} ${t.name}`);
    if (f?.id && f.slot != null) { const k = f.id + '|' + f.slot; if (used.has(k)) bad('A4 mesmo lugar (id+slot)', `${tag} ${used.get(k)} + ${t.name}`); used.set(k, t.name); }
    const cx = Math.floor(t.position[0]), cz = Math.floor(t.position[2]);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cell.get((cx + i) + ',' + (cz + j)) || []) if (Math.abs(o.position[1] - t.position[1]) < 1 && Math.hypot(o.position[0] - t.position[0], o.position[2] - t.position[2]) < 0.35) bad('A4 dois sentados a menos de 0,35 m', `${tag} ${o.name} + ${t.name} em ${by.get(f?.id)?.primitive}`);
    const k = cx + ',' + cz; (cell.get(k) || cell.set(k, []).get(k)).push(t);
  }
  // A5
  const tw = props.filter(e => TW.test(e.primitive)); N.loucas += tw.length;
  if (tw.length) {
    const near = M.grid(props.filter(e => !TW.test(e.primitive)), 2, 30);
    for (const e of tw) { const [x, y0, z] = e.position, y = y0 + (e.primitive === 'pack:table-setting' ? 0 : M.of(e)?.b.min.y || 0); let top = null, q0 = null; for (const q of near(x, z)) for (const h of M.down(q, x, z, y + 0.35, 2)) if (top === null || h > top) { top = h; q0 = q; } if (top === null) continue; /* ensopado no chão do acampamento */ if (y - top < -0.012) bad('A5 louça dentro da mesa', `${tag} ${e.primitive} em ${q0.primitive}: ${((y - top) * 100).toFixed(0)} cm`); else if (y - top > 0.02) bad('A5 louça flutuando', `${tag} ${e.primitive} em ${q0.primitive}: ${((y - top) * 100).toFixed(0)} cm`); }
  }
  // A6
  const sol = toks.filter(t => (GUARD.test(t.name || '') || /guard|soldier|knight|sergeant|officer|sniper|heavy|medic$/.test(t.npc?.role || '')) && !t.furniture && !t.vehicleId && !t.mountId && !['sit', 'lie', 'sleep', 'ride', 'drive', 'swim', 'fly'].includes(t.pose)); N.soldados += sol.length;
  if (sol.length) { const near = M.grid(props.filter(e => !TW.test(e.primitive)), 4, 400), gy = terrainAt(E); for (const t of sol) { const [x, y, z] = t.position; let s = gy(x, z); for (const q of near(x, z)) for (const h of M.down(q, x, z, y + 0.6)) if (h > s) s = h; if (y - s > 0.12) bad('A6 soldado flutuando', `${tag} ${t.name} (${t.position}) a ${(y - s).toFixed(2)} m do apoio`); } }
}
for (const T of G.MAP_TYPES) {
  if (only && !only.test(T.id)) continue;
  const V = [{}, ...(T.styles || []).map(s => ({ style: s.id || s })), ...(T.layouts || []).map(l => ({ layout: Array.isArray(l) ? l[0] : l.id || l })), ...(T.id === 'restaurant' ? ['italian', 'japanese', 'chinese', 'mexican', 'brazilian', 'arab', 'modern'].map(culture => ({ culture })) : []), ...(T.id === 'hospital' ? [{ style: 'medieval' }] : []), ...(/village|medieval/.test(T.id) ? [{ relief: 'hills' }, { relief: 'plain' }] : [])];
  for (const size of ['small', 'medium', 'large']) for (const seed of seeds) for (const v of V) { if (Object.keys(v).length && seed !== seeds[0]) continue; const tag = `${T.id}/${size}/${seed}${Object.keys(v).length ? '/' + Object.values(v)[0] : ''}`; let m; try { m = gen(G, T.id, size, seed, v); } catch (e) { N.erros++; bad('mapa não gerou', `${tag}: ${e.message}`); continue; } N.mapas++; check(m, tag); }
}
// A5: a louça que já vem no modelo da mesa também fica sobre o tampo
for (const id of ['restaurant-table', 'round-table', 'low-table']) for (const style of ['modern', 'arab', 'japanese', 'chinese']) {
  const no = M.down({ primitive: 'pack:' + id, params: { style, set: false }, position: [0, 0, 0] }, 0.3, 0.25, 2), top = Math.max(...no), g = M.of({ primitive: 'pack:' + id, params: { style } }); let low = 9;
  g.o.traverse(q => { if (q.isMesh) { q.geometry.computeBoundingBox(); const b = q.geometry.boundingBox.clone().applyMatrix4(q.matrixWorld), wide = b.max.x - b.min.x > 1.05; if (b.min.y > top - 0.05 && !wide) low = Math.min(low, b.min.y); } });
  if (low < top - 0.003) bad('A5 louça do modelo da mesa afundada', `${id} (${style}): ${((low - top) * 100).toFixed(1)} cm`);
}
console.log(JSON.stringify(N), `${((Date.now() - T0) / 1000).toFixed(0)} s`);
for (const [k, f] of Object.entries(F).sort()) console.log('FALHA', k, f.n, '| ex.:', f.ex);
const ok = !Object.keys(F).length && N.mapas > 0; console.log(ok ? 'OK' : 'REPROVADO'); process.exit(ok ? 0 : 1);
```

### `tools/qa/tests/y9_f3a_seat_node.mjs`
```js
// V9 F3A (3.1, A4): regra do assento e trava do servidor. node tests/y9_f3a_seat_node.mjs
import assert from 'node:assert/strict'; import { seatClash, oneSitterPerSeat } from '../../../public/js/shared/seats.js'; import { register } from '../../../server/mods/seats.js';
const t = (id, x, f) => ({ id, name: id, kind: 'token', position: [x, 0, 0], furniture: f });
assert(seatClash(t('a', 0, { id: 'b' }), t('b', 0.1, { id: 'b' })));                         // gerados sem slot, no mesmo ponto
assert(!seatClash(t('a', -0.55, { id: 'b' }), t('b', 0, { id: 'b' })));                      // banco de 3 lugares, vizinhos
assert(seatClash(t('a', 0, { id: 'b', slot: 1 }), t('b', 0.02, { id: 'b' })));               // jogador (com slot) em cima do gerado (sem slot)
assert(seatClash(t('a', 0, { id: 'b', slot: 1 }), t('b', 9, { id: 'b', slot: 1 })) && !seatClash(t('a', 0, { id: 'b', slot: 0 }), t('b', 0, { id: 'b', slot: 1 })));
assert(!seatClash(t('a', 0, { id: 'b', slot: 0 }), t('b', 0, { id: 'b', mode: 'hide-under' })));
const l = [t('a', 0, { id: 'b' }), t('b', 0.02, { id: 'b' }), t('c', 1, { id: 'b' })]; assert.equal(oneSitterPerSeat(l), 1); assert.deepEqual(l.map(x => x.id), ['a', 'c']);
let guard; register({ messageGuards: { push: f => { guard = f; } } }); const room = { state: { scenes: { s: { entities: { a: t('a', 0, { id: 'b' }), j: t('j', 3, null) } } } } }, sit = p => guard({}, room, { t: 'entity.update', sceneId: 's', id: 'j', changes: { position: [p, 0, 0], furniture: { id: 'b', slot: 1 } } });
assert.throws(() => sit(0.05), /ocupado/); assert.doesNotThrow(() => sit(0.6)); console.log('OK');
```

### `tools/qa/tests/y9_f3a_route_node.mjs`
```js
// V9 F3A (3.1): rotas dos NPCs em Node. node tests/y9_f3a_route_node.mjs
import assert from 'node:assert/strict'; import { loadGen, gen, imp } from './y9_f3a_lib.mjs';
const { findRoute, fleeRoute, freeLen, along, trip } = await imp('shared/npcRoute.js'); const { SegGrid } = await imp('shared/segGrid.js'); const { rectSegments, sweepCircle } = await imp('shared/geometry.js'); const { propOBB } = await imp('build/validate.js');
const box = (id, cx, cz, w, d) => rectSegments(cx, cz, w / 2, d / 2, 0, { id, bottom: 0, top: 1, move: true }), G1 = s => new SegGrid(s, { cell: 4, filter: q => q.move });
// 1) contorna a mesa, não encosta em nada, comprimento razoável; 2) sala fechada → null; 3) objeto novo no caminho → freeLen acusa
const g = G1([...box('mesa', 3, 0, 1.6, 3), ...box('caixa', 3, 3, 1, 1)]), R = findRoute(g, [0, 0], [6, 0]); assert(R && R.len > 6.5 && R.len < 9 && freeLen(g, R.pts) === Infinity);
const w = (a, b) => ({ id: 'p' + a + b, a, b, bottom: 0, top: 3, thickness: 0.2, move: true }), room = [w([-2, -2], [2, -2]), w([2, -2], [2, 2]), w([2, 2], [-2, 2]), w([-2, 2], [-2, -2])]; assert.equal(findRoute(G1(room), [0, 0], [6, 0]), null);
const half = R.len / 2, o = along(R, half), f = freeLen(G1([...g.segs, ...box('nova', o.x, o.z, 0.6, 0.6)]), R.pts); assert(f < half && f > half - 1.5, `freeLen ${f}`);
// 4) fuga: termina mais longe e não passa rente à ameaça; presa na sala, encosta no canto
const F = fleeRoute(G1([]), [0, 0], [1, 0], { max: 12 }); assert(F && F.len > 10 && Math.hypot(F.pts.at(-1)[0] - 1, F.pts.at(-1)[1]) > 11); const Q = fleeRoute(G1(room), [0, 0], [1.2, 0]); assert(Q && Math.abs(Q.pts.at(-1)[0]) < 1.7);
// 5) velocidade constante fora das rampas (a passada acompanha)
const T = trip(8, 1.1); for (let t = 0.4; t < T.T - 0.4; t += 0.1) assert(Math.abs((T.at(t + 0.01) - T.at(t)) / 0.01 - 1.1) < 1e-6); assert(Math.abs(T.at(T.T) - 8) < 1e-9);
// 6) garçons dos mapas: rota limpa quando existe, e o tempo de cálculo
const G = await loadGen(), segs = E => E.flatMap((e, i) => { e.id ||= 'e' + i; if (e.kind === 'wall' || e.kind === 'window') return [{ id: e.id, a: e.a, b: e.b, bottom: e.bottom ?? 0, top: (e.bottom ?? 0) + (e.kind === 'window' ? 3 : e.height ?? 3), thickness: e.thickness ?? 0.2, move: true }]; if (e.kind === 'door') return e.state === 'locked' ? [{ id: e.id, a: e.a, b: e.b, bottom: e.bottom ?? 0, top: (e.bottom ?? 0) + 2.2, thickness: 0.08, move: true }] : []; const b = e.kind === 'prop' && propOBB(e); return b ? rectSegments(b.cx, b.cz, b.hw, b.hd, b.ry, { id: e.id, bottom: e.position[1], top: e.position[1] + 1.2, move: true }) : []; });
const TB = /^pack:(restaurant-table|table-long|round-table|dining-table|low-table)$/, ms = []; let reta = 0, n = 0, com = 0;
for (const t of ['restaurant', 'city', 'japan-modern', 'cyberpunk']) for (const size of ['small', 'medium']) { const E = gen(G, t, size, 1).entities, gr = G1(segs(E));
  for (const k of E.filter(e => e.kind === 'token' && /^(waiter|barista)$/.test(e.npc?.role || ''))) { const [x, y, z] = k.position, tb = E.filter(e => TB.test(e.primitive || '') && Math.abs(e.position[1] - y) < 0.6 && Math.hypot(e.position[0] - x, e.position[2] - z) < 12 && Math.hypot(e.position[0] - x, e.position[2] - z) > 1.5).slice(0, 6); if (!tb.length) continue; n++; let ok = null;
    for (const b of tb) { const L = Math.hypot(x - b.position[0], z - b.position[2]), to = [b.position[0] + (x - b.position[0]) / L, b.position[2] + (z - b.position[2]) / L]; if (b === tb[0] && sweepCircle(x, z, to[0], to[1], 0.25, gr.near(x, z, to[0], to[1], 1, []), y, y + 1.7).blocked) reta++; const t0 = performance.now(); ok = findRoute(gr, [x, z], to, { y, goalR: 1 }); ms.push(performance.now() - t0); if (ok) break; }
    if (!ok) continue; com++; const first = Math.hypot(ok.pts[1][0] - x, ok.pts[1][1] - z) < 1.3 ? 2 : 1; assert.equal(freeLen(gr, ok.pts, { y }, first), Infinity, `${t}/${size} ${k.name}`); } }
ms.sort((a, b) => a - b); console.log({ garcons: n, linhaRetaBatia: reta, comRota: com, ms_p50: +ms[ms.length >> 1].toFixed(2), ms_p95: +ms[Math.floor(ms.length * 0.95)].toFixed(2), ms_max: +ms.at(-1).toFixed(2) }); assert(com / n >= 0.75); assert(ms[Math.floor(ms.length * 0.95)] < 8);
console.log('OK');
```

### `tools/qa/tests/y9_f3a_react_node.mjs`
```js
// V9 F3A (3.1, A1): regras da reação no servidor, com relógio e sorteio injetados. node tests/y9_f3a_react_node.mjs
import { register } from '../../../server/mods/npcReact.js'; import assert from 'node:assert/strict';
let T = 1e6; const now = () => T; const log = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mk = () => { const sent = [], bc = []; const player = { user: { id: 'u1', role: 'player' }, joinedAt: 2, name: 'P' }, player2 = { user: { id: 'u2', role: 'player' }, joinedAt: 3 }, gm = { user: { id: 'g', role: 'gm' }, joinedAt: 1 };
  const ents = { pj: { id: 'pj', kind: 'token', ownerIds: ['u1'], position: [1, 0, 0], stats: { hp: { value: 5, max: 10 } }, name: 'Ana' } };
  const room = { clients: new Set([player, player2, gm]), state: { id: 'r', activeSceneId: 's', settings: {}, combat: { active: false }, actors: {}, users: { u1: { role: 'player' }, u2: { role: 'player' }, g: { role: 'gm' } }, scenes: { s: { id: 's', entities: ents } } } };
  const hooks = [], open = []; const set = (e, ch) => { for (const [k, v] of Object.entries(ch)) { if (k.includes('.')) { const [a, b] = k.split('.'); (e[a] ??= {})[b] = v; } else e[k] = v; } };
  const api = { handlers: { drag() { return 'drag'; } }, broadcast: (r, m, fn) => bc.push(fn ? fn(player2) : m), send: (c, m) => sent.push([c, m]), isGM: c => c.user.role === 'gm', ownsEntity: (c, r, e) => (e.ownerIds || []).includes(c.user.id), canSeeEntity: (c, e) => !e.hidden || c.user.role === 'gm', applyEntityChanges: (c, r, sid, e, ch) => { set(e, structuredClone(ch)); log.push([e.id, ch]); for (const h of hooks) h(c, r, sid, e, ch); }, sendActorChange() { }, entityChangeHooks: hooks, roomOpenHooks: open, clone: structuredClone, scheduleSave() { }, postSystem: (r, t) => bc.push({ chat: t }) };
  const M = register(api, { rnd, now, timers: false }); return { api, M, room, ents, sent, bc, player, player2, gm, hooks, open }; };
const npc = (W, id, role, x = 0, z = 0, extra = {}) => (W.ents[id] = { id, kind: 'token', npc: { role }, position: [x, 0, z], name: id, ...extra });
// cliente executor de mentira: responde com linha reta (fuga: afasta 8 m; perseguição: até 0,9 m do alvo)
const answer = W => { while (W.sent.length) { const [c, m] = W.sent.shift(); if (m.t !== 'npc.react.ask') continue; if (W.route) { const pts = W.route(m); if (pts !== undefined) { W.last = W.api.handlers['npc.react.path'](c, W.room, { sceneId: 's', id: m.id, n: m.n, pts }); continue; } } const p = W.ents[m.id].position, th = m.threat, d = Math.hypot(p[0] - th[0], p[2] - th[2]) || 1, ux = (p[0] - th[0]) / d, uz = (p[2] - th[2]) / d; const L = m.mode === 'away' ? Math.min(8, m.max) : -(d - 0.9); if (Math.abs(L) < 0.2) continue; W.last = W.api.handlers['npc.react.path'](c, W.room, { sceneId: 's', id: m.id, n: m.n, pts: [p.slice(), [p[0] + ux * L, 0, p[2] + uz * L]] }); } };
const go = (W, ms) => { for (let t = 0; t < ms; t += 250) { T += 250; W.M.tick(); answer(W); } };
const hit = (W, id, kind = 'slap', c = W.player) => { const r = W.api.handlers['npc.provoke'](c, W.room, { sceneId: 's', id, by: 'pj', kind }); return r; };
// 1) as quatro reações aparecem e o sorteio segue o perfil
{ const C = {}; for (const role of ['customer', 'guard', 'child', 'noble']) { C[role] = {}; for (let i = 0; i < 400; i++) { const W = mk(); npc(W, 'n', role); const r = hit(W, 'n'); C[role][r.k] = (C[role][r.k] || 0) + 1; } } console.log(C); assert.equal(Object.keys(C.customer).length, 4); assert(!C.guard.flee && !C.child.counter); }
// 2) fuga: anda, longe, depois volta ao lugar e senta de novo
{ const W = mk(); W.ents.cad = { id: 'cad', kind: 'prop', position: [0, 0, 0] }; const n = npc(W, 'n', 'customer', 0, 0, { npcReact: 'flee', pose: 'sit', furniture: { id: 'cad', kind: 'chair' }, facing: 1 }); const r = hit(W, 'n'); assert.equal(r.k, 'flee'); answer(W); assert.equal(n.pose, null); assert.equal(n.furniture, null); go(W, 1000); const x1 = n.position[0]; go(W, 3000); console.log('fuga', x1, n.position, n.react); assert(x1 < -2 && Math.hypot(n.position[0] - 1, n.position[2]) > 8); W.ents.pj.position = [30, 0, 0]; go(W, 45000); console.log('volta', n.position, n.pose, n.furniture, n.react, W.M.live.size); assert.deepEqual(n.position, [0, 0, 0]); assert.equal(n.pose, 'sit'); assert.equal(n.react, null); assert.equal(W.M.live.size, 0); }
// 3) contra-ataque: chega, bate até 3 vezes e nunca passa de 1 PV
{ const W = mk(); npc(W, 'n', 'guard', 6, 0, { npcReact: 'counter' }); W.api.handlers['npc.provoke'](W.player, W.room, { sceneId: 's', id: 'n', by: 'pj', kind: 'hit' }); answer(W); go(W, 9000); const s = W.bc.filter(m => m?.fx?.type === 'act.strike').length; console.log('golpes', s, 'PV', W.ents.pj.stats.hp.value); assert(s >= 1 && s <= 3); assert(W.ents.pj.stats.hp.value >= 1); go(W, 60000); assert.equal(W.M.live.size, 0); }
// 4) perseguição segue quem anda e desiste
{ const W = mk(); const n = npc(W, 'n', 'butcher', 3, 0, { npcReact: 'chase' }); hit(W, 'n'); answer(W); for (let i = 0; i < 24; i++) { W.ents.pj.position = [1 - i * 0.6, 0, 0]; go(W, 250); } console.log('persegue', n.position, W.ents.pj.position); assert(n.position[0] < -6); go(W, 60000); assert.equal(W.M.live.size, 0); assert.equal(n.react, null); }
// 5) recusas
{ const W = mk(); const n = npc(W, 'n', 'customer', 0, 0, { npcReact: 'flee' }); assert.throws(() => hit(W, 'n', 'slap', W.player2)); W.room.state.combat.active = true; assert.equal(hit(W, 'n').k, 'face'); W.room.state.combat.active = false; T += 5000; n.ownerIds = ['u2']; assert.equal(hit(W, 'n').ok, false); n.ownerIds = []; n.pose = 'dead'; assert.equal(hit(W, 'n').ok, false); n.pose = null; n.npcReact = 'off'; assert.equal(hit(W, 'n').ok, false); n.npcReact = 'flee'; W.room.state.settings.npcReact = { on: false }; assert.equal(hit(W, 'n').ok, false); W.room.state.settings = {}; n.vehicleId = 'v'; assert.equal(hit(W, 'n').k, 'face'); n.vehicleId = null; n.position = [20, 0, 0]; T += 5000; assert.equal(hit(W, 'n').ok, false); }
// 6) parede no meio: caminho recusado, fica no lugar encarando; mestre arrasta: solta na hora; combate no meio: para
{ const W = mk(); W.ents.w = { id: 'w', kind: 'wall', a: [-2, -5], b: [-2, 5], height: 3 }; const n = npc(W, 'n', 'customer', 0, 0, { npcReact: 'flee' }); hit(W, 'n'); answer(W); assert.equal(W.last.ok, false); assert.deepEqual(n.position, [0, 0, 0]); delete W.ents.w; T += 2000; hit(W, 'n'); answer(W); go(W, 500); assert(n.react?.pts); W.api.handlers.drag(W.gm, W.room, { sceneId: 's', id: 'n' }); assert.equal(n.react, null); assert.equal(W.M.live.size, 0); T += 2000; assert.equal(hit(W, 'n').k, 'face'); T += 11000; n.position = [0, 0, 0]; hit(W, 'n'); answer(W); go(W, 500); W.room.state.combat.active = true; go(W, 250); assert.equal(n.react, null); }
// 7) teto de NPCs ao mesmo tempo, executor que não responde, limpeza ao abrir a sala
{ const W = mk(); let mv = 0; for (let i = 0; i < 12; i++) { npc(W, 'n' + i, 'customer', 0, i * 0.1, { npcReact: 'flee' }); if (hit(W, 'n' + i).k === 'flee') mv++; } assert.equal(mv, 8); W.sent.length = 0; for (let i = 0; i < 12; i++) { T += 250; W.M.tick(); } assert.equal(W.M.live.size, 0); W.ents.n0.react = { k: 'flee' }; W.open[0](W.room); assert(!W.ents.n0.react); }
// 8) quantas mensagens por fuga
{ const W = mk(); npc(W, 'n', 'customer', 0, 0, { npcReact: 'flee' }); log.length = 0; hit(W, 'n'); answer(W); W.ents.pj.position = [30, 0, 0]; go(W, 60000); console.log('gravacoes na fuga+volta', log.length); assert(log.length <= 6); }
// 9) empurrão em quem está sentado: levanta, reage, volta e SENTA de novo; empurrão repetido dentro do intervalo não desloca
{ const W = mk(); W.ents.cad = { id: 'cad', kind: 'prop', position: [0, 0, 0] }; const n = npc(W, 'n', 'customer', 0, 0, { npcReact: 'flee', pose: 'sit', furniture: { id: 'cad', kind: 'chair', slot: 0 }, facing: 1 }); const shove = push => W.api.handlers['npc.provoke'](W.player, W.room, { sceneId: 's', id: 'n', by: 'pj', kind: 'shove', push });
  assert.equal(shove([-1.1, 0, 0]).k, 'flee'); assert.deepEqual(n.position, [-1.1, 0, 0]); assert.equal(n.pose, null); shove([-2.2, 0, 0]); assert.deepEqual(n.position, [-1.1, 0, 0]); answer(W); go(W, 1000); W.ents.pj.position = [30, 0, 0]; go(W, 60000); console.log('empurrado voltou', n.position, n.pose); assert.deepEqual(n.position, [0, 0, 0]); assert.equal(n.pose, 'sit'); assert.equal(n.furniture.id, 'cad'); assert.equal(n.facing, 1);
  const w = npc(W, 'm', 'customer', 0, 5, { npcReact: 'scared' }); W.ents.pj.position = [1, 0, 5]; T += 5000; W.sent.length = 0; assert.equal(W.api.handlers['npc.provoke'](W.player, W.room, { sceneId: 's', id: 'm', by: 'pj', kind: 'shove', push: [-1, 0, 5] }).k, 'scared'); W.sent.length = 0; T += 3000; W.M.tick(); W.ents.pj.position = [30, 0, 0]; for (let i = 0; i < 80; i++) { T += 250; W.M.tick(); W.sent.length = 0; } assert.deepEqual(w.position, [0, 0, 5], 'sem resposta do cliente, volta sozinho'); assert.equal(W.M.live.size, 0); }
// 10) rota em L com replanejamento no 1º trecho: a volta só passa por onde ele andou
{ const W = mk(); W.ents.pj.position = [20, 0, 0]; const n = npc(W, 'n', 'butcher', 0, 0, { npcReact: 'chase' }); const walked = []; let q = 0;
  W.route = m => { const p = n.position.slice(); return q++ === 0 ? [[0, 0, 0], [6, 0, 0], [6, 0, 9]] : q === 2 ? [p, [p[0], 0, -5], [p[0] + 4, 0, -5]] : null; };
  W.api.handlers['npc.provoke'](W.player, W.room, { sceneId: 's', id: 'n', by: 'pj', kind: 'hit' }); answer(W); let k = 0; const track = ms => { for (let t = 0; t < ms; t += 50) { T += 50; W.M.tick(); if (n.react?.k !== 'back') walked.push(n.position.slice()); } }; track(1000); W.ents.pj.position = [20, 0, 6]; track(100); answer(W); assert(q === 2, 'replanejou'); track(1500); W.ents.pj.position = [90, 0, 0]; W.route = () => null; let back = null; for (let i = 0; i < 400 && !back; i++) { track(100); answer(W); if (n.react?.k === 'back') back = n.react.pts; }
  console.log('volta em L', back); assert(back?.length >= 3); assert(!back.some(p => p[2] > 0.1 || p[0] > 5.99 && p[2] > -4.9), 'passou pelo trecho não andado'); for (let i = 1; i < back.length; i++) for (let u = 0; u <= 1; u += 0.1) { const x = back[i - 1][0] + (back[i][0] - back[i - 1][0]) * u, z = back[i - 1][2] + (back[i][2] - back[i - 1][2]) * u; assert(walked.some(p => Math.hypot(p[0] - x, p[2] - z) < 0.6), `ponto nunca andado ${x},${z}`); }
  // provocado de novo no meio da volta: o que falta vira o rastro
  track(700); const mid = n.position.slice(); W.ents.pj.position = [mid[0] + 1, 0, mid[2]]; n.npcReact = 'flee'; W.route = m => (m.mode === 'away' ? [n.position.slice(), [n.position[0], 0, n.position[2] - 3]] : null); T += 2000; hit(W, 'n'); answer(W); W.ents.pj.position = [90, 0, 0]; go(W, 60000); assert.deepEqual(n.position, [0, 0, 0]); assert.equal(W.M.live.size, 0); }
// 11) garçom desenhado a 6 m do balcão: sai de onde está e a volta pede caminho; sem caminho, segue o serviço
{ const W = mk(); W.ents.pj.position = [6, 0, 1]; const n = npc(W, 'n', 'waiter', 0, 0, { npcReact: 'flee' }), modes = []; W.route = m => { modes.push(m.mode); return m.mode === 'home' ? [n.position.slice(), [3, 0, -4], [0.4, 0, 0]] : [[6, 0, 0], [6, 0, -8]]; }; hit(W, 'n'); answer(W); assert.equal(W.last.ok, true); W.ents.pj.position = [90, 0, 0]; go(W, 60000); console.log('garçom', modes, n.position); assert.deepEqual(modes, ['away', 'home']); assert.deepEqual(n.position, [0, 0, 0]);
  W.route = () => null; W.ents.pj.position = [6, 0, 1]; hit(W, 'n'); answer(W); assert.equal(n.react, null); assert.equal(W.M.live.size, 0); }
// 12) quem é NPC: aliado posto na mão reage; inimigo da biblioteca e criatura de guerra só com reação escolhida; monstro nunca
{ const W = mk(); const put = (id, x) => { npc(W, id, 'x', 0, 0, x); delete W.ents[id].npc; return W.ents[id]; }; put('a', { disposition: 'friendly' }); put('b', { disposition: 'hostile' }); put('c', { disposition: 'hostile', npcReact: 'counter' }); put('d', { disposition: 'hostile', npcReact: 'flee', monster: { id: 'orc' } }); assert(hit(W, 'a').ok); assert(!hit(W, 'b').ok); assert.equal(hit(W, 'c').k, 'counter'); assert(!hit(W, 'd').ok); }
console.log('OK');
```

### `tools/qa/tests/y9_f3a_react_srv.mjs`
```js
// V9 F3A (3.1, A1/A4): servidor de verdade (processo próprio, dados à parte), mestre + 2 jogadores por WebSocket. node tests/y9_f3a_react_srv.mjs [porta=3510]
// Obs.: ids enviados com menos de ~8 letras são trocados pelo servidor.
import { WebSocket } from 'ws'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), DATA = mkdtempSync(path.join(tmpdir(), 'f3a-')), PORT = +(process.argv[2] || 3510), srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), VTT_DATA: DATA }, stdio: ['ignore', 'pipe', 'pipe'] }); let slog = ''; srv.stdout.on('data', d => slog += d); srv.stderr.on('data', d => slog += d);
const sleep = ms => new Promise(r => setTimeout(r, ms)); const bye = c => { srv.kill(); console.log(slog.split('\n').filter(l => /falhou|Error/.test(l)).join('\n').slice(0, 900)); process.exit(c); };
process.on('uncaughtException', e => { console.log('ERRO', e.message, e.stack.split('\n')[1]); bye(1); }); process.on('unhandledRejection', e => { console.log('ERRO', e?.message, e?.stack?.split('\n')[1]); bye(1); });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/rooms`)).ok) break; } catch { } await sleep(250); }
const { id: rid } = await (await fetch(`http://localhost:${PORT}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'F3A', gmPassword: 'gm123' }) })).json();
async function conn(name, gm) { const ws = new WebSocket(`ws://localhost:${PORT}/ws`), P = new Map(), msgs = []; let w, n = 0, on = null; ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') w = m; else if (m.t === 'ack') { P.get(m.rid)?.(m); P.delete(m.rid); } else { msgs.push(m); on?.(m); } }); await new Promise(r => ws.once('open', r)); ws.send(JSON.stringify({ t: 'hello', roomId: rid, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) })); while (!w) await sleep(10); return { w, msgs, onmsg: f => { on = f; }, req: (t, p) => new Promise(r => { const id = 'q' + ++n; P.set(id, r); ws.send(JSON.stringify({ t, rid: id, ...p })); setTimeout(() => r({ ok: false, error: 'timeout' }), 5000).unref(); }) }; }
const G = await conn('Mestre', true), A = await conn('Ana'), B = await conn('Beto'), s = G.w.state.activeSceneId, pid = A.w.user.id;
const cr = await G.req('entity.create', { sceneId: s, entities: [{ kind: 'token', id: 'f3aHero1', name: 'Ana', position: [1, 0, 0], ownerIds: [pid] }, { kind: 'prop', id: 'f3aChair1', primitive: 'pack:chair-wood', position: [0, 0, 0] }, { kind: 'token', id: 'f3aCli01', name: 'Cliente', position: [0, 0, 0], npc: { role: 'customer' }, npcReact: 'flee', pose: 'sit', furniture: { id: 'f3aChair1', kind: 'chair' } }, { kind: 'token', id: 'f3aGua01', name: 'Guarda', position: [4, 0, 2], npc: { role: 'guard' }, npcReact: 'counter' }] }); assert(cr.ok, JSON.stringify(cr));
let asks = { G: 0, A: 0, B: 0 };
for (const [k, c] of Object.entries({ G, A, B })) c.onmsg(m => { if (m.t !== 'npc.react.ask') return; asks[k]++; const p = m.id === 'f3aCli01' ? [0, 0, 0] : (c.p2 || [4, 0, 2]), th = m.threat, d = Math.hypot(p[0] - th[0], p[2] - th[2]) || 1, L = m.mode === 'away' ? 10 : -(d - 0.9), q = [p[0] + (p[0] - th[0]) / d * L, 0, p[2] + (p[2] - th[2]) / d * L]; if (m.id === 'f3aGua01') c.p2 = q; c.req('npc.react.path', { sceneId: s, id: m.id, n: m.n, pts: [p, q] }).then(r => { c.last = r; }); });
// assento ocupado (jogador tenta sentar na cadeira do cliente gerado)
const occ = await A.req('entity.update', { sceneId: s, id: 'f3aHero1', changes: { position: [0, 0, 0.04], pose: 'sit', furniture: { id: 'f3aChair1', slot: 0 } } }); console.log('sentar em cima:', occ.ok, occ.error);
assert(!occ.ok);
const no = await B.req('npc.provoke', { sceneId: s, id: 'f3aCli01', by: 'f3aHero1', kind: 'slap' }); console.log('outro jogador:', no.ok, no.error); assert(!no.ok);
const r1 = await A.req('npc.provoke', { sceneId: s, id: 'f3aCli01', by: 'f3aHero1', kind: 'slap' }); console.log('tapa:', JSON.stringify(r1.data ?? r1)); await sleep(3500);
const seen = c => c.msgs.filter(m => m.t === 'entity.updated' && m.id === 'f3aCli01').map(m => Object.keys(m.changes).join('+')); console.log('Beto recebeu', seen(B)); assert(B.msgs.some(m => m.id === 'f3aCli01' && m.changes?.react?.pts)); assert.deepEqual(asks, { G: 0, A: 1, B: 0 });
const late = await conn('Tarde', true); console.log('quem entra depois ve', late.w.state.scenes[s].entities.f3aCli01.position); assert(late.w.state.scenes[s].entities.f3aCli01.position[0] < -8);
const r2 = await A.req('npc.provoke', { sceneId: s, id: 'f3aGua01', by: 'f3aHero1', kind: 'hit' }); console.log('golpe no guarda:', JSON.stringify(r2.data ?? r2)); await sleep(6500); const chat = B.msgs.filter(m => m.t === 'chat.message').map(m => m.message.text); console.log(chat); assert(chat.some(t => /revidou/.test(t))); assert(B.msgs.some(m => m.t === 'fx' && m.fx?.type === 'act.strike' && m.fx.a === 'f3aGua01'));
await G.req('token.move', { sceneId: s, id: 'f3aCli01', position: [5, 0, 5] }); await sleep(400); const f = await conn('Fim', true); const n1 = f.w.state.scenes[s].entities.f3aCli01; console.log('mestre moveu:', n1.position, n1.react); assert.deepEqual(n1.position, [5, 0, 5]); assert(!n1.react);
console.log('OK servidor real'); bye(0);
```

### `tools/qa/tests/y9_f3a_walk_node.mjs`
```js
// V9 F3A (3.1, A2): o garçom (mods/npcWalkers.js de verdade, com tela de mentira) nunca salta, nunca atravessa e a passada segue os metros. node tests/y9_f3a_walk_node.mjs
import { registerHooks } from 'node:module'; import assert from 'node:assert/strict';
const STUB = { 'tokenView.js': 'export const registerTokenAddon = a => { globalThis.__addon = a; };', 'handProps.js': 'export const SVC_HELD = {};' };
registerHooks({ load(url, ctx, next) { const k = /npcWalkers|\/shared\//.test(url) ? null : Object.keys(STUB).find(f => url.split('?')[0].endsWith('/' + f)); return k ? { format: 'module', shortCircuit: true, source: STUB[k] } : next(url, ctx); } });
const { imp } = await import('./y9_f3a_lib.mjs'), { rectSegments, sweepCircle } = await imp('shared/geometry.js'), { install } = await imp('mods/npcWalkers.js'), { along } = await imp('shared/npcRoute.js');
const box = (id, cx, cz, w, d) => rectSegments(cx, cz, w / 2, d / 2, 0, { id, bottom: 0, top: 1, move: true });
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } });
let T = 1e9, clock = 0; const on = {}, DT = 1 / 60;
const world = { segs: [...box('mesa', 6, 0, 1.6, 1), ...box('sofa', 3, 0, 1, 2)] }, ents = { mesa: { id: 'mesa', kind: 'prop', primitive: 'pack:restaurant-table', position: [6, 0, 0] } };
const view = { e: { id: 'g1', kind: 'token', npc: { role: 'waiter' }, collider: { radius: 0.25, height: 1.7 } }, targetPos: V(), root: { position: V(), rotation: V() }, model: {} };
const app = { socket: { serverNow: () => T }, store: { scene: { entities: ents } }, social: { animFor: () => null }, scenes: { on: (k, f) => { on[k] = f; }, tokens: () => [view], isDead: () => false }, physics: { near: (x, z, r, out = []) => { out.length = 0; out.push(...world.segs); return out; } } };
install(app); const cam = { position: V(0, 5, 5) };
let last = [0, 0], maxV = 0, walked = 0, clip0 = 0, dentro = 0, far = 0;
const frame = () => { T += DT * 1000; clock += DT; view.root.position.set(0, 0, 0); const h0 = view._walk?.h; globalThis.__addon.tick(view, DT, clock, cam); const p = [view.root.position.x, view.root.position.z], d = Math.hypot(p[0] - last[0], p[1] - last[1]); maxV = Math.max(maxV, d / DT); walked += d; last = p; far = Math.max(far, Math.hypot(...p)); for (const s of world.segs) { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], k = Math.min(1, Math.max(0, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(s.a[0] + dx * k - p[0], s.a[1] + dz * k - p[1]) < 0.18) dentro++; } return d; };
const run = s => { for (let i = 0; i < s * 60; i++) frame(); }, until = (f, s = 90) => { for (let i = 0; i < s * 60; i++) { frame(); if (f()) return true; } return false; };
const LIM = 1.1 * 1.3 + 0.9, ok = m => { assert(maxV <= LIM, `${m}: andou a ${maxV.toFixed(1)} m/s num quadro`); assert.equal(dentro, 0, m); console.log('ok', m, `máx. ${maxV.toFixed(2)} m/s`); maxV = 0; }; // 0,9 = balanço lateral girando nas viradas (até 1,5 cm por quadro); salto daria dezenas de m/s
const w = () => view._walk, atTable = () => w().r && w().s > w().r.R.len - 0.02, atBar = () => w().r && w().s === 0;
run(60); assert(far > 4, 'não andou'); ok('dois ciclos livres');
// a passada segue os metros: 1,35 m por ciclo do clipe (16 quadros a 13 q/s)
assert(until(() => w().walking && w().s > 1)); { const m0 = w().m, c0 = view._walkOut.t; run(1); assert(Math.abs((view._walkOut.t - c0) / (16 / 13) - (w().m - m0) / 1.35) < 1e-6); assert(w().m > m0 + 0.9); }
// caixa posta no caminho com ele NA MESA: volta só até a caixa e espera; quando ela sai, volta andando
assert(until(atTable)); const half = w().r.R.len / 2, mid = along(w().r.R, half); world.segs.push(...box('caixa', mid.x, mid.z, 0.8, 0.8)); let min = 99; until(() => { min = Math.min(min, w().s); return false; }, 45); assert(min > half + 0.4 && min < half + 1.2, `não parou na caixa: ${min} (meio ${half})`); ok('caixa com ele na mesa');
world.segs = world.segs.filter(s => s.id !== 'caixa'); assert(until(atBar)); ok('caixa retirada');
// caixa com ele no balcão: escolhe outro caminho; com ele na ida: para antes
assert(until(() => w().walking && w().s > 0.8 && !w().back)); const p2 = w().r.R.pts.at(-1); world.segs.push(...box('cx2', p2[0], p2[1], 0.7, 0.7)); run(40); ok('caixa na ida'); world.segs = world.segs.filter(s => s.id !== 'cx2'); until(atBar);
// reação começa na mesa e termina no balcão: recomeça do balcão, andando. (o salto do começo é do mods/npcReact.js, que assume o corpo)
until(atTable); view.e.react = { k: 'flee' }; run(1); maxV = 0; dentro = 0; view.e.react = null; last = [0, 0]; run(30); ok('depois da reação');
// mesa empurrada: não some do lugar, só troca de rota no balcão
until(() => w().s > 2); ents.mesa.position = [6, 0, 2]; world.segs = [...box('mesa', 6, 2, 1.6, 1), ...box('sofa', 3, 0, 1, 2)]; on['entity.changed'](ents.mesa, { position: 1 }); run(60); ok('mesa empurrada'); assert(Math.abs(w().r.R.pts.at(-1)[1] - 2) < 1.2, 'rota nova');
console.log('OK');
```

### `tools/qa/tests/y9_f3a_react_cli_node.mjs`
```js
// V9 F3A (3.1, A1): mods/npcReact.js (cliente) de verdade, com tela de mentira: calcula o caminho pedido, desenha pelo relógio e solta. node tests/y9_f3a_react_cli_node.mjs
import { registerHooks } from 'node:module'; import assert from 'node:assert/strict';
const STUB = { 'ui/dom.js': 'export const h = (...a) => a; export const contextMenu = (x, y, it) => { globalThis.__menu = it; };', 'actions/util.js': 'export const synth = () => { globalThis.__gritos = (globalThis.__gritos || 0) + 1; };', 'core/util.js': 'export const logLimited = (...a) => { throw a.at(-1); };' };
registerHooks({ load(url, ctx, next) { const k = Object.keys(STUB).find(f => url.split('?')[0].endsWith('/' + f)); return k ? { format: 'module', shortCircuit: true, source: STUB[k] } : next(url, ctx); } });
const { imp } = await import('./y9_f3a_lib.mjs'), { rectSegments, sweepCircle } = await imp('shared/geometry.js'), { install } = await imp('mods/npcReact.js');
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; }, copy(o) { this.set(o.x, o.y, o.z); } }), segs = rectSegments(-3, 0, 0.5, 2, 0, { id: 'mesa', bottom: 0, top: 1, move: true });
const mk = (id, x, z, more) => ({ e: { id, kind: 'token', position: [x, 0, z], collider: { radius: 0.25, height: 1.7 }, ...more }, displayPos: V(x, 0, z), targetPos: V(x, 0, z), root: { position: V(x, 0, z) } });
const views = { n: mk('n', 0, 0, { npc: { role: 'customer' } }), pj: mk('pj', 1, 0, { ownerIds: ['u1'] }), ali: mk('ali', 5, 5, { disposition: 'friendly' }), ini: mk('ini', 6, 5, { disposition: 'hostile' }) };
let T = 1e9; const ev = {}, sk = {}, sent = [];
const app = { store: { viewSceneId: 's', isGM: true, state: { settings: {}, users: { u1: { role: 'player' } } }, entity: id => views[id]?.e, updateEntity: (id, ch) => { sent.push(['update', id, ch]); return Promise.resolve(); } }, scenes: { on: (k, f) => { (ev[k] ||= []).push(f); }, view: id => views[id], surfaceHeightAt: x => (x < -9 ? -2 : 0) }, engine: { elapsed: 0 }, frameHooks: [], contextMenuProviders: [], settingsSections: [], toast() { }, physics: { near: (x, z, r, out = []) => { out.length = 0; out.push(...segs); return out; } }, socket: { serverNow: () => T, on: (k, f) => { sk[k] = f; }, request: (t, m) => { sent.push([t, m]); return Promise.resolve({ ok: true }); } } };
globalThis.addEventListener = () => { }; install(app);
const ask = (mode, threat, by = 'pj') => { sent.length = 0; sk['npc.react.ask']({ sceneId: 's', id: 'n', by, n: 1, k: 'flee', mode, threat, max: 12 }); assert.equal(sent.length, 1); return sent[0][1].pts; };
const clean = pts => pts.slice(1).every((p, i) => !sweepCircle(pts[i][0], pts[i][2], p[0], p[2], 0.23, segs, 0, 1.7).blocked);
const away = ask('away', [1, 0, 0]); assert(away.length >= 2 && clean(away)); assert(away.every(p => p[0] > -9.6), 'parou antes do buraco'); console.log('fuga', away);
views.pj.displayPos.set(-6, 0, 0); const to = ask('to', [-6, 0, 0]); assert(clean(to) && to.length > 2 && Math.hypot(to.at(-1)[0] + 6, to.at(-1)[2]) < 1.6); console.log('persegue', to);
const home = ask('home', [-5, 0, 3], 'pj'); assert(clean(home) && Math.hypot(home.at(-1)[0] + 5, home.at(-1)[2] - 3) < 0.5);
// desenho pelo relógio: velocidade certa, fim no último ponto, solta com react null
const e = views.n.e; e.react = { k: 'chase', n: 1, by: 'pj', pts: to, v: 4, t0: T }; for (const f of ev['entity.changed']) f(e, { react: e.react }); assert(app.npcReact.active('n')); let len = 0, max = 0, p = [0, 0]; for (let i = 1; i < to.length; i++) len += Math.hypot(to[i][0] - to[i - 1][0], to[i][2] - to[i - 1][2]);
for (let i = 0; i < (len / 4 + 0.3) * 60; i++) { T += 1000 / 60; for (const f of app.frameHooks) f(1 / 60); const q = views.n.displayPos; max = Math.max(max, Math.hypot(q.x - p[0], q.z - p[1]) * 60); p = [q.x, q.z]; } assert(max < 4.2, `velocidade ${max}`); assert(Math.hypot(p[0] - to.at(-1)[0], p[1] - to.at(-1)[2]) < 0.01); assert(globalThis.__gritos >= 1); assert.deepEqual(e.position.map(Math.round), to.at(-1).map(Math.round));
e.react = null; for (const f of ev['entity.changed']) f(e, { react: null }); assert(!app.npcReact.active('n')); app.frameHooks[0](1 / 60);
// quem provoca pedido, e o menu do mestre
sent.length = 0; await app.npcReact.provoke('n', 'pj', 'slap'); await app.npcReact.provoke('ali', 'pj', 'slap'); await app.npcReact.provoke('ini', 'pj', 'slap'); assert.deepEqual(sent.map(s => s[1].id), ['n', 'ali']);
const menu = app.contextMenuProviders[0]; assert(menu({ entity: views.ini.e })?.length && menu({ entity: views.n.e })?.length && !menu({ entity: views.pj.e })); menu({ entity: views.ini.e })[0].action(); await new Promise(r => setTimeout(r, 5)); assert.equal(globalThis.__menu.length, 6); globalThis.__menu[4].action(); assert.deepEqual(sent.at(-1), ['update', 'ini', { npcReact: 'counter' }]);
app.settingsSections[0].render({ append() { } }); console.log('OK');
```

# Revisão do Opus principal (2026-12-22): vale sobre o texto acima
- Padrões 1 a 6 aceitos. Pacotes P1 e P2 primeiro; P3 depois do F3P-A (dono atual de `mods/npcWalkers.js`); P4 depois do P1 e do P3 e nunca junto do F3P-D (`actionMode.js`).
- Tapa, empurrão e golpe têm que provocar reação, um teste para cada um. Arremesso com atacante conhecido também conta como agressão; se não couber no pacote, declarar.
- Vendedor/garçom que reage volta ao posto no fim: a loja não pode ficar sem dono para sempre. Provar no teste.
- Prova visual no navegador antes de aceitar: um print de cada (hospital, mesa posta de perto, soldados na muralha) e a sequência de um NPC fugindo e outro contra-atacando.
