import type {Target, Tour, SetupStep} from '../types.ts'

export type Instruction=SetupStep & {heading?:string;location?:string}
export const labels={prepare:'Prerequisites',install:'Install',run:'Run',configure:'Configure',test:'Test',check:'Check',build:'Build',lint:'Lint',deploy:'Deploy'}
export const locationOf=(s:Instruction)=>s.location || (s.cwd==='.'?'Project root':s.cwd)
export const titleOf=(s:Instruction)=>s.heading || labels[s.phase]

// The clone and directory commands use validated GitHub metadata, never README text.
// Keep this separate from manifest steps, which are also used by the film and script.
export function setupPlan(tour:Tour,t:Target) {
  const steps:Instruction[]=[]
  const prepare=(heading:string,location:string,command:string|null,explanation:string)=>{
    steps.push({heading,location,command,explanation,phase:'prepare',cwd:location,shell:'Terminal',id:'rt-prep-'+steps.length,evidenceIds:[]})
  }
  if(tour.sample){
    prepare('Open the sample','Extracted ZIP','cd fixture','Download and extract RosterTrim.zip, then open a terminal in the folder containing fixture. Use Node.js 20 or newer and npm.')
  }else if(/^[a-z0-9][a-z0-9-]{0,38}$/i.test(tour.owner)&&/^(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/i.test(tour.name)&&/^[\da-f]{40}$/i.test(tour.sha)){
    const folder='./'+tour.name
    prepare('Clone the repository','Parent folder','git clone --no-checkout https://github.com/'+tour.owner+'/'+tour.name+'.git '+folder,'Use Git in a folder where you want a fresh copy. The next steps select the exact revision reviewed here.')
    prepare('Open the repository','Parent folder','cd '+folder,'Enter the newly cloned folder.')
    prepare('Select the revision','Project root','git switch --detach '+tour.sha,'Check out the inspected commit. Create a branch before making changes you want to keep.')
  }
  let cwd='.'
  const safe=(path:string)=>path.split('/').every(segment=>/^(?!\.{1,2}$)[a-zA-Z0-9_@.-]+$/.test(segment))
  for(const s of t.setup){
    if(s.cwd!==cwd){
      const next=s.cwd
      const up=cwd==='.'?'./':'../'.repeat(cwd.split('/').length)
      const cmd=(cwd==='.'||safe(cwd))&&(next==='.'||safe(next))?'cd '+up+(next==='.'?'':next):null
      prepare('Change directory',cwd==='.'?'Project root':cwd,cmd,'Continue in '+(next==='.'?'the repository root':next+' inside the repository')+'.')
      cwd=next
    }
    steps.push(s)
  }
  return steps
}
