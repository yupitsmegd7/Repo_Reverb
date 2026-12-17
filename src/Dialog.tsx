'use client'
import {useRef,useEffect,type ReactNode} from 'react'
import {X} from 'lucide-react'
export default function Dialog({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[])
  return <dialog className="rt-dialog" ref={ref} aria-labelledby="dialog-title" onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="dialog-panel">
      <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button className="icon-btn" aria-label="Close" onClick={close}><X size={21}/></button></div>
      {children}
    </div>
  </dialog>
}
