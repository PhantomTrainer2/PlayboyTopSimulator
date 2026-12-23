# Plano F3B: Fase 3, seção 3.2 (veículos, fogo, hidrante, trânsito, semáforos e metrô)

Arquiteto, 2026-12-22. Código analisado: commit 126c3ed (nenhum arquivo do jogo foi alterado). Convenção deste plano:
**[PROVADO]** = medido em Node ou em servidor real próprio (porta 3520, dados no scratchpad, já encerrado); **[LIDO]** = fato do
texto do código, sem medir em jogo; **[HIPÓTESE]** = precisa ser confirmado pelo implementador antes de corrigir.
Nenhum teste de navegador foi rodado: todo número de quadro/desenho daqui é estimativa a medir.

## 0. Resumo por item

| Item | Causa | Conserto | Pacote |
|---|---|---|---|
| 3.2a fogo preso | [LIDO] `destruction/fire.js:329`: a chave da lista é `id:t0:stage`, sem posição; `_points`/`_rebuild` só rodam quando a chave muda, então chama, luz e som ficam onde o fogo começou. `vehicles/manager.js` `_damageFx` solta partículas em coordenada de mundo e elas ficam para trás | chamas/fumaça com deslocamento LOCAL do veículo, reescritas por quadro (sem shader novo) | P1 |
| 3.2b só fumaça | [PROVADO] carro com 55 de 100 PV pegou fogo (`destruction.js:307`: `hp <= max*0.6`) e acendeu 8 de 8 caixas em volta em ~29 s. [PROVADO] carro INTACTO a 5 m de uma explosão detonou na hora, sem pavio (`destruction.js:536`) | veículo só pega fogo com PV ≤ 15%, nunca espalha; cadeia vira dano comum | P1 |
| 3.2c explosão | [PROVADO] quem saiu do carro e correu 37,5 m sem parar levou 24 de 28 de dano: o servidor ainda o via na porta. Não é o vínculo: `vehicleId` já estava nulo. [PROVADO] cópia do token (Ctrl+D) nasce vinculada ao carro e é puxada para a explosão | posição viva no servidor (`api.livePos`) + limpeza do vínculo ao criar token | P0 + P1 |
| 3.2d hidrante | [PROVADO] carregado, o jato fica no lugar antigo; largado a 8,5 m, continua jorrando solto (`hydrant.open` viaja junto). [LIDO] quebrado, o modelo inteiro some (`fire.js:271`) e a coluna sai do nada | cano quebrado no ponto original; hidrante levado fica solto e seco | P2 |
| 3.2e semáforo | [PROVADO] `server/mods/cyberTraffic.js` ~352 divide ms por 12: 33 trocas de fase em 10 s. [LIDO] sem amarelo; o semáforo desenhado é geometria fixa (`streetFurniture.js` `fillSignalLamps`) | relógio único verde/amarelo/vermelho em `shared/trafficLights.js` | P3 |
| 3.2f carros reais | [LIDO] carros do trânsito são caixas (`mods/cyberTraffic.js` `modelGeo`) e só existem no cyberpunk. [PROVADO] veículo que andou não tem colisão com quem anda a pé (ver 1.1) | entidades `veh:*` com motorista NPC, simuladas no servidor | P0 + P1 + P3 |
| 3.2g metrô | [LIDO] não existe trem entrável: só enfeites (`cy-station`, `monorail`, `jp-viaduct`) | linha elevada em laço, vagão novo com interior | P4 |

## 1. Fatos que valem para todos os itens

1.1 **Colisão com veículo em movimento não existe hoje** [PROVADO, `SegGrid` + `TokenPhysics` reais em Node]. `physics.near` guarda uma
grade por lista de segmentos (`engine/physics.js:31-40`); o carro atualiza as coordenadas no lugar (`manager.js:440-468`) e a grade
continua com as células antigas. Carro parado: o token para a 1,25 m do centro. Depois de o carro andar 20 m: o token atravessa.
Protótipo do conserto (1.1 do P0) medido: para a 1,25 m em qualquer posição, o lugar antigo fica livre, 0,71 µs por consulta com 160
segmentos móveis e 5.000 paredes.

1.2 **O servidor não sabe onde está quem anda sem parar** [PROVADO]. Em 3ª pessoa o cliente só grava (`token.move`) 250 ms DEPOIS de parar
(`interaction.js:1097-1104`); `drag` só é repassado (`handlers.js:514-521`) e a amostra `audit` do P2P é descartada em
`moveLimit.js` (`if (msg?.audit) return;`). Isso afeta explosão, dano de fogo, incêndio na grama e atropelamento do trânsito.

1.3 **Mão trocada no grafo do cyberpunk** [PROVADO]. `cyberGraph.js`: `side = -sgn*o` põe os carros à ESQUERDA nas ruas do eixo X e à
DIREITA nas do eixo Z.

1.4 **Carros do meio-fio ocupam a faixa** [PROVADO, 6 sementes por tamanho]: cyberpunk médio 9/12, 7/11, 6/8, 6/10, 9/12, 9/12 dentro do
corredor da faixa; Tóquio quase todos; cidade moderna de 0 a 5. Hoje o trânsito para atrás deles e some após 25 s.

1.5 **Ruas sem saída no grafo** [PROVADO]: por causa das mãos únicas, quase todo mapa tem de 1 a 8 becos; a maior parte conexa tem de 12/28 a
69/69 nós. Entidade real não pode sumir num beco: o grafo precisa ser podado.

1.6 **Custo de um carro real** [PROVADO, contagem de malhas]: sedã 87 malhas / 21 mil triângulos; fechado, 65 desenhos de perto e 53 sem o
interior; fundido por material, 17. Dez carros à vista sem redução dobrariam os desenhos de uma cena de ~550. O modelo de longe
(P1, passo 9) é pré-requisito do trânsito.

1.7 **Laço do metrô** [PROVADO, 96 mapas = 4 cidades × 3 tamanhos × 8 sementes]: 95 têm laço retangular fechado sobre ruas; 94 têm lugar para
estação nos 4 lados e 1 em 3 lados; só Tóquio pequeno semente 8 não tem laço. Em 72 mapas, nenhuma parede alta entra no
volume do trem, mesmo com meia largura de 2,8 m. O que cruza o volume é removível: árvore de canteiro, `cy-walkway`, `monorail`, `jp-viaduct`, fios.

1.8 `roadSegs` já sai do gerador nas 4 cidades (`city.js:962`), mas só o cyberpunk vira `scene.traffic` (`themeCity.js:669`). Mapas já salvos
não têm `roadSegs`.

1.9 `applyEntityChanges` e `entity.update`/`token.move` disparam `entityChangeHooks` (`handlers.js:450` e `:627`): um gancho só cobre toda
gravação de posição. `veh.sync` grava direto, sem gancho.

1.10 **Duplicar ou importar cena quebra os vínculos** [LIDO]: `scene.create` (`handlers.js:750-765`) e `scene.duplicate` (805-820) dão id novo a toda entidade e não refazem
`vehicleId` e os outros `REF_KEYS` (497). Com motoristas e passageiros isso esvaziaria o trânsito e o metrô da cópia. Conserto no P0.7.

1.11 No `drag`, nem `hover` (altura de levitação > 5 cm, `interaction.js:488`) nem `walk` (falso ao correr, 1097) dizem se o token anda ou é arrastado com o mouse. O P0 cria o campo `foot`.

1.12 `rebuildSegments` (`sceneManager.js:588-598`) junta os objetos que cada vista devolve, sem copiar: campos extras como `dyn` sobrevivem. Mas `segments(e)` da primitiva é chamada de novo a cada
reconstrução (`propView.js:385`) e devolve objetos novos: qualquer estado gravado neles se perde. A cena emite o evento `segments`.

## 2. Pacotes e ordem

| Pacote | Depende de | Arquivos (nenhum se repete) |
|---|---|---|
| **P0 base** | nada | `public/js/engine/physics.js`, `public/js/engine/interaction.js`, `public/js/mods/groundGuard.js`, `server/mods/livePos.js` (novo), `server/mods/moveLimit.js`, `server/mods/posGuard.js`, `server/mods/gmAreas.js`, `server/handlers.js` (só P0.7), `public/js/build/city.js`, `public/js/build/themeCity.js`, `public/js/build/ghostCity.js`, `public/js/build/cityTransit.js` (novo) |
| **P1 veículo** | P0 | `server/mods/destruction.js`, `server/mods/wildfire.js`, `server/mods/vehicles.js`, `public/js/destruction/fire.js`, `public/js/vehicles/{manager,doom,controls}.js`, `public/js/vehicles/farRep.js` (novo) |
| **P2 hidrante** | P0 | `server/mods/firewater.js`, `server/mods/stow.js`, `public/js/firewater/{model,render,ui}.js`, `public/js/firewater/pipe.js` (novo) |
| **P3 trânsito** | P0; teste em jogo depois do P1 | `public/js/shared/trafficLights.js` (novo), `public/js/build/cyberGraph.js`, `public/js/build/trafficSetup.js` (esqueleto no P0), `public/js/build/streetFurniture.js`, `public/js/engine/assetPack.js`, `server/mods/{cyberTraffic,cyberAtmos}.js`, `public/js/mods/{cyberTraffic,cyberAtmos,cityLod}.js`, `public/js/mods/trafficLights.js` (novo), `public/js/mods/trafficPanel.js` (novo) |
| **P4 metrô** | P0 | `public/js/shared/metroLine.js` (novo), `public/js/build/metroPlan.js` (esqueleto no P0), `public/js/build/metroAssets.js` (novo), `public/js/mods/metro.js` (novo), `server/mods/metro.js` (novo) |

Ordem: P0 → (P1, P2 e P4 em paralelo) → P3. O P0 cria `trafficSetup.js` e `metroPlan.js` como esqueletos que mantêm o comportamento de hoje: com `style: 'cyber'`,
`setupTraffic` faz `res.scene.traffic = buildCyberGraph(res.roadSegs)` (a linha 671, `traffic.walks`, depende disso) e `planMetro` acrescenta `stationsAfter(…)`; nas outras cidades não fazem nada.
Depois disso P3 e P4 são os únicos donos deles. Assim, P0 sozinho não muda nenhum mapa.

