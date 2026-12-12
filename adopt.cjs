// Offline recovery for the original single-workspace database. No HTTP route.
const {DatabaseSync}=require('node:sqlite')
const path=require('node:path')
const db=new DatabaseSync(path.join(process.env.FLOWLAB_DATA||path.join(__dirname,'data'),'flowlab.sqlite'))
const [email,confirm]=process.argv.slice(2)
const pending=db.prepare('SELECT COUNT(*) n FROM flows WHERE owner IS NULL').get().n
console.log(pending+' unassigned workflows.')
if(pending&&confirm==='--assign'&&email&&db.prepare('SELECT 1 FROM accounts WHERE email=?').get(email)){
 const result=db.prepare('UPDATE flows SET owner=? WHERE owner IS NULL').run(email)
 console.log(result.changes+' workflows assigned to '+email)
}else if(pending)console.log('To move all unassigned workflows and history into one existing account use node adopt.cjs email --assign')
db.close()
