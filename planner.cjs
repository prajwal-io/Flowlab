'use strict'
// Ollama proposes constrained steps. Only this compiler can alter a graph.
const {createNode,parseGraph,validate,organize,agent}=require('./graph')
const {installed}=require('./orchestrator.cjs')
const str={type:'string'},choice=(...values)=>({...str,enum:values})
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const step=obj({role:choice('research','analyze','write','review','custom'),name:str,instructions:str})
const create=obj({name:str,input:str,layout:choice('sequence','parallel','condition'),keyword:str,steps:{type:'array',minItems:1,maxItems:3,items:step}})
const edit=obj({operation:choice('add','remove','revise','input','rename','format','condition','answer'),target:{type:'integer'},position:choice('before','after'),value:str,step})
const clean=(s,len=300)=>String(s||'').trim().slice(0,len)
const pretty=s=>String(s||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase())
const formatOf=text=>/\bjson\b/i.test(text)?'JSON':/plain text/i.test(text)?'Plain text':/markdown/i.test(text)?'Markdown':''
const roleOf=text=>/review|proofread|fact.check|editor\b|quality check/i.test(text)?'review':/analys|analyz/i.test(text)?'analyze':/research/i.test(text)?'research':/writ|draft/i.test(text)?'write':''
async function ask(model,system,question,format,signal){
 const res=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.any([signal,AbortSignal.timeout(110000)]),
  body:JSON.stringify({model,stream:false,think:false,format,messages:[{role:'system',content:system},{role:'user',content:question}],options:{num_ctx:8192,num_predict:800,temperature:.1}})})
 if(!res.ok)throw Error('Ollama could not create a plan. Check the selected chat model and try again.')
 const data=await res.json()
 if(!data.message?.content)throw Error('No reply from the model. Try again with a shorter request.')
 if(!format)return clean(data.message.content,2800)
 try{return JSON.parse(data.message.content)}catch{throw Error('Incomplete draft. Try a shorter request with up to four agent steps.')}
}
function makeStep(spec,model,forceRole=''){
 const t=forceRole||spec?.role
 const n=createNode(agent(t)?t:'custom')
 n.model=model;n.limit=400
 n.name=clean(pretty(spec?.name),32)||n.name
 n.prompt=clean(spec?.instructions,1800)||n.prompt
 n.desc=n.prompt.length>65?n.prompt.slice(0,62).trimEnd()+'…':n.prompt
 return n
}
function link(from,to,branch){
 return from.t==='gate'?[from.id,to.id,branch||'yes']:[from.id,to.id]
}
function compile(plan,model,query,source){
 if(!plan.steps?.length)throw Error('No steps returned. Describe the input and the result you want.')
 let steps=plan.steps.slice(0,4).map(s=>makeStep(s,model))
 const meeting=/meeting|minutes/i.test(query)&&/action|owner|deadline/i.test(query)
 const customer=/feedback|reviews/i.test(query)&&/themes|prioriti|recurring/i.test(query)
 if(meeting&&!/parallel|branch|if |otherwise/i.test(query)){


  steps=[makeStep({role:'research',name:'Key decisions',instructions:'Extract the decisions and open tasks from the meeting notes. Keep the original facts, names and deadlines. Do not invent missing information. Use under 100 words.'},model),
   makeStep({role:'write',name:'Action items',instructions:'Return a short meeting summary followed by a checklist with one owner and deadline per task. Use “unassigned” or “not set” where missing. Original request: '+query},model)]
  plan.layout='sequence'
 }else if(customer&&!/parallel|branch|if |otherwise/i.test(query)){
  steps=[makeStep({role:'analyze',name:'Themes',instructions:steps[0].prompt+' Identify recurring themes and preserve the evidence for each.'},model),
   makeStep({role:'write',name:'Priorities',instructions:steps.at(-1).prompt+' Produce a prioritized list with reasons. Follow this request: '+query},model)]
  plan.layout='sequence'
 }
 const used=new Set(),base={research:'Research',analyze:'Analysis',review:'Review',write:'Draft',custom:'Process'}
 for(const n of steps){
  if(n.name.length>16||used.has(n.name))n.name=base[n.t]
  const name=n.name
  for(let suffix=2;used.has(n.name);suffix++)n.name=name+' '+suffix
  used.add(n.name)
 }
 const input=createNode('input'),output=createNode('output')
 const supplied=query.match(/(?:input|data|notes|text|feedback|email|ticket|transcript|review|request|this|following|example)\s*:\s*([\s\S]{5,})/i)?.[1]
 input.input=source||supplied||clean(plan.input,2000)||query
 if(!source&&!supplied&&input.input.length<50){
  if(/meeting|minutes|action items/i.test(query))input.input='Launch meeting. Maya will update the pricing page by Friday. Omar will check mobile checkout tomorrow. We agreed to move the launch to Monday and still need a support owner.'
  else if(/feedback|reviews/i.test(query))input.input='Three customers found checkout confusing. Two praised fast shipping. Four could not locate invoices on mobile. One requested dark mode.'
  else if(/urgent|support|customer request/i.test(query))input.input='Urgent. My team cannot sign in after yesterday’s update. Can you restore access before our 3 pm demo?'
  else if(/lead|prospect/i.test(query))input.input='A 35-person design firm needs an invoicing solution before next month. They want a demo on Tuesday and have a monthly budget of $300.'
  else input.input=query
 }
 output.format=formatOf(query)||'Plain text'
 const edges=[]
 const gated=plan.layout==='condition'||/\b(if|otherwise|branch|route|routing)\b/i.test(query)
 const parallel=!gated&&(plan.layout==='parallel'||/\bparallel\b/i.test(query))
 if(gated&&!/merge|combine|both paths|afterward/i.test(query))steps=steps.slice(0,2)
 const nodes=[input,...steps,output]
 if(gated||parallel){
  if(steps.length===1){
   const second=makeStep({role:'review',name:gated?'Other cases':'Review',instructions:gated?'Handle the alternative case in this request. '+query:'Independently review the material and flag risks.'},model)
   steps.push(second);nodes.splice(-1,0,second)
  }
  let start=input
  if(gated){
   start=createNode('gate')
   start.test=clean(query.match(/(?:contains?|includes?|mentions?)\s+["“']?([\w-]+)/i)?.[1]||(/\burgent\b/i.test(query)?'urgent':plan.keyword),100)
   if(!start.test)throw Error('Which word should trigger the Yes route? Include “if it contains” followed by a keyword.')
   const instruction=query.split(/otherwise[,: ]*|\belse[,: ]*/i)
   if(instruction.length===2){
    const yes=instruction[0].split(/,|\bthen\b/i).at(-1).trim()
    const no=instruction[1].trim()
    for(const [i,part] of [yes,no].entries())if(part){
     steps[i].name=i?'Standard path':/escalat/i.test(part)?'Escalation':'Match path'
     steps[i].prompt='Using the original user message, '+part+' Write under 90 words. Return only this text, without placeholders. Do not invent dates or commitments.'
     steps[i].desc=clean(pretty(part),64)
    }
   }
   nodes.splice(1,0,start);edges.push(link(input,start))
  }
  const join=steps[2]||output
  edges.push(link(start,steps[0],'yes'),link(start,steps[1],'no'),link(steps[0],join),link(steps[1],join))
  for(let i=2;i<steps.length;i++)edges.push(link(steps[i],steps[i+1]||output))
 }else for(let i=1;i<nodes.length;i++)edges.push(link(nodes[i-1],nodes[i]))
 return {name:clean(pretty(plan.name),54)||'New workflow',nodes,edges}
}
function modify(g,p,query,model,source){
 const nodes=g.nodes
 const output=nodes.find(n=>n.t==='output')
 const find=(text)=>nodes.filter(n=>text.toLowerCase().includes(n.name.toLowerCase())).sort((a,b)=>b.name.length-a.name.length)[0]
 const pos=query.match(/\b(before|after)\b\s*(.*)/i)
 const quoted=query.match(/["“]([^"”]+)["”]/)?.[1]
 let target=find(pos?.[2]||query)||nodes[p.target-1]
 const focus=pos?.[2]||query
 const ordered=organize(g).flat().filter(n=>agent(n.t))
 if(/\b(last|final) (agent|step|node)\b/i.test(focus))target=ordered.at(-1)
 else if(/\b(first|second|third|fourth) (agent|step|node)\b/i.test(focus))target=ordered[['first','second','third','fourth'].findIndex(w=>focus.toLowerCase().includes(w))]
 else if(!target&&roleOf(focus))target=ordered.find(n=>n.t===roleOf(focus))
 else if(!target&&/\binput\b/i.test(focus))target=nodes.find(n=>n.t==='input')
 let op=p.operation
 if(/^(please )?(add|insert|append|include|put)\b/i.test(query))op='add'
 if(/^(please )?(remove|delete|drop)\b/i.test(query))op='remove'
 if(/^(please )?rename\b/i.test(query))op='rename'
 if(/^(change|set|switch|make|return|use|convert|give)\b/i.test(query)&&formatOf(query)&&/output|format|return|result/i.test(query))op='format'
 if(source||/^(set|replace|change|update) (the )?(user )?input\b/i.test(query))op='input'
 if(op==='answer')return clean(p.value,1800)
 if(op==='format'){
  const f=formatOf(query+' '+p.value)
  if(!f||!output)throw Error('Choose Markdown, plain text or JSON for the output.')
  output.format=f;return 'Output will use '+f+'.'
 }
 if(op==='input'){
  const n=nodes.find(n=>n.t==='input')
  if(!n)throw Error('Add an input node first.')
  n.input=source||quoted||clean(query.split(/(?:input\s*(?:to|:|with))\s*/i)[1]||p.value,8000)
  n.notes=''
  return 'Replaced the input and cleared the previous source notes.'
 }
 if(op==='rename'){
  const value=clean(quoted||query.split(/\bto\s+/i)[1]||p.value,46)
  if(!value)throw Error('Include the new name in quotes.')
  if(!target||/workflow|pipeline|project/i.test(query))g.name=value
  else target.name=value
  return 'Renamed to “'+value+'”.'
 }
 if(op==='add'){
  const before=pos?pos[1].toLowerCase()==='before':true
  if(!pos)target=output
  if(!target&&pos?.[1].toLowerCase()==='after'&&/last|end/.test(pos[2]))target=ordered.at(-1)
  if(!target)throw Error('Name the step to insert before or after.')
  const incoming=target.t==='output'||(target.t!=='input'&&before)
  const matches=g.edges.filter(e=>e[incoming?1:0]===target.id)
  if(!matches.length||(!incoming&&target.t==='gate'))throw Error('Choose a connected step on one side of the condition.')
  const added=makeStep(p.step,model,roleOf(query.split(/\b(before|after)\b/i)[0]))
  if(added.t==='review'&&/reviewer/i.test(query)){added.name='Reviewer';added.prompt='Review and polish the incoming draft in under 130 words. Follow this request: '+query+'. Return only the final revised text.';added.desc='Checks the draft for accuracy and clarity.'}
  if(/\b(delay|wait)\b/i.test(query)){
   Object.assign(added,createNode('delay'));added.delay=Math.min(30,Math.max(.1,Number(query.match(/([\d.]+)\s*s/i)?.[1])||2))
  }
  for(const e of matches)e[incoming?1:0]=added.id
  g.edges.push(incoming?link(added,target):link(target,added))
  g.nodes.splice(g.nodes.indexOf(target)+(incoming?0:1),0,added)
  return 'Added '+added.name+' '+(incoming?'before ':'after ')+target.name+'.'
 }
 if(op==='remove'){
  if(!target||['input','output'].includes(target.t))throw Error('Name the agent or logic step to remove.')
  const into=g.edges.filter(e=>e[1]===target.id),out=g.edges.filter(e=>e[0]===target.id)
  g.edges=g.edges.filter(e=>!e.includes(target.id))
  for(const [a,,branch] of into)for(const [,b] of out)if(!g.edges.some(e=>e[0]===a&&e[1]===b))g.edges.push(link(nodes.find(n=>n.id===a),nodes.find(n=>n.id===b),branch))
  g.nodes=nodes.filter(n=>n!==target)
  return 'Removed '+target.name+' and reconnected the remaining steps.'
 }
 if(op==='condition'){
  const gate=nodes.find(n=>n.t==='gate')
  if(!gate)throw Error('Use New workflow to generate a conditional router, or insert a Condition from Nodes.')
  gate.test=clean(quoted||p.value,120)
  return 'The Yes route now matches “'+gate.test+'”.'
 }
 if(!target||!agent(target.t))target=nodes.filter(n=>agent(n.t)).at(-1)
 if(!target)throw Error('Add an agent first.')
 const instruction=clean(query,1800)
 target.prompt=clean(target.prompt+'\n'+instruction,8000)
 target.desc=clean(instruction,65)
 return 'Updated '+target.name+' with the instruction “'+instruction+'”.'
}
async function plan(body,signal){
 const query=clean(body.prompt,3000),source=clean(body.source,8000)
 if(!query)throw Error('Describe the task first.')
 const graph=parseGraph(body.graph)
 const available=await installed()
 const model=body.model||available[0]
 if(!available.includes(model))throw Error('Select an installed Ollama chat model and retry.')
 const context=graph.nodes.map((n,i)=>(i+1)+'. '+n.name+' ['+n.t+'] '+clean(n.prompt||n.test||n.input,150)).join('\n')
 const history=clean(body.history,1200)
 const request='Recent conversation:\n'+history+'\nCurrent workflow: '+graph.name+'\n'+context+'\nCurrent request: '+query
 const explain=body.mode==='auto'&&/^(how (does|do|can)|why |what (does|is|are|can)|explain |describe (the|this)|can you explain)/i.test(query)
 if(explain){
  const answer=await ask(model,'Answer questions about the current FlowLab workflow in 3 short sentences. You can create local text-processing workflows, edit them and route by keyword. No web search or external actions.',request+'\nConnections: '+graph.edges.map(([a,b,label])=>[a,b].map(id=>graph.nodes.find(n=>n.id===id).name).join(' to ')+(label?' on '+label:'')).join(', '),undefined,signal)
  return {reply:answer}
 }
 const update=body.mode==='edit'||(body.mode==='auto'&&graph.nodes.length&&(/^(?:please |can you |could you |now )*(?:add|update|make (?:it|the|this)|edit|modify|insert|remove|delete|drop|rename|change|switch|replace|set|include|append|shorten|rewrite|use|convert|return|turn (?:it|the)|have the|move|revise|put)\b/i.test(query)||/\b(this workflow|current workflow|existing workflow|the writer|the researcher|the reviewer|the analyst)\b/i.test(query)))
 let draft,reply
 if(update){
  let op
  const lower=query.toLowerCase()

  const simple=(operation,value='')=>({operation,value})
  if(/^(?:(?:please |can you |could you |now ))*(?:add|insert|include).*\b(?:condition|branch|router|if)\b/i.test(query)){
   const keyword=query.match(/(?:contains?|includes?|mentions?|keyword|matches?)\s*[:=]?\s*["“']?([a-z0-9_-]+)/i)?.[1]||(/\burgent\b/i.test(query)?'urgent':'')
   if(!keyword)throw Error('Specify a keyword, for example “add a branch if the input contains urgent”.')
   const target=graph.nodes.find(n=>n.t==='input')
   if(!target||!graph.edges.some(e=>e[0]===target.id))throw Error('Connect an input before adding a branch.')
   const gate=createNode('gate'),fallback=createNode('output')
   gate.test=keyword;fallback.name='Other cases';fallback.format='Plain text'
   for(const e of graph.edges)if(e[0]===target.id){e[0]=gate.id;e[2]='yes'}
   const alt=query.split(/otherwise[,: ]*|\belse[,: ]*/i)[1]
   graph.nodes.push(gate,fallback);graph.edges.push(link(target,gate))
   if(alt){
    const alternative=makeStep({role:'write',name:'Alternative',instructions:alt},model)
    graph.nodes.push(alternative);graph.edges.push(link(gate,alternative,'no'),link(alternative,fallback))
   }else graph.edges.push(link(gate,fallback,'no'))
   const valid=parseGraph(graph)
   return {graph:valid,fresh:false,layout:true,reply:'Inputs containing “'+keyword+'” continue on the existing path. Other inputs go to Other cases.'}
  }
  if(/^(please )?(add|insert|append|include|put)\b/i.test(query)){
   if(/\b(delay|wait)\b/i.test(query))op=simple('add')
   else{
    const description=await ask(model,'Design ONE new text-processing agent. Return its short job title, role and a single imperative instruction to operate on incoming text. Do not include the other stages or any routing instructions.',query,step,signal)
    op={operation:'add',step:description}
   }
  }else if(/^(please )?(remove|delete|drop)\b/i.test(query))op=simple('remove')
  else if(/^(please )?rename\b/i.test(query))op=simple('rename')
  else if(formatOf(query)&&/output|format|return|result/i.test(query))op=simple('format')
  else if(source||/^(set|replace|change|update) (the )?(user )?input\b/i.test(query))op=simple('input')
  else if(/^(?:change|set|update).*\b(condition|keyword|rule)\b/i.test(query))op=simple('condition',query.split(/\bto\s+/i).at(-1))
  else if(/^(make it|shorten|rewrite|revise|make this|simplify|translate)/i.test(query)||graph.nodes.some(n=>agent(n.t)&&lower.includes(n.name.toLowerCase())))op=simple('revise')
  else op=await ask(model,'You edit a text workflow. Pick ONE operation. Target is a 1-based step number. For add, step is a NEW agent with a short name and specific executable instructions. For revise, give a specific extra instruction for the existing agent in step.instructions. For other operations put the replacement in value. Never imply external actions. Use answer for clarification.',request,edit,signal)
  reply=modify(graph,op,query.replace(/^(?:can you |could you |please |now )+/i,''),model,source)
  if(JSON.stringify(graph)===JSON.stringify(parseGraph(body.graph)))return {reply}
  draft=graph
 }else{
  const spec=await ask(model,'Design a local text-processing pipeline. Return only a plan. Name it in 2-4 words. Input is a concrete realistic short example to test it, using the user data if supplied. Give one to three necessary agents, each with a name under 18 characters and specific system instructions. No input or output steps. Default to sequence. For explicit branching choose condition, a single exact keyword, first agent handles keyword present and second handles absent. For parallel, first two work independently, third combines. You cannot access external services, send email or search. Draft content only.',query+(source?'\nA source document will be passed to the first agent at run time. Refer to the incoming data in the instructions.':''),create,signal)
  draft=compile(spec,model,query,source)
  reply='Drafted '+draft.name+' with '+draft.nodes.filter(n=>agent(n.t)).length+' agent steps. '+(source?'I used your source text.':'Check the proposed input before running.')
 }
 draft=parseGraph(draft)
 const issue=validate(draft)
 if(issue&&(!update||!validate(parseGraph(body.graph))))throw Error(issue)
 const layout=!update||draft.nodes.length!==body.graph.nodes.length
 return {graph:draft,fresh:!update,layout,reply}
}
module.exports={plan}
