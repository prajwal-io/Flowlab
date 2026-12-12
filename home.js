const $=id=>document.getElementById(id)
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const items=[
 ['Input','#0cab76',many(5,i=>'<path d="M'+(3+i*6)+' 10l13 14-13 14" stroke-width="3.5"/>')],
 ['Researcher','#357af3',many(5,i=>'<ellipse cx="24" cy="24" rx="'+(4+4*i)+'" ry="20" transform="rotate(30 24 24)"/>')+'<path d="M7 14L41 34M4 24L34 41M14 7L44 24"/>'],
 ['Writer','#ff5c1d',many(5,i=>'<path transform="translate(0 '+i*5+')" d="M3 14L25 3L45 12L23 23Z" fill="currentColor" stroke="white" stroke-width="1.4"/>')],
 ['Output','#ef4979',many(12,i=>'<path d="M24 3v20" transform="rotate('+i*30+' 24 24)" stroke-width="5"/>')]
]
const narrow=matchMedia('(max-width:650px)')
function paint(){
 const mobile=narrow.matches
 const coords=mobile?[[20,20],[66,35],[30,58],[79,71]]:[[15,49],[38,30],[62,57],[85,34]]
 $('chain').innerHTML=items.map(([label,color,svg],i)=>'<div class="node" style="--c:'+color+';--x:'+coords[i][0]+'%;--y:'+coords[i][1]+'%;--r:'+[-5,4,-4,5][i]+'deg"><svg viewBox="0 0 48 48" stroke="currentColor" stroke-width="2" fill="none">'+svg+'</svg>'+label+'</div>').join('')
 $('wave').innerHTML=many(mobile?25:44,i=>{
 const t=i/(mobile?24:43)-.5
 const d=mobile?'M-40 '+(40+240*t)+' C400 '+(160-170*t)+' 640 '+(20+220*t)+' 950 126 S130 '+(170+200*t)+' 432 209 S1120 '+(100+200*t)+' 1510 '+(300+220*t):
 'M-50 '+(80+240*t)+' C80 '+(120+260*t)+' 125 '+(178+40*t)+' 216 176 C350 '+(178-160*t)+' 404 '+(80+190*t)+' 547 108 S750 '+(235-200*t)+' 893 205 C1040 '+(187+186*t)+' 1090 '+(110-135*t)+' 1224 122 S1390 '+(200+250*t)+' 1500 '+(200+220*t)
 return '<path d="'+d+'" fill="none" stroke="#ff591d" stroke-width="1.2" opacity=".83"/>'
 })
}
paint();narrow.onchange=paint
let playing
const steps=['Input • Supply the text you want to work with.','Researcher • Extract relevant facts from the source.','Writer • Turn those facts into a first draft.','Output • Check the draft before you deploy.']
function stop(){clearInterval(playing);playing=null;$('scene').classList.remove('playing');document.querySelectorAll('.node').forEach(n=>n.classList.remove('active'));$('demo').querySelector('span').textContent='See how it works'}
$('demo').onclick=()=>{
 if(playing){stop();$('caption').hidden=true;return}
 $('scene').classList.add('playing');$('demo').querySelector('span').textContent='Stop walkthrough'
 let i=0
 function next(){
  if(i===4)return stop()
  document.querySelectorAll('.node').forEach((n,k)=>n.classList.toggle('active',i===k))
  $('caption').hidden=false;$('caption').textContent=steps[i++]
 }
 next();playing=setInterval(next,1900)
}
const dialog=document.querySelector('dialog'),form=document.querySelector('form')
let signing=true,user,selected=null
function openForm(signup){
 signing=signup
 $('nameLabel').hidden=!signup;form.elements.name.disabled=!signup
 form.elements.password.autocomplete=signup?'new-password':'current-password'
 $('title').textContent=signup?'Create your account':'Welcome back'
 $('submit').textContent=signup?'Create account':'Log in'
 $('switch').textContent=signup?'Already registered? Log in':'New to FlowLab? Sign up'
 $('error').textContent=''
 if(!dialog.open)dialog.showModal()
 form.elements[signup?'name':'email'].focus()
}
function enter(){if(selected!==null)sessionStorage.setItem('starter',selected);location.assign('/app')}
$('login').onclick=()=>openForm(false)
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{selected=null;if(location.hash==='#login')history.replaceState({},'',location.pathname)}
$('switch').onclick=()=>openForm(!signing)
document.querySelectorAll('[data-start],[data-example]').forEach(b=>b.onclick=()=>{
 selected=b.dataset.example??null
 if(user)enter();else openForm(true)
})
form.onsubmit=async e=>{
 e.preventDefault()
 $('submit').disabled=$('switch').disabled=true;$('error').textContent=''
 try{
 const res=await fetch('/api/'+(signing?'signup':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
 const data=await res.json()
 if(!res.ok)throw Error(data.error)
 if(signing)sessionStorage.setItem('welcome','yes')
 enter()
 }catch(e){$('error').textContent=e.message}finally{$('submit').disabled=$('switch').disabled=false}
}
window.addEventListener('pageshow',async()=>{
 const res=await fetch('/api/session')
 user=(await res.json()).user
 $('login').hidden=!!user
 document.querySelector('[data-start]').textContent=user?'Open workspace':'Get started'
 if(location.hash==='#login'&&!user)openForm(false)
})
