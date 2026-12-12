// Shared workflow schema for the editor and server.
const types={
 input:['User Input','LogIn','green','Starts the workflow with text.'],
 output:['Output','LogOut','rose','Collects the final result.'],
 research:['Researcher','Globe','blue','Extracts key facts from source material.'],
 analyze:['Analyst','ChartColumn','purple','Identifies patterns and key insights.'],
 write:['Writer','PenLine','orange','Turns insights into polished content.'],
 review:['Reviewer','ShieldCheck','teal','Checks clarity and completeness.'],
 custom:['Custom Agent','Bot','pink','Follows custom instructions.'],
 gate:['Condition','GitBranch','amber','Routes messages by rule.'],
 delay:['Delay','Timer','slate','Waits before passing data on.']
}
const groups={'Core':['input','output'],'Agents':['research','analyze','write','review','custom'],'Logic':['gate','delay']}
const defaultModel='qwen2.5:1.5b'
let models=[defaultModel]
const prompts={
 research:'Extract three concrete facts from the provided notes. Use short bullets. Do not invent sources or add an introduction.',
 analyze:'Identify one opportunity and one risk in the supplied material. Give a practical recommendation in two sentences.',
 write:'Combine all incoming messages into one concise, engaging paragraph on the topic. Include the most useful recommendation. Return only the finished paragraph.',
 review:'Edit the incoming draft for accuracy and clarity. Return just the revised draft.',
 custom:'Answer the user request using the supplied messages. Be concise.'
}
const formats=['Markdown','Plain text','JSON']
const modes=['Compose','Bullet points','Uppercase','Lowercase','Word count','Extract keywords']
const rules=['Contains','Does not contain','Equals','Longer than']
const uid=()=>crypto.getRandomValues(new Uint32Array(2)).join('-')
const agent=t=>groups.Agents.includes(t)
function createNode(t,x=0,y=0){
 return {id:uid(),t,x,y,name:types[t][0],desc:types[t][3],input:'',notes:'',model:models[0]||defaultModel,prompt:prompts[t]||'',temperature:0.3,format:formats[0],mode:modes[0],delay:2,rule:rules[0],test:'',limit:256}
}
function example(blank=false){
 const nodes=blank?[]:['input','research','analyze','write','output'].map(t=>createNode(t))
 if(!blank)Object.assign(nodes[0],{input:'The future of remote work',notes:'Flexible schedules give people more control over their day. Distributed teams rely on written decisions and shared working hours. Remote onboarding takes deliberate effort and regular feedback.'})
 return {name:blank?'Untitled workflow':'Content Pipeline',nodes,edges:blank?[]:[[0,1],[0,2],[1,3],[2,3],[3,4]].map(([a,b])=>[nodes[a].id,nodes[b].id])}
}
function organize(graph){
 let depths=new Map(),left=[...graph.nodes],result=[]
 while(left.length){
  const batch=left.filter(n=>graph.edges.every(([a,b])=>b!==n.id||depths.has(a)))
  if(!batch.length)throw Error('This connection would create a loop.')
  for(const n of batch)depths.set(n.id,result.length)
  result.push(batch)
  left=left.filter(n=>!batch.includes(n))
 }
 return result
}
function parseGraph(g){
 if(!g||!Array.isArray(g.nodes)||!Array.isArray(g.edges)||typeof g.name!=='string'||!g.name.trim()||g.name.length>60||g.nodes.length>100||g.edges.length>600)throw Error('Choose a FlowLab workflow JSON file with up to 100 nodes and 600 connections.')
 let ids=new Map(),pairs=new Set()
 let nodes=g.nodes.map(n=>{
  if(typeof n?.t!=='string'||!Object.hasOwn(types,n.t)||typeof n.id!=='string'||!/^[a-zA-Z0-9-]{1,40}$/.test(n.id)||n.id in Object.prototype||ids.has(n.id))throw Error('Invalid node type or ID.')
  const node=createNode(n.t)
  if(n.temperature===undefined){n={...n,temperature:.3,model:models[0]||defaultModel,prompt:prompts[n.t]||''}}
  for(let key in node){
   if(typeof n[key]!==typeof node[key]||(typeof n[key]==='string'?n[key].length>8000:!Number.isFinite(n[key])||Math.abs(n[key])>100000))throw Error('Invalid node property.')
   node[key]=n[key]
  }
  if(!node.name.trim()||node.name.length>50||!/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,119}$/.test(n.model)||n.temperature<0||n.temperature>2||!rules.includes(n.rule)||!modes.includes(n.mode)||!formats.includes(n.format)||!Number.isInteger(n.limit)||n.limit<10||n.limit>1500||n.delay<.1||n.delay>30)throw Error('Check the settings for '+node.name+'.')
  ids.set(n.id,n.t)
  return node
 })
 for(let e of g.edges){
  if(!Array.isArray(e)||(e.length!==2&&(e.length!==3||ids.get(e[0])!=='gate'||!['yes','no'].includes(e[2])))||!ids.has(e[0])||!ids.has(e[1])||ids.get(e[0])==='output'||ids.get(e[1])==='input'||pairs.has(e.slice(0,2).join()))throw Error('Invalid or repeated connection.')
  pairs.add(e.slice(0,2).join())
 }
 organize(g)
 return {name:g.name,nodes,edges:g.edges.map(([a,b,label])=>ids.get(a)==='gate'?[a,b,label||'yes']:[a,b]),vertical:!!g.vertical}
}
function validate(g){
 if(!g.nodes.some(n=>n.t==='input'))return 'Add a User Input to start.'
 if(!g.nodes.some(n=>n.t==='output'))return 'Add an Output to collect results.'
 for(let n of g.nodes){
  if(agent(n.t)&&!n.prompt.trim())return 'Enter instructions for '+n.name+'.'
  if(n.t==='input'&&!n.input.trim())return 'Enter a prompt in '+n.name+'.'
  if(n.t==='gate'&&(!n.test.trim()||n.rule===rules[3]&&!/^\d+$/.test(n.test)))return 'Set a valid condition in '+n.name+'.'
  if(n.t!=='input'&&!g.edges.some(e=>e[1]===n.id))return 'Connect an incoming line to '+n.name+'.'
  if(n.t!=='output'&&!g.edges.some(e=>e[0]===n.id))return 'Connect '+n.name+' to a next step.'
 }
}

function branching(){
 const nodes=['input','gate','write','review','output'].map(t=>createNode(t))
 nodes[0].input='Urgent. Draft a short customer update about a delayed shipment.'
 nodes[1].test='urgent'
 nodes[2].name='Priority reply';nodes[2].desc='Drafts an urgent customer update.'
 nodes[2].prompt='Write a brief, empathetic reply to the urgent request. Do not make up dates or promises.'
 nodes[3].name='Standard reply';nodes[3].desc='Acknowledges routine requests.'
 nodes[3].prompt='Acknowledge the request and ask one useful follow-up question.'
 nodes[4].format='Plain text'
 const edges=[[0,1],[1,2,'yes'],[1,3,'no'],[2,4],[3,4]].map(([a,b,...label])=>[nodes[a].id,nodes[b].id,...label])
 return {nodes,edges,name:'Request Router'}
}
if(typeof module!=='undefined')module.exports={createNode,parseGraph,validate,organize,agent,defaultModel,example,branching}
