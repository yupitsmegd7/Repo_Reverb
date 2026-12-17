'use client'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Monitor, Pause, Play, RotateCcw, X } from 'lucide-react'
import { clock, speakingRate, words, type TimedCue } from './script'

type Props = {
  name:string; cues:TimedCue[]; initial:number
  fallback:string; example:string; onExit:()=>void
}
const clamp = (n:number,min:number,max:number)=>Math.max(min, Math.min(n,max))

// The playback clock ticks several times per word. Only lay out paragraphs
// when the active word, text, or font size changes.
const Reader=memo(function Reader({cue,wordIndex,done,size}:{
  cue:TimedCue;wordIndex:number;done:boolean;size:number
}) {
  const viewport=useRef<HTMLDivElement>(null)
  const current=useRef<HTMLSpanElement>(null)
  const paragraphs=useMemo(()=>{
    let cursor=cue.firstWord
    return cue.say.trim().split(/\r?\n+/).map(line=>{
      const lineWords=words(line),start=cursor
      cursor+=lineWords.length
      return {start,lineWords}
    }).filter(line=>line.lineWords.length)
  },[cue])

  useLayoutEffect(()=>{
    const area=viewport.current,word=current.current
    if(!area || !word)return
    const center=()=>{
      const bounds=word.getBoundingClientRect()
      const top=bounds.top-area.getBoundingClientRect().top+area.scrollTop
      // Keep the next line visible, even at large sizes in landscape mode.
      const space=Math.max(0,area.clientHeight-bounds.height)
      area.scrollTop=Math.max(0,top-Math.min(space/2,area.clientHeight*.32))
    }
    center()
    const observer=new ResizeObserver(center)
    observer.observe(area)
    return ()=>observer.disconnect()
  },[wordIndex,cue,size])

  return <div ref={viewport} className="rp-reader" style={{fontSize:size}} tabIndex={0} aria-label="Script">
    <div>{paragraphs.map(({start,lineWords})=><p key={start}>
      {lineWords.map((word,i)=>{
        const n=start+i
        return <span key={n} className={done||n<wordIndex?'rp-past':n===wordIndex?'rp-now':''}
          ref={n===wordIndex?current:undefined}>{word}{' '}</span>
      })}
    </p>)}</div>
  </div>
})

