# V9 — Plano D: paredes somem (1.1a), distância (1.1b), pop-in (1.1c)

**Resumo**
- As causas das paredes sumindo estão medidas. A correção zerou o sumiço nas varreduras com protótipo.
- O custo reprovou na primeira tabela de distâncias: +23,6% em alta e +45,5% em ultra na cidade média (meta: ≤10%).
- Reduzi os valores e deixei uma escada de recuo. **A versão final ainda não rodou no navegador.** O teste pareado e a varredura são, por isso, portões obrigatórios da implementação.
- `public/` e `server/` não foram tocados. A porta 3460 está livre e não encontrei processo meu rodando.

## 1. Diagnóstico

**Método.** Para cada pose de câmera comparo dois quadros de identificação: tudo ligado e o estado real do jogo. Parede visível no primeiro e ausente no segundo conta como perdida, e o motivo sai do estado dela. Também confiro se cada parede "desenhável" foi enviada à placa (RTX 4060 real).

### Código atual: aparições de parede visível que foram perdidas

| Mapa | Alta | Ultra |
|---|---|---|
| Vila medieval | 215 de 464 | 257 de 544 |
| Cidade moderna | não medido | 91 de 798 |
| Cyberpunk | não medido | 148 de 1.000 |
| Hospital | 9 de 369 | 9 de 369 |
| Shopping | 16 de 208 | não medido |
| Japão feudal | 9 de 301 | não medido |
| Masmorra | 5 de 733 | não medido |

### Mecanismos (total em ultra: 505 perdas em 2.711 aparições)

Todas as linhas são de `public/js/mods/cityLod.js`, salvo indicação.

| # | Mecanismo | Perdas | Onde | Evidência |
|---|---|---|---|---|
| 1 | Andar certo, mas a distância é medida até o **meio** da parede (24 m). Parede longa some ao lado da câmera | 232 | `farFrom`, 151-161 | Perde a tela inteira (360.000 de 360.000 px) na cidade e no cyberpunk. No shopping, 22 de 51 paredes passam de 24 m; no hospital, 35 de 78 |
| 2 | Parede externa tratada como interna porque o nome não é "Parede externa"; some a 26 m | 192 | 53 e 65 | Estático (Node): vila 52 de 126 paredes da pele, taverna 8 de 13, catedral 22. Fachadas, enxaimel e portais somem junto (64) |
| 3 | Parede interna vista pela janela a mais de 26 m | 69 | 164-185 e 217-245 | Poucos pixels: cerca de 115 em média na cidade |
| 4 | Corte por andar: parede vista pelo vão da escada ou átrio | 11 | `floorRef` 136-142, `syncGroup` 172 | Usa só o primeiro token em foco. No shopping em alta, um caso de 232.438 px que não se repetiu na inspeção isolada: causa exata não explicada |
| 5 | Câmera de 3ª pessoa **dentro da espessura** da parede | 1 | `engine/cameras.js` 375-418 | Masmorra (alta): as 5 perdas são isso, em tela inteira. Teste dedicado: 20 de 224 poses na masmorra, 10 de 224 no hospital |

**Outros defeitos medidos**
- Portas de fachada somem a 60 m ou com a câmera acima de 40 m (21-22 e 266-277) e deixam o vão vazio.
- Heliponto, itens de cobertura e "Interiores das janelas" somem por fora a 26 m.
- Pop-in: com a câmera oscilando ±0,4 m no limite, houve **541 trocas em 320 quadros**, até 36 por quadro. Não há histerese.
- Objeto preso invisível: no shopping, 53 vistas de luz ficaram na máscara do aquecimento (`engine/sceneManager.js:440` contra `_lodMask` do cityLod). Com a correção, 0. O efeito visível para o jogador é **hipótese**.

**Descartado por medição**
- `boundingSphere`/frustum de parede e `levels` (andares): nenhuma perda.
- Defeito próprio do ultra/SSR: zero paredes "desenháveis" não enviadas.
- **DoubleSide não resolve.** As paredes são caixas fechadas; com a câmera dentro, só encheria a tela com a face interna.

**Proposital, não é defeito:** bolha do raio-X, teto da masmorra (face única), seletor de andares.

## 2. Opções e recomendação

**Paredes**
- A) Renomear as paredes nos geradores: rejeitada. Sujeira e tinta filtram por esse nome, e mapas salvos não mudariam.
- B) Nunca esconder parede nem piso: zera o sumiço, mas custou +14% a +43% de chamadas na cidade.
- **C) Recomendada.** Parede externa e casca nunca saem. Parede interna e piso nunca saem com a câmera dentro; de fora, só quando a maior janela do prédio já mede poucos pixels. O recheio (móveis, NPCs) continua com corte.

