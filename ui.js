const menu=$('menu'),modal=$('modal'),inspector=$('inspector')
let contextId,closed=new Set()
function library(show){
 if(innerWidth<=960)document.body.classList.toggle('showlib',show)
 else document.body.classList.toggle('nolib',!show)
 if(show)hideInspector()
}
function choices(){
 const q=$('search').value.toLowerCase().trim()
 $('choices').innerHTML=Object.entries(groups).map(([group,list])=>{
  const matches=list.filter(t=>types[t][0].toLowerCase().includes(q))
  const open=q||!closed.has(group)
  return !matches.length?'':'<section>'+btn('group-'+group,open?'ChevronDown':'ChevronRight',group,group,'group',!!q)+(open?matches.map(t=>'<button type="button" class="item" '+(run?'disabled':'')+' data-type="'+t+'" title="Drag or click to add '+types[t][0]+'">'+badge(t)+types[t][0]+'<span class="spacer"></span>'+ic('GripVertical',16)+'</button>').join(''):'')+'</section>'
 }).join('')||'<p>No nodes found.</p>'
}
$('search').oninput=choices
function pop(anchor,items){
 const r=anchor.getBoundingClientRect()
 menu.innerHTML=items.map(a=>a?btn(a[0],a[1],a[2],esc(a[2]),a[3],a[4]):'<hr>').join('')
 menu.hidden=false
 menu.style.left=clamp(r.left,8,innerWidth-menu.offsetWidth-10)+'px'
 menu.style.top=(r.bottom+menu.offsetHeight+8<innerHeight?r.bottom+6:Math.max(8,r.top-menu.offsetHeight-6))+'px'
 menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true})
}
function hideInspector(){
 $('workspace').inert=false;document.querySelector('header').inert=false
 inspector.hidden=true;$('scrim').hidden=true
}
function inspect(id){
 if(previewState)return previewNode(id)
 if(planning)return blocked()
 if(run)return
 if(innerWidth<=960)library(false)
 selected=id;edge=null;link=null;draw()
 const n=get(id)
 const input=(label,key,extra='',type='text')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+esc(n[key])+'" '+extra+' required></label>'
 const area=(label,key,rows=3,required=true)=>'<label>'+label+'<textarea rows="'+rows+'" name="'+key+'" maxlength="8000" '+(required?'required':'')+'>'+esc(n[key])+'</textarea></label>'
 const select=(label,key,items)=>'<label>'+label+'<select name="'+key+'">'+items.map(v=>'<option value="'+esc(v)+'" '+(v===n[key]?'selected':'')+'>'+esc(v==='Compose'?'Keep model response':v)+'</option>').join('')+'</select></label>'
 let body=input('Node name','name','maxlength="50"')
 if(agent(n.t)){
  const options=[...new Set([...models,n.model])]
  body+=select('Local model','model',options)+'<small>'+(!available.includes(n.model)?'This model is unavailable. Choose an installed model.':'Ollama runs this agent on your computer.')+'</small>'+
   area('Agent instructions','prompt',5)+'<small>Incoming messages are included automatically. You can also reference {{topic}}, {{input}} or {{model}}.</small>'+
   input('Temperature','temperature','min="0" max="2" step="0.1"','number')+input('Maximum new tokens','limit','min="10" max="1500"','number')+
   select('Post-processing','mode',modes)+area('Card description','desc',2)
 }
 if(n.t==='input')body+=area('Input prompt','input',4)+area('Source notes (optional)','notes',6,false)+'<small>Agents work from the prompt and these notes. No external search is performed.</small>'
 if(n.t==='output')body+=select('Output format','format',formats)
 if(n.t==='gate')body+=select('Incoming text','rule',rules)+input('Comparison value','test','maxlength="500"')+'<small>Text comparisons ignore case. “Longer than” counts characters. Assign a Yes or No route to each outgoing line.</small>'+graph.edges.map(([a,b,path],i)=>a!==id?'':'<label>Send to '+esc(get(b).name)+'<select name="branch-'+i+'"><option value="yes" '+(path==='yes'?'selected':'')+'>Yes • rule matches</option><option value="no" '+(path==='no'?'selected':'')+'>No • rule does not match</option></select></label>').join('')
 if(n.t==='delay')body+=input('Delay in seconds','delay','min="0.1" max="30" step="0.1"','number')
 inspector.innerHTML='<form id="config"><div class="heading">'+badge(n.t)+'<h2>'+esc(types[n.t][0])+'</h2>'+btn('close','X','Close settings')+'</div><div class="fields">'+body+(results[id]?'<details><summary>Last result</summary><pre>'+esc(results[id].text)+'</pre></details>':'')+'</div><div class="actions">'+btn('delete','Trash2','Delete node','','danger')+'<div class="spacer"></div>'+btn('close',null,'Cancel','Cancel','box')+'<button class="primary" type="submit">Save changes</button></div></form>'
 $('workspace').inert=true;document.querySelector('header').inert=true;inspector.hidden=false;$('scrim').hidden=false
 if(n.t==='input'&&n.id===graph.nodes[0].id&&n.notes===example().nodes[0].notes&&n.input==='The future of remote work'){
  const {input,notes}=$('config').elements
  let edited=false
  notes.oninput=()=>edited=true
  input.oninput=()=>{if(!edited)notes.value=input.value===n.input?n.notes:''}
 }
 $('config').onsubmit=e=>{
  e.preventDefault()
  const values=Object.fromEntries(new FormData(e.target))
  for(const [key,value] of Object.entries(values)){
   if(!value.trim()&&key!=='notes'){e.target.elements[key].focus();return toast('Enter a value before saving.')}
   values[key]=typeof n[key]==='number'?Number(value):key==='prompt'?value:value.trim()
  }
  if(n.t==='gate'&&values.rule===rules[3]&&!/^\d+$/.test(values.test))return toast('Enter a whole number of characters.')
  change(()=>{
   for(const key in values)if(key.startsWith('branch-')){graph.edges[Number(key.slice(7))][2]=values[key];delete values[key]}
   Object.assign(n,values)
  })
  closeInspector()
 }
 $('config').elements.name.focus({preventScroll:true})
}
function closeInspector(){hideInspector();selected=null;draw()}
function dialog(title,body){
 modal.innerHTML='<div class="heading"><h2>'+esc(title)+'</h2>'+btn('dismiss','X','Close')+'</div><div class="modalbody">'+body+'</div>'
 if(!modal.open){modal.showModal()}
}
function rename(fresh){
 dialog(fresh?'New workflow':'Rename workflow','<form id="rename"><label>Workflow name<input name="title" maxlength="60" required value="'+(fresh?'Untitled workflow':esc(graph.name))+'"></label>'+(fresh?'<p>Your current workflow stays in the saved workflows list.</p>':'')+'<div class="actions">'+btn('dismiss',null,'Cancel','Cancel','box')+'<button type="submit" class="primary">'+(fresh?'Create workflow':'Rename')+'</button></div></form>')
 const field=$('rename').elements.title
 field.select()
 $('rename').onsubmit=e=>{
  e.preventDefault()
  const name=field.value.trim();if(!name)return field.focus()
  modal.close()
  if(fresh)workflow({...example(true),name})
  else change(()=>graph.name=name)
 }
}
function help(){
 dialog('Using FlowLab','<p>Use Builder to propose a workflow or revise this canvas. Inspect the preview before applying. In Nodes, drag or click to add a step. Drop an agent on a line to insert it between two steps. Select a node to configure it. Drag between circular ports or tap two ports to connect. Select a line to remove it.</p><p>Each agent runs through Ollama. Messages shows the exact text sent along each connection. The first line from a condition defaults to Yes and the second to No. Click a line to switch it. Parallel paths wait for all incoming steps before merging.</p>'+Object.entries({'Open builder':'Alt B','Find a node':'/','Select tool':'V','Pan tool':'H','Fit workflow':'F','Zoom':'Scroll','Undo / redo':'Ctrl Z / Ctrl Shift Z','Run workflow':'Ctrl Enter','Close or cancel':'Esc','Keyboard shortcuts':'?'}).map(([a,b])=>'<div class="shortcut">'+a+'<kbd>'+b+'</kbd></div>').join(''))
}
function historyList(){
 dialog('Run history',records.length?records.map((r,i)=>'<button type="button" class="record" data-act="record-'+i+'"><div><b>'+esc(r.name)+'</b><small>'+esc(r.mode||'Run')+' · v'+esc(r.version||'–')+' · '+esc(new Date(r.start).toLocaleString())+'</small></div><span>'+esc(r.state)+'<small>'+esc(r.total)+'</small></span>'+ic('ChevronRight')+'</button>').join(''):'<p>Run a workflow to see its results here. FlowLab keeps the latest 50 runs for each workflow.</p>')
}
function download(data,ext,mime='text/plain'){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([data],{type:mime}))
 a.download=(graph.name.replace(/[^\w-]+/g,'-')||'FlowLab')+'.'+ext
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('upload').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 e.target.value=''
 try{
  if(f.size>5000000)throw Error('Workflow files must be under 5 MB.')
  const data=JSON.parse(await f.text())
  const parsed=parseGraph(data)
  if(!run)workflow(parsed,data.vertical!==vertical)
 }catch(err){toast(err instanceof SyntaxError?'Invalid JSON file.':err.message)}
}
async function copy(){
 const text=outputText()
 try{await navigator.clipboard.writeText(text);toast('Output copied.')}
 catch{dialog('Copy output','<textarea id="copyText" readonly rows="10">'+esc(text)+'</textarea>');$('copyText').select()}
}
function action(a,el){
 menu.hidden=true
 if(a==='library'&&el?.classList.contains('reopen'))return openSide('nodes')
 if((planning||previewState)&&['project','undo','redo','layout','run','retry','fix','flip','disconnect','import','duplicate','delete','first'].includes(a))return blocked()
 if(a.startsWith('group-')){
  const group=a.slice(6)
  if(closed.has(group))closed.delete(group);else closed.add(group)
  choices();return
 }
 if(a.startsWith('open-')){modal.close();openFlow(a.slice(5));return}
 if(a.startsWith('record-')){showRecord(records[+a.slice(7)]);return}
 if(a.startsWith('filter-')){filter=a.slice(7);panel();return}
 switch(a){
  case 'project':pop(el,[['workflows','FolderOpen','Saved workflows','',run],['new','FilePlus2','New workflow','',run],['rename','Pencil','Rename workflow','',run],['duplicate-flow','Copy','Save a copy','',run],null,['import','Upload','Import JSON','',run],['export','Download','Export workflow'],null,['example','Workflow','Content pipeline','',run],['branching','GitBranch','Request router','',run],['help','CircleHelp','Help & shortcuts']]);break
  case 'workflows':workflows();break
  case 'duplicate-flow':workflow({...clone(graph),name:(graph.name+' copy').slice(0,60)},false,true);break
  case 'branching':workflow(branching(),true);break
  case 'provider':providerDialog();break
  case 'removeFlow':confirmDelete();break
  case 'confirmDelete':deleteFlow();break
  case 'reload':location.reload();break
  case 'retrySave':save();break
  case 'retry':start();break
  case 'fix':inspect(trace.failedId);break
  case 'expand':expanded=!expanded;fold=false;$('console').classList.toggle('expanded',expanded);panel();break
  case 'flip':change(()=>graph.edges[edge][2]=graph.edges[edge][2]==='yes'?'no':'yes');break
  case 'rename':rename(false);break
  case 'new':rename(true);break
  case 'example':workflow(example(),true);break
  case 'import':$('upload').click();break
  case 'export':download(JSON.stringify({...graph,vertical},null,2),'json','application/json');break
  case 'history':historyView();break
  case 'help':help();break
  case 'dismiss':modal.close();break
  case 'library':library(innerWidth<=960?!document.body.classList.contains('showlib'):document.body.classList.contains('nolib'));break
  case 'first':insert('input');break
  case 'hand':case 'select':tool=a;link=null;draw();tools();break
  case 'undo':undo();break
  case 'redo':undo(true);break
  case 'layout':change(arrange,true,null,true);break
  case 'full':{
   let focused=document.body.classList.toggle('focus')
   if(focused&&innerWidth<=960)library(false);el.innerHTML=ic(focused?'Minimize':'Maximize');el.title=focused?'Exit focus mode':'Focus mode';break
  }
  case 'fit':fit();break
  case 'plus':zoom(z*1.2);break
  case 'minus':zoom(z/1.2);break
  case 'reset':zoom(1);break
  case 'cancel':edge=null;link=null;draw();break
  case 'disconnect':if(edge!==null)change(()=>graph.edges.splice(edge,1));break
  case 'more':{
   contextId=el.closest('[data-node]').dataset.node
   pop(el,[['configure','Settings2','Configure','',run],['duplicate','Copy','Duplicate','',run],null,['delete','Trash2','Delete node','danger',run]])
   break
  }
  case 'configure':inspect(contextId);break
  case 'duplicate':insert(get(contextId).t,null,get(contextId));break
  case 'delete':removeNode(inspector.hidden?contextId:selected);break
  case 'close':closeInspector();break
  case 'run':start();break
  case 'pause':control(run.paused?'resume':'pause');break
  case 'stop':control('stop');break
  case 'logs':case 'messages':case 'output':tab=a;fold=false;panel();$('events').scrollTop=tab==='logs'?$('events').scrollHeight:0;break
  case 'clear':cleared=trace?.logs.length||0;logs=[];panel();break
  case 'filter':pop(el,['All levels','Info','Success','Warning','Error'].map(v=>['filter-'+v,v===filter?'Check':'ListFilter',v]));break
  case 'fold':fold=!fold;panel();break
  case 'copy':copy();break
  case 'download':{
   const outputs=graph.nodes.filter(n=>results[n.id]&&n.t==='output')
   download(outputText(),outputs.length===1?['md','txt','json'][formats.indexOf(outputs[0].format)]:'txt');break
  }
 }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]')
 if(el&&!el.disabled)return action(el.dataset.act,el)
 if(e.target===modal){
  const r=modal.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
 }
 if(e.detail===0){
  const item=e.target.closest('[data-type]'),port=e.target.closest('.port')
  if(item&&!run&&!blocked())insert(item.dataset.type)
  if(port&&!run&&!blocked())connect(port.closest('article').dataset.node,port.dataset.out==='1')
 }
})
document.addEventListener('pointerdown',e=>{
 if(!menu.contains(e.target))menu.hidden=true
 if(innerWidth<=960&&!$('library').contains(e.target)&&!e.target.closest('.reopen'))library(false)
},true)
$('scrim').onclick=closeInspector
window.addEventListener('keydown',e=>{
 if(modal.open||gesture)return
 if(e.altKey&&e.key.toLowerCase()==='b'){e.preventDefault();openSide('chat');return}
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey
 if(key==='escape'){
  if(!menu.hidden)menu.hidden=true
  else if(!inspector.hidden)closeInspector()
  else if(innerWidth<=960&&document.body.classList.contains('showlib'))library(false)
  else if(link||edge!==null)action('cancel')
  else if(document.body.classList.contains('focus'))action('full',document.querySelector('[data-act=full]'))
  return
 }
 if(!inspector.hidden||e.target.matches('input,textarea,select'))return
 if(!menu.hidden&&['arrowup','arrowdown'].includes(key)){
  const els=[...menu.querySelectorAll('button:enabled')]
  els[(els.indexOf(document.activeElement)+(key==='arrowup'?-1:1)+els.length)%els.length]?.focus()
  e.preventDefault();return
 }
 if(mod&&key==='z'){e.preventDefault();undo(e.shiftKey)}
 else if(mod&&key==='enter'){e.preventDefault();start()}
 else if(!mod){
  if(key==='/'){e.preventDefault();if(document.body.classList.contains('focus'))action('full',document.querySelector('[data-act=full]'));openSide('nodes');$('search').focus()}
  if(key==='?')help()
  if(key==='f')fit()
  if(key==='v'||key==='h')action(key==='v'?'select':'hand')
  if(key===' '&&!e.target.closest('button')){e.preventDefault();space=true;tools()}
  if((key==='delete'||key==='backspace')&&edge!==null)action('disconnect')
  if(key==='enter'&&e.target.matches('article'))inspect(e.target.dataset.node)
 }
})
window.addEventListener('keyup',e=>{if(e.key===' '&&space){space=false;tools()}})
window.addEventListener('blur',()=>{space=false;tools()})
for(const i of document.querySelectorAll('i[data-i]'))i.outerHTML=ic(i.dataset.i)
