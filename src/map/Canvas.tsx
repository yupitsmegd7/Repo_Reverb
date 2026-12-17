import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Box, Code2, Database, FileInput, FileOutput, Focus, Folder, GitFork, Minus, Package, Plus, RotateCcw } from 'lucide-react'
import type { Graph, Kind } from './graph'
import { layout } from './layout'

const icons:Record<Kind,typeof Box> = {
  input:FileInput, entry:Code2, module:Box, decision:GitFork, store:Database,
  output:FileOutput, folder:Folder, library:Package
}

type CanvasProps = {
  graph:Graph; active:string; edge?:string; select:(id:string,edge?:string)=>void
  reset:()=>void; full:boolean; playing:boolean; move:(by:number)=>void
}

export default function Canvas({graph,active,edge,select,reset,full,playing,move}:CanvasProps) {
  const ref=useRef<HTMLDivElement>(null)
  const pattern='wm'+useId().replace(/[^a-zA-Z0-9]/g,'')
  const [size,setSize]=useState({w:960,h:500})
  const [zoom,setZoom]=useState(1)
  const drag=useRef<{x:number;y:number;left:number;top:number;moved:boolean}|null>(null)
  const vertical=size.w<700
  const scene=useMemo(()=>layout(graph,vertical),[graph,vertical])
  const maxH=full?Math.max(300,size.h*.57):vertical?Math.min(640,size.h*.68):374
  const fit=Math.min(full?1.35:1.12,size.w/scene.width,maxH/scene.height)
  const auto=Math.min(full?1.3:1.12,size.w/scene.width)
  const scale=Math.max(.2,auto*zoom)
  const width=Math.ceil(scene.width*scale), height=Math.ceil(scene.height*scale)
  const viewHeight=Math.min(maxH,Math.max(vertical?230:full?300:205,Math.ceil(scene.height*auto)))
  useEffect(()=>{
    const viewport=ref.current
    if(!viewport)return
    const measure=()=>setSize({w:viewport.clientWidth,h:window.innerHeight})
    const observer=new ResizeObserver(measure)
    observer.observe(viewport);measure()
    window.addEventListener('resize',measure)
    return ()=>{observer.disconnect();window.removeEventListener('resize',measure)}
  },[])
  useEffect(()=>{
    const viewport=ref.current
    const selected=scene.boxes.find(b=>b.id===active)
    if(!viewport || !selected) return
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const left=selected.x*scale-viewport.clientWidth/2, top=selected.y*scale-viewport.clientHeight/2
    viewport.scrollTo({left,top,behavior:reduce?'instant':'smooth'})
  },[active,scene,scale])
  const trace=graph.trace
  const progress=trace.indexOf(active)
  const navigable=(id:string,link?:string)=>({
    role:'button',tabIndex:0,
    onClick:()=>{if(!drag.current?.moved)select(id,link)},
    onKeyDown:(ev:React.KeyboardEvent)=>{
      if(ev.key==='Enter'||ev.key===' ') {ev.preventDefault();ev.stopPropagation();select(id,link)}
    },
  })
  return <>
    <div className="wm-canvas" ref={ref} tabIndex={0} aria-label="Interactive workflow diagram. Use left and right keys to step through the example. Drag to pan when zoomed."
      style={{height:viewHeight,overflow:width>size.w||height>viewHeight?'auto':'hidden',cursor:width>size.w||height>viewHeight?'grab':'default'}}
      onPointerDown={e=>{
        drag.current=null
        if(e.pointerType!=='mouse'||e.button!==0)return
        const el=e.currentTarget
        drag.current={x:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop,moved:false}
      }}
      onPointerMove={e=>{
        const d=drag.current
        if(!d||!e.buttons)return
        const el=e.currentTarget
        const dx=d.x-e.clientX,dy=d.y-e.clientY
        if(Math.abs(dx)+Math.abs(dy)<5&&!d.moved)return
        if(!d.moved) el.setPointerCapture(e.pointerId)
        d.moved=true;el.scrollLeft=d.left+dx;el.scrollTop=d.top+dy
      }}
      onPointerUp={()=>{if(drag.current?.moved) setTimeout(()=>{drag.current=null},0)}}
      onKeyDown={e=>{
        if(!trace.length)return
        if(e.key==='ArrowLeft'||e.key==='ArrowRight') {e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
      }}>
      <div className="wm-sheet" style={{width:Math.max(size.w,width),height:Math.max(viewHeight,height)}}>
        <svg width={width} height={height} viewBox={'0 0 '+scene.width+' '+scene.height} role="group" aria-label="Workflow nodes and connections">
          <defs>
            {['base','trace','current'].map((state,i)=><marker key={state} id={pattern+state} viewBox="0 0 10 10" refX="9" refY="5"
              markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill={['#6d767b','#64c094','#96ffcd'][i]}/></marker>)}
          </defs>
          {scene.arrows.map(a=>{
            const idx=trace.indexOf(a.to)
            const onPath=idx>0&&trace[idx-1]===a.from
            const selected=a.id===edge || (!edge&&onPath&&idx===progress)
            const state=selected?'current':onPath?'trace':'base'
            const from=scene.boxes.find(n=>n.id===a.from)!,to=scene.boxes.find(n=>n.id===a.to)!
            const accessible=from.label+', '+a.label+', '+to.label+(a.inferred?', inferred':'')
            return <g key={a.id} className={'wm-wire wm-'+state} {...navigable(a.to,a.id)} aria-label={accessible} aria-pressed={selected}>
              <title>{accessible}</title>
              <path d={a.d} stroke="transparent" strokeWidth="30" fill="none"/>
              <path className="wm-stroke" d={a.d} fill="none" strokeWidth={selected?2.6:1.85} strokeDasharray={a.inferred?'6 5':undefined} markerEnd={'url(#'+pattern+state+')'}/>
              {selected&&playing&&<path className="wm-pulse" d={a.d} fill="none" stroke="#ebfff4" strokeWidth="3" strokeLinecap="round" strokeDasharray="7 230"/>}
              <rect className="wm-edge-label" x={a.x-(a.label.length*4+5)} y={a.y-10} width={a.label.length*8+10} height={20} rx={4}/>
              <text x={a.x} y={a.y+4.6} textAnchor="middle">{a.label}</text>
            </g>
          })}
          {scene.boxes.map(n=>{
            const selected=n.id===active
            const onPath=trace.includes(n.id)
            const decision=n.kind==='decision'
            const Icon=icons[n.kind]
            const state=selected?'current':onPath?'trace':'base'
            const x=n.w/2,y=n.h/2
            const imageY=n.text.length===1?-23:-29
            return <g key={n.id} className={'wm-node wm-'+state} transform={'translate('+n.x+' '+n.y+')'}
              {...navigable(n.id)} aria-label={n.label} aria-pressed={selected}>
              <title>{n.label}</title>
              {decision?
                <path className="wm-shape" d={'M0 '+(-y)+' L'+x+' 0 L0 '+y+' L'+(-x)+' 0 Z'} strokeLinejoin="round"/>:
                <rect className="wm-shape" x={-x} y={-y} width={n.w} height={n.h} rx="11"/>}
              {decision?null:<Icon x={-10} y={imageY} width={20} height={20} size={20} strokeWidth={1.8}/>}
              {n.text.map((str,i)=><text key={i} textAnchor="middle" y={decision?-4+i*18:n.text.length===1?19:10+i*18}>{str}</text>)}
            </g>
          })}
        </svg>
      </div>
    </div>
    <div className="wm-legend">
      <span><i className={graph.links.some(l=>l.inferred)?'wm-dashed':''}/>{graph.legend}</span>
      <div className="wm-zoom">
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom<=.25} onClick={()=>setZoom(v=>Math.max(.25,v/1.25))}><Minus size={16}/></button>
        <output aria-label="Zoom">{Math.round(scale*100)}%</output>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom>=3.5} onClick={()=>setZoom(v=>Math.min(3.5,v*1.25))}><Plus size={16}/></button>
        <button type="button" aria-label="Fit diagram" title="Fit diagram" onClick={()=>setZoom(fit/auto)}><Focus size={16}/></button>
        <button type="button" aria-label="Reset diagram" title="Reset diagram" onClick={()=>{setZoom(1);reset()}}><RotateCcw size={15}/></button>
      </div>
    </div>
  </>
}