**Arquivos compartilhados com 3.1 (NPCs) e 3.3 (monstros)**: `server/handlers.js`, `engine/physics.js`, `engine/interaction.js`, `server/mods/moveLimit.js`, `posGuard.js`, `gmAreas.js`,
`mods/groundGuard.js`, `build/city.js`, `build/themeCity.js`, `server/mods/destruction.js`, `server/mods/vehicles.js`, `vehicles/manager.js`. Em `physics.js`,
`city.js` e `themeCity.js` as mudanças têm poucas linhas: o P0 deve entrar ANTES dos pacotes da 3.1 e da 3.3.
**Contratos oferecidos à 3.1**: `shared/trafficLights.js` (`stateOf`, `canWalk`), `api.livePos`, `scene.traffic` v2 em todas as cidades, e o aviso
`api.npcReact?.(room, sid, npcId, { k:'roubado'|'batida'|'explosao', by, from })`, chamado com `?.` (a 3.1 define a reação; sem ela o NPC só desce).

---
## 3. P0: base

**P0.1 Colisão com o que se move** (`engine/physics.js`, `near`, linhas 31-41). Trocar a criação da grade e a volta por:
```js
let g = grids.get(segs);
if (!g) { // V9 (3.2f): veículo/porta de metrô mudam de lugar sem refazer a lista: ficam fora da grade e são testados um a um
  g = new SegGrid(segs, { cell: 4, filter: s => s.move && !s.vehicle && !s.dyn });
  g.dyn = segs.filter(s => s.move && (s.vehicle || s.dyn));
  grids.set(segs, g);
}
const pad = reach + g.maxThick + 0.6;
g.near(cx, cz, cx, cz, pad, out);
for (const s of g.dyn) {
  if (Math.max(s.a[0], s.b[0]) < cx - pad || Math.min(s.a[0], s.b[0]) > cx + pad || Math.max(s.a[1], s.b[1]) < cz - pad || Math.min(s.a[1], s.b[1]) > cz + pad) continue;
  out.push(s);
}
return out;
```
`scenes.segments` não muda: quem varre a lista inteira (mira, granada, escalada) já lê as coordenadas atuais. O campo novo `dyn: true` é o contrato das
portas de plataforma (P4). Nunca marcar `_segDirty` por movimento.

**P0.2 Posição viva** (`server/mods/livePos.js`, novo). Mapa em memória `room → Map(sid|tokenId → { p, t, foot })`; nada disso é salvo.
- `api.livePos = (room, sid, tok) => posição`: (1) `tok.ride` → `api.metroPos?.(room, sid, tok)` (P4); (2) `tok.vehicleId` → `tok.position`;
  (3) amostra com até 2 s → a amostra; (4) senão `tok.position`. Sempre devolve um vetor válido; nunca lança erro.
- `api.livePosNote(room, sid, tok, pos, foot)`: ignora posição não finita e token com `vehicleId`, `mountId` ou `ride`.
- Gancho em `api.entityChangeHooks`: se `changes` tem `position`, `vehicleId`, `mountId` ou `ride`, apaga a amostra daquele token. Por isso quem é
  ejetado na detonação usa a posição nova.
- Relógio de 500 ms: amostra `foot` com mais de 2 s, sem combate ativo e a mais de 0,3 m da posição gravada é GRAVADA com
  `applyEntityChanges(SYS, …, { position })`. Cobre a queda de conexão de quem corria. Sem isso, a posição voltaria para a porta do carro.
- Quem usa lê `api.livePos` na hora da chamada, nunca no `register` (`destruction.js` carrega antes de `livePos.js`), e com reserva:
  `const tp = api.livePos?.(room, sid, t) || t.position`.

**P0.3 `server/mods/moveLimit.js`**: no `wrap('drag')`, depois do `clamp` e ANTES do `if (msg?.audit) return`:
```js
if (tok?.kind === 'token' && (isGM(client) || ownsEntity(client, room, tok)) && !isDeadToken(room, tok) && !api.combatMoveCheck?.(client, room, tok.id))
  api.livePosNote?.(room, msg.sceneId, tok, msg.position, !!msg.foot); // V9 (3.2c)
```
Conferido no código: o mestre passa por este ponto (só o `clamp` o exclui) e o `return` do `audit` continua valendo para ele, então a amostra dele não é repassada;
`combatMoveCheck` sem `from/to` só consulta, devolve texto ou `null` e não gasta deslocamento (`handlers.js:364`). Usar `api.isDeadTok || isDeadToken`, como a linha 125.
Acrescentar `'ride'` em `EXEMPT_KEYS` (linha 18) e `|| tok.ride` na linha 52.

**P0.4 `engine/interaction.js`**: em `_sendDrag` (936-948) trocar `!this.store.isGM && now - … > 400` por `now - (this._auditT || 0) > (this.auditMs || 400)` (vale também
para o mestre; `auditMs` é ajustado pelo P1). Novo 6º parâmetro `foot` em `sendDrag`/`_sendDrag` (linhas 60 e 936), copiado para a mensagem; só a chamada da 3ª pessoa (1097) passa `true`. O servidor não o repassa (`handlers.js:520` monta a mensagem campo a campo). Em `duplicateSelected` (997-1007): `if (c.kind === 'token') { c.vehicleId = c.seat = c.mountId = c.furniture = c.carry = c.ride = c.board = null; }`;
acrescentar `ride`, `mountId` e `board` à limpeza que o `paste` já faz.

**P0.5 Guardas de quem viaja no vagão**: `posGuard.js:16-18` (`guarded`) ganha `&& !tok.ride && !ch.ride`; `groundGuard.js` ganha `|| e.ride` na lista de exclusão do laço;
`physics.edge` ganha `|| entity.ride`; `gmAreas.js:85` `CLEAR` ganha `'ride'`.

**P0.6 Ganchos nos geradores**: `build/cityTransit.js` exporta `applyTransit(res, o, { style, left, traffic })`, que chama `setupTraffic(res, o, opts)` e depois `planMetro(res, o, opts)`, cada um
em `try/catch` com `console.warn` (falha não derruba a geração), e no fim apaga `res.roadSegs`. Uma linha por gerador:
- cidade moderna: embrulhar o registro (`city.js:1489`): `(o, R) => applyTransit(genCityV5(o, R), o, { style: 'moderno' })`. Não pôr dentro de `genCityV5`: Tóquio, cyberpunk e cidade fantasma chamam essa função.
- `genTokyoV6`: antes de `mergeTokyoProps`, `{ style: 'toquio', left: true }`.
- `genCyberV6`: no lugar das linhas 668-669, `{ style: 'cyber' }`; a 671 vira `if (s.traffic) s.traffic.walks = buildCyberWalks(res.blocks);` (se o planejador falhar, a geração não cai).
- `ghostCity.js` (genPripyat e o ramo `silent`): `{ style: 'fantasma', traffic: false }`.
O sorteio principal (`R`) não é consumido: cada planejador usa `makeRng(seed + '-transito' | '-metro')`, então o resto do mapa não muda.

**P0.7 Vínculos em cena copiada** (`server/handlers.js`): em `scene.create` e `scene.duplicate`, guardar `Map(id antigo → id novo)` e, no fim, para cada token e cada `REF_KEYS` com texto: trocar pelo id novo;
sem par, anular a chave inteira (e `seat`/`pose` junto com `vehicleId`, como `clearRefsTo`). `ride.line` entra sozinho, porque o P4 o acrescenta à mesma lista (`api.refKeys`).
Teste em `y9_f3b_livepos_srv.mjs`: duplicar cena com carro + motorista → o motorista da cópia aponta para o carro da cópia (hoje aponta para um id que não existe).

**P0.8 Ordem e ids na geração** (contrato para P3 e P4): a entidade referida vem SEMPRE antes de quem a refere (carro antes do motorista, linha antes do passageiro); `createInBatches` envia os lotes em ordem.
Ids de carro e de linha são aleatórios, nunca derivados da semente: gerar o mesmo mapa duas vezes na mesma cena colidiria, e o servidor trocaria o id em silêncio (`handlers.js:404`).
Usar `'tv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)`; `crypto.randomUUID` não existe em página http da rede local. Testes de "mesma semente, mesmo mapa" comparam sem `id`, `vehicleId` e `ride.line`.

**Aceite do P0**: `y9_f3b_dynseg_node.mjs` e `y9_f3b_livepos_srv.mjs` falham no commit atual e passam; `y9_f2a_posguard_node`, `v7r_move`, `y9_f2a_fuzz_node`, `v7z_cyber_districts_node`, `x8_p17_city_node`, `smoke` continuam passando.

---
## 4. P1: veículo (B1, B2 e a parte do veículo no trânsito)

### B1. Fogo e fumaça
Opções: (A) `vehicle.add(emissor)` com malha própria por veículo: literal, mas cria malhas e luzes por carro; (B) o mesmo `FireSystem` guardando deslocamentos LOCAIS e
reescrevendo `aBase` por quadro; (C) só refazer a lista quando a posição muda. **Recomendada: B.** Tem o efeito de um filho do veículo, com as 2 malhas e as 3 luzes de hoje
e nenhum shader novo. A C fica descartada: `_rebuild` sorteia tudo de novo e o fogo piscaria. Por isso a posição NUNCA entra na `_key`.

1. **`destruction.js`, regra dentro de `ignite()`** (345-358), porque `tickFire`, `explode` e `wildfire.js` (318, 344, 433) também passam por ela:
   ```js
   const VEH_CRIT = 0.15; // mesma fração do modelo (manager._damageFx)
   const vehCritical = e => !!e.vehicle?.doom || (e.interact?.hp ?? 1) <= (e.interact?.maxHp ?? 100) * VEH_CRIT;
   // em ignite, depois de calcular p:
   if (p.explosive?.vehicle && !force && !vehCritical(e)) return heatVehicle(room, sid, e);
   ```
   `heatVehicle`: no máximo 1 vez por segundo por veículo (Map em memória), `damageEntity(room, sid, e, 6, 'fogo')`, devolve `false`. Incêndio real encostado aquece o carro até o estado crítico, e só então ele pega fogo.
