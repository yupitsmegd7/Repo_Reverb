// Reading notes are based on the displayed lines, never on executing the project.
// Keep names short and leave quoted values, credentials and comments out of prose.
function clean(lines, py) {
  let quote = ''
  return lines.map(line => {
    let code = ''
    for (let i=0; i<line.length;) {
      const c = line[i]
      if (quote) {
        if (line.startsWith(quote,i)) { i+=quote.length; quote=''; code+=' ' }
        else i+=c==='\\' && quote!=='*/' ? 2 : 1
        continue
      }
      if (py ? c==='#' : line.startsWith('//',i)) break
      if (!py && line.startsWith('/*',i)) { quote='*/'; i+=2; continue }
      if (c==='"' || c==="'" || (!py && c==='\x60')) {
        quote = py && line.startsWith(c.repeat(3),i) ? c.repeat(3) : c
        code+='~'
        i+=quote.length
        continue
      }
      code+=c
      i++
    }
    return code.trim().replace(/;$/, '').trim()
  })
}

const unsafe=/password|passwd|secret|token|credential|api_?key|private_?key|authorization|redacted|ignore_?previous|[A-Za-z0-9]{28}/i
const list=new Intl.ListFormat('en')
function quoteName(value) {
  return value && /^[a-zA-Z_$][\w$]{0,35}(?:\.[a-zA-Z_$][\w$]{0,35}){0,2}$/.test(value) && !unsafe.test(value) ? '`'+value+'`' : ''
}
function names(raw) {
  const parts=raw.replace(/,\s*$/,'').split(',').map(p=>quoteName(p.trim().split(/[?:=\s]/)[0]))
  return parts.length<=5 && parts.every(Boolean) ? list.format(parts) : ''
}

// Match the outer method chain only. For example, a filter inside a map
// changes an individual item rather than the whole list.
function transforms(expr,py) {
  const ops=[]
  let depth=0
  for(const m of expr.matchAll(/[()]|\.(\w+)\s*\(/g)) {
    if(m[0]===')') { if(--depth<0)break;continue }
    depth++
    if(depth!==1 || !m[1])continue
    const arg=expr.slice(m.index+m[0].length).trimStart()
    const op=m[1]
    if((op==='trim'&&!py)||(op==='strip'&&py&&arg.startsWith(')')))ops.push('remove whitespace from both ends')
    else if(op==='toLowerCase'||op==='lower')ops.push('convert the text to lowercase')
    else if(op==='toUpperCase'||op==='upper')ops.push('convert the text to uppercase')
    else if(op==='split')ops.push(arg.startsWith(')')?(py?'split the text at runs of whitespace':'wrap the string in a one-item list'):'use `split()` to separate the text into pieces')
    else if(op==='slice'&&/^1\s*\)/.test(arg))ops.push('skip the first item')
    else if(op==='filter')ops.push(/^Boolean\s*\)/.test(arg)?'drop values that count as false':'keep only items that pass the `filter()` test')
    else if(op==='map')ops.push('use `map()` to build a new list with one result per item')
    else if(op==='replaceAll')ops.push('use `replaceAll()` to replace every match with the second argument')
    else if(op==='replace')ops.push('replace matching text with the supplied replacement')
    else if(op==='join')ops.push('combine the pieces into a string with a separator between them')
    if(ops.length===4)break
  }
  return ops
}

