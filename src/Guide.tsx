import {useState} from 'react'
import {Check, Copy, FileCode2, GitBranch, SquareTerminal, BookMarked, FileText, Printer, Download, SearchCode, ExternalLink, CircleAlert, KeyRound, AlignLeft} from 'lucide-react'
import type {ToolProps,Tour,Target,AIInfo} from './types'
import {setupPlan,locationOf,titleOf,type Instruction} from './analysis/plan'
import {Journal,Walkthrough,type GuideProps} from './Journal'
import {stories} from './stories'
import {workedExample} from './workedExample'
import {explainProject} from './projectExplanation'
import {codeNotes} from './analysis/codeNotes.mjs'
import WorkflowMap,{overviewSVG,overviewMermaid} from './map'

export const lineTag=(a:number,b:number)=>'L'+a+(b===a?'':'–'+b)
const canCopy=(step:Instruction)=>step.command&&!step.warning&&!/[\n\r\x60<>;&|$]/.test(step.command)
const statusLabel:Record<AIInfo['status'],string>={required:'Key required',optional:'Optional',detected:'Check configuration',local:'Local model',none:'None found',unknown:'Unconfirmed'}
const keyAdvice='Set credentials in a private environment or secret store. Never paste a key here or commit it to Git.'
function CopyButton({value,p}:{value:string;p:ToolProps}){
  const [copied,set]=useState(false)
  const copy=async()=>{
    try{await navigator.clipboard.writeText(value);set(true);setTimeout(()=>set(false),1800)}
    catch{p.notify('Select the text and use your device’s copy action.')}
  }
  return <button type="button" className="icon-btn" onClick={copy} title={copied?'Copied':'Copy'} aria-label={'Copy '+value}>{copied?<Check size={17} color="var(--mint)"/>:<Copy size={17}/>}</button>
}
function Sources({ids,p,compact=false}:{ids:string[];p:ToolProps;compact?:boolean}){
  if(!ids.length)return null
  return <span className="e-links">{ids.map((id,i)=>{
    const e=p.tour.evidence.find(e=>e.id===id)
    if(!e)return null
    const label=e.path+' '+lineTag(e.startLine,e.endLine)
    return <button key={id} className="source-link" title={label} aria-label={'View source · '+label} onClick={()=>p.showSource(id)}>{i===0?<><FileCode2 size={15}/>{!compact&&'View source'}</>:'['+(i+1)+']'}</button>
  })}</span>
}
function Command({s,p,index}:{s:Instruction;p:ToolProps;index:number}){
  return <article className="cmd">
    <div className="cmd-info">
      <div className="cmd-phase"><span><i>{String(index+1).padStart(2,'0')}</i>{titleOf(s)}</span><small>{locationOf(s)}{s.shell&&s.shell!=='Terminal'?' · '+s.shell:''}</small></div>
      <p>{s.explanation}</p>
      {s.warning&&<p className="warning">{s.warning}</p>}
      <Sources ids={s.evidenceIds} p={p}/>
    </div>
    {s.command&&<div className="command"><span aria-hidden="true">$</span><pre tabIndex={0}>{s.command}</pre>{canCopy(s)&&<CopyButton value={s.command} p={p}/>}</div>}
  </article>
}
function ProjectOverview({p}:{p:ToolProps}){
  const {ai,overview}=p.target
  if(!overview||!ai)return <p id="project-overview" className="guide-warnings"><span id="ai-guide"/>This tour predates the expanded guide. Create a fresh tour from the project link to check setup and AI requirements.</p>
  return <div className="project-details" id="project-overview">
    <section className="brief">
      <div className="g-head"><h2><AlignLeft size={22}/>Project overview</h2></div>
      <div className="guide-facts">
        <span>{p.tour.sample?'Sample repo':p.target.cwd==='.'?'Project root':p.target.cwd}</span>
        <span>{p.target.audience}</span>{p.target.stack.map(x=><span key={x}>{x}</span>)}<span>License · {p.tour.license}</span>
      </div>
      {overview.map(block=><article key={block.title}>
        <div><h3>{block.title}</h3><Sources p={p} ids={block.evidenceIds} compact/></div>
        <p>{block.text}</p>
      </article>)}
    </section>
    <section id="ai-guide" className="api-info" data-status={ai.status}>
      <div className="g-head"><h2><KeyRound size={20}/>AI API</h2><span className="mono-tag">{p.tour.sample?'No key needed':statusLabel[ai.status]}</span></div>
      <p>{ai.summary}</p>
      {ai.providers.map(provider=><div key={provider.name} className="api-provider">
        <h3>{provider.name}{ai.providers.length>1&&<small>{statusLabel[provider.status]}</small>}</h3>
        <p>{provider.detail}</p>
        {provider.keys.map(key=><div className="key-name" key={key}><code>{key}</code><CopyButton value={key} p={p}/></div>)}
        <Sources p={p} ids={provider.evidenceIds}/>
      </div>)}
      {!!ai.providers.length&&ai.status!=='local'&&<p className="api-advice">{keyAdvice}</p>}
      {!ai.providers.length&&<div className="api-advice">{p.tour.sample?'RosterTrim processes the CSV locally with Node.js.':'This check covers the files listed under Inspection scope.'}</div>}
    </section>
  </div>
}
function guideSteps(tour:Tour,target:Target,alt:boolean){
  if(!tour.sample||!alt)return target.steps
  const data:Record<string,[string,string]>={read:['examples/distinct.csv','Ava@example.org, lee@example.org, ava2@example.org'],decide:['ava2@example.org','No for all three inputs.'],keep:['Three new addresses','Ava@example.org, lee@example.org and ava2@example.org'],summary:['The retained rows and duplicate count','3 rows, 3 unique emails, 0 duplicates']}
  return target.steps.filter(s=>s.id!=='skip').map(s=>data[s.id]?{...s,evidenceIds:s.id==="read"?s.evidenceIds.slice(1):s.evidenceIds,input:data[s.id][0],result:data[s.id][1]}:s)
}
export default function Guide(p:GuideProps){
  const {tour,target:t,alt}=p
  const posts=stories(tour,t,alt)
  const current=posts.find(post=>post.id===p.story)
  if(current)return <Walkthrough key={current.id} post={current} posts={posts} p={p}/>
  const setup=setupPlan(tour,t)
  const docsOnly=!t.setup.some(s=>s.command||s.phase==='run'||s.phase==='install')
  const warnings=t.warnings.filter(s=>!t.setup.some(k=>k.warning===s))
  const allSteps=guideSteps(tour,t,alt)
  const files=Array.from(new Set([...t.entries,...t.claims.flatMap(c=>c.evidenceIds.map(id=>tour.evidence.find(e=>e.id===id)!.path))])).slice(0,7)
  return <div className="rt-guide">
    <Journal p={p} posts={posts}/>
    <ProjectOverview p={p}/>
    {warnings.length>0&&<div className="guide-warnings">{warnings.map((s,i)=><p key={i}><CircleAlert size={17}/>{s}</p>)}</div>}
    <section className="guide-section" id="setup-guide">
      <div className="g-head"><h2><SquareTerminal size={22}/>{docsOnly?'Getting started':'Setup & commands'}</h2>
        {tour.sample?<a className="button sample-zip" href="/RosterTrim.zip" download><Download size={16}/>RosterTrim.zip</a>:<span className="mono-tag">Static review</span>}
      </div>
      {!tour.sample&&<p className="setup-note">Review scripts before running them. Repo Reverb hasn’t executed these commands. Choose the launch or check you need after setup.</p>}
      <div className="commands">{setup.map((s,i)=><Command key={s.id} s={s} p={p} index={i}/>)}</div>
      {tour.sample&&<p className="g-note">The demo reads guests.csv and prints <code>3 rows, 2 unique emails, 1 duplicate</code>. {alt&&'The map is currently using distinct.csv instead.'}</p>}
    </section>
    <WorkflowMap {...p}/>
    <section className="guide-section">
      <div className="g-head"><h2><GitBranch size={22}/>Follow the example</h2><span className="mono-tag">{allSteps[0]?.status}</span></div>
      <div className="example-steps">{allSteps.map(s=><div key={s.id}>
        <button onClick={()=>p.navigate('guide',s.id)}><code>{s.input}</code><span>{s.action}</span><code>{s.result}</code></button>
        {s.evidenceIds.length>0&&<button className="icon-btn" onClick={()=>p.showSource(s.evidenceIds[0])} aria-label={'Source for '+s.action}><FileCode2 size={17}/></button>}
      </div>)}</div>
    </section>
    {t.claims.length>1&&<section className="guide-section">
      <div className="g-head"><h2><SearchCode size={22}/>What the files show</h2></div>
      {t.claims.slice(1).map(c=><div className="fact-line" key={c.id}><p>{c.text}</p><button className="source-link" disabled={!c.evidenceIds.length} onClick={()=>p.showSource(c.evidenceIds[0])}><FileCode2 size={15}/>{c.basis}</button></div>)}
    </section>}
    <section className="guide-section">
      <div className="g-head"><h2><BookMarked size={22}/>Read these files first</h2></div>
      <div className="read-files">{files.map(path=><button className="button" key={path} onClick={()=>p.showSource(tour.evidence.find(e=>e.path===path)?.id)}><FileText size={16}/>{path}</button>)}</div>
    </section>
    <details className="coverage"><summary>Inspection scope · {tour.read} of {tour.total} files read</summary>
      <p>Static review at <code>{tour.sha}</code>. Review the repository and its scripts before running any command.</p>
      {tour.skipped.map((s,i)=><p key={i}>{s}</p>)}
      {tour.url&&<a href={tour.url+'/tree/'+tour.sha} target="_blank" rel="noreferrer">Open this revision on GitHub <ExternalLink size={14}/></a>}
    </details>
  </div>
}

