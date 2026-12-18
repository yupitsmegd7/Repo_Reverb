import {useEffect,useRef,useState} from 'react'
import {Plus,Minus,ArrowUpRight,ArrowUp,ArrowDown,Menu,BookOpen,ChevronDown,ChevronRight,Clapperboard,Clipboard,Clock3,CodeXml,FileSpreadsheet,GitFork,History,LoaderCircle,Mic,SlidersHorizontal,SquareTerminal,X,Check,NotebookTabs,GitBranch,FileCode2,Maximize2} from 'lucide-react'
import Orb from './Orb'
import type {Settings,Tab} from './types'

export const tabs=[{id:'guide',name:'Project Guide',Icon:BookOpen},{id:'video',name:'Video Studio',Icon:Clapperboard},{id:'presenter',name:'Presenter',Icon:Mic}] as const
export function Brand({onClick}:{onClick:()=>void}){
  return <button className="brand" onClick={onClick} aria-label="Repo Reverb home"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><g stroke="currentColor" strokeLinejoin="round" strokeWidth="3.2" strokeLinecap="round"><path d="M3.5 12 20 3l16.5 9L20 21z" fill="currentColor"/><path d="M3.5 20 20 29l16.5-9M3.5 28 20 37l16.5-9"/></g><path d="m17 8 9 4-9 4z" fill="var(--bg)"/></svg>Repo Reverb</button>
}
export function GitMark(){
  return <svg className="git-mark" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .55C5.43.55.1 5.88.1 12.45c0 5.26 3.41 9.72 8.14 11.3.6.11.82-.26.82-.58l-.02-2.22c-3.31.72-4.01-1.4-4.01-1.4-.54-1.38-1.32-1.75-1.32-1.75-1.08-.74.08-.72.08-.72 1.2.08 1.83 1.23 1.83 1.23 1.06 1.81 2.79 1.29 3.47.98.1-.77.41-1.29.75-1.59-2.64-.3-5.42-1.32-5.42-5.88 0-1.3.47-2.36 1.23-3.19-.12-.3-.53-1.51.12-3.15 0 0 1-.32 3.28 1.22A11.5 11.5 0 0 1 12 6.3c1.01 0 2.01.13 2.97.4 2.27-1.54 3.27-1.22 3.27-1.22.66 1.64.25 2.85.13 3.15.76.83 1.22 1.89 1.22 3.19 0 4.57-2.78 5.57-5.43 5.87.43.37.81 1.09.81 2.2l-.02 3.28c0 .32.22.69.82.57a11.91 11.91 0 0 0 8.13-11.29C23.9 5.88 18.57.55 12 .55Z"/></svg>
}
export function TabBar({current,change}:{current:Tab;change:(tab:Tab)=>void}){
  return <nav className="tab-bar" aria-label="Tour sections">{tabs.map(({id,name,Icon})=><button key={id} aria-current={current===id?'page':undefined} onClick={()=>change(id)}><Icon size={18}/>{name}</button>)}</nav>
}

