# Testes no navegador (QA)

Ferramenta de desenvolvimento — não faz parte do jogo. Abre o VTT no Edge sem janela (patchright) e roda
roteiros que jogam como mestre e jogadores.

```powershell
cd tools/qa
$env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1; npm i        # só na primeira vez (usa o Edge do sistema)
powershell -File server.ps1 3311                     # servidor de teste com dados em data3311/
node run.mjs http://localhost:3311 tests/smoke.mjs out > out/smoke.json
python -X utf8 show.py out/smoke.json                # resultado + erros de console
```

- `lib.mjs`: `joinAsGM`, `joinAsPlayer`, `mainEval` (roda JS na página com acesso a `window.vtt`).
- `tests/smoke.mjs`: gera uma vila (`MAP=city` para cidade), abre todas as abas, entra uma jogadora, liga o microfone.
- `tests/voice.mjs`: voz direta (P2P) e pelo relé do servidor, e filtro de voz.
- Cada teste devolve `pass: true/false`. Prints e JSON ficam em `out/`.
