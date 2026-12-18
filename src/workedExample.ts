import type {Target,Tour} from './types.ts'
import {valueTrace} from './analysis/valueTrace.ts'

// Use the two reviewed CSV fixtures only. No project code is evaluated.
export function workedExample(tour:Tour,target:Target,alt:boolean) {
  const byId=new Map(tour.evidence.map(e=>[e.id,e]))
  const step=(name:string)=>target.steps.find(s=>s.id===name)?.evidenceIds||[]
  if(tour.sample&&target.id==='rostertrim'){
    const path=alt?'examples/distinct.csv':'examples/guests.csv'
    const csv=step('read').map(id=>byId.get(id)).find(e=>e?.path===path)
    if(!csv)return
    const seen=new Map<string,number>()
    const rows=csv.excerpt.split(/\r?\n/).slice(1).filter(Boolean).map((raw,i)=>{
      const [name,email]=raw.split(',')
      const key=email.trim().toLowerCase()
      const first=seen.get(key)
      if(!first)seen.set(key,i+1)
      const kept=seen.size
      return {name,email,key,first,kept,duplicates:i+1-kept,
        decision:first?'Skip this row. Its key matches row '+first+'.':'Keep the original row. This key is new.',
        evidenceIds:step(first?'skip':'keep')}
    })
    return {kind:'guests' as const,source:csv.id,rows}
  }
  const example=target.overview?.find(b=>b.title==='Inputs and outputs')
  const sources=[...step('action'),...(target.connections||[]).map(c=>c.evidenceIds[1])]
  for(const id of sources) {
    const source=byId.get(id)
    if(!source)continue
    const trace=valueTrace(source,example?.text)
    if(trace)return {kind:'text' as const,source:id,...trace,
      evidenceIds:[id,...(trace.basis==='documented'?example?.evidenceIds||[]:[])]}
  }
}
