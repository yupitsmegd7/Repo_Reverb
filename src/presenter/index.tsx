'use client'
import {useEffect, useMemo, useRef, useState} from 'react'
import {ChevronDown, Clipboard, CodeXml, Download, FileText, ListChecks, Monitor, Pencil, Play, Plus, RotateCcw, UserRound, Video} from 'lucide-react'
import type {Settings,ToolProps} from '../types'
import {buildPresentation, clock, cueSheet, speakingRate, timeScript, words} from './script'
import Rehearsal from './Rehearsal'
import './presenter.css'

type Edits=Record<string,string>
const lengths=[60,120,300,600] as const
const audiences:Settings['audience'][]=['Classmates','Interviewers','Hackathon judges','Engineers']
function readEdits(key:string):Edits {
  try{
    const saved=JSON.parse(sessionStorage.getItem(key) || '{}')
    return Object.fromEntries(Object.entries(saved).filter(([,v])=>typeof v==='string')) as Edits
  }catch{return {}}
}
function saveFile(name:string,content:string) {
  const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name.replace(/[^a-zA-Z0-9._-]/g,'-')+'.txt'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
}
export default function Presenter(props:ToolProps) {
  const {tour,target,settings,alt} = props
  const sessionKey='repo-tour:presenter:'+tour.id+':'+target.id
  return <ScriptPanel key={[sessionKey,settings.length,settings.audience,settings.tone,alt].join(':')} sessionKey={sessionKey} {...props}/>
}

