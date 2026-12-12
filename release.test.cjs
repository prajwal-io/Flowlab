// End-to-end check with its own temporary database and localhost process.
const {spawn}=require('node:child_process')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {setTimeout:pause}=require('node:timers/promises')
const {branching,example}=require('./graph.js')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'flowlab-'))
const port=process.env.TEST_PORT||5217
let child
async function launch(){
 child=spawn(process.execPath,[path.join(__dirname,'server.cjs')],{windowsHide:true,env:{...process.env,PORT:port,FLOWLAB_DATA:dir}})
 child.stderr.pipe(process.stderr)
 await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server failed to start')})])
}
async function shutdown(){
 if(child&&child.exitCode===null&&child.signalCode===null){
  const closed=once(child,'exit')
  child.kill()
  await closed
 }
}
let cookie=''
async function call(route,data){
 const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{headers:{cookie,'Content-Type':'application/json'},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined})
 if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0]
 const obj=await r.json()
 assert.ok(r.ok,obj.error)
 return obj
}
async function run(flow){
 let task=await call('runs',{flowId:flow.id,version:flow.version})
 while(task.state==='Running'){await pause(220);task=await call('runs/'+task.id)}
 return task
}

async function main(){
 await launch()
 const signup=email=>call('signup',{name:'QA',email,password:crypto.randomUUID()})
 await signup('one@example.test')
 const first=cookie
 const g=branching()
 g.nodes[2].model='smollm2:360m';g.nodes[3].model='qwen3:0.6b'
 for(const n of g.nodes)n.limit=80
 for(const input of ['urgent','standard']){
  g.nodes[0].input=input
  const r=await run(await call('flows',{graph:g}))
  assert.equal(r.state,'Completed',r.error)
  console.log(input,r.results[g.nodes[input==='urgent'?2:3].id].tokens)
 }
 const routing=branching()
 routing.nodes[2].t=routing.nodes[3].t='output'
 routing.nodes.pop();routing.edges.length=3
 const router=await call('flows',{graph:routing})
 const before=await run(router)
 const verifyRouter='verify/'+router.id
 const checks=await call(verifyRouter)
 assert.ok(!checks.ready&&checks.suggest)
 await assert.rejects(call(verifyRouter+'/publish',{version:1,sample:before.id}))
 let alternate=await call('runs',{flowId:router.id,version:1,probe:checks.suggest})
 while(alternate.state==='Running'){await pause(100);alternate=await call('runs/'+alternate.id)}
 assert.ok((await call(verifyRouter)).ready)
 assert.equal((await call('flows/'+router.id)).graph.nodes[0].input,routing.nodes[0].input)
 console.log('Both router paths verified, saved input unchanged')
 const raw=example()
 const [a,b]=[raw.nodes[0],raw.nodes.at(-1)]
 const f=await call('flows',{graph:{name:'QA',nodes:[a,b],edges:[[a.id,b.id]]}})
 const v='verify/'+f.id
 const op=(cmd,body={})=>call(v+'/'+cmd,{version:1,...body})
 await assert.rejects(op('publish'))
 const sample=(await run(f)).id
 assert.ok((await call(v)).ready)
 const {key}=await op('publish',{sample})
 const live=async (token,id='',input='hello')=>{
 const res=await fetch('http://127.0.0.1:'+port+'/trigger/'+f.id+id,{method:id?'GET':'POST',headers:{Authorization:'Bearer '+token,'Idempotency-Key':'order1234','Content-Type':'application/json'},body:id?undefined:JSON.stringify({input})})
 return [res.status,await res.json()]
 }
 assert.equal((await live('x'))[0],401)
 assert.equal((await live(key,'',' '))[0],400)
 const [status,{id}]=await live(key)
 assert.equal(status,200)
 assert.equal((await live(key))[1].id,id)
 await pause(100)
 assert.deepEqual((await live(key,'/'+id))[1],{state:'Review'})
 assert.equal((await call('inbox'))[0].pending,1)
 cookie=''
 await signup('two@example.test')
 assert.deepEqual(await call('inbox'),[])
 assert.equal((await call('flows')).length,0)
 for(const path of [v,'flows/'+f.id,'history/'+f.id,'runs/'+id,'revision/'+f.id+'/1'])await assert.rejects(call(path))
 await assert.rejects(op('approve',{id}))
 await assert.rejects(call('runs/'+id+'/stop',{}))
 cookie=first
 await shutdown();await launch()
 await op('approve',{id})
 await assert.rejects(op('reject',{id}))
 assert.match((await live(key,'/'+id))[1].output,/hello/)
 const rotated=(await op('publish',{sample})).key
 assert.equal((await live(key))[0],401)
 assert.equal((await live(rotated,'/'+id))[0],404)
 const pending=(await live(rotated))[1]
 await pause(120)
 await op('reject',pending)
 assert.deepEqual((await live(rotated,'/'+pending.id))[1],{state:'Rejected'})
 await op('settings',{cap:0})
 await assert.rejects(run(await call('flows',{graph:g})),/budget/)
 await op('offline')
 assert.equal((await live(rotated))[0],401)
 await call('flows/'+f.id,{version:1,graph:g})
 assert.equal((await call(v)).ready,false)
 assert.equal((await call('revision/'+f.id+'/1')).name,'QA')
 console.log('Workspace boundaries, live key, idempotency, approval, restart, limits and revisions passed')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(shutdown)