export default function Rehearsal({name,cues,initial,fallback,example,onExit}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cuePicker = useRef<HTMLSelectElement>(null)
  const [wpm,setWpm] = useState(speakingRate)
  const [size,setSize] = useState(42)
  const [running,setRunning] = useState(false)
  const [backup,setBackup] = useState(false)
  const [elapsed,setElapsed] = useState(0)
  const [position,setPosition] = useState(cues[initial]?.firstWord || 0)
  const total = cues.reduce((n,c)=>n+c.count,0)
  const done = position>=total
  const wordIndex = Math.min(total-1,Math.floor(position))
  const index = Math.max(0,cues.findLastIndex(c=>c.firstWord<=wordIndex))
  const active = cues[index]
  const remaining = Math.ceil((total-position)*60/wpm)

  function jump(to:number) {
    setPosition(cues[clamp(to,0,cues.length-1)].firstWord)
    setBackup(false)
  }
  function restart() {
    setRunning(false)
    setElapsed(0)
    jump(0)
  }
  function toggle() {
    if (backup) setBackup(false)
    if (done) restart()
    setRunning(!running)
  }
  useEffect(()=>{
    const modal=dialog.current!
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    modal.showModal()
    modal.focus()
    return ()=>{
      modal.close()
      document.body.style.overflow=overflow
    }
  },[])
  useEffect(()=>{
    if (!running) return
    let now = performance.now()
    const update=window.setInterval(()=>{
      const next = performance.now()
      const dt = (next-now)/1000
      now=next
      if (document.hidden) return
      setElapsed(elapsed=>elapsed+dt)
      setPosition(p=>Math.min(total,p+dt*wpm/60))
    },70)
    return ()=>window.clearInterval(update)
  },[running,total,wpm])
  useEffect(()=>{
    if (done) setRunning(false)
  },[done])
  return <dialog ref={dialog} className="rp-dialog" aria-label="Rehearsal teleprompter"
    onCancel={e=>{e.preventDefault();if(backup) setBackup(false);else onExit()}}
    onKeyDown={e=>{
      if (e.altKey||e.ctrlKey||e.metaKey) return
      if (e.target instanceof HTMLSelectElement) return
      if (e.key.toLowerCase()==='j' && !backup) {
        e.preventDefault()
        setRunning(false)
        cuePicker.current?.focus()
        return
      }
      if (e.target instanceof HTMLInputElement && e.key!==' ') return
      switch (e.key) {
        case ' ': if (!e.repeat) toggle(); break
        case 'ArrowLeft': jump(index-1); break
        case 'ArrowRight': jump(index+1); break
        case 'ArrowUp': setWpm(prev=>clamp(prev+5,80,200)); break
        case 'ArrowDown': setWpm(prev=>clamp(prev-5,80,200)); break
        case '+': case '=': setSize(prev=>clamp(prev+2,24,84)); break
        case '-': setSize(prev=>clamp(prev-2,24,84)); break
        case 'Home': restart(); break
        default: return
      }
      e.preventDefault()
    }}>
    <div className="rp-stage">
      <header>
        <div className="rp-stage-name"><strong>{name}</strong><span>Rehearsal</span></div>
        <span className="rp-timer" aria-label="Elapsed speaking time"><span>{done?'Finished':running?'Playing':'Paused'}</span> {clock(elapsed)}</span>
        <button className="rp-button rp-stop" onClick={onExit} title="Exit rehearsal (Esc)" aria-label="Exit rehearsal"><X size={20}/><span>Exit</span></button>
      </header>
      <input className="rp-seek" type="range" min={0} max={total} value={Math.floor(position)}
        aria-label="Speech position" aria-valuetext={'Word '+Math.floor(position)+' of '+total}
        style={{background:'linear-gradient(to right,var(--mint) '+position/total*100+'%,var(--line) 0)'}}
        onChange={e=>{setPosition(+e.target.value);setBackup(false)}} />
      {backup?<section className="rp-backup-slide">
        <h3>Saved example</h3><p>{fallback}</p><pre>{example}</pre>
      </section>:<>
        <div className="rp-stage-cue">
          <div className="rp-stage-jump">
            <select ref={cuePicker} aria-label="Jump to cue" title="Jump to cue (J)" value={index}
              onFocus={()=>setRunning(false)} onChange={e=>jump(+e.target.value)}>
              {cues.map((cue,i)=><option key={cue.id} value={i}>
                Cue {i+1} / {cues.length} · {cue.title}
              </option>)}
            </select>
            <span>{clock(remaining)} left</span>
          </div>
          <p aria-live="polite"><Monitor size={17}/>{active.action}</p>
        </div>
        <Reader cue={active} wordIndex={wordIndex} done={done} size={size}/>
      </>}
      <footer className="rp-stage-tools">
        <div className="rp-controls">
          <label>Speed <output>{wpm} wpm</output><input aria-label="Words per minute" type="range" value={wpm} min={80} max={200} step={5} onChange={e=>setWpm(+e.target.value)}/></label>
          <div className="rp-playback">
            <button className="rp-button" onClick={restart} title="Restart (Home)" aria-label="Restart rehearsal"><RotateCcw size={19}/></button>
            <button className="rp-button" aria-label="Previous cue" disabled={index===0} onClick={()=>jump(index-1)}><ChevronLeft size={22}/></button>
            <button className="rp-button rp-primary" onClick={toggle} aria-label={running?'Pause':done?'Replay':'Play'} title="Play or pause (Space)">
              {running?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}
            </button>
            <button className="rp-button" aria-label="Next cue" disabled={index===cues.length-1} onClick={()=>jump(index+1)}><ChevronRight size={22}/></button>
            <button className="rp-button" onClick={()=>{setRunning(false);setBackup(!backup)}} title={backup?'Return to speech':'Show saved example'}
              aria-label={backup?'Return to speech':'Show saved example'} aria-pressed={backup}><Monitor size={19}/></button>
          </div>
          <label>Text size <output>{size} px</output><input aria-label="Text size" type="range" min={24} max={84} step={2} value={size} onChange={e=>setSize(+e.target.value)}/></label>
        </div>
        <div className="rp-hints">
          <span><kbd>Space</kbd> Play or pause</span><span><kbd>←</kbd><kbd>→</kbd> Change cue</span>
          <span><kbd>↑</kbd><kbd>↓</kbd> Speed</span><span><kbd>+</kbd><kbd>−</kbd> Text size</span>
          <span><kbd>J</kbd> Jump to cue</span><span><kbd>Esc</kbd> Exit</span>
        </div>
      </footer>
    </div>
  </dialog>
}