function ScriptPanel({sessionKey,tour,target,settings,updateSettings,navigate,showSource,stepId,alt,notify}:ToolProps & {sessionKey:string}) {
  const {length,audience,tone}=settings
  const editKey=[sessionKey,length,audience,tone,alt].join(':')
  const talk=useMemo(()=>buildPresentation(tour,target,settings,alt),[tour,target,settings,alt])
  const [edits,setEdits]=useState(()=>readEdits(editKey))
  const [personal,setPersonal]=useState(()=>readEdits(sessionKey).personal || '')
  const [editing,setEditing]=useState('')
  const [draft,setDraft]=useState('')
  const [rehearsal,setRehearsal]=useState<number|null>(null)
  const [panel,setPanel]=useState('Script')
  const [fontSize,setFontSize]=useState(18)
  const [activeCue,setActiveCue]=useState(-1)
  const list=useRef<HTMLDivElement>(null)
  const filename=tour.name+'-'+length/60+'min'
  const [menu,setMenu]=useState(false)
  const downloadMenu=useRef<HTMLDivElement>(null)
  const current=useRef<HTMLElement>(null)
  const cues=useMemo(()=>{
    const all=talk.cues.map(cue=>({...cue,say:edits[cue.id]||cue.say}))
    if(personal.trim()) all.splice(1,0,{title:'Your contribution',id:'personal',say:personal.trim(),action:'Share your role in the project. Pause before returning to the example.',evidenceIds:[]})
    return timeScript(all)
  },[edits,talk,personal])
  const wordCount=cues.reduce((n,c)=>n+c.count,0)
  const seconds=cues.at(-1)?.end || 0
  const speech=cues.map(c=>c.say).join('\n\n')+'\n'
  const selected=stepId ? cues.findIndex(c=>c.id==='demo-'+stepId||c.id===stepId) : -1
  function jumpTo(index:number){
    const cue=list.current?.querySelectorAll('article')[index]
    if(!cue)return
    setActiveCue(index)
    cue.focus({preventScroll:true})
    cue.scrollIntoView({block:'start'})
  }
  const save=(key:string,data:Edits)=>{
    try{sessionStorage.setItem(key,JSON.stringify(data))}catch{notify('Session storage unavailable. Export your notes before leaving.')}
  }
  function updateCue(id:string,content:string) {
    if(id==='personal'){
      setPersonal(content)
      save(sessionKey,{personal:content})
    }else{
      const next={...edits}
      if(!content || content===talk.cues.find(c=>c.id===id)?.say) delete next[id]
      else next[id]=content
      setEdits(next)
      save(editKey,next)
    }
    setEditing('')
  }
  function edit(id:string,text:string) {
    setEditing(id)
    setDraft(text)
  }
  const editor=(id:string)=><form className="rp-editor" onSubmit={e=>{e.preventDefault();updateCue(id,draft.trim())}}>
    <textarea aria-label={id==='personal'?'Your personal contribution':'Edit speech'} rows={id==='personal'?4:Math.max(6,Math.min(15,Math.ceil(draft.length/52)))} maxLength={id==='personal'?2000:6500} value={draft}
      onChange={e=>setDraft(e.target.value)} autoFocus placeholder={id==='personal'?'Describe your role and a decision you made.':''}
      onKeyDown={e=>{if(e.key==='Escape') setEditing('')}}/>
    <output className="rp-edit-count">{words(draft).length} words · {clock(Math.round(words(draft).length*60/speakingRate))} speaking time</output>
    <div>
      <button type="submit" disabled={!draft.trim()} className="rp-button rp-primary">{id==='personal'?'Save contribution':'Save cue'}</button>
      <button type="button" className="rp-button" onClick={()=>setEditing('')}>Cancel</button>
      {id==='personal'&&personal && <button type="button" className="rp-link" onClick={()=>updateCue(id,'')}>Remove</button>}
    </div>
  </form>

  useEffect(()=>{
    if(!stepId) return
    const frame=requestAnimationFrame(()=>current.current?.scrollIntoView({block:'center',behavior:'instant'}))
    return ()=>cancelAnimationFrame(frame)
  },[stepId])
  useEffect(()=>{
    if (!menu) return
    const dismiss=(e:Event)=>{if (!downloadMenu.current?.contains(e.target as Node)) setMenu(false)}
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape') setMenu(false)}
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('focusin',dismiss)
    document.addEventListener('keydown',esc)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss)
      document.removeEventListener('focusin',dismiss)
      document.removeEventListener('keydown',esc)
    }
  },[menu])
  async function copy() {
    setMenu(false)
    try {await navigator.clipboard.writeText(speech);notify('Speech copied')}
    catch {notify('Clipboard unavailable. Use Download speech to keep a copy.')}
  }
  return <div className="rp-presenter">
    <div className="rp-head">
      <div>
        <h2>Speaker notes</h2>
        <p>{wordCount} words <span>·</span> About {clock(seconds)} at {speakingRate} wpm</p>
      </div>
      <div className="rp-actions">
        <div ref={downloadMenu} className="rp-menu">
          <button className="rp-button" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Download size={16}/>Export<ChevronDown size={15}/></button>
          {menu&&<div className="rp-options">
            <button onClick={copy}><Clipboard size={16}/>Copy speech</button>
            <button onClick={()=>{saveFile(filename+'-speech',speech);setMenu(false)}}><FileText size={16}/>Download speech</button>
            <button onClick={()=>{saveFile(filename+'-cue-sheet',cueSheet(tour,target,settings,talk,cues));setMenu(false)}}><ListChecks size={17}/>Download cue sheet</button>
          </div>}
        </div>
        <button className="rp-button rp-primary" title="Open teleprompter" onClick={()=>setRehearsal(0)}><Play size={15} fill="currentColor"/>Rehearse</button>
      </div>
    </div>
    <div className="rp-settings">
      <div className="rp-switch" role="group" aria-label="Speech length">
        {lengths.map((seconds,i)=><button key={seconds} aria-pressed={length===seconds} onClick={()=>updateSettings({length:seconds})}>
          {['1 min','2 min','5 min','10 min'][i]}<span>{[' pitch',' overview',' walkthrough',' deep dive'][i]}</span>
        </button>)}
      </div>
      <label className="rp-audience">
        <UserRound size={16}/>
        <select aria-label="Audience" value={audience} onChange={e=>updateSettings({audience:e.target.value as Settings['audience']})}>
          {audiences.map(a=><option key={a}>{a}</option>)}
        </select>
        <ChevronDown size={15}/>
      </label>
      <button className="rp-link rp-personal" onClick={()=>{setPanel('Script');edit('personal',personal)}}>{personal?<Pencil size={15}/>:<Plus size={17}/>}{personal?'Edit contribution':'Add contribution'}</button>
    </div>
    {editing==='personal'&&<div className="rp-personal-edit"><h3>Your contribution</h3><p>These words will follow the opening cue in each version of your talk.</p>{editor('personal')}</div>}
    <div className="rp-panels" role="group" aria-label="Presenter resources">
      {['Script','Q&A','Backup demo'].map(p=><button key={p} aria-pressed={panel===p} onClick={()=>setPanel(p)}>{p}{p==='Q&A'&&<span>{talk.questions.length}</span>}</button>)}
    </div>
    {panel==='Script'&&<div className="rp-script" ref={list}>
      <div className="rp-nav">
        <select value="" aria-label="Jump to a script cue" onChange={e=>{if(e.target.value!=='')jumpTo(+e.target.value)}}>
          <option value="" disabled>Jump to cue · {cues.length} cues</option>
          {cues.map((cue,i)=><option key={cue.id} value={i}>{clock(cue.start)} · {cue.title}</option>)}
        </select>
        <div className="rp-size" role="group" aria-label="Script text size">
          {[18,21,24].map((px,i)=><button key={px} title={px+' px'} aria-label={['Regular','Large','Extra large'][i]+' script text'} aria-pressed={fontSize===px} style={{fontSize:px-3}} onClick={()=>setFontSize(px)}>A</button>)}
        </div>
      </div>
      {cues.map((cue,i)=><article tabIndex={-1} aria-label={cue.title} className={'rp-cue'+((activeCue>=0?activeCue:selected)===i?' rp-selected':'')} key={cue.id} ref={i===selected?current:undefined}>
        <div className="rp-meta">
          <span>{clock(cue.start)} – {clock(cue.end)}</span>
          <h3>{cue.title}</h3>
          <button className="rp-link" onClick={()=>setRehearsal(i)} aria-label={'Rehearse from '+cue.title}><Play size={13}/>Start here</button>
        </div>
        <div className="rp-say">
          <div className="rp-cue-top">
            <span className="rp-caption">Say</span>
            {edits[cue.id]&&<button className="rp-link" onClick={()=>updateCue(cue.id,'')}><RotateCcw size={13}/>Reset</button>}
            {cue.id!=='personal'&&editing!==cue.id&&<button className="rp-link" aria-label={'Edit '+cue.title} onClick={()=>edit(cue.id,cue.say)}><Pencil size={13}/>Edit</button>}
          </div>
          {editing===cue.id&&cue.id!=='personal'?editor(cue.id):<p style={{fontSize}}>{cue.say}</p>}
        </div>
        <div className="rp-do">
          <div className="rp-cue-top"><span className="rp-caption"><Monitor size={14}/> Do on screen</span></div>
          <p>{cue.action}</p>
          <div className="rp-source-links">
            {cue.stepId&&<button className="rp-link" onClick={()=>navigate('video',cue.stepId)}><Video size={15}/>Watch this step</button>}
            {!!cue.evidenceIds.length&&<button className="rp-link" onClick={()=>showSource(cue.evidenceIds[0])}><CodeXml size={15}/>View source</button>}
          </div>
        </div>
      </article>)}
    </div>}
    {panel==='Q&A'&&<div className="rp-questions">
      {talk.questions.map(q=><details key={q.question}>
        <summary>{q.question}<ChevronDown size={18}/></summary>
        <p>{q.answer}</p>
        {q.source&&<button className="rp-link" onClick={()=>showSource(q.source)}><CodeXml size={15}/>View source</button>}
      </details>)}
    </div>}
    {panel==='Backup demo'&&<div className="rp-fallback">
      <div><span className="rp-caption">If the live demo fails</span><p>{talk.fallback}</p>
      <button className="rp-button" onClick={()=>saveFile(filename+'-example',talk.example)}><Download size={16}/>Save example</button></div>
      <pre>{talk.example}</pre>
    </div>}
    {rehearsal!==null&&<Rehearsal name={tour.name} cues={cues} initial={rehearsal} fallback={talk.fallback} example={talk.example} onExit={()=>setRehearsal(null)}/>}
  </div>
}