2. **`afterPropDamage`** (304-309): para veículo, `if (!e.burn && vehCritical(e)) ignite(room, sid, e);`, sem o ramo `type === 'fogo'` (chamaria `ignite` → dano → `ignite` sem fim). Barril, galão e botijão seguem com a regra de 60%.
3. **`tickFire`** (398): o bloco "espalha" ganha `&& !p.explosive?.vehicle`. **`wildfire.js:335`**: `if (S.cells && low && age > 1500 && !isVehicle(e))`. Veículo queimando fere quem encosta, mas não acende nada; só a explosão acende o que está no raio.
4. **`explode`** (536): `if (p.explosive && …)` passa a encadear só o que não é veículo; veículo recebe `damageEntity(room, sid, e, power * 2.2 * k, 'explosao', pos)` e `continue` (PV 0 → `doom` com o pavio normal).
5. **`destruction.js:803-811`** ("Incendiar" do mestre): nada a mudar. O menu já chama `app.destruction.ignite(e.id, true)` (`destruction/ui.js`), e `force` continua acendendo um carro inteiro por ordem do mestre; mesmo assim ele não espalha (passo 3).
6. **`fire.js`**: (a) a varredura de 0,25 s aceita também veículo sem `burn`/`wreck` com PV ≤ 40% (`smokeOnly`). Entre 15% e 40%: 2 instâncias de fumaça de tamanho 0,45 no capô. Abaixo de 15% sem fogo (apagado com mangueira): 4 instâncias. A chave vira `id:t0:stage:nível`.
   (b) `_points` de veículo devolve pontos LOCAIS: capô (`content.userData.veh.meta.smoke || [0,1,1]`) e, queimando, mais 2 (cabine e traseira, por `meta.size`), com `f.follow = view`.
   (c) `_rebuild` guarda por `f` as faixas `[nf0,nf1,ns0,ns1]` e os deslocamentos locais num `Float32Array` com o tamanho do teto.
   (d) `_follow()`, chamado por quadro DEPOIS do gerente de veículos (`onUpdate` com prioridade 13), para cada `f.follow` cuja raiz mudou mais de 1 mm: `aBase = quaternion da raiz × local + posição da raiz`, `addUpdateRange` só da faixa. Atualiza no lugar `f.pos`, a luz e o som daquele fogo. Usar `root.position` e `root.quaternion`, não `matrixWorld` (o projeto desliga a atualização automática). Zero alocação por quadro.
   (e) `_applyLook` (271): `if (hide && !this.app.firewater?.ownsLook?.(e))` (contrato do P2).
7. **`manager.js` `_damageFx`**: apagar os ramos `r < 0.15` e `r < 0.4` (o `FireSystem` cuida). Manter o do destroço (`wreckAge < 40`), que está parado.

### B2. Explosão
Opções: (A) posição viva no servidor; (B) gravar `token.move` a cada 0,3 s correndo: grava e salva sem necessidade, enche o Ctrl+Z e refaz a cena; (C) perguntar a posição aos clientes na detonação: cliente lento ou caído vira caso especial. **Recomendada: A** (P0.2), com amostra a cada 120 ms enquanto há carro prestes a explodir por perto.

8. Trocar `t.position` por `api.livePos?.(room, sid, t) || t.position` em `explode` (tokens, 524-532), em `tickFire` (o "fere quem está perto", 421-428) e no dano de queimadura de `wildfire.js`. `doom.js`: com veículo prestes a explodir a até 40 m de um token meu, `app.interaction.auditMs = 120`; senão `null`.
   No `detonate` (467-474), ordem obrigatória: ejetar → gravar carcaça → `explode`. Já é assim; não inverter.
   `vehicles.js`: embrulhar `entity.create`. Token com `vehicleId` de veículo inexistente, `doom`, `wreck` ou com aquele assento já ocupado nasce com `vehicleId`, `seat`, `board` e `pose:'sit'` nulos.
   "Inexistente" = nem na cena NEM na própria mensagem: carro e motorista gerados chegam no mesmo lote, e o embrulho roda antes de o carro existir. Assento ocupado também conta os tokens da mensagem. Sem essa regra, todos os motoristas do P3 nasceriam soltos.

| Caminho do vínculo | Situação | Cobertura |
|---|---|---|
| saída normal (F) e saída com `doom` | [PROVADO] `vehicleId` nulo na hora; a posição é que ficava velha | P0.2 + passo 8 |
| passageiro | igual ao motorista (`exit` não distingue) | mesmo teste, assento 1 |
| corrida entre sair e detonar | os dois rodam no mesmo processo, em ordem: ou saiu (vale a posição) ou estava dentro | teste com `exit` 20 ms antes |
| queda de conexão correndo | a amostra é gravada em até 2,5 s (P0.2) | teste fecha o socket |
| queda de conexão dentro do carro | continua dentro de verdade: sofre o dano | controle |
| morte sentado | decisão antiga do dono: morre no assento; é ejetado na detonação | controle |
| veículo apagado | [LIDO] `clearRefsTo` limpa (`handlers.js:497-513`) | controle |
| cópia, colar, Ctrl+Z de token | [PROVADO] vinculava | P0.4 + passo 8 |
| em cima do carro (capô, teto) | não usa `vehicleId`; vale a posição viva | teste |
| troca de cena | [LIDO] `gmAreas.js:85` limpa | controle |

### Veículo no trânsito
9. **Modelo de longe** (`farRep.js`, usado no `manager`): `farTemplate(primitiva)` monta uma vez por tipo, a partir do próprio `build()` do carro real em repouso: `pintura` (material de pintura do carro), `resto` (cor do material assada em `vertexColors`, um material compartilhado) e `luzes`. São 3 desenhos por carro, sem sombra.
   Entra acima de 35 m (volta a 31 m) e só com portas, capô e mala fechados, sem amassado, vidro quebrado, fogo, destroço, seleção ou token meu dentro. Troca por `visible`, no molde de `closedRep` (`manager.js:400-426`). Aquecer `farTemplate` em `_warmTemplatesNow`. O corpo do motorista some junto. Vale para QUALQUER veículo, inclusive parado: compensa parte do custo do trânsito.
10. **Quadro do servidor**: separar o corpo de `_onSync` (depois de achar `e`) em `feed(m)` e exportar em `app.vehicles.manager`. O P3 chama `feed({ id, ts, p, r, s, st, b })`. Não mexer na chamada `trafficCyber.forNear` de `_simulate` (~690): ela protege os carros-caixa até o P3 entrar; no P3, `forNear` deixa de devolver carros de chão, porque eles viram entidades e já entram na colisão de veículos.
11. **Roubar** (`vehicles.js`, novo `case 'hijack'`, valor `{ tokenId }`): exige dono do token, distância viva ≤ 3 m, assento 0 ocupado por token com `npc` e sem dono jogador, `vehicle.traffic` e velocidade < 1,5 m/s (`api.trafficSim.speedOf`). Efeito: `api.trafficSim.release(room, sid, id, 'roubo')`; o NPC desce do lado oposto; `api.npcReact?.(…)`; o jogador segue pelo `enter` normal.
    `settings.traffic.carjack === false` recusa. Cliente (`controls.js`, `enter`): resultado `occupied` com motorista NPC de carro do trânsito → manda `hijack` e repete o `enter`.

**Testes do P1**
- `y9_f3b_fogo_srv.mjs` (servidor real): carro a 55% → sem `burn` e 0 de 8 caixas acesas em 30 s (hoje `burn` e 8 de 8); a 12% → `burn`, 0 de 8 caixas; PV 0 → `doom`; carro intacto a 5 m de explosão → perde PV, sem `wreck` (hoje explode); barril a 50% continua pegando fogo (controle).
- `y9_f3b_explosao_srv.mjs`: a tabela acima. Corredor com amostras a cada 400 ms até > 30 m → fora de `destr.hurt` (hoje leva 24); quem fica a 3 m → leva dano; dentro → ejetado e leva; quem volta para perto antes da detonação → leva (o dano segue a posição real nos dois sentidos). Controle: lote com carro + motorista, e motorista num lote seguinte, mantêm o vínculo.
- `y9_f3b_fogo_segue.mjs` (navegador): carro com `burn` movido 30 m por `feed`; distância entre a média de `aBase` e o capô ≤ 0,6 m em todos os quadros (hoje ~30 m), em DOIS clientes; 0 programas novos.
- Regressão: `x5_b1_veh`, `x5_c3_vehicle`, `v5d_vehicles`, `v7p6_veh*`, `v5m_fire`, `v5m_tick`, `v5q2_fire`.

---
## 5. P2: hidrante (B3)
Opções: (A) o jato segue o hidrante levado: errado, a água vem do cano; (B) só cortar o jato; (C) cano quebrado no ponto original. **Recomendada: C**, com corte quando o mestre edita o mapa.

| Evento | Resultado |
|---|---|
| jogador ou mestre carrega (`actions.carry`), pega (`actions.pickUp`) ou guarda (`stow.js`) um hidrante instalado | nasce `pack:hydrant-pipe` no ponto exato, com a coluna d'água; o hidrante levado vira `hydrant: { is: true, loose: true }`, sem `open`, sem mangueira e sem vazamento, onde quer que seja largado |
| quebrado no lugar (batida, tiro, explosão) | o corpo some e aparece o cano no mesmo ponto, com a coluna saindo da boca dele |
| mestre arrasta com o mouse | sem cano; durante o arrasto o jato acompanha o modelo |
| mestre apaga | jato e poça acabam ([LIDO] `bathroom.js:398` já limpa a poça órfã) |
| mestre conserta (`repair`) no cano | o cano vira hidrante novo no lugar |

1. **`firewater/pipe.js`** (novo): `registerPrimitive('pack:hydrant-pipe', …)`: flange com 6 parafusos, toco de tubo com a boca rasgada (perfil torneado com vértices irregulares por semente fixa) e laje rachada. Materiais já usados pelo `fire-hydrant`. Importado só por `render.js`, nunca por `model.js` (o servidor importa `model.js` e não pode carregar three).
2. **`model.js`** (98 e 141-148): `isPipe(e)`; `isHydrant` aceita `isPipe`; `hydrantLeak`: `loose` → `null`; cano sem `shut` → `'broken'`; o resto igual. `HYD.stub = [0, 0.16, 0]` é a origem da coluna do cano e do hidrante quebrado (hoje usa `HYD.top`, 0,78 m, no ar).
3. **`server/mods/firewater.js`**, API única com duas funções:
   ```js
   api.firewater.hydrantSnap(e)              // → { id, position, rotation, scale, hydrant } copiado, ou null se não é hidrante instalado (loose, cano, wreck)
   api.firewater.uninstall(room, sid, snap)  // → id do cano criado, ou null com snap null
   ```
   `uninstall`: (1) se a entidade ainda existe (carregar): `detachHose(room, sid, sc, e)` se houver mangueira e `hydrant: { is: true, loose: true }`; se já foi apagada (pegar, guardar): `nozzle: null` nos tokens com `nozzle.src === snap.id`;
   (2) cria `pack:hydrant-pipe` com a posição, o giro e a escala do `snap` e `hydrant: { is: true, pipe: true, shut: snap.hydrant?.shut || null }`.
   A poça não é transferida: a do id antigo seca ou some pela regra atual de `bathroom.js` e a do cano cresce no mesmo lugar.
   Embrulhar `actions.carry` e `actions.pickUp` (carregam antes): `snap = hydrantSnap(alvo)` → chamar a original → só com sucesso, `uninstall`. No `pickUp`, regravar `held` com `held.entity.hydrant = { is: true, loose: true }`.
   `fw.hydrant` em hidrante solto: "Este hidrante está solto: não há água." `repair` em cano: apaga o cano e cria `pack:fire-hydrant`.
