import fixtureScenes from '../../public/media/sample.json' with { type: 'json' }
import type { Settings, Target, Tour } from '../types'

export type Scene = {
  id: string
  title: string
  startMs: number
  endMs: number
  captionText: string
  spokenText: string
  lines: string[]
  demoStepIds: string[]
}
export type Cut = {
  scenes: Scene[]
  src: string
  poster?: string
  vtt: string
  srt: string
  text: string
  label: string
}
export type Progress = (message: string) => void

const marks = [0, 5, 12, 23, 42, 53, 60]
const beats = ['problem', 'input', 'code', 'flow', 'setup', 'close']
function scene(i: number, title: string, caption: string, lines: string[], ids: string[]): Scene {
  const captionText = caption.replace(/\s+/g, ' ').trim()
  return {
    id: beats[i], title, captionText, spokenText: captionText, lines: lines.filter(Boolean).map(l => l.slice(0, 145)),
    demoStepIds: [...new Set(ids.filter(Boolean))], startMs: marks[i] * 1000, endMs: marks[i + 1] * 1000
  }
}

export function buildScenes(tour: Tour, target: Target, settings: Settings, alternate: boolean): Scene[] {
  if (tour.sample && settings.videoLength===120) return extendedSample(alternate)
  if (tour.sample && !alternate) return fixtureScenes
  if (tour.sample) {
    return [
      scene(0, 'Three registrations', 'Three registrations. Should you send three confirmation emails, or just two?', ['3 registrations', '3 unique addresses'], ['summary']),
      scene(1, 'Meet RosterTrim', 'RosterTrim helps workshop organizers spot duplicate emails. Here are three rows from a registration file.', ['examples/distinct.csv', 'Ava@example.org', 'lee@example.org', 'ava2@example.org'], ['read']),
      scene(2, 'Compare a consistent key', 'For each row, the program trims spaces and converts the email to lowercase. It checks a set of addresses it has already seen.', ['src/roster.js', 'const key = row.email.trim().toLowerCase()', 'if (seen.has(key)) {'], ['normalize','decide']),
      scene(3, 'Follow the distinct rows', 'Look at the first and last addresses. The last one includes the number two. RosterTrim trims extra spaces and compares both addresses in lowercase. The number stays. The addresses are different, so all three registrations remain.',
      ['Ava@example.org', 'lee@example.org', 'ava2@example.org', '3 rows, 3 unique emails, 0 duplicates'], ['read','normalize','decide','keep','summary']),
      scene(4, 'Check both examples', 'With Node 20, run npm ci at the project root. Then use npm test to check both examples, including the distinct addresses.', ['Node 20', 'npm ci', 'npm test'], ['read']),
      scene(5, 'What the count means', 'Distinct addresses don’t prove attendance. Open the guide and try changing the last address.', ['3 unique addresses','Attendance unknown'], ['summary'])
    ]
  }
  return projectScenes(tour,target,settings)
}

const words=(text:string)=>text.match(/\S+/g)?.length||0

// The editor needs plausible seek points before any speech is generated.
// The encoder replaces these estimates with the measured sentence timings.
function timed(draft:Scene[],duration:60|120) {
  const weights=draft.map(s=>words(s.spokenText))
  const total=weights.reduce((sum,n)=>sum+n,0)
  let at=0
  const timestamp=()=>Math.round(duration*1000*at/total)
  return draft.map((s,i)=>{
    const startMs=timestamp()
    at+=weights[i]
    return {...s,startMs,endMs:timestamp()}
  })
}

