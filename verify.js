'use strict'
;(()=>{
 let report,watchTimer,ticket=0,inbox=[]
 async function monitor(){
  if(!currentId||document.hidden)return
  try{
   inbox=await api('inbox')
   const count=inbox.reduce((n,i)=>n+i.pending,0)
   $('verify').dataset.pending=count||''
   $('verify').title=count?count+' results awaiting review':'Verify and deploy'
  }catch{}
 }
 setInterval(monitor,8000)
 window.addEventListener('focus',monitor)
 const url=()=> 'verify/'+currentId
 const post=(op,data={})=>api(url()+'/'+op,{version,...data})
 const button=(op,label,cls='box',off=false)=>'<button type="button" class="'+cls+'" data-release="'+op+'" '+(off?'disabled':'')+'>'+label+'</button>'
 const time=t=>new Date(t).toLocaleString()
 const endpoint=()=>location.origin+'/trigger/'+currentId
 const stat=(title,desc)=>'<div class="health"><div>'+ic('ShieldCheck',25)+'</div><section><strong>'+title+'</strong><small>'+desc+'</small></section></div>'
 const link=(op,name,detail,right)=>button(op,'<div><b>'+esc(name)+'</b><small>'+esc(detail)+'</small></div>'+esc(right)+ic('ChevronRight'),'record')
 function page(tab,body){
  clearTimeout(watchTimer)
  dialog('Verify & deploy','<div id="release"><nav>'+['Checks','Live','Versions','Budget'].map(k=>button(k,k+(k==='Live'&&inbox.length?' •':''),k===tab?'picked':'')).join('')+'</nav>'+body+'<p role="alert" id="releaseError"></p></div>')
  modal.querySelector('.modalbody').scrollTop=0
 }
 async function open(tab='Checks'){
  const t=++ticket
  await serial
  if(dirty)throw Error('Save this workflow first.')
  await monitor()
  const r=await api(url())
  if(t!==ticket)return
  report=r
  const {tests,ready,live,output,estimate,versions,jobs,reserved,cap}=r
  if(versions[0].version!==version)throw Error('This draft changed in another tab. Reload before continuing.')
  if(tab==='Checks'){
   const passed=tests.filter(x=>x.ok).length
   page(tab,stat(ready?'Ready for review':'Draft v'+version+' · '+passed+' of '+tests.length+' passed',live?'Live v'+live.version+' stays fixed as you edit.':'Only you can see sandbox results.')+
   '<div class="checklist">'+tests.map(x=>'<div class="'+(x.ok?'pass':'fix')+'">'+ic(x.ok?'Check':'CircleAlert')+esc(x.name)+'</div>').join('')+'</div>'+
   (r.router?'<form><label>Try another route<textarea id="probe" rows="2" maxlength="8000" placeholder="Enter a different test case">'+esc(r.suggest)+'</textarea></label></form>'+button('probe','Test this input','box',!!run)+r.probes.map(p=>'<details><summary>'+esc((p.ok?'Passed · ':'Check · ')+p.routes)+'</summary><pre>'+esc(p.text+'\n\n'+p.output)+'</pre></details>').join(''):'')+
   (output?'<details open><summary>Sandbox output</summary><pre>'+esc(output)+'</pre></details>':'')+
   '<p>Each test uses your local model settings and reserves up to '+estimate+' output tokens. Review accuracy yourself before deployment.</p>'+
   '<section class="pair">'+button('test',run?'Testing…':'Test run','box',!!run)+button('deploy',live?.version===version?'View deployment':'Review deployment','primary',!ready||!!run)+'</section>')
  }else if(tab==='Live'){
   page(tab,stat(live?'Live · v'+live.version:'Offline',live?'Each result needs your approval.':'Deploy a tested draft from Checks.')+
    (live?'<form><label>New request<textarea id="incoming" rows="3" maxlength="8000" placeholder="Enter real input for the deployed workflow"></textarea></label></form><section class="pair">'+button('submit','Run live','primary')+button('access','Connection')+button('disable','Take offline','danger')+'</section>':'')+
    inbox.filter(x=>x.id!==currentId).map(x=>link('switch:'+x.id,x.name,'Waiting in another workflow',x.pending+' to review')).join('')+
    '<section class="pair"><strong>Requests</strong>'+button('Live',ic('RotateCcw',15)+' Refresh','')+'</section>'+
    (jobs.length?jobs.map(j=>link('job:'+j.id,j.state==='Review'?'Review output':j.state,'v'+j.version+' · '+time(j.stamp),j.ref?'API':'Manual')).join(''):'<p>Live requests will appear here.</p>'))
  }else if(tab==='Versions')page(tab,'<p>Restore a saved version as a new draft. Your live deployment stays unchanged.</p>'+versions.map(v=>link('version:'+v.version,'v'+v.version+' · '+v.name,time(v.saved),live?.version===v.version?'Live':v.version===version?'Current':'')).join(''))
  else page(tab,stat(reserved.toLocaleString()+' / '+cap.toLocaleString(),'Output tokens reserved today · resets at midnight UTC')+
   '<progress value="'+reserved+'" max="'+Math.max(cap,1)+'"></progress><p>This draft reserves '+estimate+' tokens per run across all branches. Each builder request reserves 800. Failed or cancelled requests keep their reservation.</p><form><label>Daily workspace limit<input id="cap" type="number" min="0" max="500000" value="'+cap+'"></label></form><p>Set zero to pause new model calls. Local compute and input tokens are outside this limit.</p>'+button('settings','Save budget','primary'))
 }
 async function job(id){
  const t=++ticket
  const r=await api('runs/'+id)
  if(t!==ticket||!modal.open)return
  const j=report.jobs.find(x=>x.id===id)
  const active=['Running','Paused'].includes(r.state)
  const text=r.snapshot.nodes.find(n=>n.t==='input').input
  const state=active?r.state:j.state==='Running'?(r.state==='Completed'?'Review':r.state):j.state
  const warn=r.warning||(Object.values(r.results).some(x=>x.truncated)?'An agent reached its token limit. Check for missing content.':'')
  page('Live',stat(esc(state)+' · v'+j.version,time(j.stamp)+(j.decision?' · Decision '+time(j.decision):''))+
   '<details open><summary>Request</summary><pre>'+esc(text)+'</pre></details><details open><summary>Response</summary><pre>'+esc(r.error||r.output||Object.values(r.live).join('\n')||'Processing…')+'</pre></details>'+
   (warn?'<p class="fix">'+esc(warn)+'</p>':'')+
   '<details><summary>Activity · '+Object.values(r.results).reduce((s,v)=>s+(v.tokens||0),0)+' output tokens</summary><pre>'+esc(r.logs.map(l=>l.time+' '+l.label+' · '+l.message).join('\n'))+'</pre></details>'+
   (state==='Review'?'<p>'+(j.ref?'Approval releases this result to the requesting integration. ':'Manual request. This result stays in your workspace. ')+'This decision is final.</p><section class="pair">'+button('reject:'+id,'Reject')+button('approve:'+id,'Approve result','primary')+'</section>':active?button('stop:'+id,'Stop request'):state!=='Approved'&&report.live?button('retry:'+id,'Retry on live v'+report.live.version):''))
  if(!active)monitor()
  if(active)watchTimer=setTimeout(()=>job(id).catch(error),1300)
 }
 function connection(key){
  page('Live',stat('Local integration','Send text and retrieve only approved results.')+
   (key?'<p>Save this key now. It is shown once. Keep it out of prompts and browser code.</p><pre id="key">'+esc(key)+'</pre>'+button('copy','Copy key'):'<p>Redeploy from Checks to replace a lost key. Replacing a key disconnects old clients.</p>')+
   '<pre>POST '+endpoint()+'\nAuthorization: Bearer YOUR_KEY\nContent-Type: application/json\nIdempotency-Key: UNIQUE_REQUEST_ID\n\n{"input":"Your text here"}</pre><p>Use the returned id to check progress with the same authorization header.</p><pre>GET '+endpoint()+'/{id}</pre>'+button('Live','View requests'))
 }
 async function act(op){
  clearTimeout(watchTimer);ticket++
  const [cmd,id]=op.split(':')
  if(['Live','Versions','Checks','Budget'].includes(cmd))return open(cmd)
  if(cmd==='probe'){
   const text=$('probe').value
   if(!text.trim())throw Error('Enter a different input for this test.')
   modal.close();return start(text)
  }
  if(cmd==='test'){modal.close();return start()}
  if(cmd==='deploy'||cmd==='rotate'){
   if(cmd==='deploy'&&report.live?.version===version)return open('Live')
   return page('Checks',stat('Deploy version '+version,'Only approved results are shared.')+'<p>Incoming text replaces the sample input and notes. Agent instructions stay in place. Check that they contain no private information.</p>'+(report.live?'<p>This replaces the live version and revokes the current key immediately.</p>':'')+'<pre>'+esc(report.output)+'</pre>'+button('publish','Approve & deploy','primary'))
  }
  if(cmd==='publish')return connection((await post(cmd,{sample:report.sample})).key)
  if(cmd==='access'){connection();$('release').insertAdjacentHTML('beforeend',button('rotate','Replace key','box',!report.ready||report.live.version!==version));return}
  if(cmd==='copy'){await navigator.clipboard.writeText($('key').textContent);modal.querySelector('[data-release=copy]').textContent='Copied';return}
  if(cmd==='disable')return page('Live','<p>Stop accepting requests and revoke this key? Existing runs can finish. Saved versions and reviews remain available.</p>'+button('offline','Confirm shutdown','primary'))
  if(cmd==='settings'){
   if(!$('cap').value||!$('cap').reportValidity())return
   await post(cmd,{cap:Number($('cap').value)});await open('Budget');$('releaseError').textContent='Budget saved.';return
  }
  if(cmd==='version'||cmd==='restore'){
   const g=await api('revision/'+currentId+'/'+id)
   if(cmd==='restore'){
    if(run||blocked()||dirty)throw Error('Finish the current edit or test first.')
    modal.close();change(()=>{graph=g;if(vertical!==g.vertical)arrange()},true);return
   }
   return page('Versions',stat('Version '+id,esc(g.name))+g.nodes.map(n=>'<details><summary>'+esc(n.name)+'</summary><pre>'+esc(n.prompt||n.input||n.test||n.format)+'</pre></details>').join('')+button('restore:'+id,'Restore as draft','primary',!!run||Number(id)===version))
  }
  if(cmd==='switch'){
   if(run||dirty)throw Error('Finish this run and save before switching.')
   modal.close();await openFlow(id);if(currentId===id)await open('Live');return
  }
  if(cmd==='job')return job(id)
  if(cmd==='submit'||cmd==='retry'){
   const input=id?(await api('runs/'+id)).snapshot.nodes.find(n=>n.t==='input').input:$('incoming').value
   const result=await post('submit',{input})
   report=await api(url());return job(result.id)
  }
  if(cmd==='stop')await api('runs/'+id+'/stop',{})
  else await post(cmd,{id})
  return open('Live')
 }
 function error(e){if(modal.open&&$('releaseError'))$('releaseError').textContent=e.message;else toast(e.message)}
 $('verify').onclick=()=>{if(!blocked())open(inbox.length?'Live':'Checks').catch(error)}
 modal.addEventListener('close',()=>{ticket++;clearTimeout(watchTimer);if($('key'))$('key').textContent=''})
 modal.addEventListener('submit',e=>{if($('release'))e.preventDefault()})
 modal.addEventListener('click',async e=>{
  const el=e.target.closest('[data-release],[data-model]')
  if(!el||el.disabled)return
  el.disabled=true
  try{
   if(el.dataset.model){await post('model',{model:el.dataset.model});await providerDialog()}
   else await act(el.dataset.release)
  }catch(e){error(e)}finally{el.disabled=false}
 })
})()