function download(filename:string,blob:Blob){
  const url=URL.createObjectURL(blob)
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),15000)
}
const htmlEsc=(x:string)=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const clean=(x:string)=>x.replace(/[\x60[\]\\]/g,'').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/[\r\n]/g,' ')
function guideDocument({tour:t,target:g,alt}:ToolProps,md:boolean){
  const fmt=md?clean:htmlEsc, out:string[]=[]
  const title=(s:string,n=2)=>out.push(md?'#'.repeat(n)+' '+fmt(s):'<h'+n+'>'+fmt(s)+'</h'+n+'>')
  const line=(s:string)=>out.push(md?fmt(s):'<p>'+fmt(s)+'</p>')
  const code=(s:string)=>out.push(md?'~~~\n'+s.replaceAll('~~~','')+'\n~~~':'<pre>'+htmlEsc(s)+'</pre>')
  const refs=(ids:string[])=>ids.length?'  ('+ids.join(', ')+')':''
  title(g.name,1);line((t.sample?'Sample · ':'')+t.owner+'/'+t.name+' · '+t.sha)
  line(g.description);line([g.audience,...g.stack,'License · '+t.license].join(' / '))
  title('How it works')
  for(const step of explainProject(t,g,alt)){
    title(step.title,3)
    line(step.text+refs(step.evidenceIds))
    if(step.detail)line(step.detail)
  }
  const example=workedExample(t,g,alt)
  if(example?.kind==='guests'){
    title('Follow a registration',3)
    line('Guest list'+refs([example.source]))
    example.rows.forEach((row,i)=>{
      code('Row '+(i+1)+' · '+JSON.stringify(row.email)+' → '+JSON.stringify(row.key))
      line(row.decision+' '+row.kept+' kept and '+row.duplicates+' skipped so far.'+refs(row.evidenceIds))
    })
  }else if(example?.kind==='text'){
    title('Follow one value',3)
    line((example.basis==='documented'?'This input and result match the README example.':'Illustrative input based on the source.')+refs(example.evidenceIds))
    code(JSON.stringify(example.input))
    for(const step of example.steps){line('L'+step.line+' · '+step.action);code(JSON.stringify(step.value))}
  }
  if(g.connections?.length){
    title('How files work together')
    line('These examples come from reading the source. Actual calls depend on what runs.')
    for(const c of g.connections){
      title(c.title,3)
      line(c.text+' '+c.detail)
      line('Use'+refs([c.evidenceIds[0]])+' · Definition'+refs([c.evidenceIds[1]])+' · Import'+refs([c.evidenceIds[2]]))
    }
  }
  title('Code walkthroughs')
  for(const story of stories(t,g,alt)){
    title(story.title,3)
    line(story.excerpt)
    for(const part of story.sections){
      title(part.title,4)
      const paragraphs=[part.text,part.detail].filter(Boolean).join('\n\n').split(/\n\n/)
      for(const [i,para] of paragraphs.entries()){
        const value=para+(i===paragraphs.length-1?refs(part.evidenceIds):'')
        if(md)line(value)
        else out.push('<p>'+htmlEsc(value).replace(/`([^`\n]+)`/g,'<code>$1</code>')+'</p>')
      }
      const excerpt=t.evidence.find(e=>e.id===part.evidenceIds[0])
      if(excerpt){
        line(excerpt.path+' · '+lineTag(excerpt.startLine,excerpt.endLine))
        code(excerpt.excerpt)
        for(const note of codeNotes(excerpt))line(lineTag(note.line,note.endLine)+' · '+note.text)
      }
    }
  }
  title('Project overview')
  for(const block of g.overview||[]){title(block.title,3);line(block.text+refs(block.evidenceIds))}
  title('AI API requirements')
  if(g.ai){
    line(g.ai.summary)
    for(const provider of g.ai.providers){
      title(provider.name+' · '+statusLabel[provider.status],3)
      line(provider.detail+refs(provider.evidenceIds))
      if(provider.keys.length)code(provider.keys.join('\n'))
    }
    if(g.ai.providers.length && g.ai.status!=='local')line(keyAdvice)
  }else line('Create a fresh tour to check this project for AI requirements.')
  title('Setup & commands')
  line('Static review only. Check the source before running commands.')
  for(const s of setupPlan(t,g)){
    title(titleOf(s)+' · '+locationOf(s)+(s.shell&&s.shell!=='Terminal'?' · '+s.shell:''),3)
    if(s.command)code(s.command)
    line(s.explanation+refs(s.evidenceIds))
    if(s.warning)line(s.warning)
  }
  for(const w of g.warnings)line(w)
  title('Workflow map')
  out.push(md?'~~~mermaid\n'+overviewMermaid(t,g,alt)+'\n~~~':overviewSVG(t,g,alt))
  title('Follow the example')
  for(const s of guideSteps(t,g,alt)){
    title(s.action,3);line('Input · '+s.input);line(s.status+' · '+s.result+refs(s.evidenceIds))
  }
  title('What the files show')
  for(const c of g.claims)line(c.basis+' · '+c.text+refs(c.evidenceIds))
  title('Evidence index')
  line(t.read+' of '+t.total+' files read. '+t.skipped.join(' '))
  for(const e of t.evidence){
    const label=fmt(e.id+' · '+e.path+' · '+lineTag(e.startLine,e.endLine))
    const link=t.sample?label:md?'['+label+'](<'+e.permalink+'>)':'<a href="'+htmlEsc(e.permalink)+'">'+label+'</a>'
    out.push(md?'- '+link:'<p>'+link+'</p>')
    if(t.sample)code(e.excerpt)
  }
  if(md)return out.join('\n\n')
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+htmlEsc(g.name)+' · Repo Reverb</title><style>body{margin:4rem auto;max-width:850px;padding:0 5%;background:#080708;color:#f7f1f4;font:18px/1.66 system-ui;overflow-wrap:anywhere}h1,h2,h3{font-family:Georgia,serif;line-height:1.1;font-weight:400}h1{font-size:clamp(42px,9vw,80px)}h2{font-size:2em;margin-top:2em;border-top:1px solid #8886;padding-top:1em}h3{font-size:1.7em}a,h2{color:#ffb7d6}pre{white-space:pre-wrap;padding:16px;background:#191318;font-size:15px;border-radius:8px}svg{display:block;max-width:100%;height:auto}svg,pre{break-inside:avoid}h1,h2,h3{break-after:avoid}@media print{body,pre{background:white;color:black;font-size:11pt}a,h2{color:#632643}svg{max-height:90vh;print-color-adjust:exact}}</style><body>'+out.join('\n')+'</body></html>'
}
export function Exports({p,close}:{p:ToolProps;close:()=>void}){
  const save=(format:string)=>{
    const root=p.tour.name+'-'+p.tour.sha.slice(0,7)
    if(format==='json')download(root+'.json',new Blob([JSON.stringify({...p.tour,targets:p.tour.targets.map(t=>({...t,explanation:explainProject(p.tour,t,p.alt),workedExample:workedExample(p.tour,t,p.alt),walkthroughs:stories(p.tour,t,p.alt).map(story=>({
      ...story,sections:story.sections.map(part=>{
        const e=p.tour.evidence.find(e=>e.id===part.evidenceIds[0])
        return {...part,lineNotes:e?codeNotes(e):[]}
      })
    })),setupPlan:setupPlan(p.tour,t)}))},null,2)],{type:'application/json'}))
    else if(format==='print'){
      const frame=document.createElement('iframe');frame.hidden=true
      frame.onload=()=>{frame.contentWindow?.print();setTimeout(()=>frame.remove(),90000)}
      frame.srcdoc=guideDocument(p,false);document.body.append(frame)
    }else download(root+'.'+format,new Blob([guideDocument(p,format==='md')],{type:format==='md'?'text/markdown':'text/html'}))
    close()
  }
  return <><div className="export-choices">
    <button className="button" onClick={()=>save('html')}><BookMarked size={19}/>Illustrated guide · HTML</button>
    <button className="button" onClick={()=>save('md')}><FileText size={19}/>Guide with Mermaid · Markdown</button>
    <button className="button" onClick={()=>save('print')}><Printer size={19}/>Print guide or save as PDF</button>
    <button className="button" onClick={()=>save('json')}><Download size={19}/>Analysis and evidence · JSON</button>
  </div><p className="subtle">Use the map, Video Studio, and Presenter controls to export individual diagrams, cuts, captions, and cue sheets.</p></>
}