4. **`stow.js`** (~75-90, o ramo que guarda o objeto): `const hyd = api.firewater?.hydrantSnap?.(p)` antes de `const snap = clone(p)`; se houver, `snap.hydrant = { is: true, loose: true }`; depois do `deleteIn` final, `if (hyd) api.firewater.uninstall(room, msg.sceneId, hyd)`.
5. **`render.js`**: a coluna e o jorro usam a raiz da vista (`app.scenes.view(e.id)?.root`), com `e.position` como reserva. Hidrante `wreck` recebe o modelo do cano na própria vista (malha filha com `userData.part`, criada na varredura, aquecida por `warmObject`). `app.firewater.ownsLook = e => isHydrant(e) && e.wreck?.s === 'broken'`: esconder só o corpo original.
6. **`ui.js`**: menu do cano: "Fechar registro geral", "Consertar" (mestre) e "Encher recipiente" (qualquer um).

**Testes**: `y9_f3b_hidrante_srv.mjs`: abre, carrega, larga a 8 m: existe 1 cano a ≤ 1 cm do ponto original, `hydrantLeak(solto) === null` e `hydrantLeak(cano) === 'broken'` (hoje 0 canos e o solto jorra); o mesmo com pegar e guardar; mestre apaga → 0 fontes e poça zerada em 3 s; repetir pegar/largar não cria segundo cano. `y9_f3b_hidrante_vis.mjs`: hidrante quebrado mostra o cano e a origem das gotas fica a ≤ 0,15 m da boca. Regressão: `v5q2_fire`, `v5q2_tap`, `x5_c2_leaks`, `x5_ua_node`.

---
## 6. P3: trânsito vivo e semáforos (B4)

### Opções para os carros
| Opção | A favor | Contra |
|---|---|---|
| A. Entidades `veh:*` reais, posição simulada no servidor, quadro compacto | é o carro do tabuleiro: entra, rouba, bate, fura, explode; colisão e som prontos; motorista é um NPC real | 53 a 74 desenhos por carro de perto (exige o modelo de longe do P1) |
| B. Linhas de simulação com o modelo real fundido, promovidas a entidade ao interagir | mais leve | dois sistemas; a promoção cria entidade e compila no meio do jogo; ninguém dentro até promover |
| C. Manter as caixas atuais | nada a fazer | viola a Regra Zero ("formas geométricas ambulantes") |

**Recomendada: A.** Tetos de carros rodando: pequeno 6, médio 10, grande 14; teto duro 16. Se a medição no computador do dono passar do aceite, baixar o teto, sem trocar de opção.

### Passos
1. **`shared/trafficLights.js`** (puro; servidor e cliente):
   ```js
   export const CYCLE = { green: 12000, yellow: 3000, allRed: 1500 };          // por eixo; volta completa = 33 s
   export function nodeOffset(node)                                            // hash inteiro de [x, z] do NÓ guardado no grafo → 0..32999; node null → 0
   export function stateOf(node, axis, nowMs, mode = 'auto')                   // 'G' | 'Y' | 'R' | 'FLASH' | 'OFF'
   export function leftMs(node, axis, nowMs)
   export function canWalk(node, axisRua, nowMs, needMs = 6000)                // pedestre: rua daquele eixo no vermelho por mais needMs = largura / velocidade dele (16 m a 1,4 m/s = 11,4 s)
   export function nearestNode(traffic, x, z, max = 14)
   ```
   Eixo 0 (X): verde [0, 12), amarelo [12, 15), vermelho geral [15, 16,5); depois o eixo 1. Servidor usa `Date.now()`, cliente `app.socket.serverNow()`: custo de rede zero.
   O deslocamento vem SEMPRE do nó do grafo, nunca da posição do poste: o nó tem 2 casas e a entidade 3, e um hash da posição daria fases diferentes. Verdes conflitantes são impossíveis por construção.
   Mapa salvo sem grafo: sem nó por perto, todos os postes usam deslocamento 0 (piscam juntos, mas cumprem o ciclo). Sem essa reserva, tirar a lente fixa (passo 4) deixaria apagados os semáforos das cidades já salvas.
2. **Grafo v2** (`cyberGraph.js`: nova `buildRoadGraph(segs, { left = false })`; `buildCyberGraph` passa a chamá-la; `buildCyberWalks` intacta):
   - `v: 2`; nós `[x, z, grau, luz, fase, hx, hz]`, com `hx` = meia largura da rua do eixo Z que passa ali e `hz` = a do eixo X; arestas `[de, para, x0, z0, ux, uz, len, eixo, av, w]`.
   - Mão: direita do sentido = `(-uz, ux)`; deslocamento `+o` (mão direita) ou `-o` (`left`, Tóquio).
   - Poda: só a maior componente fortemente conexa. Se sobrar menos de 60% dos nós, refazer com todas as ruas em mão dupla (mapas onde a mão única quebrou a malha, ver 1.5). Nas pontas de rua o carro faz o retorno.
   - `normalizeGraph(g)` exportada: grafo v1 salvo → `hx/hz` 8 (avenida) ou 5, faixas do eixo X passadas para o lado certo, poda.
3. **`build/trafficSetup.js`** (`setupTraffic(res, o, { style, left, traffic })`):
   a) `res.scene.traffic = buildRoadGraph(res.roadSegs, { left })`, em todas as cidades; na cidade fantasma também, com `lights: 'flash'` e sem carros.
   b) Candidatos: veículos JÁ gerados no meio-fio (até 3,4 m de uma faixa, fora de estacionamento e garagem; sem moto, reboque e destroço). Cada um vai para o centro da faixa mais próxima, no sentido dela, a ≥ 9 m de outro e fora de cruzamento e faixa de pedestres. Completar com `vehicleEntity(pickCar(R))` até o teto. Carro que sobrar dentro da faixa é retirado.
   c) Cada carro ganha `id` próprio, pela regra do P0.8, e vem antes do motorista (`createEntity` devolve sem id [PROVADO]; o servidor aceita o id enviado se estiver livre), `vehicle: { traffic: true, engine: true, lights: noite }` e um motorista: `token` com `npc: { role: 'driver', seed, era }`, `vehicleId`, `seat: 0`, `pose: 'sit'`, `showName: false`, posição do carro. É criado NA GERAÇÃO porque `dressGenerated` (roupa) só roda no cliente. Era conforme o estilo.
   d) Semáforos em todo nó com `luz`: na cidade moderna os `street-corner` já existem; nas outras, criar `pack:street-corner` só com `sig` nos cantos NE e SO (`hx + 0,6`, `hz + 0,6`); canto ocupado → NO e SE. Tirar os `pack:traffic-light` decorativos de Tóquio (2 a 6 por mapa).
4. **Semáforo desenhado**: `streetFurniture.js`: `fillSignalBody` com as 3 lentes escuras; apagar `fillSignalLamps` e a malha `sfl…`; exportar `signalHeads(e)` → `[{ x, y, z, ry, face, axis }]` (`face` A olha para ±Z = eixo 1; B para ±X = eixo 0). `assetPack.js:458` `traffic-light`: as 3 lentes apagadas e 1 cabeça em `signalHeads`.
   **`mods/trafficLights.js`** (novo): UMA `InstancedMesh` para a cena (lente acesa, material luminoso já existente, cor por instância). Confere o estado 4 vezes por segundo e só reescreve matriz e cor de quem mudou. Pula poste tombado, quebrado, escondido pelo LOD ou `lights: 'off'`. Bonecos de pedestre: 2 instâncias por poste, com a regra de `canWalk`. Registrar em `addWarmer`.
5. **`server/mods/cyberTraffic.js`** (mesma simulação de 10 Hz, só na cena ativa com alguém conectado; voadores ficam como estão, Fase 7):
   a) `simFor`: `normalizeGraph(sc.traffic)`. `spawnCar` deixa de existir: a frota são as entidades com `vehicle.traffic`, sem `wreck`/`doom`, com motorista NPC vivo no assento 0 e sem `driverCid`. Cada carro encaixa na faixa mais próxima; a mais de 6 m de qualquer faixa, sai do trânsito. `c.id` = id da entidade; `CAR_LEN` = comprimento por tipo (`CAR_SPECS`).
   b) **Parada**: distância do centro do carro ao nó = `meia largura da rua cruzada + 2,7 (borda externa da faixa de pedestres) + 0,4 + CAR_LEN/2`, no lugar de `rest - 1.2` (que parava no meio do cruzamento). Amarelo: para se conseguir com 3,5 m/s²; senão passa. Vermelho geral limpa o cruzamento.
   c) **Curvas**: hoje x/z salta e o giro vira 90° num quadro. Em cada par (aresta, próxima), uma curva de Bézier quadrática entre o ponto de saída e o de entrada, controle no encontro das duas faixas, em 12 pontos com comprimento acumulado (cache por par). Retorno: cúbica. Velocidade: direita 3,5, esquerda 5, retorno 2,5 m/s; giro pela tangente.
   d) **Prioridade**: um carro virando à esquerda ou retornando por vez em cada nó; quem vira cede a quem vem de frente a menos de 14 m. O resto das regras atuais fica.
   e) **Pedestre**: usar `api.livePos` em `fillBuffers`. Token na faixa de pedestres à frente, ou andando para ela a até 1,5 m, também para o carro. Depois de 3 s parado, buzina (o mesmo aviso `interact/horn` dos veículos) a cada 6 s.
   f) **Bloqueio** (carro largado na pista): 20 s parado → a aresta fica fechada por 60 s para quem ainda não entrou; quem está nela desvia pela contramão se houver 30 m livres; em rua com pilar de metrô (`traffic.mid`) não desvia, liga o pisca-alerta e espera. Nenhum carro some à vista: a regra `idle > 25` é apagada.
   g) **Batida** (`entityChangeHooks` em `interact.hp` de carro do trânsito): para 6 s com pisca-alerta e buzina; PV ≤ 30% → o motorista desce e se afasta (`api.npcReact`), e o carro vira um carro comum. Queda de PV > 0 com causa de jogador é a "batida".
   h) `api.trafficSim` ganha `release(room, sid, id, motivo)` e `speedOf(room, id)`; `tickRoom`, `simFor`, `sims` e `scan` continuam (testes atuais).
   i) **Reposição**: um carro novo a cada 60 s enquanto a frota estiver abaixo do alvo, clonado de um par carro + motorista vivo (já vestido), numa aresta a ≥ 70 m de todo token de jogador. Limite: frota inicial + 8 veículos criados por cena.
   j) Mensagem: `{ t: 'traffic.v', sceneId, ts, c: [id, x, z, giro, velocidade, volante, bits, …] }` (bits: 1 freio, 2 seta esquerda, 4 seta direita, 8 alerta). Altura = a da entidade. `traffic.frame` segue só para voadores e não é enviada sem eles. Posição, giro e a posição dos ocupantes são gravados na memória a cada passo; no disco, só no próximo salvamento normal.
   k) `settings.traffic = { on, max, lights: 'auto'|'flash'|'off', carjack }`, validado como em `server/mods/cyberAtmos.js`. `cyberAtmos.traffic === false` continua desligando; `traffic_int` passa a valer só para os voadores.
