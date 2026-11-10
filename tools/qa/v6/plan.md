# Plano V6 ("Claudio4.txt", 28 itens — texto em items.txt)

Coordenador (simples, primeiro) — TODOS ✅ (detalhes em agents.md): 1 título, 5 frio sobe 2×, 9 Ctrl+W (proteção da aba),
10 pulo + agarrar borda, 14 d10, 17 desfoque, 24 morto não se move.

Onda 1 (≤3 agentes, portas 3361–3363):
- A água e terreno: 3, 4, 6, 7 ✅
- B personagens e animações: 8, 13, 15, 18, 21, 22 ✅
- C mestre e interação: 11, 20, 23, 27, 28 ✅ (23: causa provável)

Onda 2:
- D geradores e otimização: 2, 12, 16, 19 ✅
- E mapas temáticos e NPCs easter egg: 25, 26 ✅

Fechamento (quando D e E terminarem): `python -X utf8 tools/qa/v6/assemble_readme.py`, relatório `docs/RELATORIO_V6.md`, seção README "Versão 6", regressão `tools/qa/regress.sh`.

Fechamento feito: docs/RELATORIO_V6.md, README "🆕 Versão 6" (assemble_readme.py), docs/ARCHITECTURE.md "Expansão V6"; regressão V5+V6 em tools/qa/out/reg/RESUMO.txt.
