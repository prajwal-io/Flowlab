fetch('/api/session').then(r=>r.json()).then(({user})=>{
 if(!user)return location.replace('/#login')
 $('profile').textContent=user.name[0].toUpperCase()
 $('profile').onclick=()=>{
 dialog('Local account','<b>'+esc(user.name)+'</b><p>'+esc(user.email)+'</p><p>Your workflows and run history are saved in your local workspace.</p><a href="/">FlowLab home</a><button class="box" id="logout">Log out</button>')
 $('logout').onclick=async()=>{
  await serial
  if(dirty){modal.close();return toast('Save your changes before logging out.')}
  const response=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>null)
  if(response?.ok)location.replace('/')
  else $('logout').textContent='Could not log out. Retry'
 }
 }
 const choice=sessionStorage.getItem('starter')
 if(choice){
  sessionStorage.removeItem('starter')
  const open=()=>{if(!currentId)return setTimeout(open,150);openSide('chat');document.querySelector('[data-studio="idea-'+Number(choice)+'"]')?.click()}
  open()
 }
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