6. **`mods/cyberTraffic.js`**: apagar `modelGeo`, `KINDS` e os carros de chão; tratar `traffic.v` chamando `app.vehicles.manager.feed`. `app.trafficCyber.rows` devolve também os carros de chão, para os testes; `forNear` passa a não devolver nada (evita colisão em dobro).
7. **`mods/cityLod.js:385-394`**: a distância usa `s.x/s.z` capturados na varredura (linha 176). Trocar por `sm.view(s.id)?.root.position`; sem isso um carro em movimento some ou aparece pela posição antiga.
8. **`mods/trafficPanel.js`** (mestre): ligar, quantidade, semáforos (automático, amarelo piscando, desligados), roubo permitido; no menu do veículo, "Pôr no trânsito" (cria motorista) e "Tirar do trânsito". "Ligar trânsito nesta cena" para mapas salvos, com os mesmos passos 3b-d no cliente:
   - cyberpunk salvo: já tem `scene.traffic` v1 → `normalizeGraph`. Sem isso ele PERDE os carros de chão que tem hoje, porque `spawnCar` deixa de existir. Ao abrir uma cena assim, o mestre vê uma vez o aviso com o botão.
   - outras cidades salvas: refazer as ruas pelos pisos com nome de rua. [HIPÓTESE] conferir os nomes nos mapas antigos; se não der, o botão avisa que o mapa precisa ser gerado de novo.

### O que o jogador pode fazer
| Ação | Resultado |
|---|---|
| ficar na frente | o carro freia, espera e buzina; atropela só se a pessoa surgir perto demais (regra atual, > 3 m/s) |
| roubar | carro parado ou a < 1,5 m/s, a ≤ 3 m: o motorista sai e o jogador assume; o carro deixa de ser do trânsito |
| pedir carona | entra num banco livre com o carro parado e viaja junto |
| bater, atirar | dano nos dois; alerta e buzina; com PV baixo o motorista abandona; PV 0 → prestes a explodir (P1) |
| subir no teto | já funciona para veículo em movimento (`tickPlatforms`) |

### Custo e aceite
Rede: ~45 bytes × 14 carros × 10 Hz ≈ 6 KB/s por cliente (hoje ~5,4 KB/s só no cyberpunk). Servidor: `traffic.stats` ≤ 1,0 ms em média com 14 carros. Quadro (medir com o método de `y9_f2_vila_custo`, trânsito ligado x desligado, 3 ângulos na cidade média): desenhos ≤ +15%, JS por quadro ≤ +1,0 ms, FPS no máximo 5% menor.

**Testes**
- `y9_f3b_semaforo_node.mjs`: 10 min simulados: sequência G→Y→R, nunca dois eixos fora do vermelho, 1 troca a cada 12/3/1,5 s; a mesma função no servidor e no cliente. Contra o arquivo antigo: 33 trocas em 10 s → falha.
- `y9_f3b_grafo_node.mjs`: 4 cidades × 3 tamanhos × 8 sementes: toda faixa do lado certo (hoje falha no eixo X), grafo fortemente conexo, 0 veículo parado dentro de faixa, todo carro do trânsito com motorista e primitiva `veh:*`, todo nó com `luz` com 2 postes.
- `y9_f3b_transito_node.mjs`: sobre `api.trafficSim`, 5 min com 14 carros: 0 avanço no vermelho, 0 sobreposição de carros, salto máximo entre passos ≤ velocidade × 0,1 s + 5 cm, giro ≤ 12° por passo, 0 carro que some, ninguém parado mais de 90 s sem motivo; pedestre na faixa → 0 acertos.
- `y9_f3b_transito_vis.mjs`: carro com luz vermelha parado antes da faixa; lente acesa = `stateOf` em 2 clientes; token não atravessa carro parado nem andando; roubo funciona; 0 programas novos em 60 s.
- Adaptar, por mudança de contrato: `v7z_traffic_sim`, `v7z_traffic`, `v8w2_A_fly`, `w4_vis_cyber`, `w5_cyber_voadores`, `x5_ua_node`, `x5_ua_look`, `v7v4_look`, `v9_pedestres_node`. Não afrouxar: trocar o que mede carro-caixa por carro-entidade.

---
## 7. P4: metrô entrável (B5)

### O que existe
[LIDO] Só enfeite: `cy-station` (`cyberBlockAssets.js:350-405`, escadas sólidas e um trem que atravessa), `monorail` (`cyberAtmos.js:348-385`, y 9), `jp-viaduct` (`assetsTokyoBuildings.js:275-325`, y 7,4), pátio de Tóquio (`assetsAsia.js:855-940`). Os trens são caixas sem interior. Cidade moderna e cidade fantasma: nada.
Precedentes: `mallElevator` (teleporte validado), `mallEscalator` (o servidor grava posição a 15 Hz), `tickPlatforms` (o dono é levado e manda a posição), `_placeRiders` (posição do ocupante derivada do veículo em cada cliente).

### Traçado
| | Elevado | Superfície | Subterrâneo |
|---|---|---|---|
| Cruza prédio | não [PROVADO, 72 mapas, meia largura 2,8 m] | não | não |
| Conflito com trânsito e pedestre | só pilares no eixo | cruzamento de nível em toda rua, briga com B4 | nenhum |
| "Percorrendo a cidade" à vista | sim | sim | não se vê a cidade |
| Mudança na cena | nenhuma no chão | refaz as ruas | exige furar o piso, terreno e andares negativos |
| Estilo atual | já é o do cyberpunk e de Tóquio | só no pátio de Tóquio | nenhum |

**Recomendado: elevado nas 4 cidades**, com a cara de cada uma: moderna (viaduto de concreto claro, trem prata e azul), Tóquio (o visual do `jp-viaduct`, trem prata com faixa verde), cyberpunk (viga escura com filete ciano, trem grafite e neon), cidade fantasma (concreto manchado; o trem funciona vazio, com luzes piscando).

### Transporte do passageiro
| Opção | Avaliação |
|---|---|
| A. Como `tickPlatforms`: o dono manda a posição no mundo a cada quadro | a 10 m/s, 100 ms de atraso = 1 m: os outros veriam o passageiro atravessar a parede do vagão |
| B. O servidor grava a posição a 15 Hz (como a escada rolante) | tranco visível, muita rede e muito salvamento |
| **C. O token guarda `ride` com coordenadas LOCAIS do vagão; cada cliente calcula a posição no mundo** | sem atraso relativo, quase sem rede; servidor sabe a posição pela mesma conta |

**Recomendada: C.** A posição do trem é função do relógio do servidor (`serverNow()`): nenhuma mensagem por quadro.

### Contratos
```js
// entidade lógica, uma por linha, sem malha
{ kind: 'prop', primitive: 'pack:metro-line', collider: 'none', id, metro: { v: 1, line: Line, run: { on: true, t0, off: 0 } } }
Line = { style, h: 6.2, floor: 7.15, loop: true, R: 10, path: [['l',x0,z0,x1,z1] | ['a',cx,cz,r,a0,a1]…], len, st: [{ s, side: 1|-1, name }…], trains: 2, cars: 2 }
// passageiro (campo do token; NÃO entra em PLAYER_TOKEN_KEYS: o jogador só muda por metro.*)
ride: { line, t: trem, c: vagão, x, z, f: giro local, seat: null | n }
// cliente → servidor
metro.board { sceneId, id, line, t, c, x, z }   metro.walk { sceneId, id, x, z, f, final }   metro.sit { sceneId, id, seat|null }
metro.leave { sceneId, id, position }           metro.ctl { sceneId, line, op: 'stop'|'go' }   // ctl: só mestre
// servidor → clientes: metro.walk repassado (até 8 Hz, só enquanto anda); o resto é entity.updated comum
```
Medidas: vagão 8,4 × 2,7 × 2,5 m, truques a 5,8 m (meia largura varrida em curva: 1,77 m com raio 10 e 1,84 m com raio 8,5 [PROVADO]); tabuleiro com meia largura 1,9 m; piso da plataforma e do trem na MESMA altura (7,15 m); borda da plataforma a 1,42 m do eixo (vão de 7 cm). Velocidade 10 m/s na reta e 4,5 na curva, aceleração 1 m/s², parada de 18 s (porta abre no 1º segundo, sinal aos 14 s, fecha aos 16,5 s). Volta de ~180 s (512 m) a ~330 s (2.008 m); trens = 2, ou 3 acima de 270 s, igualmente espaçados: espera máxima ~110 s e nunca se alcançam.

