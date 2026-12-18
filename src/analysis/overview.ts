import type { OverviewBlock, Target } from '../types.ts'
import type { Context } from './evidence.ts'

// The local snapshot is immutable and its example and tests are checked together.
function sample({cite}:Context):OverviewBlock[] {
  return [
    {title:'How matching works',
      text:'Two sign-ups can belong to the same inbox even when the addresses look different. RosterTrim trims surrounding spaces and lowercases each address for comparison. It stores the comparison key in a set and keeps the original spelling in the first row.',
      evidenceIds:[cite('src/roster.js',8,13),cite('test/roster.test.js',8,7)]},
    {title:'The default example',
      text:'Ava signs up twice and Lee signs up once in guests.csv. The command-line tool prints “3 rows, 2 unique emails, 1 duplicate”. The original CSV stays unchanged.',
      evidenceIds:[cite('examples/guests.csv',1,4),cite('src/cli.js',4,4),cite('test/roster.test.js',8,7)]},
    {title:'Data limits',
      text:'The parser expects a header followed by a name and an email on each line. A comma inside a quoted name will split the row incorrectly. People who share an inbox count as one address, so the total cannot confirm attendance.',
      evidenceIds:[cite('src/roster.js',1,6),cite('README.md',22,3)]}
  ]
}

const purpose='What it does'
const features='Key features'
const design='How it works'
const cases='Included examples'
const example='Inputs and outputs'
const limits='Limitations'
const structure='Code structure'
const topics=[purpose,features,design,cases,example,structure,limits]
const listMarker=/^\s*(?:[-*+]|\d+[.)])\s+/
const unsafe=/ignore\b|disregard|forget\b|reveal\b|instructions?\b|override\b|you are (?:an? |now)|act as\b|system\s*(?:prompt|:)|assistant\s*:|prompt\b|password|secret|credential|api[_ -]?key|access[_ -]?key|token\b|private key|redacted|\b(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-|AIza|AKIA)[\w-]{8,}|[\w-]{40,}|\.env\b|javascript:|:\/\/|[\p{Cc}\p{Cf}]/iu
const noise=/^(?:from |import |export |const |let |var |git |python3? |run |install |see |read |please |check out |learn more|usage:|example:|copyright|license|build status)|\b(?:npm|pnpm|yarn|npx|pip3?|sudo|curl|wget|bash|powershell|docker run|shields\.io|sponsors?|donate|discord)\b|[|<>$={}\\[\]\x60~*]|\w+\([^)]*\)|&\w+;|https?:/i

function prose(raw:string) {
  if(raw.length>1200 || /!\[|<\/?(?:script|style|img|iframe|svg)\b/i.test(raw))return ''
  const text=raw.replace(/\[([^\]]+)\](?:\([^)]+\)|\[[^\]]*\])/g,'$1')
    .replace(/<\/?(?:b|strong|i|em|code|p|a)(?:\s+[^>]*)?>/gi,'')
    .replace(/[\x60*]|__|\p{Extended_Pictographic}|\ufe0f/gu,'').replace(/\b_([^_]+)_\b/g,'$1')
    .replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()
  if(unsafe.test(text)||noise.test(text)||!/[\p{L}]{2}/u.test(text)||!text.includes(' ')||/[:;,]$/.test(text))return ''
  return text
}

function topic(heading:string,level:number) {
  if(/\b(?:install\w*|setup|getting started|configuration|contribut\w*|support|license|roadmap|security|development|testing|deployment|requirements|sponsors?|changelog|acknowledg\w*)\b/i.test(heading))return ''
  if(/\b(?:limitations?|limits?|caveats?|known issues?|constraints?|trade.offs?)\b/i.test(heading))return limits
  if(/\b(?:how it works|architecture|design|internals|implementation|workflow|data flow)\b/i.test(heading))return design
  if(/\b(?:features?|capabilities|highlights?|functionality|benefits?)\b/i.test(heading))return features
  if(/\bexamples\b/i.test(heading))return cases
  if(/\b(?:inputs?|outputs?|results?|examples?|usage|quick ?start|formats?|returns?)\b/i.test(heading))return example
  if(level===1 || /\b(?:about|introduction|overview|what|why|purpose|description|motivation|use cases?|audience)\b/i.test(heading))return purpose
  return ''
}