function describe(code,py) {
  if (!code || /…/.test(code) || unsafe.test(code))return ''
  const sig=code.match(/^(?:(?:export|default|async)\s+)*(?:def|function)\s+(\w+)\s*\(([^()]*)\)/)
    || code.match(/^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(([^()]*)\)\s*=>/)
  if(sig) {
    const fn=quoteName(sig[1]),args=names(sig[2])
    const intro=fn&&args?'Inside '+fn+', '+args+(args.includes(' and ')?' are the names for the incoming values.':' is the name for the incoming value.'):''
    const tail=code.slice(sig[0].length).trim()
    const block=tail.startsWith('{')
    const body=(block?tail.slice(1).replace(/\s*\}$/,''):tail.replace(/^:/,'')).trim().replace(/;$/,'')
    if(/^return\b/.test(body)||(!block&&sig[0].endsWith('=>')&&/^\w+\./.test(body))) {
      return [intro,describe(body.startsWith('return')?body:'return '+body,py)].filter(Boolean).join(' ')
    }
    return intro
  }
  const n=(v,fallback)=>quoteName(v)||fallback
  const state=!py&&code.match(/^(?:const|let)\s+\[\s*(\w+)\s*,\s*(\w+)\s*\]\s*=\s*(?:React\.)?useState(?:<[^<>(]+>)?\s*\(/)
  if(state)return 'React remembers '+n(state[1],'this value')+' between renders. Calling '+n(state[2],'the update function')+' asks React to use a new value the next time it draws this component.'
  if(!py&&/^(?:React\.)?useEffect\(\s*\(\s*\)\s*=>/.test(code))return 'React runs this effect after updating the screen. Look at the list at the end of the effect to see which changes can trigger it again.'
  const change=!py&&code.match(/\bon(Click|Change|Submit)=\{(\w+)\}/)
  if(change)return 'When '+({Click:'the user clicks this element',Change:'the value changes',Submit:'the form is submitted'})[change[1]]+', React calls '+n(change[2],'the handler')+'. Look inside that function for the next step.'
  const loop=code.match(/^for\b\s*(?:\(\s*(?:const|let|var)\s+)?(\w+)\s+(of|in)\s+([\w.]+)\s*[):]/)
  if(loop) return 'Take one '+(!py&&loop[2]==='in'?'property name':'item')+' at a time from '+n(loop[3],'the collection')+'. Inside the loop, '+n(loop[1],'the loop variable')+' refers to the current one.'
  if(code==='continue')return 'Skip the rest of this pass through the loop and move on to the next one.'
  const inc=code.match(/^([\w.]+)\s*(?:\+\+|\+=\s*1)$/)
  if(inc)return 'Increase '+n(inc[1],'the counter')+' by one.'
  const add=code.match(/^([\w.]+)\.(add|push|append)\(\s*([\w.]+)\s*\)$/)
  if(add)return add[2]==='add'?'Record '+n(add[3],'this value')+' in '+n(add[1],'the collection')+' so later checks can find it.'
    :'Append '+n(add[3],'this item')+' to the end of '+n(add[1],'the list')+', preserving the order of earlier items.'
  const cond=code.match(/^(?:if|elif)\b\s*\(?\s*(not\s+|!)?([\w.]+)(?:\.has\((\w+)\)|\s+in\s+([\w.]+))?\s*[):]/)
  if(cond) {
    const [,neg,subject,key,container]=cond
    const check=key||container?n(key||subject,'the item')+(neg?' is absent from ':' is already in ')+n(container||subject,'the collection')
      :n(subject,'the condition')+(neg?' counts as false':' counts as true')
    return 'If '+check+', '+(/^\s*\{?\s*return\b/.test(code.slice(cond[0].length))?'the function returns here and skips the remaining work.':'take this branch. Otherwise, skip its body.')
  }
  if(/^(?:assert(?:\s|\(|\.(?:equal|deepEqual|deepStrictEqual|strictEqual)\()|expect\(.*\)\.to\w+\()/.test(code)) {
    const actual=code.match(/^(?:assert(?:\.\w+)?\s*\(?|expect\()\s*([\w.]+)\s*[,)=!]/)?.[1]
    if(/^assert\.deep/.test(code))return 'Check the contents of '+n(actual,'the result')+' against the expected structure. For lists, the order matters too.'
    if(actual&&/(?:equal|Equal|==|toBe\()/.test(code))return 'Compare '+n(actual,'the result')+' with the expected value. A mismatch fails this check.'
    return 'This check fails if its condition is false.'
  }
  const print=code.match(/^(?:console\.log|print)\(\s*([\w.]+)?/)
  if(print&&py&&/\bfile\s*=/.test(code))return 'Write the value to the destination specified by the file argument.'
  if(print&&!/^(?:console\.log|print)\(\s*\)$/.test(code)) {
    const value=code.slice(print[0].length).trimStart().startsWith(')')?n(print[1],'the value'):'the result'
    return 'Print '+value+' so the person running the program can see it in the console.'
  }
  const assign=code.match(/^(?:(?:const|let|var)\s+)?([\w.]+)(?:\s*:\s*[\w.[\]]+)?\s*=(?!=|>)\s*(.+)$/)
  const dest=assign&&n(assign[1],'the variable')
  const returns=/^return\b/.test(code)
  const expr=(assign?.[2]??code.replace(/^return\s*/,'')).trim()
  if(returns&&!expr)return 'Stop here and return control to the caller without supplying an explicit value.'
  if(dest) {
    if(/^(?:new Set|set)\(\)$/.test(expr))return 'Start '+dest+' as an empty set. It stores each distinct value only once.'
    if(/^(?:\[\]|list\(\))$/.test(expr))return 'Start '+dest+' as an empty list. Items added at the end keep their order.'
    if(expr==='0')return 'Set '+dest+' to zero before any changes are made.'
    if(/^readFileSync\(\s*process\.argv\[2\]/.test(expr))return 'Use the first argument after the script name as a file path. Wait for the file to load and store its contents in '+dest+'.'
    if(/^(?:await\s+)?fetch\(/.test(expr))return expr.startsWith('await')?'Wait for the network response and store it in '+dest+'. Reading the response body is a separate step.':'Start a network request. '+dest+' holds a promise for the response.'
    if(/^await\s+[\w.]+\.json\(\)/.test(expr))return 'Read the body as JSON and store the decoded data in '+dest+'. Invalid JSON can make this step fail.'
    if(/^(?:process|sys)\.argv/.test(expr))return 'Read the command-line arguments and put the selected value in '+dest+'.'
  }
  const unpack=code.match(/^(?:(?:const|let|var)\s+)?[[{]([\w ,]+)[\]}]\s*=\s*([\w.]+)\(/)
  if(unpack&&names(unpack[1]))return 'Call '+n(unpack[2],'the function')+' and unpack its result into '+names(unpack[1])+'.'
  if(returns&&!py&&/^\{\s*[\w ,]+\}$/.test(expr)) {
    const fields=names(expr.slice(1,-1))
    if(fields)return 'Return one object containing '+fields+'. The caller can read each field by name.'
  }
  if(!returns&&!dest&&!/^(?:[\w.]+|~)\./.test(expr))return ''
  if(returns&&py&&/^len\([\w.]+\)$/.test(expr))return 'Return the number of items in '+n(expr.slice(4,-1),'the collection')+'.'
  if(returns&&!py&&/^[\w.]+\.length$/.test(expr))return 'Read the length of '+n(expr.slice(0,-7),'the value')+' and send that count back to the caller.'
  const ops=transforms(expr,py)
  if(ops.length) {
    const start=expr.match(/^([\w.]+)\.\w+\s*\(/)?.[1]
    const first=start&&!(py&&expr.includes('.join('))&&quoteName(start)
    const instructions=ops.join(', then ')
    const sentence=first?'Take '+first+' and '+instructions:instructions[0].toUpperCase()+instructions.slice(1)
    return sentence+'.'+(dest?' Save the result in '+dest+'.':returns?' Send the result back to the caller.':'')
  }
  if(!returns&&!dest)return ''
  const call=expr.match(/^(?:await\s+)?([\w.]+)\(([\w.]*|~)\s*\)$/)
  if(call) {
    const input=quoteName(call[2])
    return 'Call '+n(call[1],'the function')+(input?' with '+input:'')+(expr.startsWith('await ')?' and wait for it to finish.':'.')+
      (dest?' Store the result in '+dest+'.':' Return its result to the caller.')
  }
  if(returns&&quoteName(expr))return 'Send '+quoteName(expr)+' back to the code that called this function.'
  if(returns&&expr==='~')return 'The function ends here and hands a string back to its caller.'
  return ''
}

/**
 * @param {{path:string, startLine:number, endLine:number, excerpt:string}} e
 * @returns {{line:number, endLine:number, text:string}[]}
 */
export function codeNotes(e) {
  const py=/\.py$/i.test(e.path)
  if(!py&&!/\.[cm]?[tj]sx?$/i.test(e.path))return []
  const lines=clean(e.excerpt.slice(0,12000).split(/\r?\n/,32).map(line=>line.slice(0,360)),py)
  const notes=[]
  for(let i=0;i<lines.length && notes.length<12 && e.startLine+i<=e.endLine;i++) {
    let text=describe(lines[i],py)
    if(!text||notes.some(note=>note.text===text))continue
    const line=e.startLine+i
    const grouped=line<e.endLine&&lines[i+1]==='continue'&&text.startsWith('Increase ')
    if(grouped) { text=text.slice(0,-1)+', then skip the remaining work for this item.';i++ }
    notes.push({line,endLine:grouped?line+1:line,text})
  }
  return notes
}
