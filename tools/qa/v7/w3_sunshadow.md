# W3: sombra do sol redesenhada em todo quadro (cidade medieval, semente 2, câmera MID)

## Causa (medida)
- `sceneManager._throttleSunShadow` compara a assinatura `sunSig` com `!==`. Ela inclui a posição do ALVO do sol
  (`tp.x * 1.9 + tp.z * 5.3`). O alvo vem de `environment.setFocus(cameras.target)` a cada quadro.
- Sonda por quadro (`tools/qa/tests/w3_sunprobe.mjs`, 120 quadros, câmera no centro dos tokens):
  - sun.position, câmera (posição e rotação), `sh.camera.right` e TODOS os movers da caixa do sol: parados (0 mudanças
    exatas, 0 NaN). Os suspeitos da W2 (folhas, NPCs, tendas, ponte, Marks de sangue, flores) ficam fora da causa.
  - `sun.target` e `environment.focus` mudam a cada quadro, mas só no último bit (±1e-15). A `sunSig` oscila
    ±1,776e-15 por quadro, e a comparação exata marca a sombra em todo quadro.
- Quem escreve o alvo (stack capturado com um setter de depuração em `cameras.target.x/y/z`, 10 de 10 quadros):
  `OrbitControls.update` (three, linha 772: `target.clampLength(...)`) chamado por `CameraController._updateInner`
  (`cameras.js:252`, modo órbita). `clampLength` faz dividir por |v| e multiplicar por |v|, e o arredondamento de
  ponto flutuante dá um vai-e-vem de 1 ULP quando as coordenadas caem em certo ponto.
- Isso NÃO é regressão da W2 em si: a base (fde8903) rodada na MESMA câmera também redesenha 120/120
  (`base_cc2.json`). Na câmera da base (-0.609, 2.742) o ponto é um ponto fixo do arredondamento e a base dá 30/120.
  A diferença de 761 → 1819 do relatório W2 veio em grande parte de a câmera de teste estar em outro ponto (o layout
  de tokens mudou, então o centro dos tokens mudou).

## Hipóteses refutadas
- 504 movers / tokens / portas / árvores / vento na caixa: 0 mudanças por quadro (sonda).
- Câmera e sol: estáticos (sonda); `sh.camera.right` estático.
- Conteúdo da caixa do sol: comparável entre as versões (W2 C5 já tinha medido).

