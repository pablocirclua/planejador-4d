import sys, collections
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbxdump import read
ver,roots=read(sys.argv[1])
objs=[r for r in roots if r[0]=='Objects'][0]
models=[k for k in objs[2] if k[0]=='Model']
rows=collections.Counter()
for m in models:
    p={}
    for k in m[2]:
        if k[0]=='Properties70':
            for q in k[2]: p[q[1][0]]=q[1][-1]
    tag=p.get('AA_TagIdentity - TagNumber') or p.get('AutoCAD - Tag')
    if tag or p.get('J_Const/Commissioning - CWP') or p.get('AutoCAD - CWP'):
        rows[(tag, p.get('AA_TagIdentity - DisciplineCode') or p.get('AutoCAD - DisciplineCode'), p.get('J_Const/Commissioning - CWP') or p.get('AutoCAD - CWP'), p.get('SM_Measurement - elementType') or p.get('AutoCAD - ElementType'), p.get('Element - IfcClass') or p.get('Item - Type'))]+=1
print(len(models),'models')
for r,c in sorted(rows.items(), key=lambda x:str(x[0])): print(c,r)
