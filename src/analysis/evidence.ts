import type { Tour, Target } from '../types.ts'
import { connections } from './connections.ts'
import { analyzeAI } from './ai.ts'
import { buildOverview } from './overview.ts'
import type { Snapshot } from './github.ts'

export function begin(snapshot:Snapshot) {
  const {owner,name,sha,files,skipped,total,sample=false}=snapshot
  const paths=Object.keys(files)
  const lines:Record<string,string[]>=Object.fromEntries(paths.map(path=>[path,files[path].replace(/\n$/,'').split('\n')]))
  const url=sample?'':'https://github.com/'+owner+'/'+name
  const tour:Tour={owner,name,url,sample,sha,id:sample?'sample':owner+'-'+name+'-'+sha.slice(0,12),total,read:paths.length,skipped,
    createdAt:Date.now(),license:'Unspecified',targets:[],evidence:[]}
  const refs=new Map<string,string>()
  function cite(path:string, start:number|RegExp=1, length=1) {
    const list=lines[path]
    if(!list || !Array.isArray(list)) throw Error('Cannot cite a file outside the selected snapshot.')
    const startLine=typeof start==='number'?start:list.findIndex(line=>start.test(line))+1
    if(startLine<1 || startLine>list.length) throw Error('A source reference did not match the inspected revision.')
    const endLine=Math.min(startLine+length-1,list.length)
    const key=path+'#'+startLine+'-'+endLine
    const cached=refs.get(key)
    if(cached)return cached
    const id='e'+(tour.evidence.length+1)
    const permalink= sample ? '#source-'+id : url+'/blob/'+sha+'/'+path.split('/').map(encodeURIComponent).join('/')+'#L'+startLine+(startLine===endLine?'':'-L'+endLine)
    const excerpt=list.slice(startLine-1,endLine).map(l=>l.length>360?l.slice(0,357)+'…':l).join('\n')
    tour.evidence.push({id,path,sha,startLine,endLine,permalink,excerpt})
    refs.set(key,id)
    return id
  }
  return {files,paths,lines,tour,cite,scopes:new Map<string,string[]>()}
}
export type Context=ReturnType<typeof begin>

export function finish(ctx:Context) {
  // Keep the architecture view and the source panel complete even when a file
  // was read but did not contribute an executable step.
  const {tour,paths,cite,lines}=ctx
  for(const t of tour.targets){
    const scope=ctx.scopes.get(t.cwd) || paths.filter(path=>t.cwd==='.'||path.startsWith(t.cwd+'/'))
    t.overview=buildOverview(ctx,t,scope)
    t.ai=analyzeAI(ctx,t,scope)
    t.connections??=connections(ctx,t,scope)
  }
  for(const path of paths) if(!tour.evidence.some(e=>e.path===path)) cite(path,1,6)
  const keys=new Set(tour.evidence.map(e=>e.id))
  const assert=(ok:boolean)=>{if(!ok)throw Error('Unable to verify the analysis against this revision. Please retry.')}
  assert(tour.targets.length>0 && tour.evidence.length===keys.size)
  for(const e of tour.evidence)assert(e.sha===tour.sha && e.startLine>=1 && e.endLine>=e.startLine && e.endLine<=lines[e.path].length)
  for(const t of tour.targets){
    const claims=new Set(t.claims.map(c=>c.id))
    assert(claims.size===t.claims.length && t.steps.length>0 && new Set(t.steps.map(s=>s.id)).size===t.steps.length)
    assert(t.steps.every(s=>s.claimIds.every(id=>claims.has(id))))
    assert(t.entries.every(p=>paths.includes(p)))
    for(const obj of [...t.steps,...t.setup,...t.claims,...t.dependencies,...(t.connections||[]),...(t.overview||[]),...(t.ai?[t.ai,...t.ai.providers]:[])]) assert(obj.evidenceIds.every(id=>keys.has(id)))
    assert(t.setup.every(s=>!s.command || (s.evidenceIds.length>0 && !/[\n\r|;<>$&\x60]/.test(s.command))))
  }
  return tour
}

export function addDemo(t:Target,id:string,input:string,action:string,result:string,refs:string[],status:'illustrative'|'expected'='illustrative') {
  const claimIds=t.claims.filter(c=>c.evidenceIds.some(e=>refs.includes(e))).map(c=>c.id)
  t.steps.push({id,input,action,result,evidenceIds:refs,claimIds,status})
}

const jsImport=/(?:^|\s)(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)["']([\w@./:-]+)["']/
const pyImport=/^\s*(?:from|import)\s+([.\w]+)/
function localImport(from:string,raw:string,python:boolean,paths:string[]) {
  const stem=from.split('/').slice(0,-1)
  if(python) {
    const rel=raw.match(/^\.+/)?.[0].length||0
    const name=raw.slice(rel).replaceAll('.','/')
    const parent=rel?stem.slice(0,Math.max(0,stem.length-rel+1)).join('/'):''
    const module=[parent,name].filter(Boolean).join('/')
    return paths.find(x=>x===module+'.py'||x===module+'/__init__.py'||(!rel && x==='src/'+module+'.py')) || (rel?'':raw)
  }
  if(!raw.startsWith('.'))return raw
  for(const piece of raw.split('/')){
    if(piece==='.')continue
    if(piece==='..'){ if(!stem.length)return '';stem.pop() }
    else stem.push(piece)
  }
  const name=stem.join('/')
  return paths.find(p=>p===name || p.replace(/(?:\/index)?\.[cm]?[tj]sx?$/,'')===name || p.replace(/\.tsx?$/,'.js')===name) || ''
}

export function dependencies(ctx:Context,paths:string[]) {
  const result:Target['dependencies']=[]
  for(const from of paths) {
    const python=from.endsWith('.py')
    if(!python && !/\.[cm]?[tj]sx?$/.test(from)) continue
    let count=0
    for(const [i,line] of ctx.lines[from].entries()) {
      if(count>=6 || result.length>=36)break
      if(line.length>300 || /^\s*(?:\/\/|#|\/\*|\*)/.test(line))continue
      const raw=(python?pyImport:jsImport).exec(line)?.[1]
      if(!raw || raw.length>100)continue
      const to=localImport(from,raw,python,ctx.paths)
      if(to && !result.some(d=>d.from===from && d.to===to)) {
        result.push({from,to,evidenceIds:[ctx.cite(from,i+1)]});count++
      }
    }
  }
  return result
}
