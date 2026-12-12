'use strict'
let planning=null,previewState=null,chat=[],draftSource='',sourceName='',lastAsk=null,chatKey='',applying=false
const lowMotion=matchMedia('(prefers-reduced-motion: reduce)')
function compact(){return innerWidth<660&&innerHeight<740}
const repeat=(num,fn)=>Array.from({length:num},(_,i)=>fn(i)).join('')
function art(html,cls=''){return '<svg class="'+cls+'" viewBox="0 0 48 48" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2">'+html+'</svg>'}
function mark(t){
 let shape=''
 if(t==='input')shape=repeat(5,i=>'<path d="M'+(3+6*i)+' 10l13 14-13 14" stroke-width="3.6" />')
 if(t==='output')shape=repeat(12,i=>'<path d="M24 3v14" transform="rotate('+i*30+' 24 24)" stroke-width="5.5"/>')+'<circle cx="24" cy="24" r="6" fill="currentColor"/>'
 if(t==='research')shape='<circle cx="24" cy="24" r="20"/>'+repeat(4,i=>'<ellipse cx="24" cy="24" rx="'+(4+i*4.5)+'" ry="20" transform="rotate(30 24 24)"/>')+'<path d="M7 14L41 34M4 24L34 41M14 7L44 24"/>'
 if(t==='analyze')shape=repeat(9,i=>'<ellipse cx="'+(9+i*3.75)+'" cy="'+(29-i*1.25)+'" rx="6" ry="14" transform="rotate('+(i*10-47)+' '+(9+i*3.75)+' '+(29-i*1.25)+')" stroke-width="2.3"/>')
 if(t==='write')shape=repeat(5,i=>'<path d="M3 '+(14+i*5.2)+' 25 '+(3+i*5.2)+' 45 '+(12+i*5.2)+' 23 '+(23+i*5.2)+'Z" fill="currentColor" stroke="var(--paper)" stroke-width="1.4"/>')
 if(t==='review'||t==='custom')shape=repeat(t==='review'?5:8,i=>'<rect x="9" y="9" height="30" width="30" rx="6" transform="rotate('+(i*12)+' 24 24)"/>')
 return shape?'<span class="glyph '+types[t][2]+'">'+art(shape)+'</span>':badge(t)
}
// A stack of rotating sections projects a three-dimensional ribbon onto the page.
function ribbon(){
 const stripes=repeat(72,i=>{
  const t=(i/72)*Math.PI*2,c=Math.cos(t),s=Math.sin(t)
  const x=104+58*c,y=58+19*Math.sin(t*2)-8*c
  const deg=37*Math.sin(t*2+.35)+i*2.5
  return '<ellipse cx="'+x+'" cy="'+y+'" rx="31" ry="'+(11+8*s*s)+'" transform="rotate('+deg+' '+x+' '+y+')"/>'
 })
 return '<svg viewBox="0 0 208 116" width="180" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.36">'+stripes+'</g></svg>'
}
function signalPath(d){
 return '<path class="pulse" d="'+d+'"/>'+(lowMotion.matches?'':'<circle class="packet" r="4.2"><animateMotion path="'+d+'" dur="1.25s" repeatCount="indefinite"/></circle>')
}
function animateCanvas(old){
 if(lowMotion.matches||gesture)return
 const nodes=[...$('nodes').children]
 requestAnimationFrame(()=>{
  if(gesture)return
  nodes.forEach((el,i)=>{
   if(!el.isConnected)return
   const prior=old.get(el.dataset.node),now=el.getBoundingClientRect()
   if(!prior){
    el.animate([{opacity:0,transform:'translateY(9px) scale(.965)'},{opacity:1,transform:'none'}],{duration:330,delay:Math.min(i,7)*39,fill:'backwards',easing:'cubic-bezier(.2,.88,.22,1)'})
   }else if(Math.abs(prior.x-now.x)+Math.abs(prior.y-now.y)>2){
    el.animate([{transform:'translate('+((prior.x-now.x)/z)+'px,'+((prior.y-now.y)/z)+'px)'},{transform:'none'}],{duration:310,easing:'cubic-bezier(.22,.84,.15,1)'})
   }
  })
 })
}
function richText(value){
 // Only format escaped text. Never insert model HTML or load remote images.
 return esc(value).replace(/^#{1,4} (.+)$/gm,'<strong>$1</strong>').replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/^[-*] /gm,'• ')
}
function showWatch(){
 const w=$('watch')
 if(!w)return
 w.hidden=!trace||fold||tab!=='logs'
 if(w.hidden)return
 const live=Object.entries(trace.live||{}).filter(([,v])=>v)
 const recent=live.at(-1)||Object.entries(trace.results).filter(([id])=>agent(get(id)?.t)).map(([id,v])=>[id,v.text]).at(-1)
 const name=trace.output?'Final output':recent?get(recent[0])?.name:'Live preview'
 const text=trace.output||recent?.[1]||trace.error||(run?'Waiting for the first response…':trace.state)
 const follow=w.scrollHeight-w.scrollTop-w.clientHeight<30
 w.innerHTML='<button type="button" data-act="output">'+ic('Eye',15)+esc(name)+ic('ArrowUpRight',15)+'</button>'+(trace.warning?'<p class="checkDates">'+esc(trace.warning)+'</p>':'')+'<p>'+richText(text)+'</p>'
 if(follow&&run)w.scrollTop=w.scrollHeight
 if(!run)w.scrollTop=0
}
function blocked(){
 if(planning||previewState||applying){toast(planning?'Wait for the builder or cancel the request.':'Apply or discard the draft before editing.');return true}
 return false
}
function openSide(which){
 if(document.body.classList.contains('focus'))action('full',document.querySelector('[data-act=full]'))
 library(true)
 $('library').classList.toggle('builder',which==='chat')
 if(which==='chat')$('question').focus({preventScroll:true})
}
const starters=[
 ['ListTodo','Organize meeting notes','Build a workflow to summarize these meeting notes, then list action items with owners and deadlines.','Maya will finish the onboarding checklist on Friday. Ben will review it on Monday. We agreed to move the launch to May 3. The support rotation still needs an owner.'],
 ['GitBranch','Route support tickets','Route support tickets. If the input contains urgent, write an escalation brief. Otherwise draft a friendly response.','Urgent. Our store checkout stopped accepting orders at 9 am. Please confirm the next steps.'],
 ['ChartColumn','Analyze customer feedback','Analyze customer feedback, find recurring issues and prioritize product fixes in a short report.','Three customers asked for automatic invoice reminders. Four people struggled to find invoices on mobile. Two praised the new payment form.']
]
$('loom').innerHTML=ribbon()
$('ideas').innerHTML=starters.map(([i,title],idx)=>'<button type="button" data-studio="idea-'+idx+'">'+ic(i,17)+title+ic('ArrowUpRight',15)+'</button>').join('')
function restoreChat(){
 let data=[];try{data=JSON.parse(sessionStorage.getItem(chatKey)||'[]')}catch{}
 chat=Array.isArray(data)?data.filter(m=>m&&typeof m.text==='string').slice(-32):[]
}
function studioReset(){
 chatKey='flowlab.chat.'+currentId
 restoreChat();lastAsk=null;draftSource=sourceName='';$('question').value='';$('intent').value='auto'
 renderChat()
}
function say(role,text){
 chat.push({role,text});chat=chat.slice(-32)
 try{sessionStorage.setItem(chatKey,JSON.stringify(chat))}catch{}
 renderChat()
}
function renderChat(){
 $('intro').hidden=!!chat.length
 $('turns').innerHTML=chat.map(({role,text},i)=>'<article class="'+(role==='user'?'user':'bot')+'">'+(role==='user'?'':'<strong>'+ic('AudioLines',16)+'FlowLab</strong>')+'<p>'+esc(text)+'</p>'+(i===chat.length-1&&role==='error'&&lastAsk?'<button type="button" data-studio="retry" class="box">Try again</button>':'')+'</article>').join('')+
 (planning?'<section class="waiting">'+ic('AudioLines')+'Designing your workflow…</section>':'')
 $('conversation').scrollTop=$('conversation').scrollHeight
 syncStudio()
}
function syncStudio(){
 const q=$('question'),s=$('submitAsk')
 q.disabled=!!planning||applying
 q.placeholder=run?'Write a follow-up for after this run…':previewState?'Refine the draft…':'Ask FlowLab to build or edit…'
 s.disabled=!planning&&(!q.value.trim()||!!run||applying)
 s.innerHTML=ic(planning?'Square':'ArrowUp',18)
 s.title=planning?'Cancel request':'Send request';s.setAttribute('aria-label',s.title)
 $('filetag').hidden=!draftSource
 $('filetag').innerHTML=esc(sourceName)+'<button type="button" data-studio="detach" title="Remove source">'+ic('X',14)+'</button>'
 document.body.classList.toggle('draft',!!previewState)
 document.body.classList.toggle('planning',!!planning)
 $('proposal').hidden=!previewState
 $('draftFlag').hidden=!previewState
 $('draftFlag').innerHTML=previewState?'<button type="button" data-studio="chat">'+ic('Eye',15)+'Preview • '+esc(graph.name)+'</button><button type="button" data-studio="apply">Apply</button><button type="button" data-studio="discard" title="Discard draft">'+ic('X',14)+'</button>':''
 $('proposal').innerHTML=previewState?'<b>'+(previewState.fresh?'New workflow':'Proposed edit')+'</b><small>'+esc(graph.name)+' • '+graph.nodes.length+' nodes</small><section><button type="button" data-studio="discard">Discard</button><button type="button" data-studio="apply" class="box">Apply</button><button type="button" data-studio="execute" class="primary">Apply &amp; test</button></section>':''
 for(const el of document.querySelectorAll('[data-studio=apply],[data-studio=execute],[data-studio=discard],[data-studio=upload],[data-studio=clear],#intent'))el.disabled=!!planning||applying
 for(const el of document.querySelectorAll('[data-act=run],#project'))el.disabled=!!planning||!!previewState||applying
}
function runNote(row){
 if(chat.length&&!['Stopped','Interrupted'].includes(row.state))say('bot',row.error||row.warning||(Object.values(row.results).some(result=>result.truncated)?'A response hit its token limit. Find the affected agent in the logs, select it on the canvas and increase Maximum new tokens before retrying.':('Run finished in '+row.total+'. '+(row.output?'Open Output to read the result or ask for another edit.':'No output arrived. Check the condition and its outgoing paths.'))))
}
function previewNode(id){
 const n=get(id)
 dialog(n.name,'<p>'+esc(types[n.t][0])+'</p><pre>'+esc(n.prompt||n.input||(n.t==='gate'?n.rule+' '+n.test:n.t==='delay'?n.delay+' seconds':n.format))+'</pre>'+btn('dismiss',null,'Close preview','Close','box'))
}
function propose(data){
 $('menu').hidden=true;hideInspector();
 if(!previewState)previewState={original:graph,orientation:vertical,compact:compact(),results,status,trace,fold,tab,logs,fresh:false}
 previewState.fresh||=data.fresh
 graph=data.graph
 if(data.layout)arrange()
 tab='logs';fold=true;status={};results={};trace=null;logs=[]
 edge=null;selected=null;link=null
 panel();draw();fit();syncStudio()
 if(innerWidth<=960)library(false)
}
function restore(){
 const old=previewState
 if(!old)return
 graph=old.original;if(vertical!==old.orientation||old.compact!==compact())arrange();results=old.results;status=old.status;trace=old.trace;fold=old.fold;tab=old.tab;logs=old.logs
 previewState=null
 panel();draw();fit();syncStudio()
}
async function commitDraft(execute){
 if(!previewState||planning||applying)return
 const draft=graph,fresh=previewState.fresh,thread=chat.slice()
 applying=true
 syncStudio()
 try{
  if(fresh){
   await serial
   if(dirty)throw Error('The existing workflow has unsaved changes. Save a copy first.')
   const created=await api('flows',{graph:{...draft,vertical}})
   previewState=null
   useFlow(created);chat=thread
  }else{
   restore()
   applying=false
   change(()=>{graph=draft},true)
   await serial
   if(dirty)throw Error('This edit is unsaved. Check the save error on the canvas.')
  }
  say('bot',fresh?'Saved as a new workflow. The previous workflow is still available.':'Applied your changes. Undo restores the previous version.')
  if(innerWidth<=960)library(false)
 }catch(e){say('bot',e.message);return}
 finally{applying=false;syncStudio()}
 if(execute)await start()
}
async function askBuilder(payload){
 if(run||applying||planning)return
 if(!payload.prompt.trim())return
 if(document.body.classList.contains('focus'))action('full',document.querySelector('[data-act=full]'))
 const history=chat.slice(-6).map(m=>m.role+': '+m.text).join('\n')
 const controller=new AbortController()
 planning=controller;lastAsk=payload
 $('question').value='';draftSource=sourceName=''
 say('user',payload.prompt+(payload.source?'\n↳ '+payload.filename:''))
 try{
  const res=await fetch('/api/plan',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,history,graph,model:available[0]})})
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'Could not create a draft.')
  if(data.graph)propose(data)
  if(data.graph&&innerWidth>960)openSide('chat')
  say('bot',data.reply)
 }catch(e){
  if(controller.signal.aborted){say('bot','Request cancelled. Your canvas is unchanged.');$('question').value=payload.prompt;draftSource=payload.source;sourceName=payload.filename}
  else say('error',e instanceof TypeError?'FlowLab is offline. Check the server and try again.':e.message)
 }finally{planning=null;renderChat()}
}
document.addEventListener('click',e=>{
 const item=e.target.closest('[data-studio]')
 if(!item||item.disabled)return
 const key=item.dataset.studio
 if(key==='chat'||key==='nodes')openSide(key)
 if(key.startsWith('idea-')){
  const [,title,text,source]=starters[+key.slice(5)]
  $('question').value=text
  draftSource=source;sourceName='Example • '+title
  $('intent').value='new';syncStudio();$('question').focus()
 }
 if(key==='clear'){
  if(previewState)restore()
  chat=[];try{sessionStorage.removeItem(chatKey)}catch{}
  studioReset()
 }
 if(key==='apply'||key==='execute')commitDraft(key==='execute')
 if(key==='discard'){restore();say('bot','Discarded the draft. Your saved workflow is unchanged.')}
 if(key==='retry'&&lastAsk)askBuilder(lastAsk)
 if(key==='send'){
  if(planning)return planning.abort()
  askBuilder({prompt:$('question').value.trim(),source:draftSource,filename:sourceName,mode:$('intent').value})
  $('intent').value='auto'
 }
 if(key==='upload')$('attachment').click()
 if(key==='detach'){draftSource=sourceName='';syncStudio()}
})
$('question').oninput=syncStudio
$('question').onkeydown=e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('submitAsk').click()}
}
$('attachment').onchange=async e=>{
 const f=e.target.files[0]
 e.target.value=''
 if(!f)return
 try{
  if(!/\.(txt|md|csv|json|tsv)$/i.test(f.name)||f.size>32000)throw Error()
  const text=await f.text()
  if(!text.trim()||text.length>8000||text.includes('\0'))throw Error()
  draftSource=text;sourceName=f.name;syncStudio();$('question').focus()
 }catch{toast('Choose a text, Markdown, JSON or CSV file up to 8,000 characters.')}
}
