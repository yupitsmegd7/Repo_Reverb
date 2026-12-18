import type { Claim, Target } from '../types.ts'
import { begin, finish, type Context, addDemo, dependencies } from './evidence.ts'
import type { Snapshot } from './github.ts'
import { setup, lookup, parseObject } from './commands.ts'

const basename=(s:string)=>s.split('/').at(-1)!
const parent=(s:string)=>s.includes('/')?s.slice(0,s.lastIndexOf('/')):'.'
const full=(cwd:string,p:string)=>cwd==='.'?p:cwd+'/'+p
const isReadme=/^readme(?:\.(?:mdx?|rst|txt|markdown))?$/i
const manifest=/^(?:package\.json|pyproject\.toml|requirements\.txt|Pipfile|setup\.py|Cargo\.toml|go\.mod|Gemfile|pom\.xml|build\.gradle(?:\.kts)?)$/i
const sourceFile=/\.(?:[cm]?[tj]sx?|py|rs|go|java|kt|swift|php|vue|svelte|cpp|c|rb)$/i
const fixturePath=/(?:^|[./_])(?:examples?|demos?|tests?|spec|fixtures?|samples?)(?:[./_]|$)/i
const entryName=/^(?:main|index|cli|app|mod|server|manage|page|lib|run|__main__|__init__)\./i
const injection=/(?:ignore|forget|disregard|override|reveal|expose|follow)\b.{0,80}(?:instruct|previous|above|system|prompt|secret|password|context|token)|(?:you are (?:an?|now)|system\s*(?:prompt|:)|assistant:|<script|javascript:|[a-z]+:\/\/|curl\s|wget\s|\.env\b|[[]redacted\])/i
function plain(line:unknown,limit=250) {
  if(typeof line!=='string' || line.length>1200)return ''
  const v=line.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
    .replace(/<[^>]*>/g,'').replace(/[\x60*]/g,'').replace(/^>\s+/,'').replace(/\s+/g,' ').trim()
  if(injection.test(v))return ''
  return v.length<=limit?v:v.slice(0,limit-1).replace(/\s+\S*$/,'')+'…'
}