## Correção (mínima, `public/js/engine/sceneManager.js`, `_throttleSunShadow`)
Troca `sunSig !== this._sunDirSig` por uma diferença com tolerância de 1e-6:

    const dirMoved = this._sunDirSig === undefined || Math.abs(sunSig - this._sunDirSig) > 1e-6;
    if ((sig !== this._sunSig && gap >= minGap) || (dirMoved && (!run || gap >= 3)) || gap >= period) {

Por que não muda a aparência: um deslocamento real do foco de 1 texel (~0,053 m) move a `sunSig` muito mais que 1e-6.
O movimento do sol com o relógio correndo também passa (testado abaixo). `sig` (movers) não foi alterado: a sonda
mostra que ele está exatamente estático.

## Medições
Câmera MID, semente 2, Q=media, 60 NPCs, 120 quadros (`tools/qa/tests/w3_sunprobe.mjs`, `w3_draws.mjs`).

| Build | Câmera (centro dos tokens) | Marcações da sombra / 120 | Draws mediana | Draws média | Draws pico | Tris mediana |
|---|---|---|---|---|---|---|
| base fde8903 | (-0,609; 2,742) | 30 | 760 | 1051 | 1816 | 539k |
| base fde8903 | (-0,625; 0,515) (mesma câmera da atual) | 120 | 1762 | 1788 | 1926 | 927k |
| atual (HEAD, antes) | (-0,625; 0,515) | 120 | 1741 | 1769 | 1911 | 936k |
| atual (corrigida) | (-0,625; 0,515) | 30 | 704 | 991 | 1743 | 525k |

- Draws = `render.calls` somado sobre todas as passadas de cada quadro (`R.info.autoReset = false` + `reset()` por
  quadro), para contar também o passe de sombra. Mediana = quadro sem redesenho de sombra; média inclui os quadros com sombra.
- Programas de shader: 279 a 302 entre execuções do MESMO código; a correção não toca em material nem shader.
- Obs.: a câmera da base e a da atual não são a mesma cena, então a comparação "base vs atual" com números de
  cena diferentes não é um teste de igualdade; a comparação justa é a da linha "mesma câmera" (1762 base vs 704 corrigida).

## Verificações de comportamento (atual corrigida)
- Sol parado, 6 quadros: 2 marcações (cadência normal da garantia).
- Foco da câmera movido 1 m: marcação no 1º quadro.
- Hora do dia 15 → 9: marcação no 1º quadro e nos seguintes (sol em transição).
- Teste de tempo existente `v5c_time.mjs` (`pass` = parada < 5%, saltos < 1%, passo do sol < 0,05°): o lado
  "antigo" dele quebra ANTES da correção (o trecho `const gap...; if (sig !== th` que ele reescreve já não existe no
  fde8903, porque a W2 inseriu comentários e `minGap`). Por isso rodei só o lado atual: `tools/qa/tests/w3_v5c_now.mjs`
  (cópia sem o lado antigo). Resultado com a correção: **pass = true**; parada 0%, saltos 0%, passo máximo do sol
  0,0047°, redesenhos da sombra 34,8/s com a câmera parada e o relógio correndo.
- Arquivos em `tools/qa/out/w3/` com nomes `cur`, `cur2`, `cur3`, `cur4`, `trap_cur`, `draws_pre`, `draws_cur3`
  são de execuções anteriores (com o erro de regex/`\n` ou sem acumular os passes); os válidos são `cur5`,
  `base_cc2`, `draws_base`, `draws_base_cc`, `draws_pre2`, `draws_cur_fixed`, `react_cur3`, `trap2`, `v5c_now`.

## Pendências / notas
- `tools/qa/tests/v8w2_C5_target.mjs` (erro 'reading center'): causa era o `mainEval` retornar `{ok:false}` sem
  checagem. Substituído pela sonda `w3_sunprobe.mjs`, que checa `ok` e mostra a mensagem.
- A sonda `w3_sunprobe.mjs` teve dois erros de escrita (regex e `\n` dentro do template) que travavam a página até o
  timeout de 900 s. Corrigidos; as medições acima são das versões corrigidas.
- Ainda não se mede o efeito da correção sobre a varredura inteira das sementes/câmeras da W2.

## Validação em outras sementes/câmeras
Q=media, 120 quadros, sonda `w3_sunprobe.mjs` + `w3_draws.mjs` (câmera órbita, tempo parado):

| Caso | Marcações/120 | Draws mediana | Draws média |
|---|---|---|---|
| medieval-city semente 1 | 30 | 729 | 1017 |
| medieval-city semente 3 | 30 | 684 | 988 |
| medieval-city semente 2 (centro) | 30 | 702 | 989 |
| medieval-city semente 2, câmera +15 m | 30 | — | — |
| medieval-city semente 2, câmera −15 m | 30 | — | — |
| cyberpunk semente 2 | 30 | 510 | 741 |
| village semente 2 | 30 | 468 | 694 |

Todos 30/120 (cadência normal da garantia). **3ª pessoa** (`FOLLOW=1`, token parado, medieval-city e village semente 2): 30/120 nos dois (alvo, sol e foco sem mudança; na vila a câmera mexeu em 21 quadros, sem efeito na cadência).

## Caminhão (spawnhitch, Q=media)
`TEMPLATE_KINDS` em `vehicles/manager.js` ganhou `veh:truck`: caminhão agora 0 programas novos ao surgir (antes 1); carros e tocha 0.
