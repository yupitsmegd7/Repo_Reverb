import {analyze,validateUrl} from './analysis'
import type {Tour,Tab,Settings} from './types'

export const defaults:Settings={audience:'Classmates',tone:'Conversational',aspect:'landscape',length:300,videoLength:60}
export type PageState={id:string;tab:Tab;alt:boolean;target:string;step:string;story?:string}
export function tourPath(id:string,tab:Tab,story=''){
  return '#tour/'+encodeURIComponent(id)+'/'+tab+(tab==='guide'&&story?'/read/'+encodeURIComponent(story):'')
}
export const initialView:PageState={id:'',tab:'guide',alt:false,target:'',step:''}
export function read<T>(key:string,other:T):T{
  try {return JSON.parse(sessionStorage.getItem('rt:'+key)||'null')??other} catch{return other}
}
export function write(key:string,value:unknown){
  try{if(value===null)sessionStorage.removeItem('rt:'+key);else sessionStorage.setItem('rt:'+key,JSON.stringify(value));return true}catch{return false}
}

type Ticket={id:string;token:string}
const api=(process.env.NEXT_PUBLIC_REPO_REVERB_API ?? process.env.NEXT_PUBLIC_REPO_TOUR_API ?? '').replace(/\/+$/,'')
async function removeTicket(ticket:Ticket){
  if(api) await fetch(api+'/tours/'+encodeURIComponent(ticket.id),{method:'DELETE',redirect:'error',headers:{Authorization:'Bearer '+ticket.token}}).catch(()=>{})
}
export function forget(tourId:string){
  const ticket=read<Ticket|null>('ticket-'+tourId,null)
  if(ticket){void removeTicket(ticket);write('ticket-'+tourId,null)}
  for(const k of Object.keys(sessionStorage))if(k.startsWith('repo-tour:presenter:'+tourId+':'))sessionStorage.removeItem(k)
  void import('./studio/jobs').then(({forgetVideo})=>forgetVideo(tourId))
}
export async function create(url:string,progress:(s:string)=>void,signal:AbortSignal):Promise<Tour>{
  if(!validateUrl(url))throw new Error('Enter a public repository URL like https://github.com/owner/repo.')
  if(!api)return await analyze(url,progress,signal)
  const base=api+'/tours'
  const send=async(path:string,options:RequestInit)=>{
    const res=await fetch(base+path,{...options,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])})
    if(!res.ok)throw new Error((await res.json().catch(()=>({}))).detail||'The analysis worker is unavailable.')
    return res.json()
  }
  const pending=read<{url:string;ticket:Ticket}|null>('queued',null)
  const ticket:Ticket=pending?.url===url?pending.ticket:await send('',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({url})})
  write('queued',{url,ticket})
  const cancelled=()=>{void removeTicket(ticket)}
  signal.addEventListener('abort',cancelled,{once:true})
  try{
    for(let i=0;i<240;i++){
      const state=await send('/'+encodeURIComponent(ticket.id),{headers:{Authorization:'Bearer '+ticket.token}})
      if(state.status==='ready'&&state.tour){
        write('ticket-'+state.tour.id,ticket)
        return state.tour as Tour
      }
      if(['failed','cancelled'].includes(state.status))throw new Error(state.message||'Analysis stopped.')
      progress(state.message||'Checking files')
      await new Promise(r=>setTimeout(r,950))
    }
    throw new Error('The analysis timed out. Check your worker and retry.')
  }finally{
    signal.removeEventListener('abort',cancelled);write('queued',null)
  }
}