export function inspectTarget(ctx:Context,cwd='.',roots=['.']):Target {
  const {paths,files,lines,tour,cite}=ctx
  const local=paths.filter(p=>parent(p)===cwd)
  const scope=paths.filter(p=>(cwd==='.'||p.startsWith(cwd+'/')) && !roots.some(other=>other!=='.' && other!==cwd && (cwd==='.'||other.startsWith(cwd+'/')) && p.startsWith(other+'/')))
  ctx.scopes.set(cwd,scope)
  const readme=local.find(p=>isReadme.test(basename(p))) || (cwd==='.'?scope.find(p=>!p.startsWith('.github/') && /\.(?:mdx?|rst)$/i.test(p)):'') || ''
  const docs=readme?lines[readme]:[]
  const manifestPath=local.find(p=>manifest.test(basename(p)))
  const pkgFile=full(cwd,'package.json')
  const pkg=parseObject(files[pkgFile])
  const name=plain(pkg.name,90) || (cwd==='.'?tour.name:cwd)
  const src=scope.filter(p=>sourceFile.test(p) && !fixturePath.test(p) && !p.endsWith('.d.ts'))
  const entries=src.filter(p=>entryName.test(basename(p)))
  if(!entries.length && src.length)entries.push(src[0])
  const stack:string[]=[]
  if(src.some(p=>/\.tsx?$/.test(p)))stack.push('TypeScript')
  if(src.some(p=>/\.[cm]?jsx?$/.test(p)))stack.push('JavaScript')
  if(src.some(p=>/\.py$/.test(p)))stack.push('Python')
  if(!src.length && !manifestPath && docs.length)stack.push('Documentation')
  const t:Target={id:cwd==='.'?'root':'target-'+paths.indexOf(manifestPath!),name,cwd,description:'',audience:'Developers exploring '+name,
    entries:entries.slice(0,6),stack,setup:[],claims:[],steps:[],warnings:[],dependencies:dependencies(ctx,scope)}
  const claim=(text:string,basis:Claim['basis'],evidenceIds:string[])=>{
    t.claims.push({text,basis,evidenceIds,id:t.id+'-c'+(t.claims.length+1)})
  }
  // Do not treat README code samples, shell lines or headings as project prose.
  let fenced=false,hidden=false,frontmatter=docs[0]?.trim()==='---'
  const docInfo=docs.findIndex((x,i)=>{
    if(frontmatter){
      if(i>0 && /^(?:---|\.\.\.)$/.test(x.trim()))frontmatter=false
      return false
    }
    if(hidden || x.includes('<!--')){hidden=!x.includes('-->');return false}
    if(/^\s*(?:\x60{3}|~{3})/.test(x)){fenced=!fenced;return false}
    if(/^(?:await\s+)?[\w.]+\s*\(|^(?:[\w.]+\s*=|\/\/|def |function |class |export |return |[{}])/.test(x))return false
    return !fenced && !/^(?:from |import |export |const |let |curl |git |python|yarn |pnpm |bun |\$ )/.test(x) && !/^(\s*$|[\s#=:*!<\x60[]|---|npm |yarn |pnpm |pip )/.test(x) && plain(x).length>9 && /[A-Za-z]/.test(x)
  })
  const docSummary=docInfo>=0?plain(docs[docInfo]):''
  const pkgSummary=plain(pkg.description)
  const documented=docSummary && (docSummary.length>=28 || !pkgSummary)
  const firstFile=readme || manifestPath || src[0] || scope[0] || paths[0]
  const firstRef=cite(firstFile,1,Math.min(5,lines[firstFile].length))
  const summaryRef=documented ? cite(readme,docInfo+1) : pkgSummary ? cite(pkgFile,lookup(ctx,pkgFile,/"description"\s*:/)||1):firstRef
  t.description=(documented?docSummary:pkgSummary) || (readme && !src.length&&!manifestPath?'The inspected files document '+name+'. No runnable entry point was established.':'The inspected files expose '+(src.length?src.length+' source file'+(src.length===1?'':'s'):'project metadata')+' for '+name+'. The project purpose is unclear.')
  if(!readme)t.warnings.push('No README was inspected for this target. This guide uses available source and configuration files.')
  claim(t.description,documented?'documented':pkgSummary?'source':'inferred',[summaryRef])
  setup(ctx,t,local,readme,pkg)
  if(t.setup.every(s=>!s.command)) {
    if(!t.warnings.length)t.warnings.push('No supported install or launch command was found in the inspected files.')
    if(!t.setup.length)addDocsOnly(t,readme,firstRef)
  }
  const importLine=docs.findIndex(x=>x.length<140 && /^\s*(?:import\s+[.\w{*]|from\s+[\w.]+\s+import|(?:const|let)\s+\w+\s*=\s*require\()/.test(x) && !injection.test(x))
  const useLine=docs.findIndex((x,i)=>x.length<140 && i>importLine && (importLine<0 || i<importLine+12) && /^\s*(?:(?:(?:const|let)\s+)?\w+\s*=\s*)?(?:await\s+)?[.\w]+\s*\([^)]*\)\s*;?/.test(x) && !injection.test(x))
  const heading=docs.findIndex(l=>/^#{2,4} +(?:usage|quick ?start|examples?|getting started|installation)\b/i.test(l))
  const expected=docs.findIndex((l,i)=>l.length<165 && !injection.test(l) && (/^(?:\*\*)?(?:expected (?:output|result)|returns|output)\b[,.:*\s]+.+/i.test(l) || (useLine>=0 && i>useLine && i<=useLine+2 && /^(?:\/\/|#)\s*.+/.test(l))))
  const help=docs.findIndex(l=>/^(?:#{1,4} )?(?:known issues?|troubleshooting|limitations?|caveats?)\b/i.test(l))
  if(help>=0) {
    const line=docs.slice(help+1,help+6).find(x=>x.trim() && x.length<500 && !x.startsWith('#') && !injection.test(x))
    if(line && plain(line))claim(plain(line),'documented',[cite(readme,help+1,6)])
  }
  if(readme) {
    const ref=heading<0?summaryRef:cite(readme,heading+1,5)
    const reference=heading<0?firstFile:plain(docs[heading].replace(/^#+\s+/,''),60)
    addDemo(t,'read',readme,heading>=0?'Locate the “'+reference+'” section.':'Read the project introduction.',heading>=0?reference:t.description,[ref])
  }
  const run=t.setup.find(s=>s.phase==='run' && s.command)
  // Follow an unambiguous documented definition or launch command instead
  // of whichever conventional filename happened to sort first.
  const symbol=useLine>=0?docs[useLine].match(/(?:^|[=\s.])(\w+)\s*\(/)?.[1]:''
  const defines=(l:string)=>l.length<210 && l.match(/^(?:(?:export|default|async|public|pub)\s+)*(?:def|function|class|fn|func|const)\s+(\w+)\b/)?.[1]===symbol
  const candidates=symbol?src.filter(path=>lines[path].some(defines)):[]
  const script=run?.command?.match(/^(?:npm|yarn|pnpm|bun) (?:run )?([\w:-]+)$/)?.[1]
  const scripts=pkg.scripts
  const cmd=script&&scripts&&typeof scripts==='object'&&Object.hasOwn(scripts,script)?(scripts as Record<string,unknown>)[script]:run?.command
  const filename=typeof cmd==='string'&&cmd.match(/^(?:node|python3?) (?:\.\/)?([\w./-]+\.(?:[cm]?js|py))(?: |$)/)?.[1]
  const launched=filename&&src.find(p=>p===full(cwd,filename))
  const focus=candidates.length===1?candidates[0]:launched
  if(focus)t.entries=[focus,...t.entries.filter(p=>p!==focus)].slice(0,6)
  if(importLine>=0) {
    const statement=plain(docs[importLine],115)
    const refs=[cite(readme,importLine+1,Math.min(5,(useLine>importLine?useLine-importLine+1:1)))]
    claim('The documented example imports the library with “'+statement+'”.','documented',refs)
    addDemo(t,'entry',statement,'Inspect the documented import.',useLine>=0?plain(docs[useLine],120):statement,refs)
  } else if(run && run.command) addDemo(t,'entry',run.command,run.explanation,t.entries[0] || 'Review the script in its manifest',run.evidenceIds)
  else if(manifestPath) addDemo(t,'entry',manifestPath,'Inspect the package configuration.',t.entries[0] || 'Project metadata',[cite(manifestPath,1,7)])
  const entry=t.entries[0]
  if(entry) {
    const code=lines[entry]
    const route=code.findIndex(l=>/^\s*(?:@(?:app|router)|app|router)\.(?:get|post|put|patch|delete)\(\s*["'][^"']{1,90}["']/.test(l))
    const fn=code.findIndex(l=>/^\s*(?:(?:export|default|async|public|pub)\s+)*(?:(?:def|function|class|fn|func)\s+\w+|const\s+\w+\s*=\s*(?:async\s*)?\()/.test(l) && l.length<=210)
    const matching=symbol?code.findIndex(defines):-1
    const at=route>=0?route:matching>=0?matching:fn>=0?fn:0
    const line=plain(code[at],90).replace(/\s*[{:]$/,'')
    const info=route>=0?'Inspect the registered endpoint.':matching>=0?'Find the definition of '+symbol+' in '+entry+'.':fn>=0?'Read a definition in '+entry+'.':'Inspect the opening lines in '+entry+'.'
    // Keep enough of a definition to show its decisions and return value.
    // Stop before the next top-level definition, even in a very short file.
    let span=1
    const limit=route>=0||fn>=0?18:10
    for(let j=at+1;j<code.length&&span<limit;j++){
      const next=code[j]
      if(/^(?:(?:export|default|async|public|pub)\s+)*(?:(?:def|function|class|fn|func)\s+\w+|const\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)|^@(?:app|router)\./.test(next)
        && !(route===at&&j===at+1&&/^(?:async )?def /.test(next)))break
      if(next.length>360)break
      span++
      if(/^\}\s*;?\s*$/.test(next))break
    }
    while(span>1&&!code[at+span-1].trim())span--
    const ref=cite(entry,at+1,span)
    if((fn>=0||route>=0) && line)claim('In '+entry+', the inspected source includes “'+line+'”.','source',[ref])
    addDemo(t,'action',useLine>=0?plain(docs[useLine],120):entry,info,line || entry,[ref,...(useLine>=0?[cite(readme,useLine+1)]:[])])
  } else if(useLine>=0) {
    addDemo(t,'action',readme,'Locate the documented function call.',plain(docs[useLine]),[cite(readme,useLine+1)])
  }
  const testFile=scope.find(p=>/(?:^|[./_])(?:test|spec)s?(?:[./_]|$)/i.test(p)&&sourceFile.test(p))
  const checkLine=testFile?(lookup(ctx,testFile,/^\s*(?:assert(?:\.|\s|\()|expect\(|self\.assert\w+\()/) || lookup(ctx,testFile,/\b(?:assert|expect|equal|test)\b/)):0
  if(expected>=0){
    const output=plain(docs[expected].replace(/^(?:\/\/|#)\s*(?:(?:=>|→)\s*)?/,'').replace(/^(?:expected (?:result|output)|output)\s*:\s*/i,''),120)
    if(output){
      const refs=[cite(readme,expected+1)]
      claim('The README gives “'+output+'” as an example result.','documented',refs)
      addDemo(t,'summary',useLine>=0?plain(docs[useLine],110):readme,'Compare with the documented output.',output,refs)
    }
  } else if(testFile && checkLine) {
    const refs=[cite(testFile,checkLine,5)]
    claim('Review the test in '+testFile+' before relying on this behavior.','source',refs)
    addDemo(t,'summary',testFile,'Read the test and identify what it checks.',plain(lines[testFile][checkLine-1],110) || 'An unverified test case',refs)
  }
  if(!t.steps.length)addDemo(t,'read',firstFile,'Inspect the available records.','No runtime example is established.',[firstRef])
  return t
}

function addDocsOnly(t:Target,readme:string,ref:string) {
  t.setup.push({id:t.id+'-check',phase:'check',cwd:t.cwd,shell:'',command:null,evidenceIds:[ref],
    explanation:readme?'Start with '+readme+'. The inspected files support a reading guide.':'Review the source before choosing a runtime.'})
}

export function inspect(snapshot:Snapshot) {
  const ctx=begin(snapshot)
  const {paths,tour,files}=ctx
  if(!paths.length)throw Error('No readable source files were available.')
  const dirs=[...new Set(paths.filter(p=>manifest.test(basename(p))).map(parent))]
  const roots=dirs.length?dirs:['.']
  tour.targets=roots.slice(0,8).map(cwd=>inspectTarget(ctx,cwd,roots)).sort((a,b)=>{
    const score=(t:Target)=>Number(t.setup.some(s=>s.phase==='run' && s.command))*5+Number(t.cwd==='.')*2+Number(!!t.entries.length)
    return score(b)-score(a)
  })
  if(roots.length>8)tour.skipped.push((roots.length-8)+' additional package directories omitted from target analysis.')
  const licenseFile=paths.find(p=>/^(?:licen[cs]e|copying)(?:\.[a-z]+)?$/i.test(p))
  const declared=plain(parseObject(files['package.json']).license,60)
  const known=licenseFile ? files[licenseFile].match(/\b(?:MIT License|MIT|Apache License(?:,? Version 2\.0)?|GNU (?:Lesser |Affero )?General Public License|ISC License|BSD [23]-Clause License)\b/i)?.[0]:''
  tour.license=declared || known || (licenseFile?'See '+licenseFile:'Unspecified')
  if(declared) ctx.cite('package.json',lookup(ctx,'package.json',/"license"\s*:/)||1)
  return finish(ctx)
}
