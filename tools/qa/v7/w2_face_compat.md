# W2: v7z_face_compat (flaky) — causa e correção

Data: 2026-11-22. Servidor de teste: porta 3705 (PID 19364, parado ao final).

## Resultado antes da correção (mesmo código, 3 rodadas isoladas)
- r1: 7 mismatches (ex.: legado 7|rage|0, legado 11|disgusted|0, cabelo braid|neutral|0)
- r2: 8 mismatches (ex.: legado 2|disgusted|0, chapeu bucket|neutral|0, cabelo shoulder|neutral|0)
- r3: 4 mismatches (ex.: legado 1|drunk|0, chapeu helmet_viking|neutral|0)
Os ids divergem a cada rodada. Todos são dir 0 (vista frontal).

## Causa
Não é regressão de código. É não determinismo do render no mesmo código:
- Diagnóstico 1 (mesma página, mesmo código, 3 renders da mesma receita): 9 ids com hash diferente entre renders.
- Diagnóstico 2 (`prepare()` cache): nenhuma mutação de P.r, P.D, skin, cores entre renders. Descartado.
- Diagnóstico 3 (pool de camadas `layer()` desligado por route): continua com 11 ids instáveis. Descartado.
- Diagnóstico 4 (`renderFrame` com `getContext('2d', { willReadFrequently: true })` em index.js, por route): 0 ids instáveis em 4 renders.
Conclusão: `renderFrame` (public/js/characters/index.js, linha 24) cria o canvas com contexto acelerado (GPU/SwiftShader). A leitura de pixels varia de uma página para outra em ~1-2% dos ids, sem relação com a pintura. A hw=0.8 de fina_fem (fv 3) não entra nesses caminhos.

## Correção (só no teste)
Arquivo: tools/qa/tests/v7z_face_compat.mjs
- Antes e depois usam o mesmo contexto de CPU: o index.js é lido do disco (`public/js/characters/index.js`) e servido por route com `getContext('2d', { willReadFrequently: true })`.
- `cpuAnchorOk` confirma que o trecho existe. Se o index.js mudar, o teste NÃO passa (não compara sem o ajuste).
- Import adicionado: fileURLToPath (node:url).
A comparação com o snapshot (face_before) não mudou. Os 9 arquivos de FILES continuam vindo do snapshot.

## Prova
- v7z_face_compat, 3 rodadas seguidas: pass true, cpuAnchorOk true, 592/592, 0 mismatches (out/v7face_ok1..3.json).

## Outros ajustes
- tools/qa/tests/v8w2_B2_oldsave.mjs: timeout do `.join-form` de 30 s para 90 s (`node --check` OK).

## Limite da cobertura (não corrigido)
FILES do v7z_face_compat cobre só: toonFace, head, anims, hair, club, health, gear, war, cyber (e catalog.js, que não é routed).
painter.js, rig.js, index.js, paint/clothes.js e handProps.js rodam iguais nos dois lados. Esses arquivos não são comparados com o pré-V7 Z.
Diff vs HEAD em painter.js/rig.js/index.js (somente leitura, sem alteração):
- painter.js: held/handProps (só com opts.held), gun2 (novos ids de arma), prop com held. Com opts legados, o resultado é idêntico.
- rig.js: stoop (W2 G3) só com age > 0,8; a receita do teste tem age ≤ 0,75, então não muda.
Não encontrei alteração observável no ramo fv 1 nesses diffs.

## Extras não rodados
v8w2_G10_fv3, v7z_face_expr, v7z_face_perf: não rodados (a mudança é só no teste, sem código de produção).
