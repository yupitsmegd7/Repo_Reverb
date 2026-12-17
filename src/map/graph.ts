import type { Evidence, Target, Tour } from '../types'

export type Mode = 'flow' | 'data' | 'architecture' | 'dependencies'
export type Kind = 'input' | 'entry' | 'module' | 'decision' | 'store' | 'output' | 'folder' | 'library'
export type Vertex = {
  id:string; label:string; kind:Kind; description:string; level:number; evidence:string[]
  before?:string; after?:string; members?:string[]; step?:string
}
export type Link = {
  id:string; from:string; to:string; label:string; detail:string; evidence:string[]
  inferred?:boolean; condition?:string
}
export type Graph = {
  mode:Mode; nodes:Vertex[]; links:Link[]; trace:string[]; sources:Evidence[]
  title:string; commit:string; legend:string; basis:string; context:string
}
export const modes: Record<Mode,string> = {flow:'Execution flow', data:'Data flow', architecture:'Architecture', dependencies:'Dependencies'}
const labels: Record<string,string> = {read:'Read CSV row', normalize:'Normalize email', decide:'Already seen?', keep:'Keep original', skip:'Skip duplicate', summary:'Report totals'}
const kinds: Record<string,Kind> = {read:'input', normalize:'module', decide:'decision', keep:'store', skip:'module', summary:'output', entry:'entry', action:'module'}
const generic: Record<string,string> = {read:'Read the docs',entry:'Find the entry',action:'Inspect source',summary:'Check the result'}
function describeStep(id:string,action:string) {
  if(id==='read'&&action.includes('available records'))return 'Read the files'
  if(id==='summary'&&action.includes('test'))return 'Read the test'
  if(id==='entry'&&action.includes('import'))return 'Inspect import'
  if(id==='entry'&&action.includes('configuration'))return 'Inspect config'
  if(id==='action'&&action.includes('endpoint'))return 'Inspect route'
  return generic[id] || action
}
export const rowsFor = (alt:boolean) => ['Ava@example.org', 'lee@example.org', alt ? 'ava2@example.org' : ' ava@example.org ']
export const unique = <T,>(v:T[]) => [...new Set(v)]
const basename = (p:string) => p.split('/').at(-1) || p
const quote = (v:string) => JSON.stringify(v)

