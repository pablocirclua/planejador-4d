import sys,re
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xer import read
t=read(sys.argv[1])
for x in sorted(t['TASK'], key=lambda x:x['task_code']):
    if re.match(r'(1301|1312|1316)', x['task_code']):
        print(x['task_code'].ljust(22), x['task_name'][:75].ljust(76), x['target_start_date'][:10], x['target_end_date'][:10], x['status_code'], x['phys_complete_pct'])
