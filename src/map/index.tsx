'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, ClipboardList, Download, FileCode2, Film, List, Maximize2, Mic2, Minimize2, Pause, Play, RotateCcw, Search, SkipBack, SkipForward, Workflow, X } from 'lucide-react'
import type { ToolProps } from '../types'
import { buildGraph, cycleAt, modes, neighborhood, pageOf, rowsFor, traced, unique, type Direction, type Graph, type Mode } from './graph'
import Canvas from './Canvas'
import { saveMap, type Output } from './exports'
import './map.css'

export { overviewMermaid, overviewSVG } from './exports'

type Panel = 'search'|'outline'|'download'|null
const formats:Record<Output,string>={svg:'SVG',png:'PNG',pdf:'PDF',mmd:'Mermaid'}
const directions:Record<Direction,string>={all:'Both directions',out:'Imports',in:'Used by'}

function Sources({graph,ids,open}:{graph:Graph;ids:string[];open:(id:string)=>void}) {
  const refs=ids.map(id=>graph.sources.find(e=>e.id===id)).filter(e=>!!e)
  if(!refs.length) return null
  return <details className="wm-more">
    <summary><FileCode2 size={15}/>Source lines ({refs.length})<ChevronDown size={15}/></summary>
    <div className="wm-ref-list">
      {refs.map(e=><button type="button" key={e.id} onClick={()=>open(e.id)}>
        <span>{e.path}</span><span>L{e.startLine}{e.startLine===e.endLine?'':'–'+e.endLine}</span>
      </button>)}
    </div>
  </details>
}

