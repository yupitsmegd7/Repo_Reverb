'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Box,Trash2,X,GitBranch,FolderClock} from 'lucide-react'
import Home,{How} from '../Home'
import Dialog from '../Dialog'
import Workspace from '../Workspace'
import {sampleTour,validateUrl} from '../analysis'
import {defaults,initialView,read,write,create,forget,tourPath,type PageState} from '../session'
import type {Settings,Tour,Tab} from '../types'

export default function App(){
  const [settings,setSettings]=useState<Settings>(defaults)
  const [screen,setScreen]=useState<PageState>(initialView)
  const [list,setList]=useState<Tour[]>([])
  const [progress,report]=useState(''),[error,fail]=useState(''),[url,setURL]=useState('')
  const [toast,setToast]=useState(''),[modal,open]=useState(''),[remove,confirm]=useState('')
  const task=useRef<AbortController|null>(null),timer=useRef<number>(0)
  const notify=useCallback((s:string)=>{setToast(s);clearTimeout(timer.current);timer.current=window.setTimeout(()=>setToast(''),3900)},[])
  const tour=list.find(t=>t.id===screen.id)
  const modify=(patch:Partial<Settings>)=>{
    const updated={...settings,...patch};setSettings(updated);write('settings',updated)
  }
  const close=()=>{open('');confirm('')}
  const show=(next:PageState,mode:'push'|'replace'|'stay'='push')=>{
    setScreen(next);close()
    if(mode!=='stay'){
      const hash=next.id?tourPath(next.id,next.tab,next.story):location.pathname
      window.history[mode==='push'?'pushState':'replaceState']({rt:next},'',hash)
      window.scrollTo(0,0)
    }
    write('screen',next)
  }
  const leave=()=>{task.current?.abort();task.current=null;write('pending',null);report('');fail('');show(initialView)}
  function save(items:Tour[]){
    setList(items)
    if(!write('tours',items))notify('This tab is out of storage. Export the guide before refreshing.')
  }
  function openTour(t:Tour,tab:Tab='guide',step='',alt=false,items=list){
    task.current?.abort();task.current=null;write('pending',null);report('');fail('')
    save([t,...items.filter(p=>p.id!==t.id)])
    show({id:t.id,tab,target:t.targets[0].id,step,alt})
  }
  function sample(tab:Tab='guide',step='',alt=false){openTour(sampleTour(),tab,step,alt)}
  async function run(input:string,items=list){
    setURL(input);fail('')
    if(!validateUrl(input)){fail('Enter a public GitHub repository link, such as https://github.com/owner/repo.');return}
    task.current?.abort()
    const controller=new AbortController()
    task.current=controller
    const {signal}=controller
    report('Resolving the GitHub revision…');write('pending',input)
    try{
      const t=await create(input,s=>{if(!signal.aborted)report(s)},signal)
      if(!signal.aborted)openTour(t,'guide','',false,items)
    }catch(e){
      if(!signal.aborted){
        report('');write('pending',null)
        fail(e instanceof Error?e.message:'Analysis failed. Check your connection and try again.')
      }
    }
  }
  useEffect(()=>{
    const items=read<Tour[]>('tours',[]).map(t=>t.sample&&!t.targets[0]?.connections?sampleTour():t)
    setList(items);setSettings(read('settings',defaults))
    const parse=()=>{
      const parts=location.hash.split('/')
      const saved=read('screen',initialView)
      const id=parts[0]==='#tour'?parts[1]:''
      let t=read<Tour[]>('tours',[]).find(t=>encodeURIComponent(t.id)===id)
      if(!t&&id==='sample'){
        t=sampleTour()
        save([t,...read<Tour[]>('tours',[]).filter(other=>other.id!=='sample')])
      }
      const tab=parts[2]==='presenter'||parts[2]==='video'?parts[2]:'guide'
      const entry=window.history.state?.rt as PageState|undefined
      const story=tab==='guide'&&parts[3]==='read'&&/^[a-z0-9_-]+$/i.test(parts[4]||'')?parts[4]:''
      if(t){
        const matches=entry?.id===t.id&&entry.tab===tab&&(entry.story||'')===story
        const view=matches?entry:saved.id===t.id?saved:initialView
        setScreen({...view,id:t.id,tab,story,step:!story&&matches?entry.step:''})
      }
      else setScreen(initialView)
      close()
    }
    parse()
    const resume=read('pending','')
    const onTimer=window.setTimeout(()=>{if(resume)void run(resume,items)},40)
    window.addEventListener('popstate',parse)
    return ()=>{window.removeEventListener('popstate',parse);clearTimeout(onTimer);clearTimeout(timer.current)}
  },[])
  useEffect(()=>{
    const headline=screen.story&&document.querySelector('.article-page h1')?.textContent
    document.title=tour?(headline?headline+' · ':'')+tour.name+' · Repo Reverb':'Repo Reverb — Explore a GitHub repository'
  },[tour,screen.story,screen.tab,screen.target])
  return <>
    {tour?<Workspace key={tour.id} {...{tour,screen,settings,notify,leave,modify,show}} history={()=>open('history')}/>:
    <Home {...{settings,progress,error,notify,sample}} change={modify} clear={()=>fail('')} initial={url} history={()=>open('history')} how={()=>open('how')} submit={run} cancel={()=>{task.current?.abort();task.current=null;report('');write('pending',null)}}/>}
    {modal==='how'&&<Dialog title="How it works" close={close}><How/><button className="button primary" onClick={()=>sample()}>Try a sample repo</button></Dialog>}
    {modal==='history'&&<Dialog title="My tours" close={close}>
      {!list.length?<div className="empty-tours"><FolderClock size={38}/><h3>No tours yet</h3><p>Create a tour from a public link or explore RosterTrim to see how it works.</p><button className="button primary" onClick={()=>sample()}>Try a sample repo</button></div>:
      <><p className="subtle">Saved for this browser session.</p><div className="history-list">{list.map(t=><div key={t.id}>
        {remove===t.id?<><span>Delete {t.name} and its edits?</span><button className="button" onClick={()=>{forget(t.id);save(list.filter(item=>item.id!==t.id));confirm('');if(tour?.id===t.id)leave()}}>Delete</button><button className="icon-btn" aria-label="Keep tour" onClick={()=>confirm('')}><X size={17}/></button></>:
        <><button className="reopen" onClick={()=>openTour(t)}>{t.sample?<Box size={19}/>:<GitBranch size={19}/>}<span>{t.owner} / {t.name}<small>{t.sha.slice(0,7)} · {t.read} files · {new Date(t.createdAt).toLocaleDateString()}</small></span></button>
        <button className="icon-btn" onClick={()=>confirm(t.id)} aria-label={'Delete '+t.name}><Trash2 size={17}/></button></>}
      </div>)}</div></>}
    </Dialog>}
    {toast&&<div role="status" className="rt-toast">{toast}</div>}
  </>
}
