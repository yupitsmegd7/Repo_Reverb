import type { Evidence } from '../types.ts'

export type ValueTrace = {
  input:string
  basis:'illustrative'|'documented'
  steps:{line:number; action:string; value:string}[]
}

type Operation = {line:number; method:string; from?:string; to?:string; saved?:string}
const sensitive=/password|passwd|secret|token|credential|api[_ -]?key|authorization|redacted|private[_ -]?key|ignore|instructions?|[\w-]{26,}|\b(?:sk-|gh[pousr]_|github_pat_|AKIA|AIza|xox[baprs]-)/i

// Recognize a single, complete, straight-line helper. Each assignment must
// consume the previous value. Unknown expressions invalidate the whole trace.
function parse(e:Evidence) {
  const py=/\.py$/i.test(e.path)
  if(!py && !/\.[cm]?[tj]sx?$/i.test(e.path))return
  if(e.excerpt.length>6400 || e.excerpt.includes('…') || sensitive.test(e.excerpt))return
  const lines=e.excerpt.trimEnd().split(/\r?\n/)
  if(!lines.length || lines.length>24 || lines.some(line=>line.length>360) || e.startLine+lines.length-1>e.endLine)return
  const head=lines[0].trim()
  const def=py
    ? /^def\s+([A-Za-z_]\w*)\s*\(\s*([A-Za-z_]\w*)\s*(?::\s*str\s*)?\)\s*(?:->\s*str\s*)?:/.exec(head)
    : /^(?:export\s+)?(?:default\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(\s*([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?\)\s*(?::\s*string\s*)?\{/.exec(head)
  const arrow=!py && /^(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\(\s*([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?\)|([A-Za-z_$][\w$]*))\s*(?::\s*string\s*)?=>\s*/.exec(head)
  const signature=def||arrow
  if(!signature)return
  const name=signature[1]
  let variable=signature[2]||signature[3]
  const declared=new Set([variable])
  lines[0]=head.slice(signature[0].length)
  if(!py) {
    const inline=arrow && !lines[0].startsWith('{')
    if(inline)lines[0]='return '+lines[0]
    else {
      if(arrow)lines[0]=lines[0].slice(1)
      const end=lines.length-1
      if(!/\}\s*;?\s*$/.test(lines[end]))return
      lines[end]=lines[end].replace(/\}\s*;?\s*$/,'')
    }
  }
  const ops:Operation[]=[]
  let returned=false
  let indent=''
  for(const [i,raw] of lines.entries()) {
    if(!raw.trim())continue
    const line=e.startLine+i
    if(py&&i>0) {
      const spacing=raw.match(/^\s*/)?.[0]
      if(!spacing || (indent && spacing!==indent))return
      indent=spacing
    }
    for(const part of py?[raw]:raw.split(';')) {
      const stmt=part.trim()
      if(!stmt)continue
      if(returned)return
      const ret=/^return\s+/.exec(stmt)
      const assignment=py?/^([A-Za-z_]\w*)\s*=\s*/.exec(stmt)
        :/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*string\s*)?=\s*/.exec(stmt)
      const prefix=ret||assignment
      if(!prefix)return
      const expr=stmt.slice(prefix[0].length)
      if(!expr.startsWith(variable))return
      let rest=expr.slice(variable.length).trim()
      const count=ops.length
      while(rest) {
        // Delimiters are single punctuation characters. A replacement may
        // also be empty. Repository regexes and arbitrary literals are excluded.
        const unary=(py?/^\.(strip|lower|upper)\(\s*\)/:/^\.(trim|toLowerCase|toUpperCase)\(\s*\)/).exec(rest)
        const replace=/^\.(replaceAll|replace)\(\s*(["'])([ .,!?_\/-])\2\s*,\s*(["'])([ .,!?_\/-]?)\4\s*\)/.exec(rest)
        const match=unary||replace
        if(!match || (py&&match[1]==='replaceAll') || ops.length>=10)return
        const method=py&&match[1]==='replace'?'replaceAll':match[1]
        ops.push({line,method,from:match[3],to:match[5]})
        rest=rest.slice(match[0].length).trim()
      }
      if(assignment) {
        if(count===ops.length || (!py&&declared.has(assignment[1])))return
        variable=assignment[1]
        declared.add(variable)
        ops[ops.length-1].saved=variable
      } else {
        if(!ops.length)return
        if(count===ops.length)ops.push({line,method:'return'})
        returned=true
      }
    }
  }
  if(returned)return {name,ops}
}

const symbol=(s:string)=>s===' '?'a space':'“'+s+'”'
function trace(ops:Operation[],input:string):ValueTrace['steps'] {
  let value=input
  return ops.map(({method,line,from,to,saved})=>{
    let action:string
    const before=value
    if(method==='trim'||method==='strip'){
      action='Remove spaces from both ends'
      value=value.trim()
    } else if(method==='lower'||method==='toLowerCase'){
      action='Change the letters to lowercase'
      value=value.toLowerCase()
    } else if(method==='upper'||method==='toUpperCase'){
      action='Change the letters to uppercase'
      value=value.toUpperCase()
    } else if(from && to!==undefined) {
      const first=method==='replace'
      const part=from===' '?'space':symbol(from)
      const what=first?'the first '+part:'every '+part
      action=to?'Replace '+what+' with '+symbol(to):'Remove '+what
      value=first?value.replace(from,to):value.replaceAll(from,to)
    } else {
      return {line,action:'Return the saved value to the caller.',value}
    }
    action+=before===value?'. This step leaves the example unchanged.':'.'
    if(saved)action+=' Save the result as '+saved+'.'
    return {line,action,value}
  })
}

export function valueTrace(e:Evidence,example?:string):ValueTrace|undefined {
  const parsed=parse(e)
  if(!parsed)return
  const {name,ops}=parsed
  const pair=example && example.length<260 && !sensitive.test(example)
    ? /^The README shows ([A-Za-z_]\w*) turning “([\w .,!?-]{1,70})” into “([\w .,!?-]{1,85})”\.$/.exec(example) : null
  if(pair&&pair[1]===name){
    const steps=trace(ops,pair[2])
    if(steps.at(-1)?.value===pair[3])return {input:pair[2],basis:'documented',steps}
  }
  const separator=ops.find(op=>op.from)?.from||' '
  const padding=ops.some(op=>op.method==='trim'||op.method==='strip')?'  ':''
  const input=padding+'Hello'+separator+'World'+padding
  return {input,basis:'illustrative',steps:trace(ops,input)}
}
