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
 await launch();if(!cookie)await call('signup',{name:'Local check',email:'test@example.test',password:crypto.randomUUID()})
 const {checkDates}=require('./orchestrator.cjs')
 assert.match(checkDates('Deadline May 8',[{t:'input',input:'Meet on May 3',notes:''}]),/May 8/)
 const generated=await call('plan',{mode:'new',prompt:'Analyze customer feedback for recurring themes and prioritize product fixes.',source:'Five customers could not find invoices and two asked for a mobile app.',graph:example()})
 assert.ok(generated.fresh)
 const edited=await call('plan',{mode:'edit',prompt:'Change the output to JSON',graph:generated.graph})
 assert.equal(edited.graph.nodes.find(n=>n.t==='output').format,'JSON')
 console.log('Builder generation, editing and date checks passed.')
 const g=branching()
 for(const n of g.nodes)n.limit=60
 const flow=await call('flows',{graph:g})
 const first=await run(flow)
 assert.equal(first.state,'Completed',first.error)
 assert.ok(first.results[g.nodes[2].id].tokens>0)
 assert.equal(first.status[g.nodes[3].id],'Skipped')
 assert.equal(first.output,first.results[g.nodes[2].id].text)
 assert.equal(first.messages.length,3)
 g.nodes[0].input='Can I get a shipping estimate?'
 const changed=await call('flows/'+flow.id,{version:flow.version,graph:g})
 const second=await run(changed)
 assert.equal(second.state,'Completed',second.error)
 assert.equal(second.status[g.nodes[2].id],'Skipped')
 assert.ok(second.results[g.nodes[3].id].tokens>0)
 console.log('Both branches produced real model responses.')
 const bad=example()
 bad.nodes[1].model='not-installed-testmodel:1b'
 const failed=await run(await call('flows',{graph:bad}))
 assert.equal(failed.state,'Failed')
 assert.ok(failed.error.includes('not installed'))
 const interrupted=await call('runs',{flowId:changed.id,version:changed.version})
 await call('runs/'+interrupted.id+'/pause',{})
 await shutdown();await launch();if(!cookie)await call('signup',{name:'Local check',email:'test@example.test',password:crypto.randomUUID()})
 assert.equal((await call('flows/'+flow.id)).version,changed.version)
 assert.equal((await call('runs/'+second.id)).output,second.output)
 assert.equal((await call('runs/'+interrupted.id)).state,'Interrupted')
 assert.equal((await call('history/'+flow.id)).length,3)
 console.log('Failure handling, restart recovery, history and workflow persistence passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(shutdown)
