# Resume a saída de um teste: python -X utf8 show.py out/x.json [máx. caracteres]
import json, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
n = int(sys.argv[2]) if len(sys.argv) > 2 else 5000
print(json.dumps(d.get('result'), ensure_ascii=False)[:n])
errs = [c for c in d.get('console', []) if 'pageerror' in c or '[error]' in c]
print('CONSOLE-ERRORS', len(errs))
for e in errs[:12]:
    print(' ', e[:300])
