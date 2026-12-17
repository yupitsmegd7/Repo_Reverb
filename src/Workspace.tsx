import {useState,useEffect,useRef} from 'react'
import {ChevronRight,CodeXml,Download,ExternalLink,FileCode2,GitCommitHorizontal,History,PanelRight,Plus,SlidersHorizontal,X} from 'lucide-react'
import type{Tour,Settings,ToolProps,Tab} from './types'
import {Brand,TabBar,Customize} from './Home'
import type {PageState} from './session'
import Guide,{Exports,lineTag} from './Guide'
import Presenter from './presenter'
import VideoStudio,{prepareVideo} from './studio'
import Dialog from './Dialog'
import Excerpt from './Excerpt'
import './workspace.css'
import './journal.css'

interface WorkspaceProps{
  tour:Tour;screen:PageState;settings:Settings;notify:(s:string)=>void;leave:()=>void;history:()=>void;
  show:(s:PageState,mode?:'push'|'replace'|'stay')=>void;modify:(s:Partial<Settings>)=>void
}
export default function Workspace({tour,screen,settings,modify,notify,show,leave,history}:WorkspaceProps){
  const [source,selectSource]=useState(''),[modal,open]=useState('')
  const [step,selectStep]=useState(screen.step)
  const {tab,alt}=screen
  const target=tour.targets.find(t=>t.id===screen.target)??tour.targets[0]
  useEffect(()=>{prepareVideo(tour,target,settings,alt)},[tour,target,settings,alt])
  useEffect(()=>{
    selectStep(screen.step)
    if(tab==='guide'&&screen.step)requestAnimationFrame(()=>document.getElementById('workflow-map')?.scrollIntoView({block:'start'}))
  },[tab,screen.step,target.id])
  useEffect(()=>{
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))selectSource('')}
    window.addEventListener('keydown',esc)
    return ()=>window.removeEventListener('keydown',esc)
  },[])
  const navigate=(tab:Tab,step='')=>{
    selectStep(step);selectSource('')
    show({...screen,tab,step,story:''})
    if(tab==='guide'&&step)requestAnimationFrame(()=>document.getElementById('workflow-map')?.scrollIntoView({block:'start'}))
  }
  const readStory=(story='')=>{
    selectSource('')
    show({...screen,tab:'guide',step:'',story})
  }
  useEffect(()=>{selectSource('')},[screen.story,screen.tab,screen.target])
  const showSource=(id?:string)=>selectSource(id||tour.evidence[0]?.id||'')
  const p:ToolProps={tour,target,settings,updateSettings:modify,alt,setAlt:alt=>show({...screen,alt},'stay'),stepId:step,selectStep,navigate,showSource,notify}
  const close=()=>open('')
  return <div className={tab==='guide'?'work journal-open':'work'}>
    <header className="work-head">
      <div className="work-bounds">
        <div className="work-primary">
          <Brand onClick={leave}/><ChevronRight className="crumb" size={18}/>
          <div className="work-meta"><strong title={tour.owner+'/'+tour.name}>{tour.name}</strong><code><GitCommitHorizontal size={15}/>{tour.sha.slice(0,7)}</code><span>{tour.read} of {tour.total} files</span></div>
          <div className="work-right">
            <button className="button add-tour" onClick={leave} title="New tour" aria-label="New tour"><Plus size={17}/><span>New tour</span></button>
            <button className="icon-btn" onClick={history} title="My tours" aria-label="My tours"><History size={19}/></button>
            <button className="icon-btn" onClick={()=>open('custom')} title="Customize" aria-label="Customize"><SlidersHorizontal size={18}/></button>
            <button className="button primary" onClick={()=>open('export')} aria-label="Export guide"><Download size={16}/><span>Export guide</span></button>
          </div>
        </div>
        <div className="work-nav"><TabBar current={tab} change={id=>navigate(id)}/>
          <div className="work-tools">
            {tour.targets.length>1&&<select aria-label="Project target" value={target.id} onChange={e=>{selectSource('');show({...screen,target:e.target.value,step:'',story:''})}}>{tour.targets.map(t=><option value={t.id} key={t.id}>{t.name} · {t.cwd}</option>)}</select>}
            <button className="source-opener" aria-pressed={!!source} onClick={()=>source?selectSource(''):showSource()}><PanelRight size={17}/>Sources</button>
          </div>
        </div>
      </div>
    </header>
    <div className={'work-bounds workspace-body'+(source?' sources-active':'')}>
      <main className="work-main" key={target.id+'-'+tab}>{tab==='guide'?<Guide {...p} story={screen.story} readStory={readStory}/>:tab==='video'?<VideoStudio {...p}/>:<Presenter {...p}/>}</main>
      {source&&<Sources tour={tour} active={source} select={selectSource}/>}
    </div>
    {modal==='custom'&&<Dialog title="Customize tour" close={close}><Customize settings={settings} change={modify}/><button className="button primary" onClick={close}>Done</button></Dialog>}
    {modal==='export'&&<Dialog title="Export guide" close={close}><Exports p={p} close={close}/></Dialog>}
  </div>
}
function Sources({tour,active,select}:{tour:Tour;active:string;select:(s:string)=>void}){
  const [filter,set]=useState('')
  const item=tour.evidence.find(e=>e.id===active)??tour.evidence[0]
  const top=useRef<HTMLDivElement>(null)
  const closeButton=useRef<HTMLButtonElement>(null)
  const [mobile,narrow]=useState(false)
  const sheet=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const small=matchMedia('(max-width: 990px)')
    const update=()=>narrow(small.matches)
    update();small.addEventListener('change',update)
    return ()=>small.removeEventListener('change',update)
  },[])
  useEffect(()=>{
    const modal=sheet.current
    if(mobile)modal?.showModal()
    return ()=>modal?.close()
  },[mobile])
  useEffect(()=>{
    if(top.current)top.current.scrollTop=0
    closeButton.current?.focus({preventScroll:true})
    if(!mobile&&top.current&&top.current.getBoundingClientRect().bottom<100)top.current.scrollIntoView({block:'nearest'})
  },[active,mobile])
  if(!item)return null
  const panel=<div className="sources-inner" ref={top}>
    <div className="sources-head"><h2><CodeXml size={18}/>Sources</h2><button ref={closeButton} className="icon-btn" aria-label="Close sources" onClick={()=>select('')}><X size={19}/></button></div>
    <div className="source-current">
      <h3>{item.path}</h3>
      <small>{lineTag(item.startLine,item.endLine)} · {tour.sample?'Local fixture':tour.sha.slice(0,7)}</small>
      <Excerpt compact item={item}/>
      {!tour.sample&&<a href={item.permalink} target="_blank" rel="noreferrer">View on GitHub <ExternalLink size={14}/></a>}
    </div>
    <input type="search" value={filter} onChange={e=>set(e.currentTarget.value)} placeholder="Find a file or line" aria-label="Search sources"/>
    <div className="source-index">{tour.evidence.filter(e=>(e.path+' '+e.excerpt).toLowerCase().includes(filter.toLowerCase())).map(e=>
      <button className={active===e.id?'selected':''} onClick={()=>select(e.id)} key={e.id}><FileCode2 size={15}/><span>{e.path}</span><small>{lineTag(e.startLine,e.endLine)}</small></button>)}
    </div>
  </div>
  return mobile?<dialog ref={sheet} className="source-sheet" aria-label="Evidence" onCancel={()=>select('')} onClick={e=>{if(e.target===sheet.current)select('')}}>{panel}</dialog>:<aside>{panel}</aside>
}