**Câmera de 3ª pessoa**
- Parar sempre na parede foi testado: zero casos dentro da parede, mas em canto apertado o próprio token enche a tela (`cam_hospital_0_novo.png`).
- **Recomendado:** atravessar como hoje, sem nunca ficar dentro da espessura. Parar na parede vira opção, desligada por padrão.

**Transição**

| Tipo | Solução |
|---|---|
| Recheio, portas, objetos, carros | Histerese de 10%, alcance proporcional ao tamanho. Recheio, objetos e estrutura entram em parcelas (60 trocas por passada) |
| Grama e flora | Já têm fade por uniform; basta aumentar o alcance |
| Árvores | Nunca somem; só afastar a troca de detalhe |

Escala de crescimento e dither foram descartados: na distância da troca o objeto mede poucos pixels, e o dither mudaria o programa de shader.

### Custo medido

**Pareado, cidade média, com a primeira tabela (reprovada)**

| Preset | Tempo de quadro | Chamadas, pior pose |
|---|---|---|
| Média | +14,0% | +27% |
| Alta | +23,6% | +59% (órbita) |
| Ultra | +45,5% | 1.511 → 5.565 (órbita) |

**Por item, cidade em alta (matriz; chamadas, valor determinístico)**

| Mudança | Chamadas a mais |
|---|---|
| Paredes e pisos nunca saem | +218 a +638 |
| Carro a 300 m | até +490 |
| Porta a 160 m | +16 a +106 |
| Objeto pequeno a 200 m | +31 a +136 |
| Recheio do mesmo andar a 40 m | até +12 |

**Grama, vila (GPU):** alta 80→110 m custou até cerca de 0,5 ms; ultra 100→130 m ficou dentro do ruído. Zero chamadas a mais.

**Conclusão:** `near` e carro não sobem. O orçamento vai para estrutura, portas, objetos, interior e grama.

### Valores finais (m)

O objeto volta a D e sai a D × 1,1. O `near` de 24 sai a 26,4 e o carro de 137 sai a 151, como hoje.

| Preset | near | inFar (dentro) | porta | pequeno (× tamanho) | carro | grama |
|---|---|---|---|---|---|---|
| Baixa | 24 | 24 | 80 | 110 | 137 | 40 → 50 |
| Média | 24 | 28 | 100 | 140 | 137 | 60 → 85 |
| Alta | 24 | 32 | 120 | 160 | 137 | 80 → 110 |
| Ultra | 24 | 36 | 150 | 200 | 137 | 100 → 130 |

- Parede interna vista de fora: 65 × lado da janela (cerca de 97 m para janela de 1,5 m). Piso e escada: 25 ×.
- Minha **estimativa**, não medida: +8% a +15% de chamadas na cidade.

## 3. Plano para o Sonnet

Base: `C:\Users\gallo\Desktop\PUC\Tabletop2`. Comentários com prefixo "V9". Reler cada trecho antes de editar.

1. **`public/js/mods/cityLod.js`**: substituir o conteúdo pelo de `tools/qa/tests/y9_proto_cityLod.js` (430 linhas, já com os valores finais; o original não tem mudança de outros pacotes). Atualizar o comentário do cabeçalho.
2. **Aplicar literalmente os pares [de, para]** de `SWAPS` em `tools/qa/tests/y9_proto_swaps.mjs`:
   - `public/js/shared/segGrid.js`, antes de `countCrossings` (~112): método `camFix`.
   - `public/js/engine/cameras.js`, 62 e 414: `wallFix`, `wallStop` e a correção **depois** do `lerp`.
   - `public/js/app.js`, antes da linha 141: liga `cameras.wallFix`.
   - `public/js/engine/sceneManager.js:440`: `show` também corrige `_lodMask`.
   - `public/js/mods/cyberTraffic.js:189`: histerese de 10%.
3. **Opção da câmera**: em `public/js/ui/panels/settingsPanel.js` (54, 61, 67), caixa "Câmera para nas paredes (3ª pessoa)", no padrão de `showFps`. Gravar em `app.settings.camWallStop` e aplicar em `app.cameras.wallStop`. Em `app.js`, logo após `wallFix`: `this.cameras.wallStop = !!this.settings.camWallStop;`.
4. **Grama**:
   - `public/js/engine/renderer.js` 8-11: `grassRadius` 50/85/110/130.
   - `public/js/engine/floraRing.js:29`: mesmos valores em `r`.
   - `renderer.js:25`: com preset conhecido, copiar também `grassRadius` do preset. Sem isso, **quem já tem ajustes salvos não vê a mudança**.
   - Não mexer em `LAYER_FADE`: no ultra levou a flora de 28 mil para 70 mil instâncias.
