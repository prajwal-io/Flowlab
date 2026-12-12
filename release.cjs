'use strict'
const {randomBytes,createHash}=require('node:crypto')
const {validate,agent}=require('./graph.js')
const {route}=require('./orchestrator.cjs')
const hash=s=>createHash('sha256').update(s).digest('hex')
const day=()=>new Date().toISOString().slice(0,10)
const cost=g=>g.nodes.reduce((a,n)=>a+(agent(n.t)?n.limit:0),0)
function inputGraph(graph,text){
 const g=structuredClone(graph),inputs=g.nodes.filter(n=>n.t==='input')
 if(inputs.length!==1||typeof text!=='string'||!text.trim()||text.length>8000)return null
 inputs[0].input=text;inputs[0].notes=''
 return g
}
function checks(g){
 const tests=[]
 const check=(name,ok)=>tests.push({name,ok:!!ok})
 check('Up to 30 steps for deployment',g.nodes.length<=30)
 check(validate(g)||'Connected workflow',!validate(g))
 check('One input for incoming requests',g.nodes.filter(n=>n.t==='input').length===1)
 check('Blank and oversized requests blocked',!inputGraph(g,'  ')&&!inputGraph(g,'X'.repeat(8001)))
 check('Unicode and multiline text accepted',inputGraph(g,'Order 42\n₹100 • café'))
 for(const n of g.nodes.filter(n=>n.t==='gate')){
  const value=n.test, size=Number(value)
  let yes=value,no=''
  if(n.rule==='Does not contain'){yes='';no=value}
  if(n.rule==='Longer than'){
   if(!(size>=0&&size<60000)){check(n.name+' • reachable length',false);continue}
   no='a'.repeat(size);yes=no+'a'
  }
  for(const [path,text] of [['yes',yes],['no',no]])check(n.name+' • '+path+' route connected and matched',g.edges.some(([id,,label])=>id===n.id&&label===path)&&route(n,text)===path)
 }
 return tests
}
module.exports=function release(db,fail){
 const q=s=>db.prepare(s)
 if(!q('PRAGMA table_info(flows)').all().some(c=>c.name==='owner'))db.exec('ALTER TABLE flows ADD COLUMN owner TEXT')
 db.exec(`
 CREATE TABLE IF NOT EXISTS workspace(owner TEXT PRIMARY KEY,cap INTEGER DEFAULT 25000,model TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS usage(owner TEXT,day TEXT,reserved INTEGER DEFAULT 0,PRIMARY KEY(owner,day));
 CREATE TABLE IF NOT EXISTS revisions(flow TEXT REFERENCES flows(id) ON DELETE CASCADE,version INTEGER,graph TEXT,saved INTEGER,PRIMARY KEY(flow,version));
 INSERT OR IGNORE INTO revisions SELECT id,version,graph,updated FROM flows;
 CREATE TABLE IF NOT EXISTS releases(flow TEXT PRIMARY KEY REFERENCES flows(id) ON DELETE CASCADE,version INTEGER,secret TEXT,stamp INTEGER,evidence TEXT);
 CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,flow TEXT REFERENCES flows(id) ON DELETE CASCADE,version INTEGER,ref TEXT,state TEXT,stamp INTEGER,decision INTEGER,UNIQUE(flow,ref));
 CREATE INDEX IF NOT EXISTS owner_idx ON flows(owner);
 CREATE INDEX IF NOT EXISTS run_idx ON runs(flow,started);
 `)
 function settings(owner){
  q('INSERT OR IGNORE INTO workspace(owner) VALUES(?)').run(owner)
  return {...q('SELECT cap,model FROM workspace WHERE owner=?').get(owner),reserved:q('SELECT reserved FROM usage WHERE owner=? AND day=?').get(owner,day())?.reserved||0}
 }
 function reserve(owner,amount){
  const s=settings(owner)
  if(s.reserved+amount>s.cap)fail('Daily token budget reached. Reduce agent limits or change the workspace budget in Verify.',429)
  q('INSERT INTO usage VALUES(?,?,?) ON CONFLICT(owner,day) DO UPDATE SET reserved=reserved+excluded.reserved').run(owner,day(),amount)
 }
 function saved(f){
  q('INSERT INTO revisions VALUES(?,?,?,?)').run(f.id,f.version,JSON.stringify(f.graph),Date.now())
 }
 const revision=(flow,v)=>{
  const rev=q('SELECT graph FROM revisions WHERE flow=? AND version=?').get(flow,v)
  if(!rev)fail('Version unavailable.',404)
  return JSON.parse(rev.graph)
 }
 // Probe inputs never touch the saved graph. Prefer the other direct route.
 function suggestion(f,sample){
  const g=f.graph
  for(const gate of g.nodes.filter(n=>n.t==='gate')){
   const original=sample?.results[gate.id]?.branch
   if(!original)continue
   const candidates=gate.rule==='Longer than'?['a','x'.repeat(Math.min(8000,Number(gate.test)+1))]:[gate.test,'Standard request for help.','Hello','1']
   const candidate=candidates.find(text=>text.trim()&&route(gate,text.trim())!==original)
   if(candidate)return candidate
  }
  return ''
 }
 function evidence(f){
  const raw=q("SELECT data FROM runs WHERE flow=? AND json_extract(data,'$.mode')='Sandbox' AND json_extract(data,'$.version')=? ORDER BY started DESC,rowid DESC LIMIT 1").get(f.id,f.version)
  const sample=raw&&JSON.parse(raw.data)
  const tests=checks(f.graph)
  const truncated=sample&&Object.values(sample.results).some(x=>x.truncated)
  const issue=!sample?'Run this draft in the sandbox.':sample.state!=='Completed'?sample.error||sample.state:truncated?'Output cut short. Increase the agent token limit.':sample.warning
  tests.push({name:issue||'Sandbox completed without warnings',ok:!!sample&&!issue})
  const gates=f.graph.nodes.filter(n=>n.t==='gate')
  let probes=[]
  if(gates.length){
   const recent=q("SELECT data FROM runs WHERE flow=? AND json_extract(data,'$.mode')='Probe' AND json_extract(data,'$.version')=? ORDER BY started DESC LIMIT 12").all(f.id,f.version)
   const seen=new Set()
   function record(row){
    const ok=row.state==='Completed'&&!row.warning&&!Object.values(row.results).some(v=>v.truncated)
    const routes=[]
    for(const n of gates){
     const path=row.results[n.id]?.branch
     if(!path)continue
     routes.push(n.name+' → '+path)
     if(ok)seen.add(n.id+'/'+path)
    }
    return {id:row.id,ok,routes:routes.join(', '),text:row.snapshot.nodes.find(n=>n.t==='input').input,output:row.error||row.warning||row.output||row.state}
   }
   if(sample)record(sample)
   probes=recent.map(r=>record(JSON.parse(r.data)))
   for(const n of gates)for(const path of ['yes','no'])tests.push({name:n.name+' • '+path+' path tested end to end',ok:seen.has(n.id+'/'+path)})
  }
  return {router:gates.length>0,suggest:suggestion(f,sample),probes,tests,sample:sample?.id,output:sample?.output,ready:tests.every(t=>t.ok)}
 }
 function report(f,owner){
  return {...evidence(f),...settings(owner),estimate:cost(f.graph),live:q('SELECT version,stamp,evidence FROM releases WHERE flow=?').get(f.id),
   versions:q('SELECT version,saved,json_extract(graph,\'$.name\') name FROM revisions WHERE flow=? ORDER BY version DESC LIMIT 50').all(f.id),
   jobs:q("SELECT id,version,stamp,state,decision,ref IS NOT NULL AS ref FROM jobs WHERE flow=? ORDER BY state='Review' DESC,stamp DESC LIMIT 50").all(f.id)}
 }
 function action(f,owner,op,b,start){
  if(b.version!==f.version)fail('Draft changed. Reload to continue.',409)
  if(op==='settings'){
   if(!Number.isInteger(b.cap)||b.cap<0||b.cap>500000)fail('Use a daily budget between 0 and 500,000.')
   settings(owner);q('UPDATE workspace SET cap=? WHERE owner=?').run(b.cap,owner)
  }else if(op==='model'){
   if(typeof b.model!=='string'||b.model.length>120)fail('Invalid model.')
   settings(owner);q('UPDATE workspace SET model=? WHERE owner=?').run(b.model,owner)
  }else if(op==='publish'){
   const proof=evidence(f)
   if(!proof.ready||b.sample!==proof.sample||f.active)fail('Run and review the current draft before deployment.',409)
   const key=randomBytes(32).toString('hex')
   q('INSERT OR REPLACE INTO releases VALUES(?,?,?,?,?)').run(f.id,f.version,hash(key),Date.now(),proof.sample)
   return {key}
  }else if(op==='offline'){
   q('DELETE FROM releases WHERE flow=?').run(f.id)
  }else if(op==='approve'||op==='reject'){
   if(!q("UPDATE jobs SET state=?,decision=? WHERE flow=? AND id=? AND state='Review'").run(op==='approve'?'Approved':'Rejected',Date.now(),f.id,b.id).changes)fail('This result is no longer awaiting review.',409)
  }else if(op==='submit')return submit(f.id,b.input,null,start)
  else fail('Unknown release action.')
  return {}
 }
 function submit(flow,text,ref,start){
  const live=q('SELECT version FROM releases WHERE flow=?').get(flow)
  if(!live)fail('Deployment offline.',409)
  const old=ref&&q('SELECT id FROM jobs WHERE flow=? AND ref=?').get(flow,ref)
  if(old)return old
  if(q("SELECT count(*) n FROM jobs WHERE flow=? AND state IN ('Running','Review')").get(flow).n>=10)fail('Review pending results before adding more requests.',429)
  const graph=inputGraph(revision(flow,live.version),text)
  if(!graph)fail('Provide 1 to 8,000 characters of text.')
  const row=start({graph,id:flow,version:live.version},'Live')
  q('INSERT INTO jobs VALUES(?,?,?,?,?,?,NULL)').run(row.id,flow,live.version,ref,'Running',Date.now())
  return {id:row.id}
 }
 function integration(req,body,start){
  const [,base,flow,id]=req.url.split('/')
  const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  const account=token&&q('SELECT owner FROM releases JOIN flows ON flows.id=releases.flow WHERE flow=? AND secret=?').get(flow,hash(token))
  if(!account)fail('Invalid deployment key.',401)
  if(req.method==='POST'&&!id){
   const ref=req.headers['idempotency-key']
   if(!ref||!/^[a-zA-Z0-9_-]{8,80}$/.test(ref))fail('Provide a unique Idempotency-Key header with 8–80 letters, digits, underscores or hyphens.')
   return submit(flow,body.input,hash(token)+'/'+ref,(f,m)=>start(f,m,account.owner))
  }
  if(req.method==='GET'&&id){
   const job=q('SELECT state FROM jobs WHERE flow=? AND id=? AND substr(ref,1,64)=?').get(flow,id,hash(token))
   if(job)return {state:job.state,output:job.state==='Approved'?q("SELECT json_extract(data,'$.output') output FROM runs WHERE id=?").get(id)?.output:undefined}
  }
  fail('Request not found.',404)
 }
 function finish(r){
  if(r.mode==='Live')q('UPDATE jobs SET state=? WHERE id=?').run(r.state==='Completed'?'Review':r.state,r.id)
 }
 return {inputGraph,action,report,settings,reserve,revision,saved,integration,finish,cost}
}