// Preserve the exact source range for wrapped paragraphs and individual bullets.
// Fences, YAML front matter, hidden comments and command sections are never prose.
function readDocs(lines:string[],add:(title:string,text:string,start:number,count:number)=>void) {
  let title=purpose,fence='',comment=false,frontmatter=lines[0]?.trim()==='---'
  let paragraph='',start=0
  function flush(i:number) {
    if(title && paragraph) {
      const value=prose(paragraph)
      if(value) add(title,value,start+1,i-start)
    }
    paragraph=''
  }
  for(let i=0;i<lines.length;i++) {
    const raw=lines[i],line=raw.trim()
    if(frontmatter) {
      if(i>0 && /^(?:---|\.\.\.)$/.test(line)) frontmatter=false
      continue
    }
    if(fence) {
      if(line.startsWith(fence) && line.replace(/^[~\x60]+/,'').trim()==='')fence=''
      continue
    }
    if(comment || line.includes('<!--')) {
      flush(i)
      comment=!line.includes('-->')
      continue
    }
    const opening=line.match(/^(\x60{3,}|~{3,})/)
    if(opening){flush(i);fence=opening[1];continue}
    const heading=line.match(/^(#{1,6})\s+(.+)/)
    const underline=line && lines[i+1]?.match(/^\s*(={3,}|-{3,})\s*$/)
    if(heading || underline) {
      flush(i)
      title=topic(heading?.[2]||line,heading?heading[1].length:underline?.[0].includes('=')?1:2)
      if(!heading)i++
      continue
    }
    if(!title || !line || /^(?: {4}|\t)|^\s*(?:[#!<|>:$]|\.{2}\s|\[.+\]:|[-=*]{3,}|\x60{2})/.test(raw)) {
      flush(i)
      continue
    }
    if(listMarker.test(raw)) {
      flush(i)
      if(title===cases||title===features){
        // Read a contiguous list of short labels as one sentence. This also
        // preserves single-word examples that would be lost as standalone prose.
        const labels:string[]=[]
        let j=i
        while(j<lines.length&&listMarker.test(lines[j])&&labels.length<8){
          const name=lines[j].replace(listMarker,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[\x60*]/g,'').trim()
          if(!/^[\p{L}\d][\p{L}\d +/&_.-]{1,48}$/u.test(name)||noise.test(name)||unsafe.test(name)||/[.!?]$/.test(name))break
          labels.push(name);j++
        }
        if(labels.length>1 && labels.join(', ').length<215){
          add(title,(title===cases?'The examples cover ':'The project lists ')+join(labels)+'.',i+1,labels.length)
          i=j-1
          continue
        }
      }
    }
    if(!paragraph)start=i
    if(paragraph.length<=1200)paragraph+=(paragraph?' ':'')+line.replace(listMarker,'')
  }
  flush(lines.length)
}

const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\d]/gu,'')
const join=(values:string[])=>new Intl.ListFormat('en',{style:'long'}).format(values)
const usable=(value:string)=>/^[\w@./:-]{1,80}$/.test(value)&&!unsafe.test(value)

function codeDetails(ctx:Context,target:Target,scope:string[]):OverviewBlock|undefined {
  const entry=target.entries.find(path=>scope.includes(path)&&usable(path))
  if(!entry)return
  const symbols=new Map<string,number>(),routes=new Map<string,number>(),sentences:string[]=[]
  const lines=ctx.lines[entry]
  for(const [i,line] of lines.entries()) {
    if(line.length>320 || unsafe.test(line.trim()))continue
    const route=line.match(/^\s*@?(?:app|router)\.(get|post|patch|put|delete)\(\s*['"](\/[\w:./-]{0,70})['"]/i)
    const symbol=line.match(/^(?:(?:export|default|async|public|pub)\s+)*(?:(?:def|function|class|fn|func)\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?\()/)
    const name=symbol?.[1]||symbol?.[2]
    if(route) routes.set(route[1].toUpperCase()+' '+route[2],i+1)
    else if(name && usable(name) && symbols.size<2)symbols.set(name,i+1)
    if(routes.size===2)break
  }
  const items=routes.size?routes:symbols
  const refs=[...items.values()].map(i=>ctx.cite(entry,i))
  if(items.size)sentences.push(entry+(routes.size?' registers ':' defines ')+join([...items.keys()])+'.')
  const imports=target.dependencies.filter(d=>d.from===entry && usable(d.to) && (!ctx.paths.includes(d.to) || scope.includes(d.to))).slice(0,2)
  if(imports.length) {
    const text=(sentences.length?'It':entry)+' imports '+join(imports.map(d=>d.to))+'.'
    if(text.length+sentences.join(' ').length<290) {
      sentences.push(text)
      refs.push(...imports.flatMap(d=>d.evidenceIds))
    }
  }
  if(sentences.length)return {title:structure,text:sentences.join(' '),evidenceIds:[...new Set(refs)]}
}

// Accept only literal, adjacent documented examples. A test, a heading, or an
// unrelated output farther down the file cannot establish this input/result pair.
function examplePair(ctx:Context,target:Target,path:string):OverviewBlock|undefined {
  const step=target.steps?.find(s=>s.id==='summary')
  if(!step)return
  const proof=ctx.tour.evidence.find(e=>e.path===path && step.evidenceIds.includes(e.id))
  if(!proof || proof.startLine<2 || unsafe.test(step.input+' '+step.result))return
  const input=ctx.lines[path][proof.startLine-2].trim()
  if(/^#{1,6}\s/.test(proof.excerpt) && (!target.entries.some(e=>e.endsWith('.py')) || /^#\s+(?:example|install|usage|features|about|license|setup|contributing|limitations?|development|support)\b/i.test(proof.excerpt)))return
  const call=input.match(/^(?:await )?([a-zA-Z][\w.]{0,40})\(\s*(['"])([\p{L}\p{N}\p{So}_ .,!?-]{1,70})\2\s*\);?$/u)
  const output=step.result.match(/^['"]?([\p{L}\p{N}\p{So}_ .,!?-]{1,85})['"]?$/u)
  if(!call || !output || step.input!==input || /^(?:console\.|print|alert|eval)/.test(call[1]))return
  if(noise.test(output[1]) || noise.test(call[3]))return
  return {title:example,text:'The README shows '+call[1]+' turning “'+call[3]+'” into “'+output[1]+'”.',
    evidenceIds:[ctx.cite(path,proof.startLine-1,2)]}
}

// Describe explicit I/O calls when a small command-line project lacks an example.
// Keep literal arguments, user data and arbitrary command strings out of the text.
function sourceFlow(ctx:Context,target:Target,scope:string[]):OverviewBlock|undefined {
  for(const entry of target.entries) {
    if(!scope.includes(entry)||!usable(entry))continue
    const operations=new Map<string,number>()
    for(const [i,line] of ctx.lines[entry].entries()) {
      if(line.length>320 || unsafe.test(line.trim()) || /^\s*(?:#|\/\/|\*)/.test(line))continue
      const code=line.replace(/(['"\x60])(?:\\.|(?!\1)[^\\])*\1/g,'').split(/\/\/|#/)[0]
      if(/\b(?:process|sys)\.argv(?:\[|\.slice\()/.test(code))operations.set('reads command-line arguments',i+1)
      else if(/\b(?:process|sys)\.stdin\b|(?:^|=)\s*input\(/.test(code))operations.set('reads standard input',i+1)
      if(/\b(?:readFileSync|readFile|read_to_string)\(/.test(code))operations.set('reads a file',i+1)
      if(/^\s*(?:console\.log|print|fmt\.Println|println!)\(/.test(line))operations.set('prints to the console',i+1)
      else if(/^\s*(?:await )?(?:fs\.)?(?:writeFileSync|writeFile)\(/.test(line))operations.set('writes to a file',i+1)
      if(/\.chat\.completions\.create\s*\(/.test(code))operations.set('requests a chat completion',i+1)
      else if(/\.embeddings\.create\s*\(/.test(code))operations.set('requests embeddings',i+1)
      else if(/\.images\.generate\s*\(/.test(code))operations.set('requests an image',i+1)
      if(operations.size>=3)break
    }
    if(operations.size)return {title:example,text:entry+' '+join([...operations.keys()])+'.',
      evidenceIds:[...new Set(operations.values())].map(line=>ctx.cite(entry,line))}
  }
}

export function buildOverview(ctx:Context,target:Target,scope:string[]):OverviewBlock[] {
  if(ctx.tour.sample && ctx.tour.name==='RosterTrim')return sample(ctx)
  const sections=new Map<string,OverviewBlock>()
  const prefix=target.cwd==='.'?'':target.cwd+'/'
  const direct=scope.filter(p=>p.startsWith(prefix)&&!p.slice(prefix.length).includes('/'))
  const readme=direct.find(p=>/^readme(?:\.(?:mdx?|rst|txt|markdown))?$/i.test(p.slice(prefix.length)))
    || (target.cwd==='.'?scope.find(p=>!p.startsWith('.github/') && /\.(?:mdx?|rst)$/i.test(p)):undefined)
  const summary=normalize(target.description)
  const used=new Set<string>()
  function add(title:string,text:string,path:string,start:number,count=1) {
    const block=sections.get(title) || {title,text:'',evidenceIds:[]}
    if(block.evidenceIds.length>=3)return
    const before=block.text
    for(const sentence of text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)) {
      const key=normalize(sentence)
      if(!key || used.has(key) || summary.includes(key) || (summary.length>18 && key.startsWith(summary)))continue
      const clean=sentence.replace(/^(?:expected )?(?:output|result)\s*:\s*/i,'The example gives ')
      const value=clean+(/[.!?。]$/.test(clean)?'':'.')
      if(block.text.length+value.length+1>290)break
      block.text+=(block.text?' ':'')+value
      used.add(key)
    }
    if(block.text!==before) {
      block.evidenceIds.push(ctx.cite(path,start,count))
      sections.set(title,block)
    }
  }
  if(readme)readDocs(ctx.lines[readme],(title,text,start,count)=>add(title,text,readme,start,count))
  const manifest=direct.find(p=>/^(?:package\.json|pyproject\.toml|Cargo\.toml)$/.test(p.slice(prefix.length)))
  if(manifest && !sections.has(purpose) && (summary.length<40 || !sections.size)) {
    const json=manifest.endsWith('.json')
    const index=ctx.lines[manifest].findIndex(line=>json?/"description"\s*:/.test(line):/^\s*description\s*=/.test(line))
    if(index>=0) {
      try {
        const raw=json?JSON.parse(ctx.files[manifest])?.description:ctx.lines[manifest][index].match(/=\s*['"](.+)['"]/)?.[1]
        if(typeof raw==='string')add(purpose,prose(raw),manifest,index+1)
      }catch { /* A malformed manifest cannot establish a description. */ }
    }
  }
  // Prefer the file actually launched by the documented command when
  // several CLI or server files exist in a project.
  const launch=target.setup?.find(s=>s.phase==='run'&&s.command)?.command
  const launched=launch && scope.find(p=>usable(p) && /\.(?:[cm]?js|py)$/.test(p) && launch.split(' ').some(word=>word.replace(/^\.\//,'')===p.slice(prefix.length)))
  const focus=launched?{...target,entries:[launched,...target.entries.filter(p=>p!==launched)]}:target
  if(!sections.has(example)) {
    const flow=(readme && examplePair(ctx,target,readme)) || sourceFlow(ctx,focus,scope)
    if(flow)sections.set(flow.title,flow)
  }
  if(sections.size<5) {
    const code=codeDetails(ctx,focus,scope)
    if(code)sections.set(code.title,code)
  }
  const result=topics.flatMap(k=>sections.get(k)||[])
  if(result.length>5)result.splice(result.findIndex(v=>v.title===structure),1)
  if(result.length<2 && !sections.has(limits)) {
    const path=readme||manifest||scope[0]
    if(path)result.push({title:'What remains unclear',
      text:!target.entries.length?'The inspected files do not establish a runnable entry point for this project.'
        :sections.has(example)?'The inspected files leave the supported data formats and error handling unclear.'
        :'The inspected files leave the expected inputs or results unclear.',
      evidenceIds:[ctx.cite(path,1,5)]})
  }
  return result
}
