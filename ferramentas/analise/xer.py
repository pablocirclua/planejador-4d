import sys, collections
def read(path):
    raw=open(path,'rb').read()
    for enc in ('utf-8','cp1252'):
        try: txt=raw.decode(enc); break
        except: pass
    tables={}; cur=None; fields=None
    for line in txt.splitlines():
        p=line.split('\t')
        if p[0]=='%T': cur=p[1]; tables[cur]=[]
        elif p[0]=='%F': fields=p[1:]
        elif p[0]=='%R': tables[cur].append(dict(zip(fields,p[1:])))
    return tables
if __name__=='__main__':
    t=read(sys.argv[1])
    for k,v in t.items(): print(k,len(v), list(v[0].keys())[:40] if v else '')
