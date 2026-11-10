# V7 pacote P: tabela antes/depois (markdown) a partir de out/v7p/ab_<mapa>_{before,after}.json
# python -X utf8 tests/v7p_table.py [mapas...]
import json, sys, os
maps = sys.argv[1:] or ['city', 'village', 'medieval-city', 'horror-city', 'cyberpunk', 'dungeon']
NAMES = {'idle': 'parada', 'drag': 'arrastando o token', 'walk': 'andando em 3ª pessoa', 'party': 'mestre na Visão do Grupo', 'selected': 'mestre na Visão do Selecionado'}
WHO = {'idle': 'player', 'drag': 'player', 'walk': 'player', 'party': 'gm', 'selected': 'gm'}
print('| Mapa (objetos) | Cenário (quem mede) | FPS antes → depois | Pior quadro (ms) antes → depois | ms de CPU por quadro (laço) antes → depois |')
print('|---|---|---|---|---|')
for m in maps:
    try:
        a = json.load(open(f'out/v7p/ab_{m}_before.json', encoding='utf8'))['result']
        b = json.load(open(f'out/v7p/ab_{m}_after.json', encoding='utf8'))['result']
    except Exception as e:
        print(f'| {m} | (sem dados: {e}) | | | |'); continue
    n = (b.get('gen') or {}).get('n')
    for sc in ('idle', 'drag', 'walk', 'party', 'selected'):
        w = WHO[sc]
        x, y = (a.get(sc) or {}).get(w), (b.get(sc) or {}).get(w)
        if not isinstance(x, dict) or not isinstance(y, dict): continue
        who = 'jogadora' if w == 'player' else 'mestre'
        print(f"| {m} ({n}) | {NAMES[sc]} ({who}) | {x['fps']} → **{y['fps']}** | {x['worst']} → {y['worst']} | {x['loopMs']} → {y['loopMs']} |")
    # o mestre enquanto a jogadora anda (sem névoa)
    x, y = (a.get('walk') or {}).get('gm'), (b.get('walk') or {}).get('gm')
    if isinstance(x, dict) and isinstance(y, dict):
        print(f"| {m} ({n}) | mestre (tático) com a jogadora andando | {x['fps']} → **{y['fps']}** | {x['worst']} → {y['worst']} | {x['loopMs']} → {y['loopMs']} |")
