import sys, collections, re
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xer import read
t=read(sys.argv[1])
print('PROJECT', {k:t['PROJECT'][0][k] for k in ['proj_short_name','plan_start_date','plan_end_date','last_recalc_date']})
print('ACTVTYPE', [(a['actv_code_type_id'],a['actv_code_type']) for a in t['ACTVTYPE']])
print('ACTVCODE', [(a['actv_code_type_id'],a['short_name'],a['actv_code_name']) for a in t['ACTVCODE']])
print('UDFTYPE', [(u['udf_type_id'],u['table_name'],u['udf_type_label'],u['logical_data_type']) for u in t['UDFTYPE']])
uv=collections.defaultdict(collections.Counter)
for u in t['UDFVALUE']: uv[u['udf_type_id']][u['udf_text'] or u['udf_number'] or u['udf_date']]+=1
for k,c in uv.items(): print('UDF',k,len(c),c.most_common(6))
tasks=t['TASK']
print(collections.Counter(x['task_type'] for x in tasks))
c13=[x for x in tasks if '13' in x['task_code'] or re.search(r'\b13\d\d\b',x['task_name'])]
print('tasks mentioning 13xx',len(c13))
for x in tasks[:5]: print({k:x[k] for k in ['task_code','task_name','wbs_id','target_start_date','target_end_date','early_start_date','act_start_date','status_code']})
wbs={w['wbs_id']:w for w in t['PROJWBS']}
def path(wid):
    p=[]
    while wid in wbs: p.append(wbs[wid]['wbs_short_name']); wid=wbs[wid]['parent_wbs_id']
    return '.'.join(reversed(p))
import random
for x in [x for x in tasks if re.search(r'13\d\d', x['task_name']+x['task_code']+path(x['wbs_id']))][:25]:
    print(x['task_code'],'|',x['task_name'][:70],'|',path(x['wbs_id'])[:80],'|',x['target_start_date'][:10],x['target_end_date'][:10])
