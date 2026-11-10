# V7 pacote P: resumo de uma saída do v7p_move.mjs — tabela de quadros por cenário e top do perfil.
# python -X utf8 tests/v7p_sum.py out/v7p/x.json [N]
import json, sys
d = json.load(open(sys.argv[1], encoding='utf8'))
N = int(sys.argv[2]) if len(sys.argv) > 2 else 12
r = d.get('result', d)
if 'scriptError' in r: print(r['scriptError'][:1500])
print({k: r.get(k) for k in ('MAP', 'SIZE', 'Q', 'gen', 'pos', 'final', 'pass')})
for sc in ('idle', 'drag', 'walk', 'party', 'selected', 'both'):
    x = r.get(sc)
    if not x: continue
    for who in ('player', 'gm'):
        m = x.get(who)
        if isinstance(m, dict) and 'fps' in m:
            print(f"{sc:9s} {who:6s} fps {m['fps']:6} avg {m['avgMs']:6} p95 {m['p95']:6} worst {m['worst']:7} loop {m['loopMs']:6} (p95 {m.get('loopP95')}) render {m['renderMs']:6} gpu {m.get('gpuMs')} calls {m.get('calls')} tris {m.get('tris')} long50 {m['long50']}")
        else: print(sc, who, m)
    for pk in ('profP', 'profG'):
        p = x.get(pk)
        if not p: continue
        print(f"  --- {sc} {pk} total {p['totalMs']} ms")
        for l in p['topIncl'][:N]: print('    I', l)
        for l in p['topFns'][:N]: print('    S', l)
for m in d.get('console', [])[:0]: print(m)