export function Customize({settings,change}:{settings:Settings;change:(s:Partial<Settings>)=>void}){
  return <div className="custom-grid">
    <label>Audience<select value={settings.audience} onChange={e=>change({audience:e.target.value as Settings['audience']})}>{['Classmates','Interviewers','Hackathon judges','Engineers'].map(a=><option key={a}>{a}</option>)}</select></label>
    <label>Tone<select value={settings.tone} onChange={e=>change({tone:e.target.value as Settings['tone']})}>{['Conversational','Technical','Concise'].map(a=><option key={a}>{a}</option>)}</select></label>
    <label>Video format<select value={settings.aspect} onChange={e=>change({aspect:e.target.value as Settings['aspect']})}><option value="landscape">Landscape · 16∶9</option><option value="portrait">Portrait · 9∶16</option></select></label>
    <label>Video length<select value={settings.videoLength||60} onChange={e=>change({videoLength:Number(e.target.value) as Settings['videoLength']})}><option value={60}>1 minute</option><option value={120}>2 minutes</option></select></label>
    <label>Presenter length<select value={settings.length} onChange={e=>change({length:Number(e.target.value) as Settings['length']})}><option value={60}>1 minute</option><option value={120}>2 minutes</option><option value={300}>5 minutes</option><option value={600}>10 minutes</option></select></label>
  </div>
}
export function How(){
  return <div className="how">
    <section><GitBranch size={21}/><div>
      <h3>Start with one version of the project</h3>
      <p>Paste a public GitHub link and select <strong>Create tour</strong>. Repo Reverb reads selected files from one commit, a saved version of the project. That keeps the guide and its source links in sync even if the code changes tomorrow.</p>
    </div></section>
    <section><NotebookTabs size={21}/><div>
      <h3>Follow an example in Project Guide</h3>
      <p>Open a walkthrough. When both views are available, choose <strong>Plain English</strong> for the main idea or <strong>In depth</strong> to see how the code gets there. Pick a step on the workflow map to see what goes in and what comes out.</p>
    </div></section>
    <section><Clapperboard size={21}/><div>
      <h3>Turn the explanation into a demo</h3>
      <p>In <strong>Video Studio</strong>, edit the narration scene by scene and preview the voice before exporting. For a live talk, open <strong>Presenter</strong> and rehearse with timed cues. Adjust the pace to give a tricky step more time.</p>
    </div></section>
    <details className="run-tour"><summary>How does Repo Reverb know what the code does?</summary>
      <p>The README describes the author’s intent. Setup files such as <code>package.json</code> can show which commands start the project. Repo Reverb looks for those commands, examples and matching code, then links the guide back to the files it found.</p>
      <p>Use <strong>View source</strong> to check a claim. A documented result comes from the author’s example. An inferred step is a likely explanation based on the files. Repo Reverb never runs the project or its tests.</p>
      <p>Open <strong>Inspection scope</strong> at the bottom of the guide to check what was skipped. If the guide finds no AI key, check the project’s own setup instructions before assuming you can run it without one.</p>
    </details>
    <details className="run-tour"><summary>Why does the sample keep only two emails?</summary>
      <p>In <code>guests.csv</code>, Ava signs up twice and Lee once. Ava’s first address starts with a capital A. The last has spaces around it. In <code>src/roster.js</code>, this line makes a copy for comparison.</p>
      <pre>const key = row.email.trim().toLowerCase()</pre>
      <p><code>trim()</code> removes spaces at each end. <code>toLowerCase()</code> turns the capital A into a lowercase a. Both copies now read <code>ava@example.org</code>.</p>
      <p>The program remembers each address it has seen. It keeps Ava’s original row, keeps Lee’s, then skips Ava’s repeat. Change the last address to <code>ava2@example.org</code> and the extra digit makes it a new address. All three rows now count.</p>
    </details>
    <details className="run-tour"><summary>Run Repo Reverb locally</summary>
      <p>Repo Reverb uses rule-based analysis and local neural speech synthesis. It needs no AI API key. With Node.js 24 and npm installed, open the Repo_Reverb project folder in a terminal.</p>
      <pre>{'npm ci\nnpm run dev'}</pre>
      <p>Open <code>http://localhost:3000</code>. Stop the server with Ctrl+C before checking and building the site.</p>
      <pre>{'npm run lint\nnpm run typecheck\nnpm test\nnpm run build'}</pre>
      <p>The static website is in <code>out/</code>. With Python installed, preview it at <code>http://localhost:8080</code> using this command.</p>
      <pre>python -m http.server 8080 --directory out</pre>
    </details>
    <p className="subtle">Your tours stay in this browser tab by default. GitHub may limit anonymous requests. Public repositories only.</p>
  </div>
}