5. **Árvores**: `public/js/engine/nature.js:1603`, `LOD_NEAR` 42 → 60. Medido com 64 na vila: até +0,17 M triângulos e +25 chamadas. É o primeiro a cair se faltar folga.
6. **Teste antigo** `tools/qa/tests/v7z_lod.mjs` (~48-70): tirar da conta de interior as paredes, `floor`, `stairs`, vistas com `_lodShell`, `pack:bld-fakeint` e itens na altura do telhado.
7. **`README.md`** 2683-2686 e 3560: descrever a regra nova.
8. **Ao terminar**: em `y9_proto_swaps.mjs`, trocar para `FILES = {}` e `SWAPS = {}`. Assim o `pair` mede o código real.

### Testes

Em `tools\qa`, com servidor próprio (`server.ps1 3460`), um por vez e **sem** `PROTO`:

```
GPU=1 QUICK=1 PRESET=ultra MAPS=village,city,hospital,dungeon node run.mjs http://localhost:3460 tests/y9_walls_sweep.mjs out/y9/fim_u
GPU=1 QUICK=1 PRESET=alta MAPS=village,city,mall,cyberpunk node run.mjs http://localhost:3460 tests/y9_walls_sweep.mjs out/y9/fim_a
GPU=1 MAP=hospital node run.mjs http://localhost:3460 tests/y9_walls_cam.mjs out/y9/fim_cam
GPU=1 MAPS=city,village PRESETS=alta,ultra,media node run.mjs http://localhost:3460 tests/y9_walls_pair.mjs out/y9/fim_pair
```

Depois: `v7z_lod`, `v7w2d_lod`, `x8_p17_floors`, `x8_p17_toklight`, `v7s_aim`, `v5d_mouselook`, o diagnóstico de programas (`x5_diag_progs_lib`) e o smoke.

### Aceite
- `sweep`: `pass: true`, zero paredes perdidas, `real` com 0 faltas, `stuckWarm` vazio.
- `cam`: `dentro` = 0 em "sair" e "parar".
- `pair`: ≤10% em cada mapa e preset.
- Zero programas novos durante o jogo.
- As falhas do código atual já estão gravadas em `tools/qa/out/y9/y9_sweep_alta.json` e `out/y9/u0/y9_sweep_ultra.json`.

### Se o `pair` passar de 10%, recuar nesta ordem, medindo a cada passo
1. `LOD_NEAR` volta a 42.
2. `small` volta a 110.
3. `door` cai para 80.
4. `FLOOR_K` cai para 17.
5. `STRUCT_K` cai para 50.

**Nunca** voltar a cortar parede externa, nem parede interna com a câmera dentro. Se o `sweep` acusar parede interna vista pela janela, subir `STRUCT_K` para 80 (valor que passou em shopping, Japão e masmorra). Se os dois limites brigarem, parar e reportar.

## 4. Provado, hipótese e não medido

**Provado com versões anteriores do protótipo (zero perdas)**
- Alta: vila, shopping, cidade, Japão e masmorra.
- Ultra: vila, cidade, hospital e masmorra.
- Histerese: 541 trocas no limite caíram para 0.

**Não medido**
- A combinação final (`STRUCT_K` 65, `FLOOR_K` 25, tabela acima) no navegador, em custo e em varredura.
- O modo "sair" da câmera no navegador. Ele só passou em teste isolado. Num emaranhado irreal de 400 paredes ainda sobraram 159 casos em 20 mil raios.
- Custo pareado na vila, grama em baixa, cyberpunk com a correção.
- Melhora do pior quadro: o protótipo teve 95-105 ms contra 60-64 ms de hoje, mas carregando mais objetos. Conferir.

**Riscos**
- Os tempos em ms oscilaram até 2× com o governor e outros testes rodando. Confiar no teste alternado e nas chamadas.
- Parede externa destruída ou porta aberta vista a mais de ~80 m pode mostrar o interior sem parede interna.
- A câmera ainda atravessa lajes e tetos.
- Não fiz a segunda consulta ao `advisor`, para poupar o limite de uso.

**Decisões do dono**
1. Câmera parar na parede: opção desligada (recomendado) ou ligada por padrão?
2. Carros além de 150 m: só com um modelo simplificado ou agrupamento, que hoje fica desligado por decisão dele. Fazer em outra fase?
3. Se o custo passar de 10% mesmo após os recuos: aceitar a perda para cumprir "parede nunca some"?

**Arquivos** em `C:\Users\gallo\Desktop\PUC\Tabletop2\tools\qa\`: testes `tests\y9_walls_*.mjs`, protótipo `tests\y9_proto_*`, saídas `out\y9\` (custo em `pair\y9_pair.json`, `matrix\y9_matrix.json` e `cost\village\`; fotos da câmera em `cam\`).
