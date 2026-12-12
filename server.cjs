'use strict'
const {plan}=require('./planner.cjs')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {createExecution,installed}=require('./orchestrator.cjs')
const {parseGraph,validate}=require('./graph.js')
const port=Number(process.env.PORT||5173)
const directory=process.env.FLOWLAB_DATA||path.join(__dirname,'data')
fs.mkdirSync(directory,{recursive:true})
const db=new DatabaseSync(path.join(directory,'flowlab.sqlite'))
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS flows(id TEXT PRIMARY KEY,version INTEGER,name TEXT,updated INTEGER,graph TEXT);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,flow TEXT,started TEXT,state TEXT,data TEXT,FOREIGN KEY(flow) REFERENCES flows(id) ON DELETE CASCADE);
PRAGMA foreign_keys=ON;`)
const accounts=require('./accounts.cjs')(db)
const active=new Map()
const releases=require('./release.cjs')(db,(...args)=>fail(...args))
const planners=new Set()
const stmt=s=>db.prepare(s)
function checkpoint(row,end){
 stmt('INSERT INTO runs VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,data=excluded.data').run(row.id,row.flowId,row.start,row.state,JSON.stringify(row))
 if(end){
  active.delete(row.id);releases.finish(row)
  stmt('DELETE FROM runs WHERE flow=? AND id NOT IN (SELECT id FROM jobs) AND id NOT IN (SELECT evidence FROM releases) AND id NOT IN (SELECT id FROM runs WHERE flow=? ORDER BY started DESC LIMIT 50)').run(row.flowId,row.flowId)
 }
}
for(const {data} of stmt("SELECT data FROM runs WHERE state IN ('Running','Paused')").all()){
 const r=JSON.parse(data)
 r.state='Interrupted';r.error='FlowLab restarted during execution. Run again to retry.'
 for(const id in r.status)if(r.status[id]==='Running')r.status[id]='Stopped'
 r.logs.push({kind:'error',label:'Workflow',message:r.error,time:new Date().toTimeString().slice(0,8)})
 checkpoint(r,true)
}
const fail=(message,code=400)=>{throw Object.assign(Error(message),{code})}
db.exec("UPDATE jobs SET state='Interrupted' WHERE state IN ('Running','Paused')")
const assets=['verify.js','verify.css','home.html','home.js','home.css','profile.js','studio.css','studio.js','index.html','icons.js','style.css','inter.woff2','graph.js','canvas.js','client.js','ui.js','app.js']
const mime={js:'text/javascript',css:'text/css',html:'text/html',woff2:'font/woff2'}
function flow(id,owner){
 const item=stmt('SELECT * FROM flows WHERE id=? AND owner=?').get(id,owner)
 if(!item)fail('Workflow not found.',404)
 return {...item,graph:JSON.parse(item.graph),active:[...active.values()].find(e=>e.row.flowId===id&&e.row.mode!=='Live')?.row.id}
}
function getRun(id,owner){
 const result=stmt('SELECT data FROM runs JOIN flows ON runs.flow=flows.id WHERE runs.id=? AND owner=?').get(id,owner)
 if(!result)fail('Run not found.',404)
 return active.get(id)?.row||JSON.parse(result.data)
}
function start(f,mode,owner){
 if(active.size>=4)fail('Four workflows are running. Try again shortly.',429)
 const error=validate(f.graph)
 if(error)fail(error)
 if(f.graph.nodes.length>30&&mode==='Live')fail('Live workflows support up to 30 steps.')
 const amount=releases.cost(f.graph)
 releases.reserve(owner,amount)
 const task=createExecution(f.graph,f.id,checkpoint)
 Object.assign(task.row,{mode,version:f.version,reserved:amount})
 active.set(task.row.id,task);task.start()
 return task.row
}
async function api(url,method,body,owner){
 const [,base,resource,id,command]=url.split('/')
 if(base!=='api')fail('Unknown address',404)
 if(method==='GET'){
  if(resource==='inbox')return stmt("SELECT flows.id,flows.name,count(*) AS pending FROM jobs JOIN flows ON flows.id=jobs.flow WHERE owner=? AND jobs.state='Review' GROUP BY flows.id ORDER BY min(jobs.stamp)").all(owner)
  if(resource==='verify')return releases.report(flow(id,owner),owner)
  if(resource==='revision')return releases.revision(flow(id,owner).id,Number(command))
  if(resource==='models'){
   try{return {models:await installed(),...releases.settings(owner)}}catch(e){return {models:[],error:e.message}}
  }
  if(resource==='flows')return id?flow(id,owner):stmt('SELECT id,version,name,updated FROM flows WHERE owner=? ORDER BY updated DESC').all(owner)
  if(resource==='history')return stmt("SELECT id,started as start,state,json_extract(data,'$.mode') as mode,json_extract(data,'$.version') as version,json_extract(data,'$.name') as name,json_extract(data,'$.total') as total FROM runs WHERE flow=? ORDER BY started DESC LIMIT 50").all(flow(id,owner).id)
  if(resource==='runs')return getRun(id,owner)
 }
 if(method==='POST'){
  if(resource==='verify')return releases.action(flow(id,owner),owner,command,body,(f,m)=>start(f,m,owner))
  if(resource==='flows'){
   if(id){
    const current=flow(id,owner)
    if(current.active)fail('A run is in progress. Reload to rejoin it.',409)
    if(current.version!==body.version)fail('Another tab edited this workflow. Save a copy or reload to see the other changes.',409)
    if(command==='delete'){
     if([...active.values()].some(t=>t.row.flowId===id)||stmt('SELECT flow FROM releases WHERE flow=?').get(id))fail('Stop all runs and take this deployment offline first.',409)
     stmt('DELETE FROM flows WHERE id=?').run(id)
     return {removed:true}
    }
   }
   let graph
   try{graph=parseGraph(body.graph)}catch(e){fail(e.message)}
   const key=id||crypto.randomUUID()
   db.exec('BEGIN IMMEDIATE')
   try{stmt('INSERT INTO flows(id,version,name,updated,graph,owner) VALUES(?,1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,updated=excluded.updated,graph=excluded.graph,version=version+1').run(key,graph.name,Date.now(),JSON.stringify(graph),owner)
   const item=flow(key,owner);releases.saved(item);db.exec('COMMIT');return item
   }catch(e){db.exec('ROLLBACK');throw e}
  }
  if(resource==='runs'&&!id){
   const current=flow(body.flowId,owner)
   if(current.version!==body.version)fail('Another tab changed this workflow. Reload before running.',409)
   if(current.active)fail('Workflow already running. Reload to reconnect.',409)
   if(body.probe!==undefined){
    current.graph=releases.inputGraph(current.graph,body.probe)
    if(!current.graph)fail('Provide one input and 1 to 8,000 characters of test text.')
    return start(current,'Probe',owner)
   }
   return start(current,'Sandbox',owner)
  }
  if(resource==='runs'&&id&&['stop','pause','resume'].includes(command)){
   getRun(id,owner);active.get(id)?.control(command)
   return getRun(id,owner)
  }
 }
 fail('Unknown command.',404)
}
const triggerWindow=new Map()
const server=http.createServer(async(req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 try{
  const host=req.headers.host
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(host)||req.headers.origin&&req.headers.origin!=='http://'+host)fail('Open FlowLab directly on localhost.',403)
  const url=req.url.split('?')[0]
  if(url.startsWith('/api/')||url.startsWith('/trigger/')){
   let body={}
   if(req.method==='POST'){
    if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')fail('JSON required.',415)
    let data=''
    req.setEncoding('utf8')
    for await(const chunk of req){data+=chunk;if(data.length>(url.startsWith('/trigger/')?60000:5000000))fail('File too large.',413)}
    try{body=JSON.parse(data)}catch{fail('Invalid JSON.')}
    if(!body||typeof body!=='object'||Array.isArray(body))fail('Invalid request.')
   }
   if(url.startsWith('/trigger/')){
    const minute=Math.floor(Date.now()/60000)
    if(!triggerWindow.has(minute))triggerWindow.clear()
    const hits=(triggerWindow.get(minute)||0)+1
    triggerWindow.set(minute,hits)
    if(hits>180)fail('Local request limit reached. Retry next minute.',429)
    return send(200,releases.integration(req,body,start))
   }
   if(url==='/api/session')return send(200,{user:accounts.user(req)||null})
   if(['signup','login','logout'].some(a=>url==='/api/'+a)&&req.method==='POST')return send(200,await accounts.auth(url.slice(5),req,res,body,fail))
   const owner=accounts.user(req)?.email
   if(!owner)fail('Please log in to continue.',401)
   if(url==='/api/plan'&&req.method==='POST'){
    if(planners.has(owner)||planners.size>=3)fail('Builder busy. Try again shortly.',429)
    releases.reserve(owner,800)
    planners.add(owner)
    const controller=new AbortController()
    res.on('close',()=>controller.abort())
    try{return send(200,await plan(body,controller.signal))}
    catch(e){return send(422,{error:e.name==='TimeoutError'?'Planning timed out. Try a shorter prompt.':e.message})}
    finally{planners.delete(owner)}
   }
   return send(200,await api(url,req.method,body,owner))
  }
  if(url==='/favicon.ico'){res.writeHead(204);return res.end()}
  const f=url==='/'?'home.html':['/app','/app/','/FlowLab.html'].includes(url)?'index.html':url.slice(1)
  if(f==='index.html'&&!accounts.user(req)){res.writeHead(302,{Location:'/#login'});return res.end()}
  if(!assets.includes(f))fail('Not found.',404)
  const data=fs.readFileSync(path.join(__dirname,f))
  res.writeHead(200,{'Content-Type':mime[f.split('.').pop()]})
  res.end(data)
 }catch(e){
  if(typeof e.code==='number')send(e.code,{error:e.message})
  else{console.error(e);send(500,{error:'Server error. Check the FlowLab console and retry.'})}
 }
})
server.listen(port,'127.0.0.1',()=>console.log('FlowLab running at http://localhost:'+port))