type HomeProps={
  settings:Settings;change:(s:Partial<Settings>)=>void;sample:(tab:Tab,step?:string,alt?:boolean)=>void;
  history:()=>void;how:()=>void;submit:(url:string)=>void;cancel:()=>void;progress:string;
  error:string;clear:()=>void;initial:string;notify:(s:string)=>void;
}
const wordChoices=['present','explore','explain','share']
const sections=[['Capabilities','capabilities'],['How it works','process'],['Sample tour','sample-tour'],['FAQ','questions']]
function visit(id:string){
  document.getElementById(id)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
function Navigation({history}:{history:()=>void}){
  const [menu,show]=useState(false),[scrolled,set]=useState(false)
  useEffect(()=>{
    const moved=()=>set(window.scrollY>30)
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')show(false)}
    moved()
    window.addEventListener('scroll',moved,{passive:true})
    window.addEventListener('keydown',esc)
    return ()=>{window.removeEventListener('scroll',moved);window.removeEventListener('keydown',esc)}
  },[])
  const go=(id:string)=>{show(false);visit(id)}
  return <header className={'opening-nav'+(scrolled?' tucked':'')+(menu?' expanded':'')}>
    <div className="nav-frame">
      <Brand onClick={()=>go('start')}/>
      <nav id="section-links" aria-label="Landing page">{sections.map(([name,id])=><button key={id} onClick={()=>go(id)}>{name}</button>)}</nav>
      <div className="nav-actions">
        <button className="white-action" onClick={()=>{show(false);history()}}><History size={16}/>My tours</button>
        <button className="menu-icon" aria-label={menu?'Close menu':'Open menu'} aria-expanded={menu} aria-controls="section-links" onClick={()=>show(!menu)}>{menu?<X/>:<Menu/>}</button>
      </div>
    </div>
  </header>
}
function BlurWord({still}:{still:boolean}){
  const [index,change]=useState(0)
  useEffect(()=>{
    if(still)return
    const timer=setInterval(()=>{if(!document.hidden&&scrollY<innerHeight)change(i=>(i+1)%wordChoices.length)},3600)
    return ()=>clearInterval(timer)
  },[still])
  const word=wordChoices[index]+'.'
  return <em key={word}>{[...word].map((letter,i)=><span style={{animationDelay:i*45+'ms',color:['#eca8d6','#a78bfa','#67e8f9','#fbbf24','#eca8d6'][Math.round(4*i/(word.length-1))]}} key={i}>{letter}</span>)}</em>
}

const descriptions=[
  'See what the project does, follow a worked example through the code, and check installation steps and API requirements against the files.',
  'Watch a narrated one- or two-minute walkthrough. Edit any scene, preview the new reading, and export the video with its captions.',
  'Turn the walkthrough into a talk for classmates, interviewers, or a judging panel. Rehearse with a teleprompter for up to ten minutes.'
]
function Features({open,still}:{open:HomeProps['sample'];still:boolean}){
  const [active,choose]=useState(0)
  return <section id="capabilities" className="garden-section capabilities">
    <div className="garden-wrap split">
      <div className="garden-copy" data-reveal>
        <span className="eyebrow">Capabilities</span>
        <h2>Inside a tour.</h2>
        <div className="feature-rows">{tabs.map(({name,id},i)=><div key={id}>
          <button aria-expanded={i===active} onClick={()=>choose(i)}><span>0{i+1}</span>{name}{i===active?<Minus size={19}/>:<Plus size={19}/>}</button>
          {i===active&&<div className="feature-body"><p>{descriptions[i]}</p><button onClick={()=>open(id)}>Explore the sample <ArrowUpRight size={16}/></button></div>}
        </div>)}</div>
      </div>
      <div className="mesh-panel"><Orb paused={still}/></div>
    </div>
  </section>
}
const tourSteps=[
  ['Link','a repository','Paste a public GitHub link. Repo Reverb looks for the README, setup files and source code in a single version of the project. It never runs the project.','guests.csv  →  3 signups'],
  ['Trace','the code','Open Project Guide to check setup commands and API requirements. Follow an example through the workflow map and open the source to see why a step works.','Ava@example.org  →  ava@example.org'],
  ['Present','the project','Explain the result in your own words. Edit a one- or two-minute walkthrough in Video Studio, or practice a live talk with the Presenter teleprompter.','3 signups  =  2 unique emails  +  1 duplicate']
]
function Process({still,how}:{still:boolean;how:HomeProps['how']}){
  const [selected,set]=useState(0),[manual,select]=useState(false)
  useEffect(()=>{
    if(still||manual)return
    const timer=setInterval(()=>set(i=>(i+1)%3),6000)
    return ()=>clearInterval(timer)
  },[manual,still])
  return <section id="process" className="garden-section process">
    <div className="garden-wrap">
      <div className="step-cover">
        <div data-reveal>
          <span className="eyebrow">How it works</span>
          <h2>{tourSteps.map(([verb],i)=><span key={verb} className={i===selected?'active':''}>{verb}.</span>)}</h2>
        </div>
        <div className="second-tree" data-reveal aria-hidden="true"/>
      </div>
      <div className="step-cards">{tourSteps.map(([verb,object,summary],i)=><button aria-pressed={i===selected} key={verb} onClick={()=>{select(true);set(i)}}>
        <span className="step-num">0{i+1}<i className={i===selected&&!manual&&!still?'advancing':''}/></span>
        <span className="step-title">{verb} {object}</span><span>{summary}</span>
      </button>)}</div>
      <div className="step-out">
        <span><SquareTerminal size={17}/>RosterTrim example</span>
        <code key={selected}>{tourSteps[selected][3]}</code>
        <button onClick={how} aria-haspopup="dialog">How the guide is built <ArrowUpRight size={16}/></button>
      </div>
    </div>
  </section>
}

function More({start,p}:{start:()=>void;p:HomeProps}){
  return <>
    <section className="garden-section" id="sample-tour">
      <div className="garden-wrap"><div className="sample-title" data-reveal><span className="eyebrow">Sample tour</span>
        <h2>Three signups, <em>two emails?</em></h2></div>
        <Preview open={p.sample}/>
      </div>
    </section>
    <section id="questions" className="garden-section"><div className="garden-wrap split questions">
      <div data-reveal><span className="eyebrow">FAQ</span><h2>Before you<br/><em>begin.</em></h2></div>
      <div className="faq-list">
        {[
          ['Which links can I use?','Use a public GitHub repository, branch, tag, or commit. To inspect a package inside a monorepo, paste the repository link and choose the package in your guide.'],
          ['Do I need an AI API key?','No. The guide uses the repository’s own files. New narration runs in your browser using a local voice model. If the project itself needs an API key, the guide lists the provider and any variable names it finds.'],
          ['Does Repo Reverb run the code?','No. It reads selected files at one revision. You can check each source reference and see which files were skipped. Review scripts before running commands on your own computer.'],
          ['Can I keep my tour?','My tours keeps your work in the current browser session. Before closing the tab, download your guide, video, captions or presenter notes.'],
          ['How long can a presentation be?','Choose a one- or two-minute video. For a live talk, choose one, two, five or ten minutes and adjust the text size and pace during rehearsal.']
        ].map(([question,answer])=><details name="faq" key={question}><summary>{question}<Plus size={18}/></summary><p>{answer}</p></details>)}
        <button className="more-info" onClick={p.how}>Local setup and more <ArrowUpRight size={16}/></button>
      </div>
    </div></section>
    <section className="garden-section garden-last"><div className="garden-wrap last-invite" data-reveal>
      <div><h2>Have a repo<br/>in mind?</h2>
      <button onClick={start} className="white-action">Create a tour <ArrowUpRight size={18}/></button></div>
      <div className="garden-bridge" aria-hidden="true"/>
    </div></section>
    <footer className="garden-footer"><div className="garden-wrap"><Brand onClick={()=>visit('start')}/><button onClick={()=>visit('start')}>Back to top <ArrowUp size={16}/></button></div></footer>
  </>
}

export default function Home(p:HomeProps){
  const [custom,setCustom]=useState(false),[paused,pause]=useState(false),[url,setUrl]=useState(p.initial)
  const input=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    const el=input.current!
    const size=()=>{el.placeholder=el.clientWidth<236?'github.com/owner/repo':'https://github.com/owner/repo'}
    const observer=new ResizeObserver(size);observer.observe(el);size()
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const set=()=>pause(media.matches)
    set();media.addEventListener('change',set)
    return ()=>media.removeEventListener('change',set)
  },[])
  const readClipboard=async()=>{
    try {
      const text=(await navigator.clipboard.readText()).trim()
      if(text){setUrl(text);p.clear()}else p.notify('Your clipboard is empty.')
    } catch {p.notify('Paste the link with Ctrl + V or ⌘ + V.')}
    input.current?.focus()
  }
  useEffect(()=>{
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('revealed');observer.unobserve(entry.target)}
    },{threshold:.08})
    document.querySelectorAll('[data-reveal]').forEach(el=>observer.observe(el))
    return ()=>observer.disconnect()
  },[])
  return <div className="home garden">
    <Navigation history={p.history}/>
    <main>
      <section id="start" className="opening">
        <div className="film-bg" aria-hidden="true">
          <video autoPlay loop muted playsInline disablePictureInPicture tabIndex={-1} preload="auto" poster="/garden/blossom.jpg" src="/garden/blossom.mp4"/>
        </div>
        <div className="garden-wrap opening-inner">
          <div className="opening-copy">
            <span className="eyebrow">GitHub repository explorer</span>
            <h1 aria-label="Your GitHub repo, ready to present."><span aria-hidden="true">Your GitHub repo,<br/>ready to <BlurWord still={paused}/></span></h1>
            <p className="opening-lede">Turn a public GitHub link into a project guide, a narrated video, and a script you can present.</p>
          <form onSubmit={e=>{e.preventDefault();if(!p.progress)p.submit(url.trim())}} noValidate>
            <div className={'url-shell'+(p.error?' invalid':'')}>
              <div className="url-field"><GitMark/>
                <input ref={input} inputMode="url" type="text" value={url} onChange={e=>{setUrl(e.target.value);p.clear()}} placeholder="https://github.com/owner/repo" spellCheck="false" readOnly={!!p.progress} aria-label="Public GitHub repository URL" aria-invalid={!!p.error} aria-describedby={p.error?'url-error':undefined} autoCapitalize="none" autoComplete="off"/>
                {!p.progress&&(url?<button type="button" className="paste" aria-label="Clear URL" onClick={()=>{setUrl('');p.clear();input.current?.focus()}}><X size={19}/></button>:<button type="button" className="paste" aria-label="Paste link" title="Paste link" onClick={readClipboard}><Clipboard size={18}/></button>)}
              </div>
              {p.progress?<button key="cancel" type="button" className="button create" onClick={p.cancel}>Cancel</button>:<button key="create" type="submit" className="button primary create">Create tour<ArrowUpRight size={18}/></button>}
            </div>
            {p.error&&<div id="url-error" className="url-error" role="alert">{p.error}</div>}
            {p.progress?<div className="reading" role="status"><LoaderCircle size={18}/>{p.progress}</div>:<div className="hero-tools">
              <button type="button" onClick={()=>p.sample('guide')} className="try"><GitFork size={17}/>Try a sample repo</button><i/>
              <button type="button" className="custom" onClick={()=>setCustom(!custom)} aria-expanded={custom}><SlidersHorizontal size={16}/>Customize<ChevronDown size={15}/></button></div>}
            {custom&&!p.progress&&<Customize settings={p.settings} change={p.change}/>}
          </form>
          </div>
          <div className="opening-foot">
            <div className="opening-metrics">
              <div><strong>3</strong>Tour formats</div>
              <div><strong>1–2 min</strong>Narrated videos</div>
              <div><strong>1–10 min</strong>Presenter scripts</div>
            </div>
            <button className="direction" onClick={()=>visit('capabilities')}><span>Scroll to explore</span><ArrowDown size={17}/></button>
          </div>
        </div>
      </section>
      <Features open={p.sample} still={paused}/>
      <Process still={paused} how={p.how}/>
      <More start={()=>{visit('start');input.current?.focus({preventScroll:true})}} p={p}/>
    </main>
  </div>
}
function Preview({open}:{open:HomeProps['sample']}){
  const [tab,setTab]=useState<Tab>('guide'),[alt,setAlt]=useState(false),[step,setStep]=useState(0)
  return <section aria-label="Sample tour preview" className="preview">
    <div className="pv-top"><TabBar current={tab} change={setTab}/><button className="pv-full" onClick={()=>open(tab,undefined,tab==='guide'&&alt)}><Maximize2 size={15}/>Open sample</button></div>
    <div className="pv-inner" key={tab}>
      <div className="pv-copy">
        <div className="pv-title"><h2>RosterTrim</h2><span>Sample repo</span></div>
        <p aria-live="polite">{tab==='guide'?(alt?'The extra 2 makes the last address different. RosterTrim keeps all three rows, even though two names match.':'Ava signs up twice. RosterTrim ignores capital letters and spaces at either end of each email, so it spots the repeat.'):tab==='video'?'Watch three registrations become two unique addresses in a narrated walkthrough.':'Practice explaining how the project handles two signups with the same email address.'}</p>
        {tab==='guide'?<button className="button pv-next" onClick={()=>open('guide',alt?'keep':'skip',alt)}><GitBranch size={16}/>Explore workflow</button>:
        <button className="button pv-next" onClick={()=>open(tab)}>{tab==='video'?<Clapperboard size={16}/>:<Mic size={16}/>}{tab==='video'?'Edit narration':'Rehearse talk'}</button>}
      </div>
      {tab==='guide'?<div className="peek-graph">
        <div className="graph-line">
          <button className="peek-node" onClick={()=>setAlt(!alt)} title="Switch between the two example files"><FileSpreadsheet size={21}/><div><strong>{alt?'distinct.csv':'guests.csv'}</strong><small>3 rows</small></div></button>
          <div className="connector"/><button className="peek-node transform" onClick={()=>open('guide','normalize',alt)}><CodeXml size={20}/><strong>Normalize</strong></button>
          <div className="fork"><svg viewBox="0 0 66 100" preserveAspectRatio="none"><path d="M0 50H17Q32 50 32 35 V15 Q32 0 47 0H66 M17 50Q32 50 32 65V85Q32 100 47 100H66"/></svg></div>
          <div className="outcomes"><button className="peek-node kept" onClick={()=>open('guide','keep',alt)}><Check size={17}/><strong>{alt?3:2} unique</strong></button><button className="peek-node" onClick={()=>open('guide',alt?'decide':'skip',alt)}><FileCode2 size={17}/><strong>{alt?'0 duplicates':'1 duplicate'}</strong></button></div>
        </div>
        <button className="alt-example" role="switch" aria-checked={alt} onClick={()=>setAlt(!alt)}><span className={alt?'on':''}/>Change last email to ava2@example.org</button>
      </div>:tab==='video'?<div className="pv-video"><video aria-label="RosterTrim demo" controls playsInline preload="metadata" poster="/media/poster.jpg" src="/media/sample.mp4"><track kind="captions" src="/media/sample.vtt" srcLang="en" label="English"/></video></div>:
        <div className="pv-speech"><div><Clock3 size={15}/> {['00:00','00:15','00:35'][step]} <span>Presenter cue</span></div><blockquote>{['“How many confirmation emails would you send for three signups?”','“Look at the two addresses beginning with Ava. What changes if we ignore capitalization?”','“We can count distinct addresses. Do we know how many people attended?”'][step]}</blockquote><button onClick={()=>setStep((step+1)%3)}>{step===2?'Start again':'Next cue'}<ChevronRight size={15}/></button></div>}
    </div>
  </section>
}
