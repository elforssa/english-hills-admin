# Generates SQL that makes a restored copy's privileges equal the Production snapshot (privileges_before.json):
# application relations and sequences, column grants, every function of the application schemas (public functions print
# without a schema prefix), and the public default privileges. Run the output as supabase_admin (a superuser's
# grants are recorded as granted by the object owner, as on Production).
# Usage: python3 -I gen_privilege_alignment.py privileges_before.json privileges_copy.json > align.sql
import json,sys
p=json.load(open(sys.argv[1]))['rows'][0]['snapshot']; c=json.loads(open(sys.argv[2]).read())
APP=('public.','academic_security.','crm_security.','finance_security.','operational_security.','role_security.','maintenance.','online_security.','portal_security.','storage_security.')
def q(n):
    s,t=n.split('.',1); return '"%s"."%s"'%(s,t)
def g(x): return sorted({':'.join(e.split(':')[:3]) for e in x})
def grants(v):
    by={}
    for e in g(v['grants']):
        who,priv,gr=e.split(':'); by.setdefault((who,gr),[]).append(priv)
    order=[e.split('=')[0] or 'PUBLIC' for e in (v.get('acl') or '{}').strip('{}').split(',') if e]
    return sorted(by.items(), key=lambda kv: (order.index(kv[0][0]) if kv[0][0] in order else 99, kv[0]))
out=['begin;']
for k,v in sorted(p['relations'].items()):
    if not k.startswith(APP) or k not in c['relations'] or g(v['grants'])==g(c['relations'][k]['grants']): continue
    kw='sequence' if v['kind']=='S' else 'table'
    out.append('revoke all on %s %s from public, anon, authenticated, service_role;'%(kw,q(k)))
    for (who,gr),privs in grants(v):
        out.append('grant %s on %s %s to %s%s;'%(', '.join(privs),kw,q(k),'public' if who=='PUBLIC' else '"%s"'%who,' with grant option' if gr=='true' else ''))
# Column grants: a table-level revoke above also removes them, so every Production column grant is re-granted.
L={'r':'select','a':'insert','w':'update','x':'references'}
for k,acl in sorted(p['columns'].items()):
    rel,col=k.rsplit('.',1)
    relq=q(rel) if '.' in rel else q('public.'+rel)
    for item in acl.strip('{}').split(','):
        who,rest=item.split('=',1); privs=rest.split('/')[0]
        i=0
        while i<len(privs):
            ch=privs[i]; opt=i+1<len(privs) and privs[i+1]=='*'
            out.append('grant %s ("%s") on table %s to %s%s;'%(L[ch],col,relq,'public' if who=='' else '"%s"'%who,' with grant option' if opt else ''))
            i+=2 if opt else 1
for k in sorted(set(c['columns'])-set(p['columns'])):
    rel,col=k.rsplit('.',1); relq=q(rel) if '.' in rel else q('public.'+rel)
    out.append('revoke all ("%s") on table %s from public, anon, authenticated, service_role;'%(col,relq))
missing=[k for k in p['functions'] if k not in c['functions']]
assert not missing, missing
for k,v in sorted(p['functions'].items()):
    if g(v['grants'])==g(c['functions'][k]['grants']): continue
    fn=k if '.' in k.split('(')[0] else 'public.'+k
    out.append('revoke all on function %s from public, anon, authenticated, service_role;'%fn)
    for (who,gr),privs in grants(v):
        out.append('grant %s on function %s to %s%s;'%(', '.join(privs),fn,'public' if who=='PUBLIC' else '"%s"'%who,' with grant option' if gr=='true' else ''))
out.append('alter default privileges for role postgres in schema public revoke all privileges on tables from anon;')
out.append('alter default privileges for role postgres in schema public revoke all privileges on sequences from anon;')
out.append('commit;')
print('\n'.join(out))
