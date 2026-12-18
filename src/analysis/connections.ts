import type { Target } from '../types.ts'
import type { Context } from './evidence.ts'
import { codeNotes } from './codeNotes.mjs'

type Connection = {title:string;text:string;detail:string;evidenceIds:string[]}
const unsafe=/password|passwd|secret|token|credential|api_?key|private_?key|authorization|redacted|ignore_?previous|[A-Za-z0-9]{28}/i
const excluded=/(?:^|[./_])(?:examples?|demos?|tests?|spec|fixtures?|samples?)(?:[./_]|$)|\.d\.ts$/i
const quote=(value:string)=>'`'+value+'`'
const list=new Intl.ListFormat('en')

// Keep line numbers intact. Mask strings and comments, including examples
// inside docstrings and template literals, before looking for calls.
function source(lines:string[],py:boolean) {
  let close=''
  return lines.map(line=>{
    let code=''
    for(let i=0;i<line.length;) {
      if(close) {
        if(line.startsWith(close,i)){i+=close.length;close=''}
        else i+=line[i]==='\\'&&close!=='*/'?2:1
      } else if(py?line[i]==='#':line.startsWith('//',i))break
      else if(!py&&line.startsWith('/*',i)){close='*/';code+=' ';i+=2}
      else if(/['"]/.test(line[i])||(!py&&line[i]==='\x60')){
        close=py&&line.startsWith(line[i].repeat(3),i)?line[i].repeat(3):line[i]
        i+=close.length
        code+='~'
      } else code+=line[i++]
    }
    return line.length>350||unsafe.test(code)?'':code.trimEnd().replace(/;$/,'')
  })
}

function bindings(line:string,py:boolean) {
  const names=py?line.match(/^from\s+[\w.]+\s+import\s+([\w ,]+)$/)?.[1]
    :line.match(/^import\s*\{([\w ,]+)\}\s*from\s*~$/)?.[1]
  const def=!py&&line.match(/^import\s+(\w+)\s+from\s*~$/)?.[1]
  if(def)return [{name:def,local:def,defaultExport:true}]
  return (names||'').split(',').flatMap(raw=>{
    const m=raw.trim().match(/^([a-zA-Z_]\w*)(?:\s+as\s+([a-zA-Z_]\w*))?$/)
    return m?[{name:m[1],local:m[2]||m[1],defaultExport:false}]:[]
  })
}

// Describe a directly visible return, stopping at the end of the function.
// Never borrow a return statement from a nested callback or a later function.
function returnNote(lines:string[],index:number,path:string,tail:string) {
  const py=path.endsWith('.py')
  const expression=tail.startsWith('=>')&&!/^=>\s*\{/.test(tail)
  let statement=py?tail.replace(/^(?:->[^:]+)?:\s*/,'')
    :expression?'return '+tail.slice(2).trim()
    :tail.replace(/^[^{]*\{\s*/,'').replace(/\s*}\s*$/,'').replace(/;$/,'')
  let end=index
  if(!statement) {
    let indent=0
    for(let i=index+1;i<Math.min(index+18,lines.length);i++) {
      if(!lines[i].trim())continue
      const spaces=lines[i].search(/\S/)
      if(!spaces||spaces<indent)break
      if(!indent)indent=spaces
      if(spaces===indent&&/^\s*return\s+/.test(lines[i])){
        statement=lines[i].trim()
        end=i
        break
      }
    }
  }
  if(!/^return\s+/.test(statement))return {note:'',end:index}
  const note=codeNotes({path,startLine:1,endLine:1,excerpt:statement})[0]?.text||''
  if(note&&!py&&end>index&&/^\}\s*$/.test(lines[end+1]||''))end++
  return {note,end:note?end:index}
}

export function connections(ctx:Context,target:Target,scope:string[]):Connection[] {
  const allowed=new Set(scope.filter(p=>!excluded.test(p)&&!unsafe.test(p)&&/^[\w./-]+\.(?:[cm]?[tj]sx?|py)$/.test(p)))
  const cache=new Map<string,string[]>()
  function read(path:string) {
    if(!cache.has(path))cache.set(path,source(ctx.lines[path],path.endsWith('.py')))
    return cache.get(path)!
  }
  const edges=[...target.dependencies].sort((a,b)=>Number(target.entries.includes(b.from))-Number(target.entries.includes(a.from)))
  const results:{from:string;line:number;build:()=>Connection}[]=[]
  for(const {from,to,evidenceIds} of edges) {
    if(!allowed.has(from)||!allowed.has(to)||from===to)continue
    const py=from.endsWith('.py')
    if(py!==to.endsWith('.py'))continue
    const ref=ctx.tour.evidence.find(e=>e.id===evidenceIds[0]&&e.path===from)
    if(!ref||(!py&&!/\bfrom\s*['"]\.\.?\//.test(ref.excerpt)))continue
    const caller=read(from),callee=read(to)
    for(const {name,local,defaultExport} of bindings(caller[ref.startLine-1],py).slice(0,12)) {
      const prefix=py?'(?:async +)?def ':defaultExport?'export +default +(?:async +)?function +':'export +(?:(?:async +)?function +|const +)'
      const signature=new RegExp('^'+prefix+name+'\\s*'+(!py?'(?:=\\s*(?:async\\s+)?)?':'')+'\\(([^()]*)\\)\\s*(.*)$')
      const index=callee.findIndex(line=>signature.test(line))
      if(index<0)continue
      const [,params,tail]=callee[index].match(signature)!
      if(py?!/^(?:->[^:]+)?:/.test(tail):!/^(?:=>|\{|:[^{]*\{)/.test(tail))continue
      // A local variable or parameter can hide the imported name.
      const shadow=new RegExp('(?:^|\\s)(?:const |let |var |def |function )?'+local+'\\s*=(?!=)|(?:function |def )\\w*\\s*\\([^)]*\\b'+local+'\\b')
      if(caller.some((line,i)=>i>=ref.startLine&&shadow.test(line)))continue
      const call=new RegExp('^\\s*(?:(return)\\s+|(?:(?:const|let|var)\\s+)?(\\w+)\\s*=\\s*)?(await\\s+)?'+local+'\\s*\\(([^()]*)\\)\\s*$')
      const jsx=/^[A-Z]/.test(local)&&/\.[jt]sx$/.test(from)?new RegExp('^\\s*(?:return\\s+)?<'+local+'(?:\\s+([\\w]+)=\\{([\\w.]+)\\})?\\s*/?>\\s*$'):null
      for(let i=ref.startLine;i<caller.length;i++) {
        const line=caller[i]
        const use=line.match(call)
        const tag=jsx&&line.match(jsx)
        if(!use&&!tag)continue
        const title=quote(from.split('/').at(-1)!)+' '+(tag?'renders ':'calls ')+quote(local)
        const where=quote(name)+' in '+quote(to)
        let text='',detail='',end=index
        if(tag) {
          text='This tag includes the component defined as '+where+'.'
          detail=tag[1]?'The parent passes '+quote(tag[2])+' as '+quote(tag[1])+'. That name is a prop, an input the component can read.':'The tag supplies no explicit props. Open the component to see what it displays.'
        } else if(use) {
          const [,returns,dest,wait,raw]=use
          const args=raw.trim()?raw.split(',').map(a=>a.trim()):[]
          if(args.length>4||args.some(a=>!/^([a-zA-Z_]\w*(?:\.\w+){0,2}|~)$/.test(a)))continue
          const inputs=args.map(a=>a==='~'?'a text value':quote(a))
          const first=params.match(/^([A-Za-z_]\w*)\s*(?:[:,=?]|$)/)?.[1]
          text='If this line runs, it calls '+where+(args.length?' with '+list.format(inputs):' without passing any inputs')+'.'
          if(first&&args.length&&first!==args[0])text+=' Inside the function, '+quote(first)+' refers to '+(args.length===1?'that value':'the first input')+'.'
          const output=returnNote(callee,index,to,tail)
          end=output.end
          const action=dest?'stores the result in '+quote(dest):returns?'returns the result to its own caller':'does not save the result on this line'
          detail=(output.note?output.note+' ':'')+'The calling code '+(wait?'waits for the operation to finish and ':'')+action+'.'
        }
        const build=()=>({title,text,detail,evidenceIds:[ctx.cite(from,i+1),ctx.cite(to,index+1,end-index+1),ref.id]})
        results.push({from,line:i,build})
        break
      }
    }
  }
  // Show calls in source order within each file, starting with entry files.
  const order=[...new Set(edges.map(edge=>edge.from))]
  return results.sort((a,b)=>order.indexOf(a.from)-order.indexOf(b.from)||a.line-b.line)
    .slice(0,3).map(result=>result.build())
}