### Passos
1. **`shared/metroLine.js`** (puro): `buildPath(rect, R)`, `poseAt(line, s, out)`, `timetable(line)` (tabela de trechos `[t, s, v, a]` de uma volta, montada uma vez e guardada em `WeakMap`), `trainAt(line, run, i, now, out)` → `{ s, v, station, doors: 0..1, left }`, `carPose(line, s, c, out)` (corda entre os dois truques), `toWorld/toLocal`, `INNER` (segmentos locais: paredes, vãos de 1,3 m, bancos, barras de raio 4 cm) e `SEATS`. Sem laço: vai e vem na rua mais longa (`loop: false`), mesma interface.
2. **`build/metroPlan.js`** (`planMetro(res, o, { style, left })`): laços retangulares das `roadSegs` (lados ≥ 45 m), do mais longo para o mais curto, raio 10 (8,5 em ruas < 9 m). Aceita o primeiro com estação em ≥ 3 lados; senão, vai e vem.
   Estação = trecho reto de 18,4 m a ≥ 1 m das curvas; plataforma de 3,2 m; em avenida, passarela da plataforma até a calçada; escada de 24 degraus de 0,30 × 0,40 m com 1,6 m de largura na calçada, sem tocar parede, porta (folga 1,2 m), poste, árvore ou mobiliário. Afastamento ≥ 60 m; de 3 a 6 estações por linha, com o nome da rua.
   Pilares no eixo a cada 12 m, fora de cruzamento, faixa de pedestres e rio. Cruzamentos e faixas saem de `roadSegs`, NUNCA de `res.scene.traffic`: até o P3 entrar, ele só existe no cyberpunk, e o `try/catch` do P0.6 esconderia o erro (cidade sem metrô). Só `if (res.scene.traffic)`, marcar as arestas com pilar em `res.scene.traffic.mid` (rua de 7,5 m: faixa livre de 0,92 m do eixo, pilar de 0,35 m: cabe).
   Retirar o que o volume novo cruza: `monorail`, `cy-station`, `jp-viaduct`, `cy-walkway`, `power-wires` e `neon-span` entre 5,2 e 11 m, árvore a menos de 2,6 m. Com o metrô real, os três primeiros saem do mapa inteiro.
   Saída, nesta ordem: 1 `metro-line` (id pelo P0.8), trechos `metro-deck` de até 36 m (nunca uma peça única: seria testada por todo raio de altura da cena), 1 `metro-station` por estação e até 2 NPCs por estação + 2 por trem (`ride.seat`), exceto na cidade fantasma.
3. **`build/metroAssets.js`**: `metro-line` (vazio), `metro-deck` (laje, guarda-corpo, trilhos, pilares; fundido) e `metro-station` (plataforma, cobertura, bancos, placa com o nome, escada, portões de vidro de 1,2 m com vãos nas portas). `segments(e)`: guarda-corpos, laterais da escada, pilares e portões; os portões dos vãos vêm com `dyn: true` e `gate: { line, st, lado, k }` (P0.1). As entidades usam `collider: 'none'`: com `'box'` o contorno próprio é ignorado (`propView.js:384`).
   `buildWagon(style)`: carroceria com perfil arredondado por `extrude` de `vehicles/kit.js`, janelas de vidro do kit, 2 portas duplas por lado, bancos longitudinais (16 lugares), barras verticais e de teto, painel de linha, luminárias emissivas. Nada de caixa única; nenhuma luz real. Materiais do kit e do `cityKit` (já aquecidos pelos carros).
   Casca em duas malhas: fora (todos veem) e dentro (faces só para dentro). Para quem viaja, teto e casca de fora somem: a parede do lado da câmera não tapa, por construção.
4. **`mods/metro.js`** (cliente):
   a) Monta os trens ao carregar a cena, num grupo próprio (mesmo padrão de grupo de `mods/cyberTraffic.js`), aquecidos por `addWarmer` ANTES de aparecer. Por quadro: `trainAt` + `carPose`, sem alocar. Folhas de porta: 2 malhas por vagão e lado (abrem em sentidos opostos). Fora de 160 m: não desenha.
   b) Passageiros: depois do gerente de veículos (`onUpdate`, prioridade 12), para cada token com `ride`: `displayPos`, `targetPos`, `root.position` e, no lugar, `tok.position[0..2]` = local → mundo (visão e áudio usam `displayPos`, mas uns 30 arquivos medem distância por `token.position`; `_placeRiders` não a atualiza, e o passageiro "estaria" na estação de embarque); `facing` = giro do vagão + `ride.f`. Para o boneco não "correr parado", acertar `v.act.px/py/pz` para que o deslocamento medido em `poses.js:280` seja só o LOCAL. [HIPÓTESE] conferir a ordem com `poses.tick` e com o boneco pintado (`custom.controller.lastPos`).
   c) Andar: `followHooks.unshift`: com `ride`, girar `ctx.dir` para o vagão, `sweepCircle` contra `INNER` (vão da porta livre só com `doors > 0.6`), gravar previsão local, mandar `metro.walk` a até 8 Hz e `final` ao parar; `ctx.handled = true`. Pulo, agachar e escalar ficam desligados a bordo.
   d) Embarcar: token controlado por mim, dentro da caixa de um vagão com porta aberta e pé a ≤ 0,6 m do piso → `metro.board`, sem tecla. Gancho em `heightHooks`: dentro do vagão parado, o piso é `floor`. Desembarcar: passar 15 cm da linha da porta aberta → `metro.leave` com o ponto na plataforma.
   Com o mouse: menu do token "Embarcar no trem" / "Desembarcar", com a porta aberta e a ≤ 3 m.
   e) Portões: ao mudar o estado da porta, alterar `top` dos segmentos com `gate` no lugar (fechado = piso + 1,2; aberto = piso − 1). Nunca `_segDirty`. No evento `segments` da cena, refazer a lista de portões e reaplicar o estado (1.12): toda reconstrução devolve objetos novos.
   f) Sentar: tecla de interagir a ≤ 1 m de banco livre → `metro.sit`. Sons do catálogo: `veiculo.door-open/close`, sinal `chime`, rolamento em laço a até 60 m.
   g) Mestre: menu da estação e da linha: "Parar trens" / "Seguir". Em qualquer estação: "Próximo trem em 0:42".
5. **`server/mods/metro.js`**:
   a) `metro.board`: dono ou mestre; token vivo, sem veículo, montaria, móvel, corpo carregado por outro ou escalada; `trainAt(now)` com porta aberta (tolerância de 600 ms); posição viva a ≤ 2,5 m da porta; então `applyEntityChanges` com `ride`.
   b) `metro.walk`: finito, dentro da caixa, fora de parede, ≤ 8 m/s, `combatMoveCheck`; atualiza na memória e repassa; `final` grava. `metro.sit`: assento livre.
   c) `metro.leave`: porta aberta (ou linha parada pelo mestre); posição a ≤ 1,5 m da porta, do lado da plataforma; `{ ride: null, position }` numa gravação só.
   d) `token.move` e `drag` de token com `ride`: do jogador, ignorados; do mestre, soltam (`ride: null`) e movem.
   e) `api.metroPos(room, sid, tok)`; `api.refKeys.push('ride.line')`; embrulhar `entity.delete`: linha apagada → antes, gravar nos passageiros a posição do ponto da rua mais próximo, no chão (senão ficariam no ar).
   f) Relógio de 500 ms só com passageiros: `tok.position` = posição calculada, na memória, sem aviso (para dano, visão e salvamento). Token na via, com o trem a menos de 1,6 m: atropelamento pelo mesmo caminho do trânsito (`api.runoverThrow`).
   g) `metro.ctl`: `stop` → `off = now - t0`, `on: false`; `go` → `t0 = now - off`. Reiniciar o servidor não muda nada: a conta usa o relógio.

### As guardas da Fase 2 que não podem puxar o passageiro
`posGuard`, `moveLimit`, `physics.edge`, `groundGuard` e `gmAreas`: isentos por `ride` no P0. Ao descer, `metro.leave` grava pelo servidor e `moveLimit` recomeça o balde ("o servidor mexeu", linha do `b.ep`). Queda e gravidade: nenhuma gravação de posição acontece enquanto há `ride`.

### Aceite e testes
- `y9_f3b_metro_node.mjs`: 4 cidades × 3 tamanhos × 8 sementes: 1 linha por mapa, ≥ 3 estações (vai e vem: ≥ 2), 0 parede, porta ou prédio no volume (meia largura 1,9 m; de 5,2 a 10 m), escada sem obstáculo, 0 pilar em cruzamento ou faixa, trens nunca a menos de 20 m um do outro em 1 h simulada, laço visitando os 4 lados do anel. Hoje: 0 linhas → falha.
- `y9_f3b_metro_srv.mjs`: embarcar com porta fechada, de longe, morto ou token alheio → recusado; viajar uma volta inteira → posição do servidor a ≤ 0,3 m da conta do cliente; `token.move` do jogador a bordo ignorado; desembarcar em outra estação e andar normalmente, sem ser puxado; duplicar a cena → passageiros ligados à linha da cópia; queda de conexão a bordo e volta → ainda no vagão; linha apagada → passageiro no chão.
- `y9_f3b_metro_viagem.mjs` (navegador, 2 clientes, 4 cidades em execuções separadas): entrar andando, andar entre bancos, não atravessar parede com o trem em movimento, descer na estação seguinte; distância passageiro–vagão igual nos 2 clientes (≤ 5 cm); 0 programas novos; número de luzes igual antes e depois; desenhos ≤ +10% sem trem e +60 com 1 trem à vista.
- `v8w2_A_station` e `x5_jc_tokyo_cyber` medem os enfeites retirados: reescrever para a linha nova.

---
## 8. Como rodar
```
cd tools/qa
node tests/y9_f3b_<nome>_node.mjs                                             # Node puro
powershell -ExecutionPolicy Bypass -File server.ps1 3521                      # servidor próprio (portas 3520-3529)
node tests/y9_f3b_<nome>_srv.mjs 3521                                         # servidor real, sem navegador
node run.mjs http://localhost:3521 tests/y9_f3b_<nome>.mjs out/y9_f3b_<nome>  # navegador: um por vez, trava normal
```
Prova contra o código antigo: `routeSwap` (`tests/v6d_lib.mjs`) para arquivos do cliente. Para o servidor, `git worktree` NÃO é permitido pelas regras; extrair com `git show 126c3ed:<arquivo>` para uma cópia fora do repositório e subir de lá.
Fechamento: `smoke`, `x5_diag_progs_lib` (0 programas em jogo), `v5d_vehicles`, `x5_b1_veh`, `v7z_traffic_sim`, `y9_f2a_posguard_node`, `y9_f2_vila_custo`.

## 9. Riscos
| Risco | Tratamento |
|---|---|
| Custo do trânsito em computador fraco | modelo de longe antes do trânsito; teto por tamanho; aceite medido; o mestre baixa ou desliga |
| Posição viva gravada no meio de um arrasto com o mouse | só amostra `foot` (andar em 3ª pessoa) é gravada; a do mouse vale 2 s e some |
| Colisão nova com veículo em movimento prende pessoa entre carro e parede | o carro para a 0,3 m; `depenetrate` já existe; testar em rua de 7,5 m |
| Viaduto tapa a rua na visão de cima do mestre | [HIPÓTESE] esconder tabuleiro e cobertura pelo mesmo corte dos telhados; conferir antes de escrever código novo |
| Diferença de relógio entre cliente e servidor | porta com folga de 600 ms; o cliente só embarca com a confirmação |
| Semáforo e trânsito contra a 3.1 | a 3.1 usa `canWalk`; não cria segundo relógio |
| `city.js` e `themeCity.js` mexidos por outro pacote | o P0 entra primeiro |