export default function WorkflowMap({tour,target,alt,setAlt,stepId,selectStep,navigate,showSource,notify}:ToolProps) {
  const [mode,setMode]=useState<Mode>('flow')
  const [index,setIndex]=useState((stepId==='keep'&&!alt)||stepId==='normalize'?0:2)
  const [linkId,setLinkId]=useState<string>()
  const [focus,setFocus]=useState('')
  const [page,setPage]=useState(0)
  const [capacity,setCapacity]=useState(4)
  const [picked,setPicked]=useState('')
  const [direction,setDirection]=useState<Direction>('all')
  const [playing,setPlay]=useState(false)
  const [panel,setPanel]=useState<Panel>(null)
  const [query,setQuery]=useState('')
  const [full,setFull]=useState(false)
  const [onlyPath,setOnlyPath]=useState(false)
  const [saving,setSaving]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const root=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const internalStep=useRef(stepId)
  function chooseStep(next:string) {
    internalStep.current=next
    selectStep(next)
  }
  const isWalk=mode==='flow'||mode==='data'
  const sample=isWalk&&tour.sample
  const graph=useMemo(()=>buildGraph(tour,target,mode,alt,index),[tour,target,mode,alt,index])
  const center=graph.nodes.find(v=>v.id===focus) || graph.nodes[0]
  const {part:view,pages,row}=useMemo(()=>isWalk ? {part:graph,pages:1,row:0} : pageOf(neighborhood(graph,focus,direction),focus,page,capacity),[graph,isWalk,focus,direction,page,capacity])
  const cycle=useMemo(()=>!isWalk&&center?cycleAt(graph,center.id):[],[graph,isWalk,center])
  const current=view.nodes.find(n=>n.id===(isWalk?stepId:picked)) || center
  const edge=view.links.find(l=>l.id===linkId&&l.to===current?.id)
  const source=edge?.evidence || current?.evidence || []
  const position=graph.trace.indexOf(current?.id)
  const last=position===graph.trace.length-1
  const offPath=sample&&(position===-1||!!edge&&graph.trace[position-1]!==edge.from)
  const incoming=graph.links.filter(l=>l.to===current?.id)
  const outgoing=graph.links.filter(l=>l.from===current?.id)
  const label=(id:string)=>graph.nodes.find(n=>n.id===id)?.label
  const entries=graph.nodes.filter(n=>n.level===0&&!!n.step)
  const totals=sample?graph.nodes.find(n=>n.id==='summary')?.after:null
  const symbols=unique(graph.sources.filter(e=>source.includes(e.id)).flatMap(e=>
    [...e.excerpt.matchAll(/(?:^|\s)(?:function|class|def)\s+([\w$]+)/g)].map(m=>m[1])))
  const short=graph.nodes.length>1&&graph.nodes.length>view.nodes.length

  useEffect(()=>{
    const el=root.current
    if(!el)return
    const measure=()=>setCapacity(el.clientWidth<702?2:4)
    const observer=new ResizeObserver(measure)
    observer.observe(el);measure()
    return ()=>observer.disconnect()
  },[full])
  useEffect(()=>{
    // A guide link or another tab can select a step while the map is in a structural view.
    if(!stepId||internalStep.current===stepId)return
    internalStep.current=stepId
    setPlay(false);setMode('flow');setLinkId(undefined);setPanel(null)
    if(tour.sample&&((stepId==='keep'&&!alt)||stepId==='normalize'))setIndex(0)
    if(tour.sample&&stepId==='skip')setIndex(2)
  },[stepId,tour.sample,alt])
  useEffect(()=>{
    if(!full)return
    const modal=dialog.current
    const prev=document.body.style.overflow
    document.body.style.overflow='hidden'
    modal?.showModal()
    return ()=>{
      modal?.close()
      document.body.style.overflow=prev
      trigger.current?.focus({preventScroll:true})
    }
  },[full])
  useEffect(()=>{if(panel==='search')search.current?.focus()},[panel])
  useEffect(()=>{
    if(!playing)return
    if(last){setPlay(false);return}
    const timer=window.setTimeout(()=>{
      const id=graph.trace[position+1]
      if(id) {setLinkId(undefined);internalStep.current=id;selectStep(id)}
      else setPlay(false)
    },2400)
    return ()=>window.clearTimeout(timer)
  },[playing,position,last,graph,selectStep])

  const setView=(next:Mode)=>{
    setPlay(false);setMode(next);setPanel(null);setLinkId(undefined)
    setFocus('');setPicked('');setDirection('all');setPage(0)
  }
  const togglePanel=(next:Panel)=>{
    setPanel(panel===next?null:next);setQuery('');setPlay(false)
  }
  const select=(id:string,link?:string)=>{
    setPlay(false);setLinkId(link)
    if(isWalk) {
      chooseStep(id)
    } else {
      setPicked(id)
      if(!view.nodes.some(n=>n.id===id)) {setFocus(id);setDirection('all');setPage(0)}
    }
  }
  const relocate=(id:string)=>{
    setFocus(id);setPicked(id);setLinkId(undefined);setDirection('all');setPage(0)
  }
  const advance=(delta:number)=>{
    const id=graph.trace[Math.max(0,Math.min(graph.trace.length-1,position+delta))]
    if(id)select(id)
  }
  const start=()=>{
    if(playing) return setPlay(false)
    if(last||position<0)chooseStep(graph.trace[0])
    setLinkId(undefined);setPlay(true)
  }
  const chooseRow=(i:number)=>{
    setPlay(false);setLinkId(undefined);setIndex(i)
    chooseStep('decide')
  }
  const reset=()=>{
    setPanel(null);setPlay(false);setLinkId(undefined)
    if(isWalk)chooseStep(entries[0]?.id||graph.trace[0])
    else relocate(graph.nodes[0]?.id||'')
  }
  const changeInput=()=>{
    setPlay(false);setLinkId(undefined);setAlt(!alt);setIndex(2)
    chooseStep('decide')
  }
  const openRef=(id:string)=>{
    setPlay(false);setFull(false);showSource(id)
  }
  const jump=(where:'video'|'presenter')=>{
    setPlay(false);setFull(false);navigate(where,current?.step)
  }
  const download=async (format:Output)=>{
    setSaving(true)
    try{
      await saveMap(isWalk&&onlyPath?traced(graph):graph,format)
      setPanel(null)
    }catch{notify('Could not export the diagram. Try SVG or Mermaid.')}
    finally{setSaving(false)}
  }
  const matches=graph.nodes.filter(n=>[n.label,n.description,n.before,n.after,...(n.members||[])].join(' ').toLowerCase().includes(query.toLowerCase()))
  const renderConnections=(title:string,ids:string[])=>ids.length>0&&<div className="wm-connection"><span>{title}</span>
    {unique(ids).map(id=><button type="button" key={id} onClick={()=>select(id)}>{label(id)}</button>)}
  </div>
  const content=<div className={'wm'+(full?' wm-full':'')} ref={root} onKeyDown={e=>{
    if(e.key==='Escape'&&panel){e.preventDefault();e.stopPropagation();setPanel(null)}
  }}>
    <header className="wm-title">
      <h2><Workflow size={22}/>Workflow Map</h2>
      <div>
        <button type="button" className="wm-flat" onClick={()=>togglePanel('download')} aria-expanded={panel==='download'} aria-label="Export map" title="Export map"><Download size={16}/><span>Export map</span></button>
        <button type="button" className="wm-btn" ref={trigger} onClick={()=>setFull(v=>!v)} title={full?'Exit full screen':'Explore full screen'} aria-label={full?'Exit full screen':'Explore full screen'}>
          {full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}<span>{full?'Exit full screen':'Explore full screen'}</span>
        </button>
      </div>
    </header>

    <div className="wm-body">
      <div className="wm-bar">
        <nav aria-label="Diagram views">
          {(Object.keys(modes) as Mode[]).map(v=><button type="button" key={v} onClick={()=>setView(v)} aria-pressed={mode===v}>{modes[v]}</button>)}
        </nav>
        <div className="wm-tools">
          <button type="button" title="Search map" aria-label="Search map" aria-expanded={panel==='search'} onClick={()=>togglePanel('search')}><Search size={17}/></button>
          <button type="button" title="Text outline" aria-label="Text outline" aria-expanded={panel==='outline'} onClick={()=>togglePanel('outline')}><List size={19}/></button>
        </div>
      </div>
      {panel&&<div className="wm-panel">
        <div className="wm-panel-title">
          <strong>{panel==='download'?'Export diagram':panel==='search'?'Search diagram':'Text outline'}</strong>
          <button type="button" title="Close panel" aria-label="Close panel" onClick={()=>setPanel(null)}><X size={17}/></button>
        </div>
        {panel==='download'?<div className="wm-formats">
          {isWalk&&<label className="wm-select">
            <select aria-label="Export scope" value={onlyPath?'path':'graph'} onChange={e=>setOnlyPath(e.target.value==='path')}>
              <option value="graph">Full graph</option><option value="path">Selected path</option>
            </select><ChevronDown size={15}/>
          </label>}
          {(Object.keys(formats) as Output[]).map(f=><button type="button" key={f} disabled={saving} className="wm-btn" onClick={()=>download(f)}>{formats[f]}</button>)}
        </div>:<>
          {panel==='search'&&<input ref={search} type="search" placeholder="Search steps and files" aria-label="Search steps and files" value={query} onChange={e=>setQuery(e.target.value)}/>}
          <div className="wm-results">
            {matches.map(n=><button type="button" key={n.id} aria-pressed={current?.id===n.id} onClick={()=>{select(n.id);if(panel==='search')setPanel(null)}}>
              <span>{n.label}</span><span>{n.description}</span>{current?.id===n.id&&<Check size={16}/>}
            </button>)}
            {!matches.length&&<p>No matching steps or files.</p>}
          </div>
        </>}
      </div>}

      {sample&&<div className="wm-inputs">
        <label className="wm-select">
          <select aria-label="Follow a CSV row" value={index} onChange={e=>chooseRow(Number(e.target.value))}>
            {rowsFor(alt).map((value,i)=><option key={i} value={i}>Row {i+1} · {value.trim()}</option>)}
          </select>
          <ChevronDown size={16}/>
        </label>
        <button type="button" className="wm-switch" role="switch" aria-checked={alt} onClick={changeInput} aria-label="Change final email to ava2@example.org">
          <i/>{alt?'Using ava2@example.org':'Try ava2@example.org'}
        </button>
        <span className="wm-total" aria-live="polite">{totals}</span>
      </div>}
      {!isWalk&&!!graph.nodes.length&&<div className="wm-inputs wm-focus">
        <label className="wm-select">
          <select aria-label={mode==='architecture'?'Focus component':'Focus dependency'} value={center.id} onChange={e=>relocate(e.target.value)}>
            {graph.nodes.map(n=><option key={n.id} value={n.id}>{mode==='architecture'?n.label:n.description}</option>)}
          </select>
          <ChevronDown size={16}/>
        </label>
        <label className="wm-select">
          <select aria-label="Connection direction" value={direction} onChange={e=>{setDirection(e.target.value as Direction);setPage(0);setPicked(center.id);setLinkId(undefined)}}>
            {(Object.keys(directions) as Direction[]).map(d=><option key={d} value={d}>{mode==='architecture'&&d==='out'?'Uses':directions[d]}</option>)}
          </select>
          <ChevronDown size={16}/>
        </label>
        {pages>1&&<div className="wm-transport">
          <button type="button" aria-label="Previous connections" disabled={row===0} onClick={()=>{setPage(row-1);setPicked(center.id);setLinkId(undefined)}}><SkipBack size={15}/></button>
          <span>Group {row+1} / {pages}</span>
          <button type="button" aria-label="More connections" disabled={row+1===pages} onClick={()=>{setPage(row+1);setPicked(center.id);setLinkId(undefined)}}><SkipForward size={15}/></button>
        </div>}
        {short&&<span className="wm-total">Showing {view.nodes.length} of {graph.nodes.length}</span>}
      </div>}
      {current?<Canvas key={mode} graph={view} active={current.id} edge={edge?.id} full={full} playing={playing} select={select} move={advance} reset={reset}/>:<p className="wm-empty">No supported connections were found in the inspected files.</p>}
      {isWalk&&graph.trace.length>1&&<div className="wm-playback">
        <button type="button" className="wm-play" onClick={start}>
          {playing?<Pause size={15} fill="currentColor"/>:last?<RotateCcw size={15}/>:<Play size={15} fill="currentColor"/>}
          {playing?'Pause':last?'Replay':'Play example'}
        </button>
        <div className="wm-transport">
          <button type="button" title="Previous step" aria-label="Previous step" disabled={position<=0} onClick={()=>advance(-1)}><SkipBack size={16}/></button>
          <span>{position<0?'–':position+1} / {graph.trace.length}</span>
          <button type="button" title="Next step" aria-label="Next step" disabled={last} onClick={()=>advance(1)}><SkipForward size={16}/></button>
        </div>
        <div className="wm-progress">
          {graph.trace.map((id,i)=><button type="button" title={label(id)} key={id} aria-label={'Go to '+label(id)} aria-pressed={i===position} data-done={i<=position} onClick={()=>select(id)}/>)}
        </div>
      </div>}
      {current&&<div className="wm-detail">
        <div className="wm-explanation" aria-live="polite" aria-atomic="true">
          <div className="wm-kicker">{offPath?'Branch not taken':graph.basis}{graph.links.some(l=>l.inferred)&&<span>Inferred</span>}
            {tour.read<tour.total&&!tour.sample&&<span>Partial coverage</span>}
          </div>
          <h3>{edge?label(edge.from)+' · '+edge.label+' · '+label(edge.to):current.label}</h3>
          <p>{edge?.detail||current.description}</p>
          {edge?.condition&&<p>{edge.condition}</p>}
          {!sample&&<p className="wm-disclaimer">{graph.context}</p>}
        </div>
        {isWalk&&!offPath&&(current.before||current.after)&&<div className="wm-data">
          <div><span>{edge?'From':'Input'}</span><code>{edge?graph.nodes.find(n=>n.id===edge.from)?.after:current.before}</code></div>
          <div><span>{edge?'To':'Result'}</span><code>{current.after}</code></div>
        </div>}
        <div className="wm-actions">
          {source[0]&&<button type="button" className="wm-btn" onClick={()=>openRef(source[0])}><BookOpen size={15}/>View source</button>}
          {current.step&&!offPath&&<>
            <button type="button" className="wm-flat" onClick={()=>jump('video')}><Film size={15}/>Watch this step</button>
            <button type="button" className="wm-flat" onClick={()=>jump('presenter')}><Mic2 size={15}/>Present this step</button>
          </>}
          {!isWalk&&current.id!==center.id&&<button type="button" className="wm-btn" onClick={()=>relocate(current.id)}>Explore connections</button>}
          {offPath&&<button type="button" className="wm-btn" onClick={()=>{
            const skipped=current.id==='skip'||edge?.from==='skip'
            if(skipped&&alt)setAlt(false)
            setIndex(skipped?2:0);setLinkId(undefined)
          }}>Follow this branch</button>}
        </div>
        <div className="wm-links">
          <details className="wm-more" key={'links'+current.id}>
            <summary><ClipboardList size={15}/>Connections{current.members?.length?' and files':''}<ChevronDown size={15}/></summary>
            {renderConnections(isWalk?'Previous':'Used by',incoming.map(l=>l.from))}
            {renderConnections(isWalk?'Next':mode==='architecture'?'Uses':'Imports',outgoing.map(l=>l.to))}
            {!incoming.length&&!outgoing.length&&<p>There are no supported connections to this node in the inspected files.</p>}
            {!!symbols.length&&<div className="wm-connection"><span>Symbols</span>{symbols.map(s=><code key={s}>{s}</code>)}</div>}
            {current.members?.map(file=>{
              const ref=tour.evidence.find(e=>e.path===file)
              return <div className="wm-connection" key={file}>{ref?<button type="button" onClick={()=>openRef(ref.id)}>{file}</button>:<code>{file}</code>}</div>
            })}
          </details>
          {cycle.length>1&&<details className="wm-more">
            <summary><RotateCcw size={15}/>Import cycle ({cycle.length})<ChevronDown size={15}/></summary>
            <p>Each of these components can reach the others through a chain of imports.</p>
            <div className="wm-connection">
              {cycle.map(n=><button key={n.id} type="button" onClick={()=>relocate(n.id)}>{n.label}</button>)}
            </div>
          </details>}
          <Sources graph={graph} ids={source} open={openRef}/>
        </div>
      </div>}
    </div>
  </div>
  return <section id="workflow-map" aria-label="Workflow Map" className="wm-root">
    {!full&&content}
    <dialog ref={dialog} className="wm-dialog" aria-label="Explore workflow map" onCancel={e=>{e.preventDefault();setFull(false)}}>
      {full&&content}
    </dialog>
  </section>
}
