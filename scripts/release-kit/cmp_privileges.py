# Compares two q_privileges.sql snapshots: Production (Management API JSON) and a copy (psql -At output).
import json,sys
p=json.load(open(sys.argv[1]))['rows'][0]['snapshot']; c=json.loads(open(sys.argv[2]).read())
APP=('public.','academic_security.','crm_security.','finance_security.','operational_security.','role_security.','maintenance.','online_security.','portal_security.','storage_security.')
rel=[k for k in p['relations'] if k.startswith(APP) and (k not in c['relations'] or p['relations'][k]['acl']!=c['relations'][k]['acl'] or p['relations'][k]['owner']!=c['relations'][k]['owner'])]
fun=[k for k in p['functions'] if k not in c['functions'] or p['functions'][k]['acl']!=c['functions'][k]['acl']]
extra_f=[k for k in c['functions'] if k not in p['functions']]
cols=sum(1 for k in set(p['columns'])|set(c['columns']) if p['columns'].get(k)!=c['columns'].get(k))
dflt={k:v['acl'] for k,v in p['defaults'].items() if '.public.' in k}=={k:v['acl'] for k,v in c['defaults'].items() if '.public.' in k}
print('relations %d/%d differ; functions %d/%d differ (+%d only on copy); columns differ %d; public defaults equal %s'%(len(rel),len([k for k in p['relations'] if k.startswith(APP)]),len(fun),len(p['functions']),len(extra_f),cols,dflt))
print(' examples:',rel[:3],fun[:3],extra_f[:3])
