import {memo, useEffect, useRef, useState, type ReactNode} from 'react'
import {BookOpen, FileCode2, GitBranch, KeyRound, SquareTerminal, Text} from 'lucide-react'
import {tourPath} from './session'
import type {Evidence, ToolProps} from './types'
import type {Story} from './stories'
import Excerpt from './Excerpt'
import {workedExample} from './workedExample'
import {explainProject} from './projectExplanation'
import {codeNotes} from './analysis/codeNotes.mjs'

export type GuideProps=ToolProps & {story?:string;readStory:(story?:string)=>void}
type Page={p:GuideProps;posts:Story[]}
type Entry={p:GuideProps;post:Story;index:number}

// Build distant ridgelines once. Their profiles change with the article,
// while the foreground reuses the cherry trees from the landing page.
function landscape(seed:number){
  let n=1201+seed*157
  const rnd=()=>{n=n*16807%2147483647;return n/2147483647}
  const ridges=Array.from({length:6},(_,i)=>{
    const pts:number[]=[]
    function range(a:number,b:number,width:number){
      if(width<2){pts.push(a);return}
      const mid=(a+b)*.5+(rnd()-.5)*(width**.77)*1.38
      range(a,mid,width/2);range(mid,b,width/2)
    }
    range(0,0,512)
    const path=pts.map((v,j)=>{
      const x=j/pts.length
      const valley=seed===0?Math.max(0,1-Math.abs(x-.5)*3.2)**2*79:0
      const y=270+i*35+v+valley-135*Math.pow(Math.abs(x*2-1),1.18)+26*Math.cos(x*15+i*1.7)+9*Math.sin(x*26-i*.8)
      return 'L'+(x*1440).toFixed(1)+' '+y.toFixed(1)
    })
    return 'M0 540'+path.join('')+'L1440 540Z'
  })
  const stars=Array.from({length:245},()=>[rnd()*1440,rnd()*393,.35+rnd()**5*1.6,.23+rnd()*.66])
  return {ridges,stars}
}
const gardens=[0,1,2].map(landscape)
const nightColors=['#77334d','#54253e','#36172d','#210f21','#140a18','#09060f']
const Cover=memo(function Cover({index}:{index:number}){
  const variant=index%gardens.length
  const {ridges,stars}=gardens[variant]
  return <span className={'story-cover garden-view-'+variant} aria-hidden="true">
    <span className="scene">
      <span className="story-moon"/>
      <svg className="story-distance" viewBox="0 0 1440 540" preserveAspectRatio="none">
        <g fill="#ffddd9">{stars.map(([x,y,r,a],i)=><circle key={i} cx={x} cy={y} r={r} opacity={a}/>)}</g>
        {ridges.map((d,i)=><path key={i} d={d} fill={nightColors[i]} opacity={i===0?1:.66+.065*i}/>)}
      </svg>
      <span className="mist"/>
      <span className="story-branches"/>
      <span className="story-ground"/>
      <span className="story-petals">{stars.slice(0,26).map(([x,y,r],i)=>
        <i key={i} style={{left:x/14.4+'%',top:y/4.9+'%',width:(r*2+1)+'px',animationDelay:(-i*.84)+'s',animationDuration:(8+i%7)+'s'}}/>
      )}</span>
    </span>
  </span>
})

function Read({p,id='',label,children,className}:{p:GuideProps;id?:string;label?:string;children:ReactNode;className?:string}){
  return <a className={className} href={tourPath(p.tour.id,'guide',id)} aria-label={label} onClick={event=>{
    if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
    event.preventDefault()
    p.readStory(id)
  }}>{children}</a>
}

