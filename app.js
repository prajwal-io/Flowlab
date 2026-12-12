const $=id=>document.getElementById(id)
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const ic=(key,size=17)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>'
const btn=(a,i,title,txt='',cl='',disabled=false)=>'<button type="button" data-act="'+a+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" class="'+cl+'" '+(disabled?'disabled':'')+'>'+(i?ic(i):'')+txt+'</button>'
const badge=t=>'<span class="badge '+types[t][2]+'">'+ic(types[t][1],20)+'</span>'
const sep='<div class="sep"></div>'
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v))
const get=id=>graph.nodes.find(n=>n.id===id)
const clone=structuredClone
const storeKey='flowlab.graph.1'
function read(key,fallback){
 try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
}
let graph=example(true),back=[],forward=[],selected=null,edge=null,tool='select',link=null,space=false
let status={},results={},logs=[],tab='logs',filter='All levels',fold=false,run=null,records=[]
let toastTimer
function toast(msg){
 clearTimeout(toastTimer)
 $('toast').textContent=msg
 $('toast').hidden=false
 toastTimer=setTimeout(()=>$('toast').hidden=true,3600)
}
function change(action,refit=false,before=null,keep=false){
 if(blocked())return;
 if(run)return toast('Stop the workflow to edit it.')
 const old=before||clone(graph)
 action()
 if(JSON.stringify(old)===JSON.stringify(graph)){if(refit)fit();return}
 back.push(old)
 if(back.length>75)back.shift()
 forward=[]
 refresh(refit,keep)
}
function refresh(refit,keep){
 if(!keep){status={};results={};trace=null;problem('');panel()}
 selected=null;edge=null;link=null
 hideInspector();save();draw();tools();syncStudio()
 if(refit)fit()
}
function undo(redo=false){
 const a=redo?forward:back
 if(!a.length||run||blocked())return
 ;(redo?back:forward).push(graph)
 graph=a.pop()
 refresh(true,false)
}
const kinds={info:['Info','blue','Info'],flow:['Workflow','purple','Info'],ok:['CircleCheck','green','Success'],error:['CircleAlert','rose','Error'],wait:['Clock3','amber','Warning']}
function log(kind,label,message){
 const item={kind,label,message,time:new Date().toTimeString().slice(0,8)};logs.push(item);
 if(logs.length>500)logs.shift()
 if(tab==='logs'&&!fold)events()
}
function panel(){
 if(typeof trace!=='undefined')showWatch()
 $('console').classList.toggle('folded',fold)
 $('loghead').innerHTML=btn('logs','Terminal','Execution logs','Execution logs',tab==='logs'?'active':'')+btn('messages','MessageSquareText','Agent messages','Messages',tab==='messages'?'active':'')+btn('output','FileText','Output','Output',(tab==='output'?'active':'')+(outputText()?' hasResult':''))+
 '<div class="spacer"></div>'+(fold?'':tab==='logs'?btn('filter','ListFilter','Filter logs','<span>'+filter+'</span>'+ic('ChevronDown',14),'filter')+sep+btn('clear','Trash2','Clear logs','', '',!logs.length):tab==='messages'?'':btn('copy','Copy','Copy output','','',!outputText())+btn('download','Download','Download output','','',!outputText()))+
 btn('expand',expanded?'Minimize':'Maximize',expanded?'Restore panel':'Expand panel')+btn('fold',fold?'ChevronUp':'ChevronDown',fold?'Show panel':'Collapse panel')
 events()
}
function outputText(data=results,nodes=graph.nodes){
 const outs=nodes.filter(n=>n.t==='output'&&data[n.id])
 return outs.map(n=>(outs.length>1?n.name+'\n':'')+data[n.id].text).join('\n\n')
}
function events(){
 showWatch()
 const el=$('events')
 if(tab==='messages'){renderMessages(el);return}
 if(tab==='output'){
  const completed=graph.nodes.filter(n=>results[n.id]).sort((a,b)=>Number(b.t==='output')-Number(a.t==='output'))
  const previous=new Map([...el.querySelectorAll('details')].map(d=>[d.dataset.step,d.open]))
  const live=Object.entries(trace?.live||{}).map(([id,text])=>'<section class="live"><b>'+esc(get(id)?.name)+(run?' • Generating':' • Partial response')+'</b><pre>'+esc(text)+'</pre></section>').join('')
  const warning=trace?.warning?'<p class="checkDates">'+esc(trace.warning)+'</p>':''
  el.innerHTML=warning+live+completed.map(n=>'<details data-step="'+n.id+'" '+((previous.get(n.id)??(n.t==='output'))?'open':'')+'><summary>'+badge(n.t)+esc(n.name)+ic('ChevronDown',15)+'</summary><pre>'+(n.t==='output'&&n.format==='Markdown'?richText(results[n.id].text):esc(results[n.id].text))+'</pre></details>').join('')||'<p>'+(run?'Waiting for the first step to finish…':'Run the workflow to see each node’s output.')+'</p>'
 }else{
  const follow=el.scrollHeight-el.scrollTop-el.clientHeight<35
  el.innerHTML=logs.filter(l=>filter==='All levels'||kinds[l.kind][2]===filter).map(l=>{
   const [i,c]=kinds[l.kind]
   return '<div class="entry"><time>'+esc(l.time)+'</time><span class="'+c+'">'+ic(i,15)+'<b>'+esc(l.label)+'</b></span><div>'+esc(l.message)+'</div></div>'
  }).join('')||'<p>'+(logs.length?'No events match this filter.':'Logs cleared. New events will appear here.')+'</p>'
  if(follow)el.scrollTop=el.scrollHeight
  const clear=document.querySelector('[data-act=clear]');if(clear)clear.disabled=!logs.length
 }
}
