'use strict'
let trace=null,expanded=false,available=[],currentId,version,serial=Promise.resolve(),dirty=false,sequence=0,cleared=0
let timer,online=true
async function api(url,body){
 let res
 try{res=await fetch('/api/'+url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)})}
 catch{throw Error('Cannot reach the FlowLab server. Check the local server and retry.')}
 if(res.status===401)location.replace('/#login')
 const json=await res.json()
 if(!res.ok)throw Error(json.error||'Request failed.')
 return json
}
function problem(message,actions=''){
 $('problem').hidden=!message
 $('problem').innerHTML=message?ic('CircleAlert')+'<span>'+esc(message)+'</span>'+actions:''
}
function problemButton(action,text){return btn(action,null,text,text,'box')}
function showTitle(){
 $('projectTitle').textContent=graph.name;document.title=graph.name+' | FlowLab'
}
function saved(){
 $('saved').innerHTML=ic('CloudCheck',17)+'Draft v'+version
 dirty=false
}
function save(){
 $('verify').classList.remove('tested')
 showTitle()
 dirty=true
 $('saved').textContent='Saving…'
 const order=++sequence,snapshot=clone({...graph,vertical}),id=currentId
 serial=serial.then(async()=>{
  if(order!==sequence||currentId!==id)return
  try{
   const result=await api('flows/'+id,{graph:snapshot,version})
   version=result.version
   if(order===sequence){saved();problem('')}
  }catch(e){
   $('saved').textContent='Unsaved'
   problem(e.message,problemButton('retrySave','Retry')+problemButton('duplicate-flow','Save a copy'))
  }
 })
 return serial
}
function boot(){
 log(available.length?'ok':'wait','Ollama',available.length?'Connected locally • '+available.join(', '):'No local model available. Open model settings to reconnect.')
 log('flow','Workflow',graph.name+' loaded with '+graph.nodes.length+' nodes and '+graph.edges.length+' connections')
 const issue=validate(graph)
 log(issue?'info':'ok','System',issue||'Ready to run')
 panel()
}
async function checkModels(){
 let response
 try{response=await api('models')}catch(e){response={models:[],error:e.message}}
 available=response.models
 if(available.includes(response.model))available=[response.model,...available.filter(x=>x!==response.model)]
 models=available.length?[...available]:[defaultModel]
 $('provider').innerHTML=ic('Cpu',16)+'<span>'+(available.length?'Ollama local':'Check Ollama')+'</span>'
 $('provider').classList.toggle('offline',!available.length)
 return response
}
async function providerDialog(){
 const response=await checkModels()
 dialog('Local inference','<p>'+esc(response.error||'FlowLab sends prompts and incoming messages to Ollama on this computer. Select a model in each agent’s settings.')+'</p>'+
 (available.length?'<small>Choose the default for the builder and new agents. Existing agents keep their model.</small>'+available.map(m=>'<button class="record" data-model="'+esc(m)+'">'+ic(m===available[0]?'Check':'Cpu')+esc(m)+'</button>').join(''):'<p>Start Ollama and install a chat model. The default command is</p><pre>ollama pull qwen2.5:1.5b</pre>')+
 btn('provider','RotateCcw','Refresh models','Refresh models','box'))
}
function useFlow(f){
 $('verify').classList.remove('tested')
 cleared=0;
 currentId=f.id;version=f.version
 try{localStorage.setItem('flowlab.last',f.id)}catch{}
 graph=f.graph
 if(graph.vertical!==vertical||compact())arrange()
 showTitle();saved()
 status={};results={};logs=[];trace=null;tab='logs';filter='All levels';fold=!f.active
 back=[];forward=[];selected=null;edge=null;link=null;run=null
 problem('');hideInspector();studioReset();draw();fit();boot();runner()
 $('events').scrollTop=0
 if(f.active){run={id:f.active};runner();poll(f.active)}
}
async function workflow(g,layout=false,force=false){
 if(run)return
 await serial
 if(dirty&&!force)return toast('Resolve the save error before switching.')
 const old=graph
 try{
  if(layout){graph=g;arrange();graph=old}
  const f=await api('flows',{graph:{...g,vertical}})
  useFlow(f)
 }catch(e){graph=old;toast(e.message)}
}
async function openFlow(id){
 if(run)return
 await serial
 if(dirty)return toast('Save a copy before switching.')
 try{useFlow(await api('flows/'+id))}catch(e){toast(e.message)}
}
async function workflows(){
 await serial
 try{
  const flows=await api('flows')
  dialog('Saved workflows',flows.map(f=>'<button type="button" data-act="open-'+f.id+'" class="record">'+ic(f.id===currentId?'Check':'Workflow')+'<div><b>'+esc(f.name)+'</b><small>'+esc(new Date(f.updated).toLocaleString())+'</small></div>'+ic('ChevronRight')+'</button>').join('')+
  '<section class="manage">'+btn('removeFlow','Trash2','Delete current workflow','Delete current','danger',flows.length===1)+btn('new','Plus','New workflow','New workflow','box')+'</section>')
 }catch(e){toast(e.message)}
}
function confirmDelete(){
 dialog('Delete workflow?','<p>Delete “'+esc(graph.name)+'” and its run history from this computer? This cannot be undone.</p><section class="manage">'+btn('dismiss',null,'Cancel','Cancel','box')+btn('confirmDelete','Trash2','Delete','Delete','danger box')+'</section>')
}
async function deleteFlow(){
 modal.close()
 try{
  await api('flows/'+currentId+'/delete',{version})
  const flows=await api('flows')
  if(flows.length)useFlow(await api('flows/'+flows[0].id));else await workflow(example(),true)
 }catch(e){toast(e.message)}
}
async function historyView(){
 try{records=await api('history/'+currentId);historyList()}catch(e){toast(e.message)}
}
async function showRecord(summary){
 try{
  const r=await api('runs/'+summary.id)
  dialog(r.name,btn('history','History','Run history','Run history','box')+'<p>'+esc(r.mode||'Run')+' · v'+esc(r.version||'–')+' · '+esc(r.state)+' '+esc(r.total)+' • '+esc(new Date(r.start).toLocaleString())+'</p><pre>'+esc((r.warning?r.warning+'\n\n':'')+(r.output||r.error||'No final output.'))+'</pre>'+
   r.snapshot.nodes.filter(n=>r.results[n.id]&&n.t!=='output').map(n=>'<details><summary>'+badge(n.t)+esc(n.name)+'</summary><pre>'+esc(r.results[n.id].text)+'</pre></details>').join('')+
   '<details><summary>Execution logs</summary><pre>'+esc(r.logs.map(l=>l.time+'  '+l.label+'  '+l.message).join('\n'))+'</pre></details>')
 }catch(e){toast(e.message)}
}
function renderMessages(el){
 const open=new Map([...el.querySelectorAll('details')].map(d=>[d.dataset.path,d.open]))
 el.innerHTML=trace?.messages.map(({from,to},i)=>{
  const path=from+'_'+to
  return '<details data-path="'+path+'" '+((open.get(path)??(i===0))?'open':'')+'><summary>'+badge(get(from).t)+esc(get(from).name)+ic('ArrowRight',14)+badge(get(to).t)+esc(get(to).name)+ic('ChevronDown',14)+'</summary><pre>'+esc(results[from]?.text)+'</pre></details>'
 }).join('')||'<p>'+(run?'Waiting for the first handoff…':'Run a workflow to inspect messages between nodes.')+'</p>'
}
function runner(){
 syncStudio()
 $('runner').innerHTML=run?btn('pause',run.paused?'Play':'Pause',run.paused?'Resume':'Pause after active steps','<span>'+(run.paused?'Resume':'Pause')+'</span>','primary',!run.id)+btn('stop','Square','Stop workflow','','box stop',!run.id):btn('run','Play','Run in sandbox','Test<span> run</span>','primary')
 document.body.classList.toggle('running',!!run)
 document.querySelectorAll('.item').forEach(item=>item.disabled=!!run)
 tools()
}
async function start(probe){
 if(gesture||run||blocked())return
 hideInspector();selected=null;edge=null;link=null
 status={};results={};trace=null;tab='logs';fold=false;filter='All levels';panel();draw()
 const message=validate(graph)
 if(message){log('error','Validation',message);return toast(message)}
 run={};runner()
 await serial
 if(dirty){run=null;runner();return}
 problem('');cleared=0
 try{
  const r=await api('runs',{flowId:currentId,version,probe:typeof probe==='string'?probe:undefined})
  run.id=r.id;receive(r)
 }catch(e){
  run=null;runner();problem(e.message,problemButton('reload','Reload'));log('error','Workflow',e.message)
 }
}
let epoch=0
async function control(action){
 if(!run?.id)return
 clearTimeout(timer)
 const id=run.id,t=++epoch
 try{
  const r=await api('runs/'+id+'/'+action,{})
  if(t===epoch)receive(r)
 }catch(e){toast(e.message);if(run?.id===id)poll(id)}
}
async function poll(id){
 const t=++epoch
 try{
  const r=await api('runs/'+id)
  if(t!==epoch||run?.id!==id)return
  if(!online){online=true;problem('')}
  receive(r)
 }catch(e){
  if(run?.id!==id||t!==epoch)return
  online=false;problem(e.message+' Reconnecting…',problemButton('reload','Reload'))
  timer=setTimeout(()=>poll(id),2000)
 }
}
function receive(r){
 clearTimeout(timer)
 const isActive=['Running','Paused'].includes(r.state)
 const updated=trace?.logs.length!==r.logs.length||trace?.state!==r.state
 const follow=$('events').scrollHeight-$('events').scrollTop-$('events').clientHeight<35
 trace=r;status=r.status;results=r.results;logs=r.logs.slice(cleared)
 run=isActive?{id:r.id,paused:r.state==='Paused'}:null
 if(updated||!isActive){
  draw();runner();panel()
  if(tab==='logs'&&follow)$('events').scrollTop=$('events').scrollHeight
  if(tab==='output'&&!run)$('events').scrollTop=0
 }else if(tab==='output'&&!fold)events();else showWatch()
 if(!isActive){if(r.state==='Completed'){$('verify').classList.add('tested');toast('Sandbox finished. Open Verify to check deployment readiness.')}if(menu.querySelector('[data-act=example]'))menu.hidden=true;runNote(r)}
 if(r.error)problem(r.error,(r.failedId?problemButton('fix','Edit node'):'')+problemButton('retry','Retry run'))
 if(isActive)timer=setTimeout(()=>poll(r.id),340)
 else checkModels()
}
async function init(){
 document.querySelector('header').inert=$('workspace').inert=true
 try{
  await checkModels()
  choices()
  const items=await api('flows')
  const welcome=sessionStorage.getItem('welcome');sessionStorage.removeItem('welcome')
  if(welcome){graph=example();graph.name='My first workflow';await workflow(graph,true)}else if(!items.length){
   let g
   g=example()
   graph=g;await workflow(g,g.vertical!==vertical)
   if(!currentId)throw Error('Cannot create the first workflow.')
  }else{
   let last
   try{last=localStorage.getItem('flowlab.last')}catch{}
   useFlow(await api('flows/'+(items.find(x=>x.id===last)||items[0]).id))
  }
  document.querySelector('header').inert=$('workspace').inert=false
 }catch(e){
  graph=example();arrange();draw();fit()
  dialog('Connection failed','<p>'+esc(e.message)+'</p>'+btn('reload','RotateCcw','Reconnect','Reconnect','box'))
 }
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}})
init()
