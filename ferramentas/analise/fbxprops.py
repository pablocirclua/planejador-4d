import sys, collections
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbxdump import read
ver,roots=read(sys.argv[1])
objs=[r for r in roots if r[0]=='Objects'][0]
models=[k for k in objs[2] if k[0]=='Model']
keys=collections.Counter(); vals=collections.defaultdict(collections.Counter)
for m in models:
    for k in m[2]:
        if k[0]=='Properties70':
            for p in k[2]:
                n=p[1][0]
                if n.startswith(('Lcl','Scaling','Default','Rotation','Pre','Post','Inherit','Geometric')): continue
                keys[n]+=1; vals[n][str(p[1][-1])[:60]]+=1
for k,c in keys.most_common():
    top=vals[k].most_common(4)
    print(f'{c:5} {k:50} {len(vals[k]):5} | {top}')
