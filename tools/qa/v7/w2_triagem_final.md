# W2 — triagem final das falhas da bateria sob teto de CPU

Servidores de teste: porta 3691 (dados `tools/qa/data3691`) e 3692 (cópia de `data3336` para o B2_oldsave, em `tools/qa/data3692`). Saídas em `tools/qa/out/w2triage/`.

## Resumo

| Teste | Classificação | Resultado antes | Resultado depois |
|---|---|---|---|
| `v8w2_G10_face` | **regressão real de dado** (preset V3 `fina_fem` fora da especificação) | numOk = false, 2 de 2 | pass, 2 de 2 |
| `v8w2_G10c_presets` | mesma causa | numOk = false, 2 de 2 | pass, 2 de 2 |
| `v8w2_B2_oldsave` | **flaky** (timeout de 30 s do `.join-form` sob teto de CPU) | falhou na bateria; 2 de 2 isoladas passaram | n/a (já passava) |
| `v7z_face_compat` | **não determinístico** (não atribuível à correção; ver abaixo) | não rodado antes | **não passou** (4 de 592, depois 2 de 592) |
| `v8w2_G10_fv3` | sem regressão | pass | pass |

## 1. G10_face e G10c: causa

Os dois testes checam `hw` e `fh` dos presets `FACE_PRESETS_V3` no intervalo 0,8..1,25, exigido em `tools/qa/v7/w2_G10c.md` (linha 10). Com `node` na lista do working tree (`public/js/characters/catalog.js`), só um valor saiu da faixa:

- `fina_fem`: `hw: 0.78` (linha 915 do working tree). Os demais 31 presets e todos os outros parâmetros estavam dentro de 0..1.

A lista `FACE_PRESETS_V3` não existe no HEAD (é trabalho V8 ainda não commitado), então o valor é novo nesta rodada. O `normalize` aceita `hw` entre 0,5 e 1,5, por isso o jogo não quebra com 0,78; o desvio é só de especificação.

Correção mínima: `hw: 0.78` → `hw: 0.8` em `fina_fem` (fv 3 apenas). O preset fica no limite da especificação.

Provas:
- Antes (browser, isoladas): G10_face r1 e r2, G10c r1 e r2, todas com `numOk: false`, `enumOk`, `fvAll` e `hashShare: 1` verdadeiros, `pageErrors: []`.
- Depois (browser, isoladas): G10_face r1 e r2 e G10c r1 e r2, todas `pass: true`, `numOk: true`, `pageErrors: []`.
- Arquivos de saída: `out/w2triage/g10face_r1.json`, `g10face_r2.json`, `g10c_r1.json`, `g10c_r2.json` (antes); `post_g10face_r1.json`, `post_g10face_r2.json`, `post_g10c_r1.json`, `post_g10c_r2.json` (depois).

## 2. B2_oldsave: flaky

O teste espera `.join-form` por 30 s. Na bateria, a tela não apareceu a tempo sob o teto de CPU. Nas duas reexecuções isoladas (sala `rPYJgfMXv`, cópia de `data3336` na porta 3692) a cena montou com:
- 82 entidades, 8 sakuras, `errors: []`, `flowerPatches: 0`, `fall: false` (estado de mapa antigo, como documentado em `v7/w2_B2.md`).

O teste não tem critério `pass` no topo; é observacional. Não alterei o teste. Sugestão: subir o timeout de `.join-form` (30 s para 90 s) para não depender da CPU.

Arquivos: `out/w2triage/b2_r1.json`, `out/w2triage/b2_r2.json`.

## 3. v7z_face_compat: NÃO passou após a correção

Ponto de atenção que não resolvi.

- Rodada 1 (depois da correção): 4 mismatches de 592 (`legado 0|neutral|0`, `legado 5|pain|0`, `legado 7|scared|0`, `chapeu touca|neutral|0`).
- Rodada 2 (mesmo código): 2 mismatches de 592 (`legado 10|flirty|0`, `legado 12|drunk|0`).

Como o conjunto de falhas muda entre rodadas com o mesmo código, o resultado é não determinístico sob carga. Não consegui um 592/592 limpo nesta rodada.

Por que não atribuo à correção: o `hw` de `fina_fem` só é lido quando `face.fv === 3`. Confirmei por grep que os caminhos de fv 3 são `catalog.js` (linhas 717, 1009, 1045) e `paint/head.js` (linhas 98 e 227, ambos com guarda `f.fv === 3`). Receitas legadas do teste são fv 1 ou 2 e não entram nesses ramos. `renderFrame` é síncrono e não usa a fila temporizada de `frames.js`.

Não fiz a rodada antiga (antes da correção) do v7z para comparação direta, porque o resultado já varia sozinho entre rodadas. Próximo passo recomendado: rodar o v7z 2 vezes sem o teto de CPU (ou com o governor relaxado) e, se persistir, investigar a fonte de não determinismo no render de expressões (`legado N|expr`).

Arquivos: `out/w2triage/post_v7z_compat.json`, `out/w2triage/post_v7z_compat_r2.json`.

## 4. Arquivos tocados

- `public/js/characters/catalog.js`: uma linha (`fina_fem`, `hw` de 0.78 para 0.8, fv 3).
- `tools/qa/v7/w2_triagem_final.md` (este relatório).
- Dados de teste: `tools/qa/data3692` (cópia de `data3336` para o B2_oldsave).

Não toquei em `public/js/build/medieval*.js` nem `towers.js`. Não fiz commit, push ou stash. O run.mjs foi usado sempre com lock (sem `QA_NOLOCK`), um navegador por vez.

## 5. Checagem de regressão fv 3

- `v8w2_G10_fv3` passou depois da correção (`pass: true`).