function Byline({post,p}:{post:Story;p:GuideProps}){
  const source=post.sections.flatMap(s=>s.evidenceIds).map(id=>p.tour.evidence.find(e=>e.id===id)).find(e=>e&&e.path===post.file)
  if(!post.file||!source)return null
  const content=<><span className="file-avatar"><FileCode2 size={20}/></span><span>{post.file}</span></>
  return <button className="file-credit" onClick={()=>p.showSource(source.id)} title="View source">{content}</button>
}
function PostMeta({post,p}:{post:Story;p:GuideProps}){
  const words=[post.excerpt,...post.sections.map(s=>[s.text,s.detail].filter(Boolean).join(" "))].join(' ').split(/\s+/).length
  const minutes=Math.max(1,Math.ceil((words+post.sections.filter(s=>s.evidenceIds.length).length*46)/205))
  const date=new Date(p.tour.createdAt)
  return <div className="post-meta">
    {Number.isFinite(date.getTime())&&<><time dateTime={date.toISOString()} title="Tour created">{date.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'})}</time><span>·</span></>}
    {minutes} min read
  </div>
}
function Preview({p,post,index,hero=false}:Entry&{hero?:boolean}){
  const Heading=hero?'h2':'h3'
  return <article className={hero?'lead-story':'short-story'}>
    <Read id={post.id} p={p} className="cover-link" label={'Read '+post.title}><Cover index={index}/></Read>
    <div className="post-summary">
      <div>
        <Heading><Read id={post.id} p={p}>{post.title}</Read></Heading>
        <PostMeta p={p} post={post}/>
      </div>
      <div className="post-intro">
        <p>{post.excerpt}</p>
        <div className="byline-row">
          <Byline p={p} post={post}/>
          {hero&&<Read p={p} id={post.id} className="read-story"><BookOpen size={17}/>Read walkthrough</Read>}
        </div>
      </div>
    </div>
  </article>
}
function More({p,posts,except}:{except:string}&Page){
  if(posts.length<2)return null
  return <section className="more-stories" aria-label="More walkthroughs">
    <h2>More <em>walkthroughs.</em></h2>
    <div>{posts.map((post,index)=>post.id!==except&&<Preview p={p} post={post} key={post.id} index={index}/>)}</div>
  </section>
}
export function Journal({posts,p}:Page){
  const t=p.target
  function jump(id:string){
    const node=document.getElementById(id)
    if(!node)return
    node.tabIndex=-1
    node.focus({preventScroll:true})
    node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
  return <div className="journal">
    <header className="journal-title">
      <h1 className={t.name.length>17?'long-project':''}>{t.name}<em>.</em></h1>
      <div>
        <p>{t.description}</p>
        <nav aria-label="Guide shortcuts">
          <button onClick={()=>jump('how-it-works')}><BookOpen size={16}/>How it works</button>
          {!!t.connections?.length&&<button onClick={()=>jump('file-connections')}><FileCode2 size={16}/>File connections</button>}
          <button onClick={()=>jump('project-overview')}><Text size={16}/>Overview</button>
          <button onClick={()=>jump('setup-guide')}><SquareTerminal size={16}/>Setup commands</button>
          <button onClick={()=>jump('ai-guide')}><KeyRound size={15}/>AI API</button>
          <button onClick={()=>jump('workflow-map')}><GitBranch size={16}/>Workflow map</button>
        </nav>
      </div>
    </header>
    {posts[0]&&<>
      <Preview p={p} post={posts[0]} index={0} hero/>
      <Explanation p={p}/>
      <More p={p} posts={posts} except={posts[0].id}/>
    </>}
  </div>
}
function Paragraph({value}:{value:string}){
  return <p>{value.split(/(`[^`\n]+`)/).map((s,i)=>i%2?<code key={i}>{s.slice(1,-1)}</code>:s)}</p>
}
function SourceLinks({p,ids,labels=[]}:{p:GuideProps;ids:string[];labels?:string[]}){
  return <div className="proof-links">{ids.map((id,i)=>{
    const e=p.tour.evidence.find(item=>item.id===id)
    return e&&<button key={id} className="note-source" onClick={()=>p.showSource(id)}>
      <FileCode2 size={15}/><span>{labels[i]&&<b>{labels[i]} · </b>}{e.path} L{e.startLine}{e.startLine!==e.endLine&&'–'+e.endLine}</span>
    </button>
  })}</div>
}
function Depth({deep,setDeep}:{deep:boolean;setDeep:(v:boolean)=>void}){
  return <div className="reading-options" role="group" aria-label="Explanation depth">
    <button aria-pressed={!deep} onClick={()=>setDeep(false)}>Plain English</button>
    <button aria-pressed={deep} onClick={()=>setDeep(true)}>In depth</button>
  </div>
}

function Example({p}:{p:GuideProps}){
  const [index,select]=useState(2)
  const example=workedExample(p.tour,p.target,p.alt)
  if(!example)return null
  if(example.kind==='text'){
    return <div className="worked-example">
      <h3>Follow one value</h3>
      <p>{example.basis==='documented'?'This input and result match the README example.':'An illustrative input based on the operations in this function.'}</p>
      <ol className="text-changes">
        <li>Start with<code>{JSON.stringify(example.input)}</code></li>
        {example.steps.map(({line,action,value},i)=><li key={i}>
          <button onClick={()=>p.showSource(example.source)}>L{line}</button> {action}
          <code>{JSON.stringify(value)}</code>
        </li>)}
      </ol>
      <SourceLinks p={p} ids={example.evidenceIds}/>
    </div>
  }
  const current=example.rows[index]
  if(!current)return null
  return <div className="worked-example">
    <h3>Follow a registration</h3>
    <p>Change the last email, then pick a row to see what the program remembers.</p>
    <div className="reading-options" role="group" aria-label="Last registration">
      <button aria-pressed={!p.alt} onClick={()=>{p.setAlt(false);select(2)}}>Same inbox</button>
      <button aria-pressed={p.alt} onClick={()=>{p.setAlt(true);select(2)}}>Different inbox</button>
    </div>
    <div className="guest-list" role="group" aria-label="Registration to inspect">
      {example.rows.map((row,i)=><button key={i} aria-pressed={index===i} onClick={()=>select(i)}>
        <span>0{i+1}</span> {row.name}<strong>{row.first?'Skip':'Keep'}</strong>
      </button>)}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <dl>
        <dt>Email in row {index+1}</dt><dd><code>{JSON.stringify(current.email)}</code></dd>
        <dt>Comparison key</dt><dd><code>{JSON.stringify(current.key)}</code></dd>
      </dl>
      <p>{current.decision}</p>
      <div className="guest-counts">{current.kept} kept <span>·</span> {current.duplicates} skipped so far</div>
      <SourceLinks p={p} ids={current.evidenceIds}/>
    </div>
  </div>
}
function Connections({p}:{p:GuideProps}){
  const links=p.target.connections
  if(!links?.length)return null
  return <section className="file-connections" id="file-connections">
    <div>
      <h2>How files <em>work together.</em></h2>
      <p className="reading-context">An import makes a name available. Open each example to see where the code uses it and where it’s defined. These links show possible paths through the source.</p>
    </div>
    <div>{links.map(({title,text,detail,evidenceIds},i)=>
      <details key={evidenceIds.join('-')} open={i===0}>
        <summary><span>0{i+1}</span><span>{title.replaceAll('`','')}</span></summary>
        <Paragraph value={text}/>
        <Paragraph value={detail}/>
        <SourceLinks p={p} ids={evidenceIds} labels={['Use','Definition','Import']}/>
      </details>
    )}</div>
  </section>
}
function Explanation({p}:{p:GuideProps}){
  const [deep,setDeep]=useState(false)
  const steps=explainProject(p.tour,p.target,p.alt)
  return <>
    <section className="explanation" id="how-it-works">
      <div>
        <h2>How it <em>works.</em></h2>
        {!p.tour.sample&&<p className="reading-context">Based on the files in this revision. Repo Reverb hasn’t run the project.</p>}
        <Example p={p}/>
      </div>
      <div>
        {steps.some(s=>s.detail)&&<Depth deep={deep} setDeep={setDeep}/>}
        <ol className="reading-steps">
          {steps.map(part=><li key={part.title}>
            <h3>{part.title}</h3>
            <Paragraph value={part.text}/>
            {deep&&part.detail&&<div className="deeper"><Paragraph value={part.detail}/></div>}
            <SourceLinks p={p} ids={deep?part.evidenceIds:part.evidenceIds.slice(0,1)}/>
          </li>)}
        </ol>
      </div>
    </section>
    <Connections p={p}/>
  </>
}

function AnnotatedCode({p,item,deep}:{p:GuideProps;item:Evidence;deep:boolean}){
  const [selected,select]=useState<number>()
  const refs=useRef<HTMLDivElement>(null)
  const notes=deep?codeNotes(item):[]
  const current=notes.find(note=>note.line===selected)
  function mark(line:number){
    select(line)
    const pre=refs.current?.querySelector('pre')
    const node=pre?.querySelectorAll('.ex-line')[line-item.startLine]
    if(pre&&node)pre.scrollTop+=node.getBoundingClientRect().top-pre.getBoundingClientRect().top-pre.clientHeight/2
  }
  return <div ref={refs}>
    <Excerpt item={item} marked={current} showSource={p.showSource} notify={p.notify}/>
    {!!notes.length&&<div className="line-notes">
      <h3>Line by line</h3>
      {notes.map(note=><div key={note.line} className={current===note?'current':''}>
        <button type="button" aria-label={'Highlight line '+note.line+' in '+item.path} aria-pressed={current===note}
          onClick={()=>current===note?select(undefined):mark(note.line)}>
          L{note.line}{note.endLine!==note.line&&'–'+note.endLine}
        </button>
        <Paragraph value={note.text}/>
      </div>)}
    </div>}
  </div>
}

export function Walkthrough({p,posts,post}:Page&{post:Story}){
  const [deep,setDeep]=useState(true)
  const canExpand=post.sections.some(part=>part.detail||p.tour.evidence.some(e=>e.id===part.evidenceIds[0]&&codeNotes(e).length))
  const title=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    title.current?.focus({preventScroll:true})
  },[post.id])
  return <div className="journal article-page">
    <Read p={p} className="index-link"><BookOpen size={18}/>All walkthroughs</Read>
    <article>
      <h1 ref={title} tabIndex={-1}>{post.title}</h1>
      <div className="post-details"><Byline post={post} p={p}/><PostMeta post={post} p={p}/></div>
      <Cover index={posts.indexOf(post)}/>
      <div className="story-prose">
        <Paragraph value={post.excerpt}/>
        {canExpand&&<Depth deep={deep} setDeep={setDeep}/>}
        {post===posts[0]&&(deep||p.tour.sample)&&<Example p={p}/>}
        {post.sections.map(({title,text,detail,evidenceIds,stepId},i)=>{
          const [first,...more]=[...new Set(evidenceIds)].map(id=>p.tour.evidence.find(e=>e.id===id)).filter((e):e is Evidence=>!!e)
          const step=p.target.steps.find(s=>s.id===stepId)
          return <section key={i}>
            <h2>{title}</h2>
            {text.split(/\n\n/).map((value,j)=><Paragraph key={j} value={value}/>)}
            {deep&&detail&&<div className="deeper">{detail.split(/\n\n/).map((value,j)=><Paragraph key={j} value={value}/>)}</div>}
            {first&&<AnnotatedCode key={first.id} item={first} p={p} deep={deep}/>}
            {(!!more.length||step)&&<div className="article-references">
              {step&&<button onClick={()=>p.navigate('guide',step.id)}><GitBranch size={16}/>Show in workflow</button>}
              {more.map(e=><button key={e.id} onClick={()=>p.showSource(e.id)}><FileCode2 size={15}/>{e.path} L{e.startLine}{e.startLine!==e.endLine&&'–'+e.endLine}</button>)}
            </div>}
          </section>
        })}
        <Read p={p} className="index-link"><BookOpen size={18}/>All walkthroughs</Read>
      </div>
    </article>
    <More p={p} posts={posts} except={post.id}/>
  </div>
}
