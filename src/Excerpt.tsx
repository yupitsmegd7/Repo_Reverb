import {useEffect,useState} from 'react'
import {Check,Copy,FileCode2} from 'lucide-react'
import type {Evidence} from './types'
import './excerpt.css'

type Props={
  item:Evidence
  notify?:(message:string)=>void
  showSource?:(id:string)=>void
  compact?:boolean
  marked?:{line:number;endLine:number}
}

// Excerpts can contain arbitrary repository text. Render the original text
// as React children, decorating only the recognized tokens.
const keywords=new Set(('as async await break case catch class const continue def default delete do elif else enum except export extends '+
  'finally for from function if implements import in instanceof interface is lambda let match new of pass private public raise '+
  'return static struct switch this throw try type typeof var void while with yield and not or fn func package use').split(' '))
const tokens=/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60)|(\/\/.*|#.*|\/\*.*?\*\/)|(\b(?:true|false|null|undefined|True|False|None|\d+(?:\.\d+)?)\b)|([a-zA-Z_$][\w$]*)|(=>|===?|!==?|[=+<>!&|*?%-]+)/g
function highlight(line:string,path:string){
  if(/\.(?:mdx?|txt|csv|rst)$/i.test(path))return line
  const hashComments=/\.(?:py|rb|sh|bash|ya?ml|toml|env|ini)$/i.test(path)
  const content=[]
  let at=0
  for(const m of line.matchAll(tokens)){
    const [text,string,comment,literal,word]=m
    if(comment&&(comment.startsWith('#')?!hashComments:hashComments))continue
    const end=m.index+text.length
    const next=line.slice(end).trimStart()[0]
    const kind=comment?'comment':string?(next===':'?'key':'string'):literal?'literal':!word||keywords.has(word)?'keyword':
      next==='('?'call':next===':'?'key':/^[A-Z]/.test(word)?'type':''
    if(!kind)continue
    if(m.index>at)content.push(line.slice(at,m.index))
    content.push(<span key={m.index} className={'ex-'+kind}>{text}</span>)
    at=end
  }
  if(at<line.length)content.push(line.slice(at))
  return content
}

function CopyExcerpt({item,notify}:Pick<Props,'item'|'notify'>){
  const [message,setMessage]=useState('')
  useEffect(()=>{
    if(!message)return
    const timer=setTimeout(()=>setMessage(''),2200)
    return ()=>clearTimeout(timer)
  },[message])
  async function copy(){
    try{
      await navigator.clipboard.writeText(item.excerpt)
      setMessage('Copied')
    }catch{
      setMessage('Copy failed')
      notify?.('Select the lines and use your device’s copy action.')
    }
  }
  return <button type="button" className="ex-copy" onClick={copy} title="Copy code" aria-label={'Copy code from '+item.path}>
    {message==='Copied'?<Check size={16}/>:<Copy size={16}/>}
    <span role="status">{message||'Copy'}</span>
  </button>
}

export default function Excerpt({item,notify,showSource,marked,compact=false}:Props){
  const range='L'+item.startLine+(item.startLine===item.endLine?'':'–'+item.endLine)
  const lines=item.excerpt.split('\n')
  return <figure className={'rt-excerpt'+(compact?' ex-compact':'')}>
    <figcaption>
      {!compact&&<><FileCode2 size={17}/><span className="ex-path">{item.path}</span><span className="ex-range">{range}</span></>}
      <CopyExcerpt key={item.id} item={item} notify={notify}/>
    </figcaption>
    <pre tabIndex={0} aria-label={item.path+' '+range} key={item.id}>
      <code>{lines.map((line,i)=><span key={i} className={'ex-line'+(marked&&item.startLine+i>=marked.line&&item.startLine+i<=marked.endLine?' ex-marked':'')}>
        <span className="ex-number" aria-hidden="true" style={{width:Math.max(2,String(item.endLine).length)+'ch'}}>{item.startLine+i}</span>
        {highlight(line,item.path)}{i<lines.length-1?'\n':''}
      </span>)}</code>
    </pre>
    {showSource&&<button type="button" className="ex-source" onClick={()=>showSource(item.id)} aria-label={'View source · '+item.path+' '+range}>
      <FileCode2 size={16}/>View source
    </button>}
  </figure>
}
