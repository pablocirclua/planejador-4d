import sys,re,collections
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xer import read
t=read(sys.argv[1])
wbs={w['wbs_id']:w for w in t['PROJWBS']}
kids=collections.defaultdict(list)
for w in t['PROJWBS']: kids[w['parent_wbs_id']].append(w)
tasks=collections.defaultdict(list)
for x in t['TASK']: tasks[x['wbs_id']].append(x)
def path(wid):
    p=[]
    while wid in wbs: p.append(wbs[wid]['wbs_short_name']); wid=wbs[wid]['parent_wbs_id']
    return '.'.join(reversed(p))
# find wbs whose path ends with '.3.2.3.13'
roots=[w for w in t['PROJWBS'] if path(w['wbs_id']).endswith('3.2.3.13')]
def show(w,d):
    if d>4: return
    tl=tasks[w['wbs_id']]
    sub=w['wbs_short_name']
    print('  '*d+f"{sub} | {w['wbs_name'][:60]} | {len(tl)} tasks " + ('; '.join(x['task_code'] for x in tl[:6])))
    for k in sorted(kids[w['wbs_id']], key=lambda k:int(k['seq_num'] or 0)): show(k,d+1)
for r in roots: print(path(r['wbs_id'])); show(r,0)