## 10. Decisões do dono (o plano segue com o padrão indicado)
1. Mapas já salvos: trânsito por botão do mestre; metrô só em mapas novos. **Perda a aprovar:** o cyberpunk já salvo fica sem os carros-caixa de hoje até o mestre apertar o botão. (Padrão.)
2. Metrô elevado nas quatro cidades, em vez de subterrâneo. (Padrão.)
3. Cidade fantasma: sem carros, semáforo piscando em amarelo, metrô andando vazio. (Padrão.)
4. Roubar carro do trânsito liberado aos jogadores, sem teste. (Padrão; o mestre pode proibir.)
5. O metrô substitui o monotrilho, as estações falsas e o viaduto de Tóquio. (Padrão.)
6. Explosão deixa de detonar na hora os veículos vizinhos: eles levam dano e só explodem se o PV zerar. (Padrão.)
7. Carros de chão do cyberpunk trocados agora, por exigência da 3.2; os voadores seguem para a Fase 7. (Padrão.)

## 11. Conferência com o texto da 3.2
| Frase do pedido | Onde |
|---|---|
| emissor preso ao veículo, nunca no ponto da batida | P1, passo 6 (mesmo efeito de `vehicle.add`, sem malha por carro) |
| só danificado: fumaça leve do capô, nunca espalha | P1, passos 1-3 e 6a |
| fogo só em dano crítico ou incêndio real | P1, passos 1-2 (≤ 15% do PV; incêndio encostado aquece até lá) |
| ao sair, tirar da lista de passageiros e do vínculo | já acontece na hora [PROVADO]; cópia vinculada: P0.4 e passo 8 |
| dano só a quem está no raio real naquele instante | P0.2 e P1, passo 8 |
| jato preso ao hidrante; levado → cano quebrado ou fim do efeito | P2 |
| ciclo verde → amarelo → vermelho sincronizado | P3, passos 1 e 4 |
| veículos reais já existentes, com motoristas NPC | P3, passo 3b-c |
| param no vermelho, respeitam carros e pedestres | P3, passo 5b-f |
| metrô em todas as cidades, percorrendo a cidade | P4, passo 2 |
| portas que abrem nas estações, bancos e barras | P4, passos 1 e 3 |
| colisão interna que leva o jogador; subir e descer livre | P4, passos 4-5 |

## 12. Não verificado
- Nada foi medido em navegador: aparência, FPS, desenhos reais e shaders são metas, não resultados.
- O dano de fogo, o incêndio na grama e o atropelamento usam a mesma posição velha por leitura do código; só a explosão foi reproduzida.
- Passos marcados [HIPÓTESE]: animação do passageiro (P4, 4b), corte do viaduto na visão de cima (seção 9) e ruas de mapas antigos (P3, 8).
- O teste do traçado usou caixas aproximadas para os objetos; as paredes foram exatas. A escada foi testada com 10 × 1,6 m e a plataforma com 3,2 × 18,4 m a 1,75 m do eixo (o plano usa 1,42 m, mais longe dos prédios).
- As ruas do cyberpunk foram reconstruídas a partir do grafo no meu teste, com largura 10 ou 16 m.

## 13. Revisão do Opus principal (2026-12-22): vale sobre o texto acima
- Padrões da seção 10 aceitos, MENOS o 1 para o cyberpunk: nada de perder os carros. Cena salva com `scene.traffic` v1 é convertida SOZINHA, uma única vez, no cliente do mestre ao abri-la
  (mesmos passos 3b-d; grava `scene.traffic` v2 no fim, e é essa versão que impede repetir; se falhar no meio, desfaz o que criou). Respeita `cyberAtmos.traffic === false` e o teto. Com mais de um mestre conectado, só um converte
  (pedido ao servidor com trava por cena). O botão continua existindo para as outras cidades salvas. Teste: abrir cena v1 com 2 mestres → uma frota só; reabrir → nada muda.
- Enquanto o P3 não entra, os carros-caixa atuais do cyberpunk continuam funcionando: nenhum pacote anterior pode quebrá-los.
- Viaduto na visão de cima: conferir ANTES de escrever a arte do P4 (hipótese da seção 9) e relatar.
- Toda meta de custo da seção 6 é critério de aceite; se estourar, reportar com os números, não ajustar o critério.

### Nota do Opus após o P1 (2026-12-22): vale para o P3 (trânsito)
- Modelo de longe (`farRep.js`): cada cor gera um molde (13 carros = 13 moldes, 22 MB). O trânsito deve sortear de uma paleta fechada (até 6 cores por modelo) ou tirar a cor do molde (cor por instância). Medir a travada quadro a quadro ao montar moldes numa cidade grande.
- F num carro do trânsito tira o motorista NPC (só parado). Carona continua possível escolhendo o banco no menu: conferir.
- Colisão com carro em movimento: `manager.js` ainda marca `_segDirty` quando o carro anda; com muitos carros isso refaz os segmentos sem parar. O P3 precisa tirar essa marca e provar a colisão pelo caminho `dyn` do P0.

### Contrato do P3a para o P3b (entregue e revisado em 2026-12-22)
- `traffic.v` = `{ t, sceneId, ts, c: [id, x, z, giro, v, volante, bits, …] }`, 7 campos por carro, ~10 Hz. giro = atan2(dx, dz); volante em rad (±0,6, positivo no sentido em que o giro cresce); altura = `e.position[1]`.
  bits: 1 freio, 2 seta esquerda, 4 seta direita, 8 alerta (o `manager.feed` ainda não tem campo para setas nem alerta). Trânsito desligado ou cena em conversão: um último quadro com v = 0.
  `release` (roubo, batida) manda `entity.update` com a posição e `vehicle.traffic: false`; quando o carro sai por outro motivo, vale o último quadro.
- `traffic.frame`: só voadores, formato antigo. Buzina: `interact` com `action: 'horn'` e `value.on`.
- `scene.traffic` = `{ v: 2, nodes: [x, z, grau, luz, fase, hx, hz], edges: [de, para, x0, z0, ux, uz, len, eixo, av, largura], left?, lights?, fly?, walks?, target?, spawned?, mid? }`.
- `settings`: `traffic.on`, `traffic.max` (0..16 ou null = o do mapa), `traffic.lights` (`auto|flash|off`; só `flash` e `off` se sobrepõem à cena), `traffic.carjack`.
- `shared/trafficLights.js`: `nodeOffset, stateOf, leftMs, canWalk, nearestNode, lightMode, CYCLE, PERIOD`; no cliente, com `app.socket.serverNow()`.
- Poste: `sig = [dx, dz, ry, fase]`, ry NE 0, SO π, NO π/2, SE −π/2. Em NO e SE o eixo de cada face se inverte: `signalHeads` tira o eixo do `ry`, não da letra A/B.
- `build/trafficSetup.js`: `planSignals(graph, entities)` → `{ create, light }`; `planTrafficFleet({ entities, graph, rng, era, night, cap })` → `{ create (carros, depois motoristas), remove (entidades), count }`; `FLEET_CAP, FLEET_MAX, TRAFFIC_COLORS, newTrafficId`.
- Conversão `traffic.convert { sceneId, op, traffic? }`: `begin` → `{ granted: true, removed, graph|null }` ou `{ granted: false, reason: 'done'|'off'|'busy' }`; `done`/`abort` sem a trava → `nolock`; a trava solta se o mestre sair ou após 5 min.
  Sequência: begin → planSignals (marcar `nodes[i][3] = 1` para cada índice de `light`) → planTrafficFleet → `dressGenerated` nos motoristas → criar → SÓ DEPOIS remover → `graph.target = count` → `done` com o grafo em `traffic`. Falha no meio: apagar o que criou e `abort`.
  A remoção dos `pack:traffic-light` decorativos de Tóquio está em `setupTraffic`, não em `planSignals`: repetir na conversão.
- `api.trafficSim`: `release(room, sid, id, motivo)`, `speedOf(room, sid, id)`.
- `api.npcReact` ainda não existe (chega com o F3A-P4): o motorista desce, mas não se afasta.

---
## 14. Contrato do P4a para o P4b (arte e cliente do metrô)

### Interruptor
`build/metroPlan.js` exporta `METRO = { on: false }`; `planMetro` também aceita a opção de geração `metro: true`. Desligado, o mapa é
idêntico ao de 6f62a47 (`y9_f3b_metro_off_node.mjs`). **O P4b liga** (`METRO.on = true`) só quando `build/metroAssets.js` e
`mods/metro.js` estiverem prontos, e então adapta `v8w2_A_station` e `x5_jc_tokyo_cyber` (os enfeites saem do mapa).

### `shared/metroLine.js` (puro)
- `SPEC`: medidas e tempos (`H 6.2`, `FLOOR 7.15`, `CAR_LEN 8.4`, `CAR_W 2.7`, `CAR_H 2.5`, `CAR_PITCH 8.8`, `BOGIE 2.9`, `IN_X 4.1`, `IN_Z 1.25`,
  `DOOR_X [-2.1, 2.1]`, `DOOR_W 1.3`, `PLAT_LEN 18.4`, `PLAT_W 3.2`, `PLAT_EDGE 1.42`, `DECK_HALF 1.9`, `WALK_R 0.25`, portas: abre 0–1 s,
  sinal 14 s, fecha 15,5–16,5 s, parte 18 s).
- Traçado: `buildPath(rect, R, turn)`, `pathLength`, `pieceLength`, `poseAt(line, s, out)`, `nearestS(line, x, z, straight)`.
- Relógio: `timetable(line)`, `clockMs`, `stoppedByGM`, `stopRun`, `goRun`, `doorsAt(tau)`,
  `trainAt(line, run, i, now, out)` → `{ s, v, dir, station, side, dwell, tau, doors, chime, left, lap }`, `nextArrival(line, run, st, now)`
  (s; 0 = parado nela; null = linha parada). `now` no cliente = `app.socket.serverNow()`. Passe sempre o mesmo `out` no laço por quadro
  (`timetable` é guardada por objeto `line`: não mute a linha).