function sample(graph:Graph, target:Target, alt:boolean, index:number) {
  const data = graph.mode === 'data'
  const rows = rowsFor(alt)
  const address = rows[index] ?? rows[2]
  const key = address.trim().toLowerCase()
  const seen = new Set(rows.slice(0,index).map(r=>r.trim().toLowerCase()))
  const duplicate = seen.has(key)
  const branch = duplicate ? 'skip' : 'keep'
  const total = new Set(rows.map(r=>r.trim().toLowerCase())).size
  const end = '3 rows, '+total+' unique emails, '+(total===3 ? '0 duplicates' : '1 duplicate')
  const retained = alt ? 'Ava, Lee, Ava' : 'Ava, Lee'
  const compared = seen.size ? [...seen].join(', ') : 'No addresses yet'
  const values: Record<string,[string,string,string]> = {
    read:[(index===1?'Lee':'Ava')+','+address,quote(address),'parseRows splits the CSV line and reads the email field. The spaces inside the quotes are part of the input.'],
    normalize:[quote(address),key,'trimRoster strips spaces from both ends and converts the email to lowercase. It leaves the original row intact.'],
    decide:[key,duplicate?'Yes · skip this row':'No · keep this row',duplicate?'The first row already registered '+key+'. The set contains this address.':seen.size?'The set contains '+compared+'. This is the first appearance of '+key+'.':'The set is empty when the first row arrives. Keep this registration.'],
    keep:[key,'Retain the original row','For a new key, trimRoster adds it to the set and appends the original row to the retained list.'],
    skip:[key,'Increment duplicate count','For a known key, trimRoster increments the duplicate count and continues without storing the row.'],
    summary:['Retained rows · '+retained,end,'After processing all three rows, the CLI prints the totals. Distinct addresses do not prove how many people will attend.'],
  }
  const ordered = ['read','normalize','decide','keep','skip','summary']
  const file = alt ? 'examples/distinct.csv' : 'examples/guests.csv'
  const refs=(path:string, line:number)=>graph.sources.filter(s=>s.path===path&&s.startLine<=line&&s.endLine>=line).sort((a,b)=>(a.endLine-a.startLine)-(b.endLine-b.startLine)).map(s=>s.id)
  const lines:Record<string,number> = {read:3,normalize:13,decide:14,keep:18,skip:15,summary:22}
  const dataLabels:Record<string,string> = {read:'CSV row',normalize:'Email key',decide:'Key in set?',keep:'Saved row',skip:'Duplicate tally',summary:'Summary text'}
  graph.nodes = ordered.map((id,i)=>{
    const [before,after,description] = values[id]
    const step=target.steps.find(s=>s.id===id)
    const evidence = unique([
      ...(id==='read'?refs(file,index+2):[]),
      ...refs('src/roster.js',lines[id]),
      ...(id==='summary'?refs('test/roster.test.js',alt?20:13):[]),
      ...(step?.evidenceIds||[]).filter(e=>{
        const ref=graph.sources.find(s=>s.id===e)
        return ref && (!ref.path.startsWith('examples/') || ref.path===file) && (!ref.path.startsWith('test/') || (alt ? ref.endLine>=16 : ref.startLine<=14))
      }),
    ])
    return {id, step:step?.id, label:(data?dataLabels:labels)[id], kind:kinds[id], description, level:[0,1,2,3,3,4][i], before,after,evidence}
  })
  const connect = (from:string,to:string,label:string,detail:string,condition?:string) => {
    const evidence = unique([from,to].flatMap(id=>graph.nodes.find(n=>n.id===id)?.evidence||[]))
    graph.links.push({from,to,id:from+'-'+to,label,detail,evidence,condition})
  }
  connect('read','normalize',data?'Email':'Extract','Pass the raw email field '+quote(address)+' to trimRoster.')
  connect('normalize','decide',data?'Key':'Check','Look up '+key+' in the set of normalized addresses.')
  connect('decide','keep','No','The key is new. Save it and retain the original CSV row.','The set does not contain the email key.')
  connect('decide','skip','Yes','The key is present. Add one to the number of duplicates.','The set already contains the email key.')
  connect('keep','summary',data?'Rows':'Count','After reading the file, use the retained list length as the unique email count.')
  connect('skip','summary',data?'Skips':'Count','After reading the file, include the duplicate count in the result.')
  graph.trace=['read','normalize','decide',branch,'summary']
  graph.context='Row '+(index+1)+' · '+address.trim()+' · '+end
  graph.basis='Expected flow'
}

function conceptual(graph:Graph,target:Target) {
  const data=graph.mode==='data'
  graph.nodes=target.steps.map((step,i)=>{
    const refs = target.claims.filter(c=>step.claimIds.includes(c.id)).flatMap(c=>c.evidenceIds)
    return {id:step.id,step:step.id,kind:kinds[step.id]||'module',level:i,
      label:(data ? step.result : describeStep(step.id,step.action)) || step.action,
      description:step.action,before:step.input,after:step.result,evidence:unique([...step.evidenceIds,...refs])}
  })
  for(let i=1;i<graph.nodes.length;i++) {
    const a=graph.nodes[i-1],b=graph.nodes[i]
    graph.links.push({id:'edge'+i,from:a.id,to:b.id,label:data?'Inspect':'Follow',
      detail:'This connects two steps in the reading order. The source does not establish a runtime transfer from “'+a.label+'” to “'+b.label+'”.',
      evidence:unique([...a.evidence,...b.evidence]),inferred:true})
  }
  graph.trace=graph.nodes.map(n=>n.id)
  graph.basis='Illustrative flow'
  graph.context='Reading order only. Runtime behavior has not been verified.'
}

const fileCategory = (file:string) => {
  const root=file.split('/')[0]
  if(root!==file) return root+'/'
  if(/^(readme|license|changelog|contributing)/i.test(root)||/\.mdx?$/i.test(root)) return 'Documentation'
  if(/\.(?:lock|toml|ya?ml|json|ini|cfg|txt)$/i.test(root)||/(?:config|Dockerfile)/i.test(root)) return 'Project setup'
  return 'Root files'
}

