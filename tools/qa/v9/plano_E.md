# Plano E: NPCs borrados (item 1.3)

**Situação**
- A causa está provada e a correção está escrita em trocas exatas, pronta para o Sonnet aplicar.
- Falta uma validação: no ultra com DPR 1,5, o teste de aceite no navegador **reprovou no nascimento** mesmo com a correção. Depois de estabilizar, ficou tudo nítido. A etapa 2 do plano trata disso.
- Não editei `public/` nem `server/`. Não há servidor nem fila meus no ar.

## 1. Diagnóstico

O borrão é uma imagem pequena (128 ou 256 px) esticada, porque o desenho no tamanho certo não chega. Os arquivos ficam em `C:\Users\gallo\Desktop\PUC\Tabletop2\public\js\characters\`.

### Causas

| # | Causa | Onde | Contribuição medida | Estado |
|---|---|---|---|---|
| 1 | **Fome na fila.** O último a pedir é atendido primeiro. Quem está fora da tela tem a mesma prioridade 0, que nunca expira. Ao passar de 400 pedidos, a fila corta para 300. | `frames.js:84-118` | Basta sozinha para borrar para sempre. Com só as receitas corrigidas, 14 de 24 NPCs da tela nunca ficam nítidos. | Provado (navegador e simulação) |
| 2 | **Receita órfã.** O registro guarda 200 receitas. O pedido de uma receita expulsa é descartado em silêncio. | `frames.js:59` e `:120` | Também basta sozinha. Com só a fila corrigida, 14 de 24 nunca ficam nítidos e há 60 órfãos. No hospital há 327 receitas e **86 a 89 de 356 NPCs órfãos**, sem melhora em 60 s. | Provado |
| 3 | **Cache girando.** Quadros inteiros (cerca de 70% transparentes) enchem 256 MB, e o laço despeja o que logo vai precisar. | `frames.js:159`, `worker.js:34`, `dollMedia.js:39` | 109 a 120 despejos/s e 75 a 150 pinturas/s sem parar. Alimenta a causa 1. | Provado |
| 4 | **Nascimento em 128 px**, esticado até o quadro certo chegar. O quadro substituto também é procurado do menor para o maior. | `dollMedia.js:415` e `:498` | Com 1 e 2 corrigidas, sobram 0,2 a 0,6 s de borrão em 900 px de altura e 1,5 s em 1350 px. | Provado (simulação) |
| 5 | **Teto de 768 px.** | `frames.js:10`, `dollMedia.js:525-528` | No ultra/DPR 1,5, NPC a 4 m ocupa 1142 px e recebe 768 (0,67). Só afeta quem está bem perto. | Provado |
| 6 | **Desfoque de profundidade do ultra.** | pós-processo | Na câmera orbital, a nitidez cai para 0,71 a 0,78. Na comparação visual a diferença é sutil. | Medido; fora desta correção |

**Sem efeito:**
- SSR e SSAO (1,00).
- Conta de pixels/DPR: `_chooseLod` já usa o buffer real.
- Caminho de imagem comum: os NPCs dos mapas medidos são todos `doll`.
- Mipmap e anisotropia não ajudam, porque o problema é ampliação.

### "Para sempre" × "por N segundos" (navegador, código atual)

| Cena | Resultado |
|---|---|
| Teste de aceite: 260 receitas, 24 na tela, alta | **Para sempre:** 14 de 24 nunca nítidos; 58% do tempo borrado |
| Cidade, alta | Por tempo: 90% nítidos em 4,5 a 9,3 s |
| Vila, alta (19 NPCs) | Por tempo: 13 de 19 borrados na chegada; metade nítida em 1,2 s e 90% em 6,5 s; o pior mostrou borrão por 9 s |
| Hospital, ultra/DPR 1,5 | Os 5 NPCs a até 30 m ficam nítidos em 0,7 s (1 limitado pelo teto); os órfãos estão fora dali |

### Com a correção (navegador)

| Cena | Nitidez | Cache | Pinturas, antes → depois | FPS |
|---|---|---|---|---|
| Cidade (rua), alta | 0 s de borrão | 256 → 84,6 MB | 327 → 0 síncronas | 18 → 19 |
| Vila, alta, 15 s | 90% em 0,16 s; pior borrão 0,17 s | 255,9 → 91 MB (ainda enchendo) | 2.532 → 1.662 | 25 → 25 |
| Hospital, ultra/1,5, 60 s | 90% em 0,14 s; 0 borrão; 1152 px de perto | 255,9 → 66 MB | 7.226 → 265 (0/s no fim) | 50 → 49 |
| Aceite, alta (**versão 1** do patch) | 24/24; 90% em 0,68 s; 0 órfãos | 114 MB | fila 0 | não comparado |
| **Aceite, ultra/1,5 (versão final): REPROVA** | 3/24 em 1,5 s; 90% em 11,2 s; borrão de até 4,9 s. Depois: 0% borrado, 0 órfãos, 24/24, aproximação em 72 ms | 196 MB | 340 até todos ficarem nítidos | não medido |

**Sobre a reprovação:** cada pintura levou **1.759 ms** em média no início, contra 29 ms no hospital com o mesmo preset. Minha hipótese, **não provada**, é falta de CPU na troca para o ultra, com outros testes e o limitador ligados. Não rodei o código atual nessa mesma condição, então não sei quanto disso vem do nível de 1152 px.

**Imagens que olhei:**
- Teste de aceite em alta: antes, os 4 NPCs da frente aparecem borrados e virados para o lado errado aos 16 s; depois, nítidos.
- Cidade em alta: borrada aos 5 s, nítida aos 60 s.
- As da vila saíram sob a tela "Preparando gráficos".
- A do hospital mostra uma parede, então ali valem só os números.

## 2. Opções

| Opção | Veredito |
|---|---|
| Só fila ou só receitas | Não resolve: 14 de 24 continuam presos em cada caso |
| Só aumentar a memória | Não ataca a fila nem os órfãos |
| Mínimo de 512 px para todos, ou mipmap | Mais custo sem atacar a causa |
| Só subir o teto | Só ajuda quem está bem perto |
| **Fila + receitas + recorte + entrada com fade; depois 1152 px** | **Recomendada** |

Efeito de cada letra do patch:
- **R + P** (receitas e fila) acabam com o "para sempre". As duas são necessárias.
- **H** (entrada) elimina o borrão inicial.
- **C** (recorte) reduz a memória: 308 → 104 MB na simulação.
- **T** (1152 px) serve só para quem está perto.
- **F** (substituto melhor) **não mostrou efeito medido**. Mantenho por ser pequena e corrigir a ordem errada; pode sair sem prejuízo conhecido.

## 3. Plano para o Sonnet

**Fonte exata das mudanças:** `C:\Users\gallo\Desktop\PUC\Tabletop2\tools\qa\tests\y9_npc_fix\patch.txt`. Cada trecho antigo aparece uma única vez nos arquivos atuais (conferido hoje).

| Arquivo | Linhas atuais | Mudança |
|---|---|---|
| `characters/frames.js` (CRLF) | 9-10 | Nível 1152, interruptores `SHARP`, `blitFrame`, `MAX_RECIPES` |
| | 59 | Registro de 200 → 1000 receitas |
| | 85-87, 102, 116 | Prioridade acompanha quem pede; pedido não renovado expira; fora da tela só usa worker parado |
| | 123, 126-127, 136, 159-162 | Proporção vinda do boneco; quadro recortado no cache |
| `characters/worker.js` (CRLF) | 6-8, 20, 34 | `paintedBox`; 48 → 400 receitas; envia só o retângulo pintado |
| `characters/dollMedia.js` (CRLF) | 7, 34-35, 39 | Imports, constantes, cache 256 → 384 MB |
| | 154-155, 401-402, 408-418, 418-426 | Na tela/fora da tela, prioridades, novo registro da receita, espera e fade |
| | 435, 453-454 | Pré-pintura de golpes limitada a 768 e com prioridade 4 |
| | 492, 498-502, 511-514, 525-528, 582 | `_onScreen`, fade, substituto, `blitFrame`, até 4 bonecos em 1152, limpeza |
| `horror/creator.js` (**LF**) | 11, 119-120 | Usa `blitFrame`. **Obrigatório**, pois o quadro do cache passa a vir recortado |

### Etapa 1: aplicar
Rodar em `C:\Users\gallo\Desktop\PUC\Tabletop2\tools\qa`:
1. `node tests/y9_npc_check.mjs` deve dar ok nos 4 arquivos. Se algum trecho não casar, parar e reportar.
2. Aplicar mantendo as quebras de linha. Não executei este comando, porque ele edita `public/`:
```
node --input-type=module -e "import {applyPatch} from './tests/y9_npc_lib.mjs'; import fs from 'node:fs'; for (const [f,s] of Object.entries(applyPatch())) fs.writeFileSync('../../public/js/'+f, f.startsWith('characters/') ? s.replace(/\r?\n/g,'\r\n') : s)"
```
3. `node --check` nos 4 arquivos. O `git diff --stat` deve mostrar só as linhas trocadas, não o arquivo inteiro.
4. `node tests/y9_npc_node.mjs` com `VH=900`, `1350` e `2025` deve **sair 0** nos três. Hoje sai 1 nos três.

### Etapa 2: aceite no navegador
Um teste por vez, com servidor próprio e sem `FIX=1`, porque o patch já estará aplicado:
```
GPU=1 node run.mjs http://localhost:<porta> tests/y9_npc_sharp.mjs out/y9_npc
GPU=1 PRESET=ultra DPR=1.5 node run.mjs http://localhost:<porta> tests/y9_npc_sharp.mjs out/y9_npc
```
- **Alta:** `pass: true`. Com `HEAD=1` deve reprovar, o que prova que o teste pega o defeito.
- **Critérios do teste:**
- pelo menos 95% no nível certo em 1,5 s, ou todos nítidos com até 3 pinturas por boneco da tela;
- nenhum borrão acima de 300 ms;
- 0 órfãos;
- aproximação nítida em até 1 s;
- até 2% borrado em regime.
- **Ultra/1,5:**
- Se reprovar com `t15.svc.avgMs` acima de 200, repetir uma vez com a máquina livre.
- Se reprovar de novo, rodar com `OFF=T`.
- Se passar sem o T, entregar com `near` desligado em `SHARP` e reportar.
- Se também reprovar, parar e reportar. **Não afrouxar o teste.**

### Etapa 3: regressão
- Testes: `smoke`, `tokenhitch`, `spawnhitch`, `v7s2_aim_perf`, `x5_pp_pick`, `w4_vis_anim_attacks`, `v5w_perf`.
- Confirmar 0 compilações novas de shader.
- Olhar o criador de personagem de terror e, depois que "Preparando gráficos" sumir, vila, hospital e Japão.

### Custo
- **RAM:** o limite do cache sobe para 384 MB. O uso medido caiu para 66 a 91 MB nos mapas e 196 MB no pior teste.
- **Vídeo (calculado):** cerca de 9 MB a mais com 4 bonecos em 1152 px.
- **Por pintura, inteiro → recortado:**
- 448 px: 32 ms, 619 → 183 KB;
- 768 px: 84 ms, 1819 → 535 KB;
- 1152 px: 157 ms, 4091 → 1187 KB.
- **Recorte:** soma 0,2 a 5,6 ms por pintura, no worker.
- **Thread principal:** FPS igual nas três cenas comparadas. Se os workers atrasarem, há no máximo uma pintura síncrona por quadro, de até 448 px (cerca de 32 ms).

## 4. Riscos, decisões e lacunas

**Riscos**
- NPC pode ficar invisível por até cerca de 1,2 s ao nascer. Com quadros muito lentos passa disso: 3,9 s no teste ultra.
- NPC fora da tela fica parado, então a sombra dele pode parecer congelada. Quem anda a menos de 15 m continua animando.
- O fade usa o mesmo pontilhado de "carregado/oculto" (`actions/poses.js:92`, `mods/horror.js:261-262`). O patch cede a vez, mas isso não foi testado no navegador.
- `import/puppetMedia.js` (personagem importado de PNG) tem a mesma ordem ruim de substituto e ficou de fora.

**Decisões do dono**
1. Aceita o NPC surgir com fade, em vez de aparecer borrado na hora? Recomendo sim.
2. Aceita o limite de 384 MB de RAM e até 4 NPCs em 1152 px? Recomendo sim, se o ultra passar na etapa 2.
3. Reduzir o desfoque do ultra? Recomendo não mexer agora e avaliar depois.

**Não medido**
- Aceite em **alta** com a versão final do patch: a execução caiu por tempo esgotado ao criar os NPCs. Só a versão 1 foi medida ali, e falhou apenas no critério de borrão (440 ms, limite 300). A versão 2, com a CPU disputada, também falhou no critério de 95% em 1,5 s. A versão final nasceu dessas falhas e passou na simulação.
- Código atual em ultra/1,5 no teste de aceite (falta a comparação).
- Japão e passeio pela cidade: a fila parou antes deles.
- Travadas e compilações de shader com o patch.
- Desfoque em 3ª pessoa com textura nítida.

**Limite conhecido:** na simulação com 2025 px de altura e workers lentos, o patch deixa 20 de 24 nítidos em 1,5 s e 90% em 1,56 s, sem mostrar borrão.

**Confiança:** alta nas causas 1 a 5 e na correção em qualidade alta; média no ultra/DPR 1,5 até a etapa 2 passar.

**Evidências:** `C:\Users\gallo\Desktop\PUC\Tabletop2\tools\qa\out\y9_npc\` (as últimas medições estão em `r2\`).
