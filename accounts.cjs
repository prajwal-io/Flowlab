const {randomBytes,scrypt,timingSafeEqual,createHash}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const hash=s=>createHash('sha256').update(s).digest('hex')
module.exports=function accounts(db){
 db.exec('CREATE TABLE IF NOT EXISTS accounts(email TEXT PRIMARY KEY,name TEXT,salt TEXT,key BLOB);CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT,expires INTEGER)')
 const token=req=>hash(req.headers.cookie?.match(/(?:^|; *)flowlab=([a-f0-9]{64})/)?.[1]||'')
 const user=req=>db.prepare('SELECT name,email FROM accounts JOIN sessions USING(email) WHERE token=? AND expires>?').get(token(req),Date.now())
 const attempts=[]
 async function auth(action,req,res,body,fail){
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
  const cookie=(id,age)=>res.setHeader('Set-Cookie','flowlab='+id+'; Path=/; SameSite=Strict; HttpOnly; Max-Age='+age)
  if(action==='logout'){
   db.prepare('DELETE FROM sessions WHERE token=?').run(token(req));cookie('',0);return {}
  }
  while(attempts.length&&attempts[0]<Date.now()-60000)attempts.shift()
  if(attempts.length>=20)fail('Too many attempts. Try again in a minute.',429)
  attempts.push(Date.now())
  const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),name=String(body.name||'').trim()
  if(!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254)fail('Enter a valid email address.')
  if(password.length<8||password.length>128)fail('Use 8 to 128 characters for your password.')
  const account=db.prepare('SELECT * FROM accounts WHERE email=?').get(email)
  const salt=account?.salt||randomBytes(16).toString('hex')
  const key=await derive(password,salt,64)
  if(action==='signup'){
   if(!name||name.length>60)fail('Enter your name.')
   if(!db.prepare('INSERT OR IGNORE INTO accounts VALUES(?,?,?,?)').run(email,name,salt,key).changes)fail('This email already has a local account. Log in instead.',409)
  }else if(!account||!timingSafeEqual(account.key,key))fail('Email or password did not match.',401)
  const id=randomBytes(32).toString('hex')
  db.prepare('DELETE FROM sessions WHERE token=?').run(token(req))
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(id),email,Date.now()+604800000)
  cookie(id,604800);return {name:account?.name||name}
 }
 return {user,auth}
}