const clean=(s:string)=>s.replace(/[\u0000-\u001f\x60*#<>]/g,' ').replace(/\s+/g,' ').trim()
const reasonable=(s:string)=>s.length<=85 && /[a-z\d]/i.test(s) && !/redacted|https?:|[\x60$<>{}=|;\\]|[\w-]{45}/i.test(s)
function sentences(text:string,maxWords:number) {
  // Keep whole thoughts. Long technical details stay legible in the guide,
  // without feeding fragments, markup, or code blocks into the voice.
  const result:string[]=[]
  for(const part of clean(text).split(/(?<=[.?!])\s+/)){
    if(!/[a-z]/i.test(part)||part.length>180||/redacted|https?:|[$|={}\\]|\.{3}|…|[\w-]{45}/i.test(part))break
    if(words(result.join(' '))+words(part)>maxWords)break
    result.push(/[.?!]$/.test(part)?part:part.replace(/[,:;]$/,'')+'.')
  }
  return result.join(' ')
}

function extendedSample(alternate:boolean) {
  const last=alternate?'ava2@example.org':'ava@example.org'
  const addresses=['Ava@example.org','lee@example.org',last]
  const total=alternate?'3 rows, 3 unique emails, 0 duplicates':'3 rows, 2 unique emails, 1 duplicate'
  const rows=alternate?'examples/distinct.csv':'examples/guests.csv'
  const command=alternate?'npm test':'npm run demo'
  const draft=[
    scene(0,'Would you send three emails?',alternate
      ? 'Take a look at this workshop signup sheet. Ava, Lee, and Ava again. Would you cross out that last row? Give it a second. There’s a tiny detail here that changes the answer.'
      : 'Picture this. Your workshop starts in an hour, and you’re about to send the room number to everyone who signed up. You’ve got three registrations. How many emails would you send?',
      ['3 registrations','How many inboxes?'],['summary']),
    scene(1,'Meet RosterTrim',alternate
      ? 'We’re using the second example in RosterTrim, the file called distinct.csv. Look just before the at sign. The first address says Ava. The last one says Ava two.'
      : 'Let’s open the guest list in RosterTrim. There’s Ava, then Lee, then Ava again. At first glance, the two addresses for Ava look a little different. Can you spot what’s changed?',
      [rows,...addresses],['read']),
    scene(2,'What counts as a match?',alternate
      ? 'Here’s why that little digit matters. RosterTrim compares email addresses. For each one, it drops spaces at the ends and converts the letters to lowercase. Then it looks for that cleaned address in a set. The names in the first column never enter that comparison.'
      : 'The first starts with a capital A. The last has a lowercase A and a little extra space on either side. RosterTrim makes a copy of each address for comparison. It trims those spaces, switches the letters to lowercase, and checks a set of addresses it’s seen before.',
      ['src/roster.js','const key = row.email.trim().toLowerCase()','if (seen.has(key)) {'],['normalize','decide']),
    scene(3,alternate?'One digit changes the result':'Why the first row stays',alternate
      ? 'Let’s follow the rows. Ava’s first address goes into the set. Lee’s is new too, so we keep it. On the last row, the capital letter no longer matters, but the two is still there. That’s a new address. All three rows stay, in the order they came in.'
      : 'Let’s walk through it. The set starts empty, so Ava’s first address goes in. Lee’s goes in too. Now we get to that last row. Once we clean it up, there’s a match. The duplicate count goes up by one, and we keep Ava’s first registration, capital A and all.',
      [...addresses,total],['read','normalize','decide','keep',alternate?'':'skip','summary']),
    scene(4,alternate?'Check both examples':'Run the demo',alternate
      ? 'To check both examples, open the project folder in a terminal with Node 20 installed. Run npm ci to install the dependencies, then npm test. The second test checks that all three original rows survive and the duplicate count is zero.'
      : 'Want to try it? With Node 20 installed, open a terminal in the project folder. Type npm ci to install the dependencies. Then type npm run demo. You should see three rows, two unique emails, and one duplicate.',
      ['Node 20','npm ci',command],['read']),
    scene(5,'Change the last address',alternate
      ? 'Now take the two back out. Before you switch examples, predict which row you’ll keep. That’s a handy way to see exactly where the program makes its decision.'
      : 'So, two inboxes for the room number. How many people actually showed up? That’s a different question. Try adding a two to Ava’s last address and see what happens to the count.',
      [total,'Try '+(alternate?'ava@example.org':'ava2@example.org')],['summary'])
  ]
  for(const s of draft)s.spokenText=s.captionText.replaceAll('RosterTrim','Roster Trim').replace('distinct.csv','distinct dot C S V').replace('Node 20','Node twenty').replace('npm ci','N P M C I').replace('npm ','N P M ')
  return timed(draft,120)
}

function projectScenes(tour:Tour,target:Target,settings:Settings) {
  const extended=settings.videoLength===120
  const {steps,setup,ai}=target
  const first=steps[0],last=steps.at(-1) || first
  const middle=steps.find(s=>s.id==='action') || steps.find(s=>s.id==='entry') || first
  const entry=steps.find(s=>s.id==='entry')
  const documented=last.id==='summary' && last.action.includes('documented output')
  const tested=last.id==='summary' && !documented
  const name=reasonable(tour.name) && tour.name.length<=35 ? tour.name : 'this project'
  const file=tour.evidence.find(e=>e.id===middle.evidenceIds[0])?.path || target.entries[0] || ''
  const source=reasonable(file) ? file : 'the highlighted file'
  const code=target.entries.length>0
  const docs=target.stack.includes('Documentation')
  const overview=(title:string,n=23)=>sentences(target.overview?.find(s=>s.title===title)?.text || '',n)
  const feature=overview('Key features') || overview('What it does') || overview('Included examples')
  const design=overview('How it works',extended?23:15) || overview('Code structure',extended?23:15)
  const io=overview('Inputs and outputs',extended?23:17)
  const limits=overview('Limitations',extended?23:14)
  const detail=sentences(target.description,extended?28:18) || sentences(feature,extended?23:16) || (docs
    ? 'The project introduction is a good place to get your bearings.'
    : 'The project guide brings the relevant files together so you can read them side by side.')
  const stack=target.stack.filter(s=>reasonable(s)&&!/[<>=~^]/.test(s)&&s!=='Documentation').slice(0,2)
  const commands=setup.filter(s=>s.command && !s.warning)
  const install=commands.find(s=>s.phase==='install')
  const launch=commands.find(s=>s.phase==='run')
  const check=commands.find(s=>s.phase==='test') || commands.find(s=>s.phase==='check')
  const provider=ai?.providers[0]
  const key=provider?.keys[0]
  const aiNote=provider ? ({
    required:'The '+provider.name+' feature requires credentials. Keep the key private.',
    optional:provider.name+' is optional. Check which feature uses it before you request a key.',
    detected:'There’s a reference to '+provider.name+'. Check whether your chosen feature needs a key.',
    local:'For the local '+provider.name+' option, check which model files you’ll need.',
    none:'',unknown:''
  })[provider.status] : ''
  const rows:string[]=[]
  const splitFolders=install && launch && install.cwd!==launch.cwd
  let previous=''
  for(const action of [install,launch,check]){
    if(!action?.command)continue
    if(!splitFolders && previous!==action.cwd)rows.push(action.cwd==='.'?'Project root':action.cwd)
    rows.push(splitFolders ? (action.cwd==='.'?'Project root':action.cwd)+' · '+action.command : action.command)
    previous=action.cwd
  }
  if(key)rows.splice(3,0,key)
  if(!rows.length)rows.push(file || first.input,'Check the project guide')
  const short=(value:string | null | undefined)=>value && reasonable(value) && value.length<=42 && words(value)<=6 ? value : ''
  const installName=short(install?.command)
  const launchName=short(launch?.command)
  const setupLine=install
    ? 'Review the scripts first. '+(installName?'Install dependencies with '+installName+'.':'Use the install command shown here.')+
      (launch ? launchName?' The launch command is '+launchName+'.':' The launch command is on screen.' : '')
    : launch ? (launchName?'The guide lists '+launchName+' as a way to start.':'The guide lists a launch command.')+' Check its working directory first.'
    : 'I couldn’t confirm a launch command from these files. I’d check the maintainer’s instructions before installing anything.'
  const question={
    Classmates:'What would you show a friend who’s never seen '+name+' before?',
    Engineers:'Where would you put your first breakpoint in '+name+'?',
    Interviewers:'How would you explain a design decision in '+name+'?',
    'Hackathon judges':'What can we actually show someone who’s curious about '+name+'?'
  }[settings.audience]
  const opening=docs?'What can we learn about '+name+' just by reading the project notes?':question || 'Where would you start with '+name+'?'
  const structure=design || (code?'I’d open '+source+' first. Look at the highlighted lines and follow the names they use.'
    : 'Open '+source+' in the guide. The numbered lines tell you exactly where the information came from.')
  const input=last.input.match(/^[\w.]+\(\s*(['"])([\w .,!?-]{1,55})\1\s*\);?$/)?.[2]
  const output=last.result.replace(/^['"]|['"]$/g,'')
  const pair=input && io.startsWith('The README shows ') && reasonable(output) && words(input)+words(output)<=15
    ? 'The example starts with “'+input+'”. The documented result is “'+output+'”.' : ''
  const change=pair && input ? (
    input.toLowerCase().replace(/[\s,.!?]+/g,'-')===output && input.includes(' ') && output.includes('-')
      ? 'Notice the hyphen where the space used to be. You can hear the same words, but the spelling on screen has changed.'
      :input!==output && input.toLowerCase()===output.toLowerCase() ? 'Look closely at the capital letters. The words sound the same, and the difference shows up in the spelling.'
      :input!==output && input.trim()===output ? 'Notice the space at the edge of the input. It disappears from the example result.' : ''
  ):''
  const example= documented ? pair || io || 'Look at the result the author gives for this example. That’s the value I’d compare with a local run.'
    : tested ? 'See the test in '+(reasonable(last.input)?last.input:'the highlighted file')+'? Read its assertion before looking at the implementation.'
    : io || (docs?'Pick one claim in the introduction. What would you need to see before you could demonstrate it?'
      : code?'Here’s how I’d trace this. Pick one value in the highlighted code and follow it until it changes.'
      : 'Take a look at the project files. Which ones describe what you can do, and which ones explain how to get started?')
  const screenPath=[...new Set([entry?.input || first.input,middle.input,last.action,last.result].filter(Boolean))]
  const verification=check?.command && short(check.command) ? 'For a quick check, the project includes '+check.command+'.' : ''
  const close=limits || (documented?'Try changing one part of the input. Can you predict which part of the result will change?'
    : tested?'There’s a difference between finding a test and seeing it pass. I’d check the result locally.'
    : docs?'I’d ask the author for a worked example. One concrete case can answer a lot of questions.'
    : 'Before you rely on the result, try a small case in a separate environment and compare what happens.')
  const draft=[
    scene(0,'A closer look',opening,[tour.name,target.name!==tour.name?target.name:stack.join(' • ')],[first.id]),
    scene(1, target.name.slice(0,60),detail,[target.description || target.name,feature || target.audience],[first.id]),
    scene(2,code?'Inside the source':'Read the evidence',structure,[file,middle.result,design],[middle.id]),
    scene(3,settings.tone==='Technical'?'Trace the source':'Follow the example',example,screenPath,steps.map(s=>s.id)),
    scene(4,install||launch?'Try it locally':'Before you start',[setupLine,aiNote].filter(Boolean).join(' '),rows,[first.id]),
    scene(5,'What would you try?',close,[limits || target.warnings[0] || 'Source review',tour.sha.slice(0,8)],[last.id])
  ]
  const coverage=tour.read<tour.total ? 'This tour covers '+tour.read+' of the '+tour.total+' files in this revision.' : ''
  const hasLinks=target.dependencies.length>0
  const codeLine=target.entries.find(e=>e!==source && reasonable(e))
  const folder=target.cwd!=='.' && reasonable(target.cwd) ? 'We’ll focus on the package in '+target.cwd+'.' : ''
  const point=target.dependencies.find(edge=>edge.from===file && reasonable(edge.to) && !design.includes(edge.to))
  const grounded=[
    [folder],
    [feature!==detail?feature:'',stack.length?'The files here use '+stack.join(' and ')+'.':''],
    [point?'One import here points to '+point.to+'.':codeLine?'You can also compare this with '+codeLine+'.':'',
      design ? 'Use the source button to open those lines at the same revision.' : ''],
    [change || (example!==io && !pair ? io : '')],
    [verification],
    [coverage]
  ]
  const context=[
    [docs?'Let’s see what the author explains and where we still need an example.'
      :documented?'Let’s start with one small example and work back to the files behind it.'
      :tested?'Let’s use a test to work backwards from the behavior the author expects.'
      :'Let’s follow one part of the project, starting with what it’s designed to do.'],
    [docs?'Pick the part that matters most to you, then look for the exact wording in the source panel.'
      :'Here’s a question to keep in mind. If you used this yourself, what would a good result look like?'],
    [code?'Look for the first place the program makes a choice. What has to be true for it to take that path?'
      :'If you share the guide, that link gives the next reader the exact passage you used.',
      code?(hasLinks?'On the map, select a connection to see where that link comes from.':'Follow the value into the next line that uses it.'):'A nearby paragraph can change the meaning of an isolated line.'],
    [documented?'That’s the author’s example. We haven’t run it here. I’d write down the expected result before trying it on my own machine.'
      :tested?'Ask which part of the result the test actually checks. A test can pass even if a different part of the output changes.'
      :docs?'I’d look for a starting point, a step I can repeat, and an outcome I can check.'
      :'Use the map to step through the evidence. Each source link takes you back to the line behind that step.',
      documented?'Keep the original input nearby for comparison.':'The guide was built without running the project.'],
    [splitFolders?'Notice the change of folder between installation and launch.':install?'Check which folder each command expects before opening a terminal.'
      :'Before copying a command from another tutorial, make sure it applies to this version.',
      !provider&&ai?.status==='none'?'The files we read don’t mention a required AI key.':''],
    [code?'Keep a note of the version and the result. That gives someone else a starting point for repeating your check.'
      :'Save the guide with its source links so you can return to the same version when the documentation changes.']
  ]
  // Add the most useful available evidence before optional coaching. Drop
  // whole sentences, never truncate a spoken clause to fit the time budget.
  const maximum=extended ? (settings.tone==='Concise'?239:248) : (settings.tone==='Concise'?104:117)
  const seen=new Set(draft.map(s=>s.captionText))
  let count=draft.reduce((sum,s)=>sum+words(s.spokenText),0)
  const add=(line:string,index:number)=>{
    const s=draft[index]
    if(!line||seen.has(line)||count+words(line)>maximum||s.captionText.length+line.length>=570)return
    seen.add(line)
    count+=words(line)
    s.captionText+=' '+line
    s.spokenText=s.captionText
  }
  for(const group of [grounded,context]){
    for(let j=0;j<2 && count<maximum-3;j++){
      for(const [i,lines] of group.entries())add(lines[j],i)
    }
  }
  if(extended && count<225){
    const followUp=[
      'You can pause here and keep the project guide open alongside the video.',
      'Which detail would you show someone first if you only had a minute?',
      'Read the few lines above and below the highlight. They often explain the assumptions behind it.',
      'Try describing the steps to a friend. Where would they need more information?',
      'Keep any private settings out of the files you share.',
      'If you find something unexpected, include a link to the exact line when you ask about it.'
    ]
    for(const i of [2,4,3,1,5,0]){
      if(count>=225)break
      add(followUp[i],i)
    }
  }
  return timed(draft,extended?120:60)
}

export function time(ms: number) {
  return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60].map(n => n.toString().padStart(2, '0')).join(':')
}
const stamp = (ms: number) => '00:' + time(ms) + '.' + (Math.floor(ms) % 1000).toString().padStart(3, '0')
export function subtitles(scenes: Pick<Scene,'startMs'|'endMs'|'captionText'>[]) {
  const groups: string[] = []
  for (const s of scenes) {
    const words = s.captionText.trim().split(/\s+/)
    const count = Math.max(1, Math.ceil(words.length / 9))
    const boundary = (k: number) => Math.round(words.length * k / count)
    const at = (k: number) => stamp(s.startMs + Math.round((s.endMs - s.startMs) * boundary(k) / words.length))
    for (let k = 0; k < count; k++) {
      const caption = words.slice(boundary(k), boundary(k+1)).join(' ').replace(/-->/g, '→').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      groups.push(at(k) + ' --> ' + at(k + 1) + '\n' + caption)
    }
  }
  return 'WEBVTT\n\n' + groups.join('\n\n') + '\n'
}
export function transcript(scenes: Scene[]) {
  return scenes.map(s => s.captionText.trim()).join('\n\n') + '\n'
}
export function toSrt(vtt: string) {
  return vtt.trim().replace(/\r/g, '').split(/\n\n+/g).filter(line => line.includes(' --> ')).map((block, i) =>
    (i + 1) + '\n' + block.replace(/^\d+\n/, '').replace(/(\d\d:\d\d:\d\d)\.(\d{3})/g, '$1,$2')
  ).join('\n\n') + '\n'
}
export function validScenes(scenes: Scene[]) {
  return Array.isArray(scenes) && scenes.length === 6 && scenes.every((s,i) =>
    Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs && s.startMs === (scenes[i-1]?.endMs ?? 0) &&
    typeof s.captionText==='string' && s.captionText.trim() && typeof s.spokenText==='string' && s.spokenText.trim() && Array.isArray(s.lines)
  ) && [60000,120000].some(ms=>Math.abs(scenes[5].endMs-ms)<=1000)
}