- Vagão: `carS`, `carPose(line, s, c, out)` → `{ x, y, z, dx, dz, yaw }`, `toWorld`, `toLocal`, `facingWorld`, `facingLocal`,
  `ridePose(line, run, ride, now, out)` → `{ x, y, z, facing, pose }`, `doorPoints(side)`.
- Interior: `INNER { segs: [{a:[x,z], b, kind:'wall'|'bench'}], doors: [{side,k,a,b,x}], poles: [{x,z,r}] }`, `SEATS` (16, `{x,z,f}`),
  `innerFree(x, z, r, openSide)`, `innerCrosses(x0, z0, x1, z1, openSide)` (`openSide` 0 = fechadas, ±1 = lado aberto, 2 = os dois).
- Entidades: `isLine`, `linesOf(entities)`, `stationPose(line, i)`, `lineOfStation(entities, stationEntity)`, `trainCount(line)`.

Eixos: x local = sentido crescente de s (o vagão NÃO vira no vai e vem); z local lateral, mundo = `(x + dx*lx - dz*lz, z + dz*lx + dx*lz)`;
`rotation.y = yaw = atan2(-dz, dx)`; `facing` do token = `atan2(dz, dx)`; `side` = sinal de z local onde fica a plataforma (é o lado cujas
portas abrem).

### Entidades geradas (todas `kind: 'prop'`, `collider: 'none'`, `noCompanions`, ordem: linha, trechos, estações, gente)
- `pack:metro-line`, posição [0,0,0], sem malha: `metro: { v: 1, line, run: { on, t0, off } }`,
  `line = { style, h, floor, loop, R, path, len, cars, trains, st: [{ s, side, name }] }`. Id `tv…` aleatório.
- `pack:metro-deck` (um por trecho ≤ 36 m), posição = meio do trecho (y 0), rotação 0, `level 2, roof: true`:
  `params = { style, path: [1 peça 'l'|'a' relativa à posição], pillars: [[x, z, yaw]] relativos, y: 7.15, h: 6.2, w: 3.8 }`.
- `pack:metro-station`, posição = centro da parada no eixo (y 0), `rotation.y = yaw`, `level 0` (nunca é cortada):
  `params = { style, name, st (índice em line.st), side, floor, len 18.4, w 3.2, edge 1.42, doorW 1.3, doors: [x local dos 4 vãos],
  stair: { x0 (topo), x1 (pé), z (centro, com sinal), w 1.6, n 24, rise ~0.298, tread 0.4 }, walk: null | { x0, x1, z0, z1 } (passarela) }`.
- `pack:metro-cover` (cobertura, separada para o corte), mesma posição/rotação, `level 3, roof: true`:
  `params = { style, side, floor, len, w, edge, h: 3.2 (acima do piso) }`.
- Passageiros: `kind: 'token'`, `npc.role 'commuter'`, `level 2`; esperando (sem `ride`, y = 7.15) ou sentado (`ride`, `pose 'sit'`).
  Cidade fantasma: ninguém. `style` = `'moderno'|'toquio'|'cyber'|'fantasma'`.
- Token a bordo: `ride = { line: id, t, c, x, z, f, seat: null|n }`.

### Primitivas que a arte cria (`build/metroAssets.js`, registrar `metro-*` e `pack:metro-*`)
- `metro-line`: grupo vazio.
- `metro-deck`: laje de `h` a `floor` (topo dos trilhos ≤ `floor` do vagão), largura `w`, guarda-corpo, trilhos, pilares em `pillars`
  (seção ≤ 0,7 m: em rua de 7,5 m sobra 0,92 m do eixo para os carros); fundido. `segments(e)`: guarda-corpo e pilares.
- `metro-station`: plataforma de z = `side*edge` a `side*(edge+w)`, topo em `floor`, comprimento `len`; portões de vidro de 1,2 m na borda
  com vãos de `doorW` nos `doors`; bancos; placa com `name`; escada conforme `stair` (degraus do pé `x1` ao topo `x0`, patamar até
  `x = ±len/2`); passarela `walk`. `segments(e)`: laterais da escada, pilares, portões; os dos vãos com `dyn: true` e
  `gate: { st, k }` (linha achada por `lineOfStation`). Degraus e plataforma precisam de gancho de altura (`app.scenes.heightHooks`)
  ou malha que valha como chão, como as escadas de `engine/levels.js`.
- `metro-cover`: telhado a `floor + h`, sobre a plataforma, com os apoios na borda de fora.
- `buildWagon(style)`: 8,4 × 2,7 × 2,5 m, piso em 0 local (posto em `y = floor`), truques a ±2,9, vãos em `DOOR_X` dos dois lados,
  bancos em `INNER`/`SEATS`, barras em `INNER.poles`. Casca de fora e de dentro separadas (para quem viaja, some a de fora e o teto).
- Os trens não são entidades: o corte de telhados não os esconde sozinho (`mods/metro.js` deve escondê-los quando `app.levels.manual` cortar
  o andar 2, se quiser).

### Mensagens (servidor: `server/mods/metro.js`)
| Cliente → servidor | Regra |
|---|---|
| `metro.board { sceneId, id, line, train, car, x?, z? }` (o `t, c` do rascunho da seção 7 não serve: `t` é o tipo da mensagem) | dono ou mestre; vivo, livre; porta aberta (±600 ms); ≤ 2,5 m de um vão do lado da plataforma; `|y − floor| ≤ 1,2`; responde `{ ok, ride }` |
| `metro.walk { sceneId, id, x, z, f, final }` | até ~8 Hz; dentro de `INNER`, ≤ 8 m/s; responde `{ ok, reason?, x?, z? }`; `final` grava |
| `metro.sit { sceneId, id, seat|null }` | lugar livre e a ≤ 1,2 m; grava `pose 'sit'` |
| `metro.leave { sceneId, id, position }` | porta aberta ou linha parada; posição a ≤ 1,5 m do vão, do lado de fora; grava y = floor |
| `metro.ctl { sceneId, line, op: 'stop'|'go' }` | só mestre |
| `metro.stats` | só mestre: `{ ticks, avgMs, maxMs, riders, lines, hits }` |

| Servidor → clientes | |
|---|---|
| `metro.walk { sceneId, id, x, z, f }` | repasse para os OUTROS; atualizar `ride` local (só o `final` vem como `entity.updated`) |
| `metro.walk { …, correction: true }` | só para quem andou e foi recusado: voltar para `x, z` |
| `entity.updated` | todo o resto (`ride`, `position`, `pose`, `metro.run`) |

Do cliente, a bordo: usar só `metro.*`. `token.move`, `drag` e posição por `entity.update` do jogador são ignorados; do mestre, soltam e movem
(menos `drag` com `foot`/`audit` e o movimento que vinha a caminho até 1,5 s após o embarque). Porta fechando: quem está dentro da caixa do
vagão sem `ride` ganha `ride` pelo servidor. Corpo carregado leva cópia do `ride`. A posição do passageiro gravada no servidor é atualizada a
cada 500 ms sem aviso: o cliente calcula a posição dele (`ridePose`) a cada quadro e a escreve em `tok.position`/`displayPos` (P4, 4b).

Recusas e casos de borda (o cliente precisa tratar):
- Jogador morto/caído ou sendo carregado: `metro.walk`, `metro.sit` e `metro.leave` recusados. Sentar carregando alguém: recusado.
- Jogador a bordo: `vehicleId`, `mountId`, `furniture` e `climbing` em `entity.update` são descartados (como `position`); `interact`
  `enter`/`seat` com o token dele dá "Saia do trem primeiro".
- Quem sai do trem por qualquer caminho leva junto o corpo que carrega.
- `gore.ragdoll` de token a bordo responde `{ ok: false, riding: true }` e não grava nada (posição e sangue ficariam no ar sobre a via):
  no cliente, o corpo a bordo não deve ser arremessado.
- `ride` de linha que não existe mais é limpo no primeiro movimento.
- `actions.carry` do jogador entre dentro e fora do trem só com a porta aberta ("As portas estão fechadas"); entre dois a bordo, só no
  mesmo vagão.

Para o P4b ainda:
- Os pilares fazem parte do `metro-deck` (`roof`): somem com o corte, mas a colisão deles continua.
- `ridePose` reaproveita `out.pose`: use um `out` por passageiro se for guardar a pose.
- `y9_f3b_metro_srv` usa Tóquio média, semente 3 (o trem chega a 10 m/s), e leva 698 s (medido, com a volta): não cortar com `timeout` curto.

### Passo 0 (viaduto na visão de cima do mestre): resolvido sem código novo
Medido em Tóquio com o `jp-viaduct` (`y9_f3b_metro_corte.mjs`, prints em `tools/qa/out/y9_f3b_metro/`): com `level: 2, roof: true`, o botão
"T" do seletor de andar e o `roofHidden` (botão de telhados do mestre) o escondem; em "Auto" ele fica. Por isso trechos e cobertura são
`roof` e a estação (plataforma e escada) não. Não medido: a bolha transparente (`engine/xray.js`) com o tabuleiro novo.
Atenção: `roofHidden` vale para todos os clientes, e com o passageiro seguido pela câmera o "T"/"1" também esconde o tabuleiro (só visual).

### Arquivos alheios: linhas propostas (não editadas)
1. `public/js/mods/npcWalkers.js:99`: acrescentar `|| e.ride` à condição de parar (garçom/barista levado no trem não deve sair andando).
2. `public/js/mods/groundGuard.js` e `engine/physics.js`: já isentam `ride` (P0).

### Desvios do plano e o que ficou fora (P4a)
- Sem laço (vai e vem) leva 1 trem só (2 na via única bateriam). Nos 120 mapas medidos, 119 laços e 1 vai e vem (Tóquio pequeno semente 8).
- `metro.board` usa `train`/`car` (não `t`/`c`). `traffic.mid` é um booleano (é o que `cyberTraffic.js` lê): com pilar, o trânsito do mapa
  todo deixa de ultrapassar pelo centro.
- Atropelamento na via só com o mestre conectado (dano por `destr.hurt` e arremesso por `api.runoverThrow`); o trânsito sem mestre desconta
  o PV no servidor, o metrô não.
- Pilar a cada 12 m, deslizado até 4,5 m ou pulado em cruzamento, faixa, rio ou objeto: vãos maiores existem.
- Testes: `y9_f3b_metro_off_node.mjs`, `y9_f3b_metro_node.mjs [sementes]`, `y9_f3b_metro_srv.mjs <porta> [0 = sem a volta]`,
  `y9_f3b_metro_corte.mjs` (navegador). Falta para o P4b: `y9_f3b_metro_viagem.mjs`.