function structure(graph:Graph,target:Target) {
  const architecture=graph.mode==='architecture'
  const prefix=target.cwd.replace(/^\.\/?|\/$/g,'').replace(/\/$/,'')
  const inScope=(p:string)=>!prefix||p.startsWith(prefix+'/')
  const entries=target.entries
  const paths=unique([...entries,...target.dependencies.map(d=>d.from),...graph.sources.map(r=>r.path).filter(inScope)])
  const files=new Set(paths)
  const category=(p:string)=>!architecture?p:!files.has(p)?'External imports':fileCategory(prefix&&p.startsWith(prefix+'/')?p.slice(prefix.length+1):p)
  const bundles=new Map<string,Vertex>()
  const ensure = (p:string)=>{
    const label=category(p)
    let node=bundles.get(label)
    if(!node){
      const kind:Kind=architecture?(label==='External imports'?'library':'folder'):(entries.includes(p)?'entry':files.has(p)?'module':'library')
      node={id:'n'+bundles.size, level:0, kind, label:architecture||!files.has(p)?label:basename(p),description:architecture?label:p,members:[],evidence:[]}
      bundles.set(label,node)
    }
    if(!node.members!.includes(p)) {
      node.members!.push(p)
      node.evidence.push(...graph.sources.filter(s=>s.path===p).map(r=>r.id))
    }
    return node
  }
  const edges=new Map<string,Link>()
  for(const dep of target.dependencies){
    if(!dep.evidenceIds.length || !dep.evidenceIds.some(id=>graph.sources.some(s=>s.id===id))) continue
    const a=ensure(dep.from),b=ensure(dep.to)
    a.evidence=unique([...a.evidence,...dep.evidenceIds])
    if(b.kind==='library') b.evidence=unique([...b.evidence,...dep.evidenceIds])
    if(a===b)continue
    const id=a.id+'-'+b.id
    let edge=edges.get(id)
    if(!edge){
      edge={id,from:a.id,to:b.id,label:'Imports',evidence:[],detail:''}
      edges.set(id,edge)
    }
    edge.detail+=(edge.detail?'\n':'')+dep.from+' imports '+dep.to+'.'
    edge.evidence=unique([...edge.evidence,...dep.evidenceIds])
  }
  if(architecture || !bundles.size) paths.forEach(ensure)
  // A manifest entry provides a source-backed relationship only if the exact script
  // references an inspected entry point. Keep these launch relationships out of imports.
  if(architecture) {
    for(const path of paths.filter(p=>/(^|\/)package\.json$/.test(p))) {
      const manifest=ensure(path)
      const cwd=path.slice(0,-'package.json'.length)
      for(const entry of entries.filter(p=>p.startsWith(cwd))) {
        const file=entry.slice(cwd.length)
        const ref=graph.sources.find(s=>s.path===path&&s.excerpt.split('\n').some(l=>{
          const match=l.match(/"[^"]+"\s*:\s*"node\s+(?:\.\/)?([^\s"]+)/)
          return match?.[1]===file
        }))
        if(!ref)continue
        const dest=ensure(entry)
        const id=manifest.id+'-'+dest.id
        if(manifest===dest||edges.has(id))continue
        edges.set(id,{id, from:manifest.id,to:dest.id,label:'Starts',detail:path+' starts '+entry+' with Node.js.',evidence:[ref.id]})
      }
    }
    const cli=graph.sources.find(s=>s.path==='src/cli.js'&&s.excerpt.includes('readFileSync(process.argv[2]'))
    const command=graph.sources.find(s=>s.path==='package.json'&&s.excerpt.includes('node src/cli.js examples/guests.csv'))
    if(cli&&command&&files.has('examples/guests.csv')) {
      const a=ensure(cli.path),b=ensure('examples/guests.csv'),id=a.id+'-'+b.id
      edges.set(id,{id,from:a.id,to:b.id,label:'Reads',detail:'The demo script passes examples/guests.csv to the CLI. The CLI reads that file from its first argument.',evidence:[command.id,cli.id]})
    }
  }
  graph.nodes=[...bundles.values()]
  graph.links=[...edges.values()]
  for(const n of graph.nodes) {
    if(architecture) {
      const files=n.members||[]
      const entry=files.filter(f=>entries.includes(f))
      n.description=files.length+(n.kind==='library'?' imported module':' inspected file')+(files.length===1?'':'s')+'.'+(entry.length?' Entry points include '+entry.join(', ')+'.':'')
    }
  }
  graph.context=architecture?'Each component groups related files. Select a component to inspect its files and connections.':'Only imports with source evidence are connected. An import does not establish execution order.'
  graph.basis=architecture?'Inspected files':'Source imports'
  graph.legend=architecture?'Arrows point to the component being used':'Importer points to its dependency'
}

export function buildGraph(tour:Tour,target:Target,mode:Mode='flow',alt=false,row=2):Graph {
  const g:Graph={title:tour.name+' / '+modes[mode],commit:tour.sha,mode,nodes:[],links:[],trace:[],sources:tour.evidence,
    legend:mode==='data'?'Arrows follow data between operations':'Arrows follow the next operation',basis:'',context:''}
  if(mode==='dependencies'||mode==='architecture') structure(g,target)
  else if(tour.sample) sample(g,target,alt,row)
  else conceptual(g,target)
  const ids=new Set(g.nodes.map(n=>n.id))
  const refs=new Set(g.sources.map(s=>s.id))
  for(const node of g.nodes) node.evidence=node.evidence.filter(id=>refs.has(id))
  for(const edge of g.links){
    edge.evidence=edge.evidence.filter(id=>refs.has(id))
    if(!ids.has(edge.from)||!ids.has(edge.to)||(!edge.inferred&&!edge.evidence.length)) throw new Error('Missing reference in workflow map.')
  }
  return g
}

export function traced(graph:Graph) {
  const nodes=graph.nodes.filter(n=>graph.trace.includes(n.id))
  const links=graph.links.filter(l=>graph.trace[graph.trace.indexOf(l.from)+1]===l.to && graph.trace.includes(l.from))
  return {...graph,nodes,links}
}

// A local projection keeps shared imports and cycles legible without confusing them with call order.
export type Direction = 'all'|'in'|'out'
export function neighborhood(graph:Graph, focus:string, direction:Direction='all'):Graph {
  const center=graph.nodes.find(n=>n.id===focus) || graph.nodes[0]
  if(!center) return graph
  const incoming=graph.links.filter(e=>e.to===center.id && direction!=='out')
  const outgoing=graph.links.filter(e=>e.from===center.id && direction!=='in')
  const back=new Set(incoming.map(e=>e.from))
  const forward=new Set(outgoing.map(e=>e.to))
  const isolated=!incoming.length&&!outgoing.length&&direction==='all'&&!graph.links.length
  const nodes=graph.nodes.filter(n=>n===center||back.has(n.id)||forward.has(n.id)||isolated)
    .map((n,i)=>({...n,level:isolated ? i%3 : n===center?1:back.has(n.id)?0:2}))
  return {...graph,nodes,links:[...incoming,...outgoing]}
}

// Keep the center fixed, paging large neighborhoods without editing the source graph.
export function pageOf(graph:Graph, focus:string, page:number, capacity:number) {
  const center=graph.nodes.find(n=>n.id===focus)||graph.nodes[0]
  const groups=[0,1,2].map(level=>graph.nodes.filter(n=>n!==center&&n.level===level))
  const pages=Math.max(1,...groups.map(group=>Math.ceil(group.length/capacity)))
  const row=page%pages
  if(pages===1)return {part:graph,pages,row}
  const keep=new Set([center.id])
  for(const group of groups){
    const start=group.length>capacity?row*capacity:0
    group.slice(start,start+capacity).forEach(n=>keep.add(n.id))
  }
  const nodes=graph.nodes.filter(n=>keep.has(n.id))
  const links=graph.links.filter(l=>keep.has(l.from)&&keep.has(l.to))
  return {part:{...graph,nodes,links},pages,row}
}

// Nodes reachable in both directions belong to the selected strongly connected component.
export function cycleAt(graph:Graph,id:string) {
  const visit=(from:'from'|'to')=>{
    const to=from==='from'?'to':'from'
    const seen=new Set([id])
    for(const here of seen)for(const edge of graph.links)if(edge[from]===here)seen.add(edge[to])
    return seen
  }
  const forward=visit('from'),back=visit('to')
  return graph.nodes.filter(n=>forward.has(n.id)&&back.has(n.id))
}
