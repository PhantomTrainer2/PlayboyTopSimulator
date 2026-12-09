import json,sys
d=json.load(open(sys.argv[1],encoding='utf-8'))
if 'scriptError' in d: print(d['scriptError'][:600]); sys.exit()
r=d.get('result',d)
for k in ('gen','city','glow','walk','peep','moonDir','progsAfterGen','perf','progsEnd','det'):
    if k in r: print(k, json.dumps(r.get(k),ensure_ascii=False)[:900])
for c in r.get('checks',[]): print('OK  ' if c['ok'] else 'FAIL', c['n'], '' if c['ok'] else json.dumps(c['d'],ensure_ascii=False)[:300])
print('errors',r.get('errors'),'pass',r.get('pass'))
