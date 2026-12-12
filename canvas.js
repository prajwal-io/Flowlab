const stage=$('stage'),view=$('viewport'),world=$('world')
let z=1,tx=0,ty=0,autoFit=true,mini,gesture=null,vertical=innerWidth<660
const width=n=>compact()?178:agent(n.t)?226:194
const height=n=>compact()?76:agent(n.t)?162:114
function arrange(){
 const levels=organize(graph)
 let offset=0
 for(const level of levels){
  const span=level.reduce((v,n)=>v+(vertical?width(n):height(n))+ (vertical?24:82),0)-(vertical?24:82)
  let pos=-span/2,step=0
  for(const n of level){
   n.x=vertical?pos:offset;n.y=vertical?offset:pos
   pos+=vertical?width(n)+24:height(n)+74
   step=Math.max(step,vertical?height(n):width(n))
  }
  offset+=step+(vertical?(compact()?32:56):86)
 }
}
function bounds(){
 if(!graph.nodes.length)return {x:0,y:0,w:1,h:1}
 const box=graph.edges.length&&!link?$('wires').getBBox():null
 const x=Math.min(box?.x??Infinity,...graph.nodes.map(n=>n.x)),y=Math.min(box?.y??Infinity,...graph.nodes.map(n=>n.y))
 return {x,y,w:Math.max(box?box.x+box.width:-Infinity,...graph.nodes.map(n=>n.x+width(n)))-x,h:Math.max(box?box.y+box.height:-Infinity,...graph.nodes.map(n=>n.y+height(n)))-y}
}
function fit(){
 const b=bounds(),w=view.clientWidth,h=view.clientHeight
 const pad=vertical?24:Math.min(98,w*.075)
 z=clamp(Math.min((w-pad)/b.w,(h-Math.min(h*.32,vertical?122:148))/b.h, w>1280?1.13:1),.05,2)
 tx=(w-b.w*z)/2-b.x*z;ty=(h-b.h*z)/2-b.y*z-(vertical?0:6)
 autoFit=true;transform()
}
function transform(){
 world.style.transform='translate('+tx+'px,'+ty+'px) scale('+z+')'
 view.style.backgroundPosition=tx+'px '+ty+'px'
 view.style.backgroundSize=(22*z<15?44*z:22*z)+'px '+(22*z<15?44*z:22*z)+'px'
 $('ratio').textContent=Math.round(z*100)+'%'
 minimap()
}
function zoom(value,x=view.clientWidth/2,y=view.clientHeight/2){
 const prior=world.style.transform
 autoFit=false
 const next=clamp(value,.05,2.4)
 tx=x-(x-tx)*next/z;ty=y-(y-ty)*next/z;z=next;transform()
 if(arguments.length===1&&!lowMotion.matches)world.animate([{transform:prior},{transform:world.style.transform}],{duration:190,easing:'cubic-bezier(.18,.8,.25,1)'})
}
function local(x,y){
 const r=view.getBoundingClientRect()
 return [(x-r.left-tx)/z,(y-r.top-ty)/z]
}
function minimap(){
 const b=bounds(),w=view.clientWidth/z,h=view.clientHeight/z
 let left=Math.min(-tx/z,b.x),top=Math.min(-ty/z,b.y)
 let dx=Math.max(w-tx/z,b.x+b.w)-left,dy=Math.max(h-ty/z,b.y+b.h)-top
 const k=Math.min(144/dx,80/dy)
 const ox=(156-dx*k)/2-left*k,oy=(92-dy*k)/2-top*k
 mini={k,ox,oy}
 $('map').innerHTML='<g transform="translate('+ox+' '+oy+') scale('+k+')"><rect class="range" x="'+(-tx/z)+'" y="'+(-ty/z)+'" width="'+w+'" height="'+h+'" rx="'+4/k+'"/>'+graph.edges.map(([a,b])=>'<path d="'+route(get(a),get(b))+'" />').join('')+graph.nodes.map(n=>'<rect class="'+types[n.t][2]+'" x="'+n.x+'" y="'+n.y+'" width="'+width(n)+'" height="'+height(n)+'" rx="'+2/k+'"/>').join('')+'</g>'
}
function port(n,out){
 return vertical?[n.x+width(n)/2,n.y+(out?height(n):0)]:[n.x+(out?width(n):0),n.y+height(n)/2]
}
function curve([x,y],[a,b]){
 const d=Math.max(58,Math.abs(vertical?b-y:a-x)*.58)
 return 'M'+x+' '+y+' C'+(vertical?[x,y+d,a,b-d]:[x+d,y,a-d,b]).join(' ')+' '+a+' '+b
}
// Use a rounded bypass for long links that would cross another card.
function route(a,b){
 const p=port(a,true),q=port(b,false)
 const xy=([x,y])=>vertical?[y,x]:[x,y]
 const [x,y]=xy(p),[u,v]=xy(q)
 const d=Math.max(58,Math.abs(u-x)*.58)
 const blocks=graph.nodes.filter(n=>n!==a&&n!==b).map(n=>{
  const [l,t]=xy([n.x,n.y]),[w,h]=xy([width(n),height(n)])
  return {l,t,r:l+w,b:t+h}
 }).filter(n=>n.r>Math.min(x,u)&&n.l<Math.max(x,u))
 let overlaps=false
 for(let i=1;i<28&&blocks.length;i++){
  const t=i/28,m=1-t
  const px=x*m**3+3*(x+d)*m*m*t+3*(u-d)*m*t*t+u*t**3
  const py=y*m*m*(1+2*t)+v*t*t*(1+2*m)
  if(blocks.some(n=>px>n.l-8&&px<n.r+8&&py>n.t-8&&py<n.b+8)){overlaps=true;break}
 }
 if(!overlaps&&u>=x-16)return curve(p,q)
 const side=vertical?24:36
 let low=Math.min(y,v)-side,high=Math.max(y,v)+side
 if(u<x){
  const r=Math.max(vertical?width(a):height(a),vertical?width(b):height(b))/2
  low-=r;high+=r
 }
 for(let i=0;i<=blocks.length;i++){
  const top=blocks.find(n=>low>n.t-side&&low<n.b+side)
  const bottom=blocks.find(n=>high>n.t-side&&high<n.b+side)
  if(!top&&!bottom)break
  if(top)low=top.t-side
  if(bottom)high=bottom.b+side
 }
 let mid=Math.abs(high-y)+Math.abs(high-v)<Math.abs(low-y)+Math.abs(low-v)?high:low
 if(u<x&&Math.abs(y-v)>=(vertical?(width(a)+width(b))/2:(height(a)+height(b))/2)+16&&!blocks.some(n=>(y+v)/2>n.t-8&&(y+v)/2<n.b+8))mid=(y+v)/2
 const bend=Math.min(14,side/2)
 const coords=(s,t)=>xy([s,t]).join(' ')
 const l=x+side,r=u-side
 const poly=[[x,y],[l,y],[l,mid],[r,mid],[r,v],[u,v]]
 let path='M'+coords(x,y)
 for(let i=1;i<poly.length-1;i++){
  const [cx,cy]=poly[i]
  const toward=([ex,ey])=>coords(cx+clamp(ex-cx,-bend,bend),cy+clamp(ey-cy,-bend,bend))
  path+=' L'+toward(poly[i-1])+' Q'+coords(cx,cy)+' '+toward(poly[i+1])
 }
 return path+' L'+coords(u,v)
}
function wires(target){
 let html=graph.edges.map(([a,b],idx)=>{
  const d=route(get(a),get(b))
  const branch=graph.edges[idx][2]
  const skipped=branch&&results[a]&&branch!==results[a].branch
  const active=!skipped&&status[a]==='Done'&&status[b]==='Running'
  return '<g data-line="'+idx+'" class="'+types[get(a).t][2]+(edge===idx?' chosen':'')+(active?' flowing':'')+(skipped?' mutedwire':'')+'"><path class="hit" d="'+d+'"/><path class="line" d="'+d+'"/>'+(active?signalPath(d):'')+'</g>'
 }).join('')
 if(link&&target){
  const p=port(get(link.id),link.out)
  html+='<path class="preview" d="'+(link.out?curve(p,target):curve(target,p))+'"/>'
 }
 $('wires').innerHTML=html
 for(const group of $('wires').querySelectorAll('[data-line]')){
  const branch=graph.edges[group.dataset.line][2]
  if(!branch)continue
  const path=group.querySelector('.line'),p=path.getPointAtLength(path.getTotalLength()*.58)
  group.insertAdjacentHTML('beforeend','<g class="branch '+(branch==='yes'?'green':'rose')+'" transform="translate('+p.x+' '+p.y+')"><rect width="36" height="21" rx="6" x="-18" y="-11"/><text y="4" text-anchor="middle">'+(branch==='yes'?'Yes':'No')+'</text></g>')
 }
}
function modelIcon(){return ic('Cpu',15)}
function card(n){
 const state=status[n.id]||'Idle',label=state
 const summary={input:n.input||'Enter a prompt',output:n.format+' output',gate:n.rule+' '+n.test,delay:n.delay+' second delay'}[n.t]
 const socket=out=>'<button type="button" class="port '+(out?'out':'in')+(link?.id===n.id&&link.out===out?' linking':'')+'" data-out="'+Number(out)+'" aria-label="'+(out?'Connect from ':'Connect to ')+esc(n.name)+'" title="'+(out?'Output':'Input')+' connector"></button>'
 return '<article tabindex="0" aria-label="Configure '+esc(n.name)+'" data-node="'+n.id+'" class="node '+types[n.t][2]+' '+label+(selected===n.id?' selected':'')+'" style="left:'+n.x+'px;top:'+n.y+'px;width:'+width(n)+'px;height:'+height(n)+'px">'+
 (n.t!=='input'?socket(false):'')+(n.t!=='output'?socket(true):'')+
 '<div class="nodehead">'+mark(n.t)+'<b>'+esc(n.name)+'</b>'+btn('more','Ellipsis','Options for '+n.name)+'</div>'+
 '<p>'+esc(agent(n.t)?n.desc:summary)+'</p>'+
 (agent(n.t)?'<footer>'+modelIcon(n.model)+'<span>'+esc(n.model)+'</span><em>'+label+'</em></footer>':state!=='Idle'?'<em class="outside">'+label+'</em>':'')+'</article>'
}
function draw(){
 const oldMap=new Map([...$('nodes').children].map(c=>[c.dataset.node,c.getBoundingClientRect()]))
 $('nodes').innerHTML=graph.nodes.map(card).join('')
 $('empty').hidden=!!graph.nodes.length
 $('map').classList.toggle('none',!graph.nodes.length)
 view.classList.toggle('vertical',vertical);view.classList.toggle('compact',compact())
 view.classList.toggle('pan',space||tool==='hand')
 $('hint').hidden=!link&&edge===null
 $('hint').innerHTML=link?'Select an '+(link.out?'input':'output')+' connector '+btn('cancel','X','Cancel'):edge!==null?(graph.edges[edge][2]?btn('flip','GitBranch','Switch branch','Switch to '+(graph.edges[edge][2]==='yes'?'No':'Yes')):'')+btn('disconnect','Trash2','Remove connection','Remove connection')+btn('cancel','X','Cancel'):''
 wires();minimap();animateCanvas(oldMap)
}
function tools(){
 $('tools').innerHTML=btn('library','PanelLeftOpen','Open node library','','reopen')+btn('select','MousePointer2','Select (V)','',tool==='select'?'on':'')+btn('hand','Hand','Pan (H)','',tool==='hand'?'on':'')+sep+btn('undo','Undo2','Undo (Ctrl Z)','','',!back.length||run)+btn('redo','Redo2','Redo (Ctrl Shift Z)','','',!forward.length||run)
 document.querySelector('[data-act=layout]').disabled=!!run
 view.classList.toggle('pan',space||tool==='hand')
}
function connect(id,out){
 if(!link){edge=null;link={id,out};draw();return}
 let from=link.out?link.id:id,to=link.out?id:link.id
 const same=link.out===out
 link=null;draw()
 if(same||from===to)return toast('Connect an output to another node’s input.')
 if(graph.edges.some(([a,b])=>a===from&&b===to))return toast('Already connected.')
 if(graph.edges.length>=600)return toast('This workflow has 600 connections.')
 try{organize({...graph,edges:graph.edges.concat([[from,to]])})}catch(e){return toast(e.message)}
 change(()=>{
  const branch=get(from).t==='gate'?[graph.edges.some(e=>e[0]===from&&e[2]==='yes')?'no':'yes']:[]
  graph.edges.push([from,to,...branch])
 })
}
function insert(t,pos,source,split=null){
 if(graph.nodes.length>=100)return toast('This workflow has 100 nodes.')
 const n=source?{...source,id:uid(),name:(source.name+' copy').slice(0,50)}:createNode(t)
 if(split!==null&&graph.edges[split]&&graph.edges.length<600){
  const [a,b,...branch]=graph.edges[split]
  change(()=>{graph.nodes.push(n);graph.edges.splice(split,1,[a,n.id,...branch],[n.id,b,...(t==='gate'?['yes']:[])]);arrange()},true)
  return
 }
 let [x,y]=pos||[(view.clientWidth/2-tx)/z,(view.clientHeight/2-ty)/z]
 n.x=Math.round(x-width(n)/2);n.y=Math.round(y-height(n)/2)
 if(!pos){
  if(source){n.x=source.x;n.y=source.y+height(n)+48}
  let k=0
  while(graph.nodes.some(m=>Math.abs(n.x-m.x)<(width(n)+width(m))/2+20&&Math.abs(n.y-m.y)<(height(n)+height(m))/2+20)){
   k++;n.y=Math.round(y-height(n)/2+Math.ceil(k/2)*(height(n)+45)*(k%2?1:-1))
  }
 }
 change(()=>graph.nodes.push(n),!pos)
 if(innerWidth<=960)library(false)
}
function removeNode(id){
 change(()=>{graph.nodes=graph.nodes.filter(n=>n.id!==id);graph.edges=graph.edges.filter(p=>!p.includes(id))},true)
}
function begin(e,kind,data={}){
 if(gesture||e.button>1)return
 gesture={kind,x:e.clientX,y:e.clientY,id:e.pointerId,...data}
 e.preventDefault()
}
view.onpointerdown=e=>{
 const node=e.target.closest('[data-node]'),socket=e.target.closest('.port'),wire=e.target.closest('[data-line]')
 if(e.target.closest('[data-act]'))return
 $('menu').hidden=true
 if(space||tool==='hand'||e.button===1)return begin(e,'pan',{tx,ty})
 if(planning||previewState){if(node&&previewState)previewNode(node.dataset.node);else begin(e,'pan',{tx,ty});return}
 if(run)return
 if(socket)return begin(e,'wire',{node:node.dataset.node,out:socket.dataset.out==='1'})
 if(node){
  const n=get(node.dataset.node)
  return begin(e,'move',{node:n,old:clone(graph),nx:n.x,ny:n.y})
 }
 if(wire){edge=+wire.dataset.line;link=null;selected=null;draw();return}
 begin(e,'pan',{tx,ty})
}
$('map').onpointerdown=e=>begin(e,'map',{...mini})
$('resize').onpointerdown=e=>begin(e,'resize',{h:$('console').offsetHeight})
$('choices').onpointerdown=e=>{
 const item=e.target.closest('[data-type]')
 if(item&&!run&&!blocked())begin(e,'new',{t:item.dataset.type})
}
function inView(e){
 const r=view.getBoundingClientRect()
 return e.clientX>=r.left&&e.clientY>=r.top&&e.clientX<=r.right&&e.clientY<=r.bottom
}
function panMap(e,g){
 const point=new DOMPoint(e.clientX,e.clientY).matrixTransform($('map').getScreenCTM().inverse())
 tx=view.clientWidth/2-(point.x-g.ox)*z/g.k
 ty=view.clientHeight/2-(point.y-g.oy)*z/g.k
 autoFit=false;transform()
}
window.addEventListener('pointermove',e=>{
 const g=gesture
 if(!g||g.id!==e.pointerId){
  if(link&&inView(e))wires(local(e.clientX,e.clientY))
  return
 }
 const dx=e.clientX-g.x,dy=e.clientY-g.y
 if(!g.moved&&Math.hypot(dx,dy)<4)return
 if(!g.moved){
  if(g.kind==='new'){
   const ghost=document.createElement('div')
   ghost.id='ghost';ghost.innerHTML=badge(g.t)+types[g.t][0]
   document.body.append(ghost)
   if(innerWidth<=960)library(false)
  }
  if(g.kind==='wire'&&!link){link={id:g.node,out:g.out};draw()}
  if(g.kind==='move'){selected=g.node.id;link=null;edge=null;draw()}
  g.moved=true
 }
 if(g.kind==='new'){
  const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-line]')
  const split=hit&&!groups.Core.includes(g.t)&&graph.edges.length<600?Number(hit.dataset.line):null
  if(g.split!==split){
   g.split=split
   document.querySelectorAll('[data-line]').forEach(el=>el.classList.toggle('drop',Number(el.dataset.line)===split))
   $('ghost').innerHTML=badge(g.t)+(split!==null?'Insert ':'')+types[g.t][0]
  }
 }
 if(g.kind==='new')$('ghost').style.transform='translate('+(e.clientX-35)+'px,'+(e.clientY-22)+'px)'
 if(g.kind==='move'){
  g.node.x=Math.round(g.nx+dx/z);g.node.y=Math.round(g.ny+dy/z)
  const el=document.querySelector('[data-node="'+g.node.id+'"]')
  el.style.left=g.node.x+'px';el.style.top=g.node.y+'px';autoFit=false
  wires();minimap()
 }
 if(g.kind==='wire')wires(local(e.clientX,e.clientY))
 if(g.kind==='pan'){tx=g.tx+dx;ty=g.ty+dy;autoFit=false;transform();view.style.cursor='grabbing'}
 if(g.kind==='map')panMap(e,g)
 if(g.kind==='resize'){expanded=false;$('console').classList.remove('expanded');
  fold=false
  $('console').style.setProperty('--panel',clamp(g.h-dy,100,innerHeight*.6)+'px')
  $('console').classList.remove('folded')
 }
})
function endGesture(e){
 const g=gesture;if(!g||g.id!==e.pointerId)return
 gesture=null;$('ghost')?.remove();view.style.cursor=''
 if(e.type==='pointercancel'){
  if(g.kind==='move'&&g.moved)graph=g.old
  link=null;draw();return
 }
 if(g.kind==='resize')panel()
 if(g.kind==='new'){
  if(g.moved&&inView(e))insert(g.t,local(e.clientX,e.clientY),null,g.split)
  else if(!g.moved)insert(g.t)
 }
 if(g.kind==='move'){
  if(g.moved)change(()=>{},false,g.old,true)
  else if(link&&((link.out&&g.node.t!=='input')||(!link.out&&g.node.t!=='output')))connect(g.node.id,!link.out)
  else inspect(g.node.id)
 }
 if(g.kind==='map'&&!g.moved)panMap(e,g)
 if(g.kind==='pan'&&!g.moved){selected=null;link=null;edge=null;hideInspector();draw()}
 if(g.kind==='wire'){
  if(!g.moved)return connect(g.node,g.out)
  const hit=document.elementFromPoint(e.clientX,e.clientY),node=hit?.closest('[data-node]'),socket=hit?.closest('.port')
  if(node&&node.dataset.node!==g.node&&get(node.dataset.node).t!==(g.out?'input':'output'))connect(node.dataset.node,socket?socket.dataset.out==='1':!g.out)
  else {link=null;draw()}
 }
}
window.addEventListener('pointerup',endGesture)
window.addEventListener('pointercancel',endGesture)
view.onwheel=e=>{
 e.preventDefault()
 if(gesture)return
 const r=view.getBoundingClientRect()
 zoom(z*Math.exp(-clamp(e.deltaY,-150,150)*.0016),e.clientX-r.left,e.clientY-r.top)
}
new ResizeObserver(()=>{
 if(typeof compact!=='function')return
 if(vertical!==(innerWidth<660)||compact()!==view.classList.contains('compact')){
  vertical=innerWidth<660;arrange();autoFit=true;draw()
 }
 if(autoFit)fit();else transform()
}).observe(stage)
