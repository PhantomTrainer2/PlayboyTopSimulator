# W2 — Regressão final (V5 + V6 + V7 + V8-W2)

Servidor de teste: porta 3650 (governor 25% ativo). A bateria `regress.sh` foi executada em três partes, porque o PC desligou duas vezes:
- Parte 1: `tools/qa/out/reg/RESUMO_parte1.txt` (75 linhas, até v5r_glory/v5s_body).
- Parte 2: `tools/qa/out/reg/RESUMO_parte2.txt` (175 linhas: parte 1 + v5s_swim … v7w2c_statues).
- Parte 3: `tools/qa/out/reg/RESUMO_parte3.txt` (v7w2d_lod … v6e_lineup).
- Reexecuções isoladas: `tools/qa/out/w2/iso/ISO_RESUMO.txt`.

## Totais
- Testes únicos da bateria: **204** — **182 pass**, **22 não-pass**.
- Dos 22 não-pass: **14** falhas conhecidas/pré-existentes, **2** medições sem campo `pass` (spawnhitch, tokenhitch), **6** falhas novas.
- Sem `pageerror` em nenhum teste da bateria.

## Falhas conhecidas (confirmadas nesta bateria)
v5c_time (erro-script), v5e_signs, v5f_gen, v5i_books, v5v_creative (erro-script), v5w_sound, v5t2_puzzle, v6a_ice, v6e_feudal, v6f_geo (erro-script), v7c2_sheet, v7c2b_sheet, v7p4_guard (sem-pass), v7u3_sound.
Mudança: **v6c_areas passou** nesta bateria (não é mais falha).
Não rodados: v7z_traffic (C9) e v7face8_perf (lê arquivo inexistente) — nenhum deles está na lista do `regress.sh`.

## Medições sem campo pass (não são regressão)
- spawnhitch: 0 frames lentos; o caminhão compilou 1 programa novo (visível em 1321 ms). Ponto de atenção.
- tokenhitch: 0 frames lentos; sem campo `pass` no roteiro.

## Falhas novas: reexecução isolada e triagem

| Teste | Bateria | Reexecução isolada | Triagem |
|---|---|---|---|
| v5f_weather | FALHOU (inside.after = 61,01; esperado < 0,3) | pass (55 s) | **Flaky** sob teto de CPU; não reproduz. |
| v5q_bladder | FALHOU (sem detalhe) | pass (122 s) | **Flaky** sob teto de CPU. |
| v7s_blood | FALHOU (59 s) | pass (52 s) | **Flaky**; não reproduz a suspeita em `destruction/blood.js` (F2). |
| v7v4_look | FALHOU (62 s) | **FALHOU** (73 s) | **Teste desatualizado.** Conta becos como `pack:power-wires` com comprimento ≤ 6 m, mas `themeCity.js:625` chama `mergeTokyoProps` (não commitado em `tokyoAlleys.js`), que funde `power-wires` em `pack:jp-set`. Resultado: 0 becos (`alleys > 0` reprova). Não é quebra visual; a fusão é intencional (desempenho). |
| v7y2_city | FALHOU (44 s) | **FALHOU** (84 s) | **Suspeita de regressão real, não confirmada.** Única checagem reprovada: piso de prédios no nível do terreno, desvio máximo 0,157 m (limite 0,15 m; 72 prédios; pior: estab-mwrzbpij003zjdjk). Há alterações não commitadas em `establishments.js` (110 linhas), `terrain.js` (+83) e `gen.js`, que mexem no nível do piso. Próximo passo: ler o diff de altura de piso em `establishments.js` e `gen.js`. |
| v7y3_tower | FALHOU (42 s) | **FALHOU** (46 s) | **Teste desatualizado.** Três torres (vigia, mago, prisão) têm 2 andares e 34–39 entidades; o roteiro exige ≥ 3 andares e > 60 entidades. Causa: `towers.js` (não commitado) define `TOWER_MAX_FLOORS = 2` e funde pisos e decoração em `pack:tower-decor`. Confirmar se o teto de 2 andares é intencional. |

## v8w2_f2_marks (critério novo: delta absoluto ≤ +1 chamada)
- Reexecução isolada: **pass** (28 s).
- Draw calls: 18 sem marcas, 19 com marcas → **+1 chamada** (meta atendida).
- Programas: 157 com e 157 sem (**sem programas novos**).
- Poça cresce: escala 0,57 → 1,00 (`grows: true`).
- Com o critério antigo (≤ 3% percentual), reprovaria: +1 sobre base 18 dá 5,56%.
- Observação: na bateria de 1ª tentativa os números foram 20/21 (154 programas); a execução isolada final é a de referência.

## Pendências para decisão
1. v7v4_look e v7y3_tower: atualizar o teste para o código novo (ler `pack:jp-set` e `pack:tower-decor`, ou fixar `globalThis.__jpNoMerge = 1` no roteiro), **ou** reverter a fusão/teto. Não editei nenhum teste nem o código do jogo.
2. v7y2_city: ler o diff de altura de piso de `establishments.js`/`gen.js` antes de classificar como regressão.
3. Confirmar se `TOWER_MAX_FLOORS = 2` é a decisão de produto.
4. v8w2_* além de f2_marks: não estão no `regress.sh`; não foram rodados nesta bateria.

## Estado final
- Nenhum commit, push ou stash feito. Nenhum código do jogo foi editado.
- Servidor 3650 a ser parado por PID exato no fim desta execução.


> **Nota W3:** o pico de desenhos da sombra do sol citado nesta rodada (761→1819, 120/120 quadros) não era regressão da W2: era uma comparação exata de ponto flutuante que já existia. Corrigido; ver `tools/qa/v7/w3_sunshadow.md`.
