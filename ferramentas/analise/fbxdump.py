import sys, struct, zlib, collections
def read(path):
    d=open(path,'rb').read()
    ver=struct.unpack('<I',d[23:27])[0]
    big = ver>=7500
    pos=27
    def node(pos):
        if big:
            end,np,pl=struct.unpack('<QQQ',d[pos:pos+24]); pos+=24
        else:
            end,np,pl=struct.unpack('<III',d[pos:pos+12]); pos+=12
        nl=d[pos]; pos+=1
        if end==0: return None,pos
        name=d[pos:pos+nl].decode('latin1'); pos+=nl
        props=[]; pe=pos+pl
        while pos<pe:
            t=chr(d[pos]); pos+=1
            if t=='S' or t=='R':
                l=struct.unpack('<I',d[pos:pos+4])[0]; pos+=4
                v=d[pos:pos+l]; pos+=l
                props.append(v.decode('utf8','replace') if t=='S' else v)
            elif t in 'YCIFDL':
                sz={'Y':2,'C':1,'I':4,'F':4,'D':8,'L':8}[t]; fmt={'Y':'<h','C':'<?','I':'<i','F':'<f','D':'<d','L':'<q'}[t]
                props.append(struct.unpack(fmt,d[pos:pos+sz])[0]); pos+=sz
            else:
                al,enc,cl=struct.unpack('<III',d[pos:pos+12]); pos+=12
                props.append(('arr',t,al)); pos+=cl
        pos=pe
        kids=[]
        while pos<end:
            k,pos=node(pos)
            if k is None: break
            kids.append(k)
        return (name,props,kids),end
    roots=[]
    while pos<len(d)-200:
        n,pos=node(pos)
        if n is None: break
        roots.append(n)
    return ver,roots
if __name__=='__main__':
    ver,roots=read(sys.argv[1])
    print('version',ver,[r[0] for r in roots])
    objs=[r for r in roots if r[0]=='Objects'][0]
    c=collections.Counter(k[0]+':'+(k[1][2] if len(k[1])>2 and isinstance(k[1][2],str) else '') for k in objs[2])
    print(c.most_common(20))
    models=[k for k in objs[2] if k[0]=='Model']
    print('models',len(models))
    for m in models[:int(sys.argv[2]) if len(sys.argv)>2 else 15]:
        print('---',m[1][1])
        for k in m[2]:
            if k[0]=='Properties70':
                for p in k[2]:
                    print('   ',p[1])
