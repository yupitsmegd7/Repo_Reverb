'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AudioLines, Check, CodeXml, Download, FileText, Film, LoaderCircle, Monitor, Pencil, Play, Presentation, RefreshCw, RotateCcw, Smartphone, Square, Volume2 } from 'lucide-react'
import type { ToolProps } from '../types'
import { api, jobFor, same, samplePath, videoLimits } from './jobs'
import { time, transcript, type Scene } from './script'
import './studio.css'

export { prepareVideo, forgetVideo } from './jobs'

function saveFile(name:string, data:string) {
  const blob = new Blob([data],{type:'text/plain;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}

function sceneAt(scenes:Scene[], step:string) {
  if (!step) return 0
  const i = scenes.findIndex(s => ['input','code','flow'].includes(s.id) && s.demoStepIds.includes(step))
  return i < 0 ? 0 : i
}
const beats = ['Overview','Input','Source','Flow','Setup','Close']
export default function VideoStudio(props:ToolProps) {
  const {tour, target, alt, settings} = props
  const key = JSON.stringify([tour.id,target.id,alt,settings.aspect,settings.audience,settings.tone,settings.videoLength??60])
  return <Workspace key={key} {...props}/>
}

function Workspace(props:ToolProps) {
  const {tour,target,settings,alt,stepId,navigate,showSource,notify,updateSettings} = props
  const job = jobFor(props)
  const {cut,status,message,draft} = useSyncExternalStore(job.subscribe, job.snapshot, job.snapshot)
  const [selected,setSelected] = useState(()=>sceneAt(draft,stepId))
  const [editing,setEditing] = useState(false)
  const [preview,setPreview] = useState<'idle'|'loading'|'playing'>('idle')
  const [track,setTrack] = useState('')
  const [playerError,setPlayerError] = useState(false)
  const previewTask = useRef<AbortController|null>(null)
  const player = useRef<HTMLVideoElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const panel = useRef<HTMLElement>(null)
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const portrait = settings.aspect === 'portrait'
  const {duration,sceneLimit,totalLimit} = videoLimits(settings)
  const working = status === 'working' || status === 'idle'
  const scenes = cut?.scenes || draft
  const scene = scenes[selected]
  const entry = draft[selected]
  const changed = !!cut && !same(cut.scenes,draft)
  const edited = !same(job.original,draft)
  const empty = draft.findIndex(s=>!s.captionText.trim())
  const characters = draft.reduce((n,s)=>n+s.spokenText.length,0)
  const invalid = empty>=0 || characters>totalLimit
  const words = draft.reduce((n,s)=>n+(s.captionText.trim().match(/\S+/g)?.length || 0),0)
  const focus = scene.id==='flow' ? (tour.sample ? alt?'keep':'skip' : scene.demoStepIds.at(-1)) : undefined
  const id = (stepId && scene.demoStepIds.includes(stepId)) ? stepId : focus || scene.demoStepIds[0]
  const step = target.steps.find(s=>s.id===id)
  const evidence = scene.id === 'setup' ? target.setup.find(s=>s.command)?.evidenceIds[0] :
    !tour.sample && scene.id === 'input' ? target.claims[0]?.evidenceIds[0] :
    step?.id === 'read' && alt && tour.sample ? step.evidenceIds[1] : step?.evidenceIds[0]
  const base = tour.name.replace(/[^a-z0-9_-]/gi,'-') + '-tour-' + duration + 's-' + settings.aspect

  useEffect(()=>{job.start()},[job])
  useEffect(()=>{
    if (!cut) return
    setPlayerError(false)
    const url = URL.createObjectURL(new Blob([cut.vtt],{type:'text/vtt'}))
    setTrack(url)
    return ()=>URL.revokeObjectURL(url)
  },[cut])
  useEffect(()=>{
    if (editing) {
      editor.current?.focus({preventScroll:true})
      panel.current?.scrollIntoView({block:'nearest',behavior:'instant'})
    }
  },[editing])

  function stopPreview() {
    previewTask.current?.abort()
    previewTask.current = null
    setPreview('idle')
  }
  useEffect(()=>()=>{previewTask.current?.abort()},[])
  async function playVoice() {
    if (previewTask.current) return stopPreview()
    player.current?.pause()
    const task = new AbortController()
    previewTask.current = task
    const {signal} = task
    const el = new Audio()
    let wavUrl: string | undefined
    setPreview('loading')
    const finish = () => { if (previewTask.current === task) stopPreview() }
    signal.addEventListener('abort',()=>{
      el.pause()
      el.removeAttribute('src')
      el.load()
      if (wavUrl) URL.revokeObjectURL(wavUrl)
    },{once:true})
    try {
      if (cut && scene.captionText === entry.captionText && !playerError) {
        // Reuse the actual voice and timing without downloading a voice model.
        // The fragment stops playback at the selected scene in supporting players.
        el.src = cut.src + '#t=' + scene.startMs/1000 + ',' + scene.endMs/1000
        el.addEventListener('loadedmetadata',()=>{el.currentTime = scene.startMs/1000},{once:true,signal})
        el.addEventListener('timeupdate',()=>{if(el.currentTime*1000>=scene.endMs)finish()},{signal})
      } else {
        const { synthesize } = await import('./voice')
        signal.throwIfAborted()
        const wav = await synthesize(entry.spokenText,154,signal)
        signal.throwIfAborted()
        wavUrl = URL.createObjectURL(new Blob([wav],{type:'audio/wav'}))
        el.src = wavUrl
      }
      el.addEventListener('ended',finish,{signal})
      el.addEventListener('pause',finish,{signal})
      await el.play()
      if (!signal.aborted) setPreview('playing')
    } catch (error) {
      if (!signal.aborted) {
        finish()
        notify(error instanceof Error ? error.message : 'Voice sample unavailable.')
      }
    }
  }

  function seek(i:number, edit=false) {
    stopPreview()
    setSelected(i)
    setEditing(edit)
    const el = player.current
    if (el) {
      if (edit) el.pause()
      if (el.readyState >= 1) el.currentTime = scenes[i].startMs / 1000 + .002
    }
  }
  function render(browserOnly=false) {
    stopPreview()
    player.current?.pause()
    setEditing(false)
    void job.render(browserOnly)
  }
  function follow() {
    const el = player.current
    if (!el || editing || !el.readyState) return
    const i = scenes.findIndex(s=>s.endMs > Math.round(el.currentTime*1000))
    setSelected(i < 0 ? scenes.length-1 : i)
  }
  const failed = status === 'failed' || status === 'stopped'
  return <div className="rt-video">
    <div className="rt-v-head">
      <div>
        <h2>Video preview</h2>
        <p>{time(scenes.at(-1)!.endMs)} <span>·</span> {portrait ? '1080 × 1920' : '1920 × 1080'} <span>·</span> {cut?.label || (api?'Local renderer':'Browser narration')}</p>
      </div>
      <div className="rt-v-actions">
        <div className="rt-v-switch" role="group" aria-label="Video duration">
          <button aria-pressed={duration===60} title="Quick overview" onClick={()=>updateSettings({videoLength:60})}>1 min</button>
          <button aria-pressed={duration===120} title="Extended walkthrough" onClick={()=>updateSettings({videoLength:120})}>2 min</button>
        </div>
        <div className="rt-v-switch" role="group" aria-label="Video format">
          <button aria-pressed={!portrait} aria-label="Landscape 16:9" title="Landscape" onClick={()=>updateSettings({aspect:'landscape'})}><Monitor size={16}/>16:9</button>
          <button aria-pressed={portrait} aria-label="Portrait 9:16" title="Portrait" onClick={()=>updateSettings({aspect:'portrait'})}><Smartphone size={16}/>9:16</button>
        </div>
        {cut && !playerError ? <a className="rt-v-btn rt-v-mint" href={cut.src} download={base + '.mp4'}><Download size={16}/>{changed?'Last MP4':'Download MP4'}</a> :
          <button className="rt-v-btn rt-v-mint" disabled={working || invalid} onClick={()=>render()}>{working?<LoaderCircle className="rt-v-spin" size={16}/>:<RefreshCw size={16}/>}{working?'Processing':'Retry narration'}</button>}
      </div>
    </div>
    {(working || failed || changed || playerError) && <div className={'rt-v-status'+(failed||playerError?' is-error':'')}>
      <span role="status">{working && <LoaderCircle size={16} className="rt-v-spin"/>}{working || failed ? message || 'Preparing video' : playerError ? 'Playback failed. Retry to restore the cut.' : 'Narration changed. The player and subtitles still use the last export.'}</span>
      {working && <button className="rt-v-link" onClick={()=>job.controller?.abort()}>Cancel</button>}
      {failed && cut && <button className="rt-v-link" disabled={invalid} onClick={()=>render()}>Retry narration</button>}
      {failed && api && <button className="rt-v-link" disabled={invalid} onClick={()=>render(true)}>Render in browser</button>}
      {failed && tour.sample && !alt && !edited && !cut && <a className="rt-v-link" href={samplePath(portrait,duration)} download={base + '.mp4'}><Download size={15}/>Save sample MP4</a>}
    </div>}
    <div className="rt-v-grid">
      <div className="rt-v-media">
        <div className={'rt-v-stage'+(portrait?' is-portrait':'')}>
          {cut ? <video key={cut.src} ref={player} aria-label={tour.name + ' narrated project tour'} controls playsInline preload="metadata" poster={cut.poster} src={cut.src}
            onLoadedMetadata={e=>{const i=selectedRef.current;if(i) e.currentTarget.currentTime = cut.scenes[i].startMs/1000+.002}}
            onTimeUpdate={follow} onSeeked={follow} onPlay={()=>{stopPreview(); setEditing(false)}} onError={()=>setPlayerError(true)}>
            {track && <track kind="captions" src={track} srcLang="en" label="English" default/>}
            Your browser cannot play this video. Use the MP4 download above.
          </video> :
          <div className="rt-v-story">
            <span><Film size={16}/>Scene {selected+1} of {scenes.length} · {time(scene.startMs)}</span>
            <h3>{scene.title}</h3>
            {scene.lines.slice(0,3).map((line,i)=><code key={i}>{line}</code>)}
          </div>}
        </div>
        <div className="rt-v-timeline" role="group" aria-label="Scene timeline">
          {scenes.map((s,i)=><button key={s.id} title={s.title} aria-label={'Seek to '+s.title+' at '+time(s.startMs)} aria-pressed={selected===i} onClick={()=>seek(i)}>
            <span>{time(s.startMs)}</span>{beats[i]}
          </button>)}
        </div>
      </div>
      <section className="rt-v-panel" ref={panel} aria-label="Narration editor">
        <div className="rt-v-label"><span><AudioLines size={17}/>Narration</span><time>{time(scene.startMs)} – {time(scene.endMs)}</time></div>
        <h3>{scene.title}</h3>
        {editing ? <textarea aria-label={'Narration for '+entry.title} ref={editor} rows={duration===120 ? 10 : 7} maxLength={sceneLimit} value={entry.captionText}
          onChange={e=>{stopPreview();job.change(selected,e.target.value)}} onKeyDown={e=>{if(e.key==='Escape') setEditing(false)}}/> : <p className="rt-v-copy">{entry.captionText || 'Add narration to this scene.'}</p>}
        <div className={'rt-v-note'+(invalid?' is-error':'')}>{empty>=0 ? 'Add narration for “'+draft[empty].title+'”.' :
          characters>totalLimit ? 'Shorten this script by '+(characters-totalLimit)+' characters.' :
          words+' words in this cut'+(editing?' · '+entry.captionText.length+' / '+sceneLimit+' characters in this scene':'')}</div>
        <div className="rt-v-edit">
          <button className="rt-v-btn" onClick={()=>{player.current?.pause();setEditing(!editing)}}>{editing?<Check size={15}/>:<Pencil size={15}/>}{editing?'Done':'Edit scene'}</button>
          <button className="rt-v-link" disabled={!entry.captionText.trim()} title="Listen to this scene" onClick={playVoice}>
            {preview==='loading'?<LoaderCircle className="rt-v-spin" size={15}/>:preview==='playing'?<Square size={15}/>:<Volume2 size={16}/>}
            {preview==='loading'?'Cancel preview':preview==='playing'?'Stop':'Voice sample'}
          </button>
          {entry.captionText!==job.original[selected].captionText && <button className="rt-v-link" aria-label="Restore original scene" title="Restore original scene" onClick={()=>{stopPreview();job.change(selected,job.original[selected].captionText)}}><RotateCcw size={15}/></button>}
        </div>
        {changed && !working && !failed && <button className="rt-v-btn rt-v-mint" disabled={invalid} onClick={()=>render()}><RefreshCw size={15}/>Regenerate video</button>}
        {editing && !api && <p className="rt-v-note">Kokoro runs in this browser. The first preview of new text loads the voice model. A compact voice is available if it can’t load.</p>}
        <div className="rt-v-context">
          <button className="rt-v-link" onClick={()=>showSource(evidence || target.claims[0]?.evidenceIds[0])}><CodeXml size={16}/>View source</button>
          <button className="rt-v-link" onClick={()=>navigate('presenter',id)}><Presentation size={16}/>Present this step</button>
        </div>
      </section>
    </div>
    <div className="rt-v-sub">
      <h3>{cut?'Transcript':'Narration draft'}</h3>
      <div>
        {cut && <><button className="rt-v-link" title="Download SubRip captions" onClick={()=>saveFile(base+'.srt',cut.srt)}><Download size={14}/>SRT</button>
        <button className="rt-v-link" title="Download WebVTT captions" onClick={()=>saveFile(base+'.vtt',cut.vtt)}><Download size={14}/>VTT</button></>}
        <button className="rt-v-link" title="Download transcript" onClick={()=>saveFile(base+'.txt',cut?.text||transcript(draft))}><FileText size={14}/>TXT</button>
        {changed&&<button className="rt-v-link" title="Download edited script" onClick={()=>saveFile(base+'-draft.txt',transcript(draft))}><FileText size={14}/>Draft TXT</button>}
      </div>
    </div>
    <ol className="rt-v-transcript">
      {scenes.map((s,i)=><li key={s.id}>
        <button aria-current={selected===i?'step':undefined} onClick={()=>{seek(i); if(player.current && player.current.getBoundingClientRect().top < -40)player.current.scrollIntoView({block:'center'})}}>
          <span><Play size={12} fill="currentColor"/>{time(s.startMs)}</span>
          <span>{s.captionText || 'No narration yet.'}</span>
        </button>
      </li>)}
    </ol>
  </div>
}
