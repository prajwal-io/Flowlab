'use strict'
const {agent}=require('./graph.js')
const {setTimeout:wait}=require('node:timers/promises')
const endpoint='http://127.0.0.1:11434/api/'
async function installed(){
 try{
  const r=await fetch(endpoint+'tags',{signal:AbortSignal.timeout(4000)})
  if(!r.ok)throw Error()
  const data=await r.json()
  return data.models.map(m=>m.name).filter(m=>!m.includes('cloud')&&!data.models.find(row=>row.name===m)?.remote_host).sort((a,b)=>Number(b==='qwen2.5:1.5b')-Number(a==='qwen2.5:1.5b'))
 }catch{throw Error('Ollama is unavailable. Start Ollama, then retry.')}
}
function transform(text,mode){
 switch(mode){
  case 'Uppercase':return text.toUpperCase()
  case 'Lowercase':return text.toLowerCase()
  case 'Word count':return text.trim().split(/\s+/).length+' words'
  case 'Bullet points':return text.split(/\n+|(?<=[.!?])\s+/).filter(Boolean).map(s=>'• '+s.replace(/^[-•] /,'')).join('\n')
  case 'Extract keywords':{
   const words=text.toLowerCase().match(/[\p{L}\d]{4,}/gu)||[]
   const counts=new Map()
   words.forEach(w=>counts.set(w,(counts.get(w)||0)+1))
   return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)).slice(0,8).join(', ')||text
  }
  default:return text
 }
}
function makeMessages(n,topic,parents){
 const messages=parents.map(p=>'From '+p.name+'\n'+p.text).join('\n\n')
 const extra={input:messages,topic,model:n.model}
 const task=n.prompt.replace(/\{\{(topic|input|model)\}\}/g,(_,key)=>extra[key])
 if(task.length+messages.length+topic.length>16000)throw Error('Agent context too long. Shorten the input or reduce upstream token limits.')
 return [{role:'system',content:'You are the '+n.name+' agent. '+task+' Never invent deadlines, dates, owners or evidence. Keep dates and names exactly as supplied. If missing, say unassigned or not set.'},{role:'user',content:'Topic\n'+topic+'\n\nIncoming messages\n'+messages}]
}
async function generate(n,messages,signal,onText){
 const timeout=AbortSignal.timeout(180000)
 try{
  const res=await fetch(endpoint+'chat',{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.any([signal,timeout]),body:JSON.stringify({
   model:n.model,messages,stream:true,think:false,options:{temperature:n.temperature,num_predict:n.limit,num_ctx:8192}
  })})
  if(!res.ok){
   const info=await res.json().catch(()=>({}))
   throw Error(info.error||'Ollama returned HTTP '+res.status)
  }
  let text='',buffer='',done=null
  const decoder=new TextDecoder()
  function accept(line){
   if(!line.trim())return
   const part=JSON.parse(line)
   if(part.error)throw Error(part.error)
   text+=part.message?.content||''
   onText(text)
   if(part.done)done=part
  }
  for await(const bytes of res.body){
   buffer+=decoder.decode(bytes,{stream:true})
   const lines=buffer.split('\n')
   buffer=lines.pop()
   lines.forEach(accept)
  }
  accept(buffer+decoder.decode())
  if(!done)throw Error('The model connection closed before the answer was complete. Retry this run.')
  if(!text.trim())throw Error('Empty model response. Increase the token limit or try another chat model.')
  return {text:transform(text.trim(),n.mode),promptTokens:done.prompt_eval_count||0,tokens:done.eval_count||0,truncated:done.done_reason==='length'}
 }catch(e){
  if(timeout.aborted)throw Error('Model timed out after 180 seconds. Reduce the request or restart Ollama.')
  if(e instanceof TypeError)throw Error('Lost the Ollama connection. Check the local service and retry.')
  throw e
 }
}
function checkDates(text,nodes){
 const pattern=/\b(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+20\d\d)?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/gi
 const source=nodes.filter(n=>n.t==='input').map(n=>n.input+'\n'+n.notes).join('\n').toLowerCase()
 const dates=[...new Set((text.match(pattern)||[]).filter(date=>!source.includes(date.toLowerCase())))]
 return dates.length?'Check dates not found verbatim in the input • '+dates.slice(0,6).join(', '):''
}
function route(n,input){
 const a=input.toLowerCase(),b=n.test.toLowerCase()
 return ({'Contains':a.includes(b),'Does not contain':!a.includes(b),'Equals':a===b,'Longer than':a.length>Number(b)})[n.rule]?'yes':'no'
}
function createExecution(graph,flowId,save){
 const row={id:crypto.randomUUID(),flowId,name:graph.name,start:new Date().toISOString(),state:'Running',total:'',status:{},results:{},logs:[],messages:[],live:{},output:'',error:'',snapshot:graph}
 const abort=new AbortController(),signal=abort.signal
 const pending=new Set(graph.nodes),active=new Set()
 const byId=id=>graph.nodes.find(n=>n.id===id)
 const log=(kind,label,message)=>row.logs.push({kind,label,message,time:new Date().toTimeString().slice(0,8)})
 let ended=false
 function finish(state,error=''){
  if(ended)return
  ended=true
  abort.abort()
  for(const n of active)if(row.status[n.id]==='Running')row.status[n.id]='Stopped'
  for(const n of pending)row.status[n.id]='Skipped'
  row.state=state;row.error=error
  row.total=((Date.now()-Date.parse(row.start))/1000).toFixed(2)+'s'
  log(error?'error':state==='Completed'?'ok':'wait','Workflow',error||state+' in '+row.total)
  save(row,true)
 }
 async function step(n,parents){
  const topic=[...new Set(parents.map(p=>p.topic))].join(' / ').slice(0,1000)
  const input=parents.map(p=>p.text).join('\n\n')
  if(input.length>60000)throw Error('Incoming messages exceed 60,000 characters. Reduce upstream output.')
  if(n.t==='input')return {topic:n.input.trim(),text:[n.input.trim(),n.notes.trim()].filter(Boolean).join('\n')}
  if(n.t==='gate'){
   return {topic,text:input,branch:route(n,input)}
  }
  if(n.t==='delay'){await wait(n.delay*1000,null,{signal});return {topic,text:input}}
  if(n.t==='output'){
   let text=input
   if(n.format==='JSON')text=JSON.stringify({topic,content:input},null,2)
   if(n.format==='Markdown'&&!/^# /.test(text))text='# '+topic+'\n\n'+input
   if(n.format==='Plain text')text=input.replace(/^#+ /gm,'').replaceAll('**','')
   return {topic,text}
  }
  if(!(await installed()).includes(n.model))throw Error(n.model+' is not installed locally. Select an installed model in the agent settings.')
  const messages=makeMessages(n,topic,parents)
  const result=await generate(n,messages,signal,text=>{if(!ended)row.live[n.id]=text})
  return {...result,topic}
 }
 function schedule(){
  if(ended||row.state==='Paused')return
  let again=true
  while(again){
   again=false
   for(const n of pending){
    if(active.size>=3)break
    const edges=graph.edges.filter(e=>e[1]===n.id)
    if(edges.some(([a])=>!['Done','Skipped'].includes(row.status[a])))continue
    pending.delete(n)
    const parents=edges.filter(([a,,path])=>row.results[a]&&(!path||row.results[a].branch===path)).map(([a])=>({...row.results[a],id:a,name:byId(a).name}))
    if(edges.length&&!parents.length){
     row.status[n.id]='Skipped';log('wait',n.name,'Skipped on this branch');again=true;continue
    }
    for(const p of parents)row.messages.push({from:p.id,to:n.id})
    active.add(n);row.status[n.id]='Running'
    log('info',n.name,agent(n.t)?'Calling '+n.model+' with '+parents.length+' message'+(parents.length===1?'':'s'):n.t==='delay'?'Waiting '+n.delay+'s':'Processing')
    step(n,parents).then(value=>{
     if(ended)return
     active.delete(n);delete row.live[n.id];row.results[n.id]=value;row.status[n.id]='Done'
     if(n.t==='output'){
      const outs=graph.nodes.filter(m=>m.t==='output'&&row.results[m.id])
      row.output=outs.map(m=>(outs.length>1?m.name+'\n':'')+row.results[m.id].text).join('\n\n')
     }
     if(n.t==='output'){
      row.warning=checkDates(row.output,graph.nodes)
      if(row.warning)log('wait','Source check',row.warning)
     }
     log(value.truncated?'wait':'ok',n.name,value.branch?'Route selected • '+value.branch:value.tokens?value.tokens+' tokens generated'+(value.truncated?' (token limit reached)':''):'Completed')
     save(row,false)
     schedule()
    }).catch(e=>{
     if(ended)return
     row.status[n.id]='Failed';row.failedId=n.id
     finish('Failed',n.name+' — '+e.message)
    })
   }
  }
  if(!pending.size&&!active.size)finish(row.output?'Completed':'No output')
 }
 function control(action){
  if(ended)return
  if(action==='stop')return finish('Stopped')
  row.state=action==='pause'?'Paused':'Running'
  log('wait','Workflow',row.state==='Paused'?'Paused dispatch. Active requests can finish.':'Execution resumed')
  save(row,false);schedule()
 }
 return {row,control,start(){log('flow','Workflow','Started '+graph.name);save(row,false);schedule()}}
}
module.exports={route,createExecution,installed,checkDates}
