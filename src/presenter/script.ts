import type { DemoStep, Settings, Target, Tour } from '../types'

export const speakingRate = 130
export const words = (s:string) => s.match(/\S+/gu) || []
export const clock = (s:number) => [Math.floor(s / 60), Math.floor(s % 60)].map(n => String(n).padStart(2, '0')).join(':')
export type Cue = {
  id:string
  title:string
  say:string
  action:string
  stepId?:string
  evidenceIds:string[]
}
export type TimedCue = Cue & {start:number; end:number; firstWord:number; count:number}
export type Question = {question:string; answer:string; source?:string}
export type Presentation = {cues:Cue[]; questions:Question[]; example:string; fallback:string}
export const unique = (ids:string[]) => [...new Set(ids.filter(Boolean))]
const phrase = (parts:string[]) => parts.filter(Boolean).join(' ')
const tidy = (text:string, limit:number) => {
  const plain = text.replace(/\s+/g,' ').trim()
  return plain.length > limit ? plain.slice(0, limit - 1).trimEnd() + '…' : plain
}
const sentence = (text:string) => /[.?!…]$/u.test(text) ? text : text + '.'

export function timeScript(cues:Cue[], wpm = speakingRate):TimedCue[] {
  let index = 0
  return cues.map(cue => {
    const count = words(cue.say).length
    const start = Math.round(index * 60 / wpm)
    const firstWord = index
    index += count
    return {...cue, start, end: Math.round(index * 60 / wpm), firstWord, count}
  })
}

function sample(tour:Tour, target:Target, settings:Settings, alt:boolean):Presentation {
  const csv = alt ? 'examples/distinct.csv' : 'examples/guests.csv'
  const ids = (path:string) => tour.evidence.filter(e=>e.path===path).map(e=>e.id)
  const refs = (id:string) => target.steps.find(s=>s.id===id)?.evidenceIds || []
  const times = (short:string, medium:string, detail:string) => phrase([short, settings.length>=120 ? medium : ''])+(settings.length>=300?'\n\n'+detail:'')
  const intro = {
    'Classmates':'Let me show you the sample project RosterTrim. We have three workshop registrations. How many confirmations should we send?',
    'Interviewers':'Let me show you how the RosterTrim sample handles duplicate registrations. Which of these three rows should an organizer keep?',
    'Hackathon judges':'Let me show you RosterTrim, a sample project for workshop organizers. Can we avoid sending someone two confirmations?',
    'Engineers':'Let me show you how the RosterTrim sample defines a duplicate. How many keys would you expect from these three registrations?'
  }[settings.audience]
  const technique = {
    'Classmates':'Picture a checklist. Each time we read an address, we look for a tick beside it.',
    'Interviewers':'Consider a different rule, keeping the last registration. We would have to revisit earlier choices whenever someone signed up again.',
    'Hackathon judges':'Imagine running this check right before you send invitations. You can spot repeated addresses without reviewing every pair by eye.',
    'Engineers':'The set answers a membership query. The separate array preserves the first row and the order in which each key appears.'
  }[settings.audience]
  const compare = settings.tone==='Technical' || settings.audience==='Engineers'
    ? 'The comparison key comes from trimming each email and converting it to lowercase.'
    : 'Before comparing addresses, RosterTrim removes spaces from both ends and turns capitals into lowercase letters.'
  const ask = settings.tone==='Concise'
    ? 'Look at Ava’s first address.'
    : 'Let’s read Ava’s first address out loud together.'
  const expected = alt ? '3 rows, 3 unique emails, 0 duplicates' : '3 rows, 2 unique emails, 1 duplicate'
  const recap = alt ? 'Three rows give us three distinct addresses and zero duplicates.' : 'Three rows give us two distinct addresses and one duplicate.'
  const tests = tour.evidence.filter(e=>e.path==='test/roster.test.js' && e.excerpt.includes(expected)).map(e=>e.id)
  const readme = ids('README.md').filter(id=>{
    const note = tour.evidence.find(e=>e.id===id)?.excerpt || ''
    return /Node.js 20|npm ci|attendance/.test(note) || (!alt && note==='npm run demo')
  })
  const step = (id:string,title:string,say:string,action:string,extra:string[]=[]):Cue => ({
    id,title,say,action,stepId:id,
    evidenceIds:unique([...extra,...refs(id)]).filter(source=>{
      const e = tour.evidence.find(e=>e.id===source)
      return e && (!e.path.startsWith('examples/') || e.path===csv) && (!e.path.startsWith('test/') || tests.includes(e.id))
    })
  })
  const cues:Cue[] = [
    step('read','Count the registrations',times(
      intro,
      'Take a second to look at the first and last names. Both say Ava. Would you rely on the name alone?',
      'Suppose the first signup came in on Monday and the last arrived today. Perhaps one person submitted the form twice. Perhaps two different people happen to share a name. These are guesses. The organizer needs a rule that anyone can check using just the two columns on screen. Let’s see what the project actually compares.'
    ),'Show '+csv+'. Pause for a vote before revealing the total.', ids(csv)),
    step('normalize','Compare the addresses',times(
      compare,
      ask+' It starts with a capital A. The program makes a lowercase copy for comparison and leaves the registration as it was.',
      'Watch the first row move through the program. The command line tool reads the file and passes its text to a parser. The parser skips the header, splits each remaining line at a comma and takes the name and email. That works for this small example. A quoted name containing a comma would break that assumption, so I would check the file format before using this on a real list.'
    ),'Highlight the capital A in Ava@example.org. Show the lowercase key beside the original row.'),
    step('decide','Check for a match',times(
      'It checks a set of addresses it has already seen. Is this one there?',
      technique,
      'The set starts empty for each run. A new key goes into the set exactly once. On a repeat, the program increases a counter and moves to the next row. Imagine a hundred registrations from the same address. After the first, all ninety-nine remaining rows take the same path. What would the counter say? That thought experiment is a useful test of how we read the code.'
    ),'Open the decision in the workflow map. Pause on “Already seen?” before following the first row.'),
    step('keep','Keep the original row',times(
      'Ava is new, so the first row stays. Lee has a different address and stays too.',
      'Notice the capital A is still there. Keeping the original makes it possible to compare the retained record with the signup form.',
      'Now imagine the third registration has an updated name but the same email as the first. With this rule, the first spelling wins. That is convenient when the organizer cares about the first registration time. If the form is intended to collect corrections, I would first ask the organizer whether later answers should replace earlier ones. A small change in the question could change the rule we choose.'
    ),'Follow “No” to the saved row. Point to Ava, then Lee, in their original order.'),
    step(alt?'keep':'skip',alt?'Try a different address':'Look again at Ava',times(
      alt ? 'The last address has a two after Ava. That digit survives the cleanup, so the third row stays.' : 'The last Ava has extra spaces. Once they disappear, the address matches the first. The program skips that row.',
      alt ? 'Remove the two and we would see a match. A single character changes which path the third row takes.' : 'Now try adding a two after Ava. That changes the address, so the same rule would keep all three rows.',
      'We can check both predictions in the tests. One compares the retained rows with the first two registrations, in order. The other expects every row in the changed list to survive. Those checks go further than a count. If a change accidentally kept the last matching row instead of the first, a test that checked only the number of addresses could still pass.'
    ),alt?'Trace ava2@example.org through “No”. Highlight the 2 and show all three kept rows.':'Highlight the spaces around the last email. Follow “Yes” and show the duplicate counter.', [...refs(alt?'keep':'skip'),...ids(csv),...tests]),
    step('summary','Read the result',times(
      'Before I reveal the total, count the rows we kept and compare that with your first guess. '+recap,
      alt ? 'To reproduce this comparison, use Node twenty, install from the project root, then run the tests for both lists. The regular demo uses the original list.' : 'To reproduce this, use Node twenty. From the project root, install with npm ci, then run npm run demo. Compare your summary with the one here.',
      'Two people could share one inbox. One person could register with two addresses. Neither case would be settled by a perfect match on email. If we needed to count people at the door, we could ask for a separate check-in and compare that record with the registration list. The useful question to take away is simple. What exactly did we count?'
    )+' Can we infer attendance? We still need a check-in. Use the address count to plan confirmations.','Show “'+expected+'”. Pause, then point to the '+(alt ? 'npm test assertions for the second list.' : 'install and demo commands in Setup & commands.'), [...tests,...readme])
  ]
  // The changed third address follows the keep path too. Keep its cue independently editable.
  if (alt) cues[4] = {...cues[4], id:'distinct'}
  if(settings.length===600){
    const chapter=(id:string,link:string,title:string,say:string,action:string,sources:string[]=[]):Cue=>({
      ...step(link,title,say,action,sources),id
    })
    const setupRefs=target.setup.flatMap(s=>s.evidenceIds)
    const parserRefs=tour.evidence.filter(e=>e.path==='src/roster.js'&&e.startLine===1).map(e=>e.id)
    const alternateFile=alt?'guests.csv':'distinct.csv'
    const audienceCase={
      'Classmates':'Suppose a student club sends one link to everyone on the list. A friend tells you that two flatmates signed up using the same shared address.',
      'Interviewers':'Suppose the organizer asks us to support team registrations. The team captain submits one form per participant using a shared contact address.',
      'Hackathon judges':'Suppose the workshop grows into a hackathon. Five teammates sign up using the contact address of their team lead.',
      'Engineers':'Suppose we receive rows from several registration systems. Two records with distinct participant identifiers happen to have the same contact address.'
    }[settings.audience]
    cues.splice(-1,0,
      chapter('trace','decide','Draw the trace by hand',
        'Let’s try this without a computer. Give me three columns on a sheet of paper. In the first, write the row number. In the second, write the comparison key. In the third, keep a running count of duplicates. Cover the last line of the file for a moment.\n\nAfter reading Ava and Lee, we have two different keys. The counter is still at zero. Uncover that last address and write down exactly the letters you see after trimming it. '+(alt?'There’s a two at the end of the name, so our counter stays at zero.':'We get the very first key again, so the counter goes up to one.'),
        'Trace rows one and two. Stop on the decision for row three and invite a prediction.',ids(csv)),
      chapter('invariant','summary','Check the arithmetic',
        'Here’s a neat way to catch a counting mistake. After every pass through the loop, add the number of rows we kept to the number of repeats we counted. Together they should give us the number of data rows processed so far.\n\n'+(alt?'Three kept plus zero repeats gives three.':'Two kept plus one repeat gives three.')+' If somebody got four, I’d ask whether they included the header. If somebody got two, I’d ask them to point to the moment they recorded the last row. That gives us a way to track down a mistake before we even open the code.',
        'Point to the summary expression in src/roster.js, then to the three input rows.',[...tests,...ids(csv)]),
      chapter('storage','decide','Follow the memory use',
        'What happens if the next hundred rows all contain the same new address? We only need one more entry in the set to recognize it again. Now compare that with a hundred different addresses. Each one adds a key and a row to keep. The two files have the same number of lines, but the collection of keys looks quite different.\n\nBefore applying this to a much larger list, I’d try both patterns and measure the memory used. The command line tool also reads the entire input file into memory when it starts.',
        'Show the file read in src/cli.js and the set in src/roster.js. Compare a repeated key with a new one.',ids('src/cli.js')),
      chapter('format','read','Try a tricky name',
        'Now imagine replacing Lee with a name written as a surname, a comma, and a first name. A spreadsheet might put quotation marks around that whole field. Our little parser still splits at the first comma. What would it treat as the email?\n\nTrace the first two pieces and you’ll see the problem. Part of the name can end up where we expected the address. A sensible next step would be a test file containing a quoted name, followed by a change to the parser if the organizer needs that format.',
        'Open parseRows. Mark the comma that separates the two fields and sketch the extra comma in a name.',parserRefs),
      chapter('policy','keep','Choose the right rule',
        audienceCase+'\n\nWould we want one invitation or several? What happens if the organizer is ordering lunch? I’d keep one list for messages and a separate list for headcount. The very same input could lead to two defensible answers, depending on the job we’re asking the program to do. Before changing a line of code, I’d ask the person using it to describe the decision they’ll make with this number.',
        'Compare the original rows with the retained list. Ask which list an organizer would use to send a message.'),
      chapter('setup','read','Prepare the local demo',
        'If you’d like to follow along, the sample is available as a small download in the guide. Extract the archive, open the folder called fixture, and look at the package file. It lists the Node version and the scripts we’re about to use. The demo reads a file on this machine. There’s no AI service to sign up for and no API key to enter.\n\nTake a look at the demo script before running it. Which filename does it pass to the command line tool? That matters because changing the example in the map leaves the downloaded files alone.',
        'Show package.json, the command line entry point and the two CSVs. Keep the working directory visible.',[...setupRefs,...ids('src/cli.js')]),
      chapter('assertions',alt?'keep':'skip','Compare the test cases',
        'Let’s turn that question into a repeatable check. Open the test file and find the two examples. One loads the original guest list. The second uses the distinct addresses. The test command runs both cases, so we can compare what happens when that last address changes.\n\nFind '+alternateFile+' in the examples folder. Predict the count for that version before checking the assertion. '+(alt?'Switching back to the original list leaves two unique addresses.':'With the extra digit in the changed list, we keep all three rows.')+' Go back to our selected list for the final tally.',
        'Show npm test. Point to the expected rows, then the summary in the assertion for the selected example.',[...tests,...setupRefs])
    )
  }
  const src = (id:string) => cues.find(c=>c.id===id)?.evidenceIds[0]
  const questions:Question[] = [
    {question:'How do I reproduce this example?',answer:'Use Node.js 20 from the project root. Run npm ci, then '+(alt?'npm test to check the changed address. The default demo uses guests.csv.':'npm run demo. The demo reads examples/guests.csv.'),source:readme.find(id=>tour.evidence.find(e=>e.id===id)?.excerpt.includes('npm ci')) || readme[0]},
    {question:'What counts as a duplicate?',answer:'Two addresses match if they are identical after trimming the ends and converting to lowercase. A digit inside the address still matters.',source:src('normalize')},
    {question:'Which registration wins?',answer:'The first row for each key stays intact. A later match increments the duplicate counter and skips the rest of that iteration.',source:src('keep')},
    {question:'How can we verify that changing one address makes a difference?',answer:'The two tests compare the original and changed lists. They check the retained rows and expect two distinct addresses in one list and three in the other.',source:tests[0]},
    {question:'Can this tell us how many people attended?',answer:'No. One person can have multiple addresses, and several people could share one. Attendance needs a separate check-in.',source:readme.find(id=>tour.evidence.find(e=>e.id===id)?.excerpt.includes('attendance')) || readme[0]}
  ]
  return {
    cues,questions,
    fallback:'Let’s use the saved registration list. Watch the first and last addresses as we apply the same comparison by hand.',
    example:[csv,'','Ava@example.org','lee@example.org',alt?'ava2@example.org':'“ ava@example.org ”', '', 'Expected result', expected].join('\n')
  }
}

export function buildPresentation(tour:Tour,target:Target,settings:Settings,alt:boolean):Presentation {
  return tour.sample ? sample(tour,target,settings,alt) : inspect(tour,target,settings)
}

export function cueSheet(tour:Tour,target:Target,settings:Settings,talk:Presentation,cues:TimedCue[]) {
  const reference = (id?:string) => {
    const e = tour.evidence.find(ev=>ev.id===id)
    if (!e) return ''
    return e.path+' · L'+e.startLine+'–'+e.endLine+(tour.sample?'':'  '+e.permalink)
  }
  return [
    (tour.sample?'RosterTrim sample':tour.owner+'/'+tour.name)+(target.name!==tour.name?'  ·  '+target.name:'')+'  ·  '+tour.sha.slice(0,8),
    settings.audience+'  ·  '+settings.tone+'  ·  '+cues.reduce((n,c)=>n+c.count,0)+' words',
    clock(cues.at(-1)?.end || 0)+' speaking time at '+speakingRate+' words per minute',
    ...(cues.length>6?['','Running order',...cues.map(c=>clock(c.start)+'  '+c.title)]:[]),
    ...cues.flatMap((c,i)=>['','Cue '+(i+1)+'  ·  '+clock(c.start)+' – '+clock(c.end)+'  '+c.title,'Say','  '+c.say.replace(/\n/g,'\n  '),'Do on screen','  '+c.action,...c.evidenceIds.map(id=>'  '+reference(id))]),
    '', 'If the live demo fails',talk.fallback,'',talk.example,'','Audience questions',
    ...talk.questions.flatMap(q=>['',q.question,q.answer,reference(q.source)])
  ].join('\n')+'\n'
}

// Build the talk from complete passages. Prefer the actual project details first,
// then use the time left for a walkthrough or a guided exercise. Timing and
// exports are always based on the selected words, including any personal edits.
function inspect(tour:Tour,target:Target,settings:Settings):Presentation{
  const {length,audience,tone}=settings
  const first=target.steps[0],last=target.steps.at(-1)
  const source=(id:string)=>tour.evidence.find(e=>e.id===id)
  const firstFile=target.entries[0]||source(first?.evidenceIds[0])?.path||tour.evidence[0]?.path
  const fileRef=tour.evidence.find(e=>e.path===firstFile)?.id
  const refs=target.claims[0]?.evidenceIds||first?.evidenceIds||[]
  const project=tour.name+' by '+tour.owner
  const commands=target.setup.filter(s=>s.command&&!s.warning&&s.evidenceIds.length)
  const runnable=commands.filter(s=>!['test','check','lint','deploy'].includes(s.phase))
  const checks=commands.filter(s=>['test','check','lint'].includes(s.phase))
  const docsOnly=!commands.length&&!target.entries.length
  const docs=target.overview?.filter(b=>b.title!=='What remains unclear')||[]
  const picker=(text:string,max:number)=>tidy(text,Math.round(max*(tone==='Concise' ? .78 : 1)))
  const quote=(text:string)=>'“'+text.replace(/[.\s]+$/,'')+'”.'
  const intro=sentence(picker(target.description,length===60?103:232))
  const folder=(cwd:string)=>cwd==='.'?'the project root':cwd
  const ai=target.ai
  const status=ai?.providers.map(provider=>provider.name+(provider.status==='required'?' requires a key for at least one feature':provider.status==='optional'?' is an optional integration':provider.status==='local'?' supports a local model':' appears in the project files')).join('. ')
  const keys=unique(ai?.providers.flatMap(p=>p.keys)||[])
  const audienceQuestion={
    Classmates:'Imagine a classmate asked you to explain this project between lectures. Which example would you pick?',
    Interviewers:'If I were joining this team, I’d start with one question. Where could a small change have a surprising effect?',
    'Hackathon judges':'Suppose someone came to the demo table with two minutes to spare. What could they try for themselves?',
    Engineers:'If this landed in your review queue, which part would you check first?'
  }[audience]
  const audienceTask={
    Classmates:'Tell the person next to you what you think will happen. Decide which part of the explanation you’d sketch on the board and which part you’d read directly from the file.',
    Interviewers:'Think of one change a user might ask for. Which existing behavior would you protect? If you had to review a patch tomorrow, that’s the first question I’d put in the review.',
    'Hackathon judges':'Picture the person you’d invite to try this first. Give them one task and watch where they hesitate. Would they know when they were done without our help?',
    Engineers:'Write down one condition you’d want a test to pin down. The most useful observation here is the first place where two plausible implementations would give different results.'
  }[audience]

  const outline:Cue[]=[]
  const passages:{cue:Cue;text:string;priority:number;first:boolean}[]=[]
  function section(id:string,title:string,say:string,action:string,ids:string[],priority=0,step?:DemoStep) {
    const cue:Cue={id,title,say:'',action,stepId:step?.id,evidenceIds:unique(ids).filter(id=>source(id))}
    outline.push(cue)
    passages.push({cue,text:say,priority,first:true})
    return (text:string,priority:number)=>passages.push({cue,text,priority,first:false})
  }

  const opening=section('question','Introduce the project',
    'Let me show you '+project+'. '+intro,'Show the project name and its description in the guide.',refs,0,first)
  opening(audienceQuestion,3)
  opening('I’m going to keep the relevant files on screen. If anything sounds surprising, we can open a line together and find out where the claim comes from.',8)

  if(length>=120){
    for(const [index,block] of docs.entries()){
      const file=source(block.evidenceIds[0])
      const short=length===120?picker(block.text,165):block.text
      const line=block.title==='Code structure'?short:
        block.title==='Key features'?'The features worth a closer look are '+short.replace(/^The project lists /,''):
        block.title==='Inputs and outputs'?'The guide gives us an example. '+quote(short):
        'Here’s how the guide puts it. '+quote(short)
      const more=section('overview-'+index,block.title,index===0||block.title==='Inputs and outputs'||block.title==='Key features'?line:short,'Open '+(file?file.path+' at line '+file.startLine:'the overview')+'. Highlight the relevant passage.',block.evidenceIds,index===0?3:5)
      if(block.title==='Limitations')more('I’d put this constraint beside the example. Somebody deciding whether to use the project needs to see where it stops working for their case.',6)
    }
  }

  if(length>=300){
    const ref=section('scope','Locate the relevant files',phrase([
      'We’re looking at one saved revision of '+tour.name+'. The guide inspected '+tour.read+' of the '+tour.total+' files listed for this revision.',
      tour.targets.length>1?'I’m focusing on '+target.name+' in '+folder(target.cwd)+'.':'',
      tour.read<tour.total?'That leaves some files outside today’s review. If a setting seems to be missing, we should check those files before treating it as absent.':'The little identifier at the top lets us return to this exact version even if the project changes tomorrow.'
    ]),'Highlight commit '+tour.sha.slice(0,8)+' in the header and open Inspection scope.',fileRef?[fileRef]:refs,4)
    ref('Imagine two people trying the same example a week apart. One sees a new option in the documentation. The other says that option doesn’t exist. My first move would be to compare their revision links. They could both be reading their copies perfectly and still disagree.',9)
  }

  for(const s of target.steps){
    const evidence=source(s.evidenceIds[0])
    const input=picker(s.input,length===60?48:100)
    const value=picker(s.result,length===60?55:125)
    const title:Record<string,string>={read:'Find the starting point',entry:'Follow the entry point',action:'Look inside the operation',summary:'Check the result'}
    const documented=s.id==='summary'&&s.action.includes('documented output')
    const launch=runnable.find(x=>x.command===s.input)
    const speech=s.id==='read'?'Let’s open '+input+'. '+(s.result===target.description?'What does that first paragraph promise?':sentence(picker(s.action,81)))
      :s.id==='entry'?launch?'The project lists “'+input+'” as a way to get started.':s.action.includes('import')?'Here’s the import used in the example. '+quote(input):'The package settings live in '+input+'.'
      :s.id==='action'?'Look at '+(evidence?.path||firstFile)+' around line '+(evidence?.startLine||1)+'. '+(value?'The line on screen reads '+quote(value):sentence(s.action))
      :documented?'The example gives us a result to compare against. It reads '+quote(value)
      :s.id==='summary'?'There’s a test to inspect in '+input+'. I’d start with the highlighted assertion.'
      :sentence(picker(s.action,86))
    const more=section('demo-'+s.id,title[s.id]||tidy(s.action,48),speech,
      phrase(['Select “'+picker(s.action,100)+'” on the map.',evidence?'Show '+evidence.path+' at line '+evidence.startLine+'.':'']),s.evidenceIds,0,s)
    if(s.id==='read')more('Here’s a quick way to read this together. Find one sentence that tells us who could use the project. Now find the first place it tells that person what to do. Do those passages make the same assumptions about the reader?',7)
    if(s.id==='entry')more(launch?'Before we even think about trying that command, look at the file beside it. That’s where I’d check what the script starts and whether it triggers anything else.':'Look at the spelling on both sides of this example. Does the name we see here turn up in the next file? Following a single name is a quick way to get our bearings in unfamiliar code.',7)
    if(s.id==='action')more((tone==='Technical'?'I’d trace the call site that reaches this definition. ':'I’d look for the place that uses this line. ')+'If you can, point to one value that gets passed along. Then ask where it came from and what assumptions the next step makes about it.',6)
    if(s.id==='summary')more(documented?'The project gives us that answer in writing. To check the behavior, I’d capture the result from the same example in a clean environment and compare it with this line.':'An assertion tells us what the person writing the test considered important. Look at the values immediately above it. Change just one of those values on paper. Would you expect the assertion to pass again?',6)
    if(s.id==='summary'&&documented&&s.input!==first?.input)more('The starting example here is '+quote(input)+' If we switched just one part of that input, which part of the result would you expect to change?',5)
  }

  const edges=target.dependencies.filter(d=>d.evidenceIds.length).slice(0,4)
  const dep=edges[0]
  if(dep){
    const next=edges.slice(1).find(d=>d.from===dep.from&&d.to!==dep.to)
    const link=section('design','Trace a connection',dep.from+' references '+dep.to+'. '+(next?'It also references '+next.to+'. ':'')+'Let’s trace one of those connections in the source.',
      'Open Dependencies and follow the edge from '+dep.from+' to '+dep.to+'.',[...dep.evidenceIds,...(next?.evidenceIds||[])],3)
    link('An import gives us a route through the code. To work out whether this particular example follows that route, I’d look for where the imported name is used. Is that call inside a condition? If so, what would the input have to look like to reach it?',5)
    link('Here’s what I’d watch for in a code review. Suppose the value coming back from '+dep.to+' changed shape tomorrow. I’d start in '+dep.from+', find the first place that reads the value and ask which assumption would break. A small test right there would make the expectation explicit for whoever changes it next.',8)
  }else if(!docsOnly){
    section('design','Read the map','Notice the order in the workflow map. It’s a suggested route through the files. A trace from a real run would tell us which of these steps actually happen and in what order.','Switch between the workflow and the dependency view.',refs,5)
  }

  if(runnable.length){
    const start=runnable[0]
    const startCue=section('setup','Prepare the project','From '+folder(start.cwd)+', the guide starts with “'+start.command+'”. Review it before running it.',
      'Open Setup & commands. Highlight '+start.command+' and the working directory.',start.evidenceIds,0)
    startCue(start.explanation,4)
    startCue('I’d start with a fresh copy at the commit shown here. That gives us a place to try the instructions without relying on packages or configuration left over from a previous run. If your terminal is already open, check the folder before copying the next line.',8)
  }else{
    const setup=section('setup',docsOnly?'Set a reading goal':'Check launch instructions',docsOnly?'For this one, we have a reading guide. I’d start with the text in front of us.':'The files leave the startup procedure open. I’d ask for a minimal example before trying to launch it.',
      'Show the available instructions and the source they came from.',refs,2)
    setup(docsOnly?'Pick a single question you came here to answer. Read the first paragraph again with that question in mind. Which words help? Where would you look next if you needed a worked example?':'I’d ask the maintainer for the runtime version, the folder to start in, and one small input with a result we can compare. That would give us a concrete test for the setup instructions.',6)
  }
  if(status){
    const config=section('ai','Check AI requirements',status+'. '+(keys.length?'The '+(keys.length===1?'variable name is ':'variable names are ')+keys.slice(0,4).join(', ')+'. ':'')+'Keep actual credentials private.',
      'Open the AI API panel. Show only provider and variable names.',ai!.evidenceIds,1)
    config('Why call this out before a demo? A project can start successfully and still need extra configuration the first time you use a particular feature. I’d check the part of the guide that covers the feature we want to show, then confirm the setup before sharing my screen.',6)
  }else if(ai&&length>=300){
    section('ai','Check AI requirements',ai.summary+' If we add a hosted service later, I’d document the provider and the name of the setting people need. The value itself belongs in a private environment.','Show the AI API panel and the scope of the review.',ai.evidenceIds.length?ai.evidenceIds:refs,6)
  }
  if(length>=120){
    for(const phase of ['install','configure','build','run'] as const){
      const command=runnable.slice(1).find(s=>s.phase===phase&&s.command!==target.steps.find(step=>step.id==='entry')?.input)
      if(!command)continue
      const label={install:'Install dependencies',configure:'Configure the environment',build:'Build the project',run:'Start the application'}[phase]
      section('cmd-'+phase,label,'In '+folder(command.cwd)+', the command shown here is “'+command.command+'”. '+command.explanation,
        'Show '+command.command+' in the guide. Keep its source visible.',command.evidenceIds,4)
    }
    if(checks.length){
      const check=section('check','Review the checks','For verification, the guide lists '+checks.slice(0,3).map(s=>'“'+s.command+'”').join(' and ')+'. '+checks[0].explanation,
        'Point to the check in '+folder(checks[0].cwd)+'. Open the corresponding definition.',checks.slice(0,3).flatMap(s=>s.evidenceIds),3)
      check('A green result only tells us about the cases that check covers. I’d find out whether it exercises the exact example we just read. If it skips the feature we’re interested in, we still have a useful question to take back to the team.',7)
    }
  }
  const reading=(id:string,title:string,speech:string,action:string,priority=9)=>{
    section(id,title,speech,action,refs,priority)
  }
  const task=section('audience','Try it together',audienceTask,'Invite one response from the audience and connect it to the selected file.',refs,5)
  task('Let’s put that idea on the screen alongside the source. Pick one word in the explanation that a newcomer could reasonably misunderstand. How would you replace it with an example? If you can show the difference in a single line, we’ve got a much better way to teach this.',10)

  if(docsOnly){
    reading('reader','Choose a reader','Imagine we’re preparing a short handout for somebody who missed today’s session. We can include one sentence from '+firstFile+' and one question of our own. Which sentence would you choose? Mine would be the one that tells the reader what they can get out of the material. If that’s left open, I’d make it the first question on our handout.','Ask the audience to choose a passage from '+firstFile+'.',7)
    reading('doc-exercise','Check the first step','Here’s a useful test for a new reader. Give two people a clean copy of the text, and ask them separately to describe the first thing they would do after reading it. If one says they would look for an example and the other wants a definition, we’ve learned something about what this page needs to explain next.','Return to the opening section. Ask two readers for their first step.',6)
    reading('glossary','Define a term','Look at the words the author chose for the title and introduction. Pick one that has a precise meaning in your class or team. Now imagine someone from another department reading it for the first time. Could they work out what it means from the sentence around it? I’d try writing a one-line definition in the margin, then read the whole sentence again.','Underline a term in the introduction. Invite a one-line definition.')
    reading('specific','Make the example concrete','Suppose we add one worked example to this page. I’d give it a clear starting point, one decision for the reader to make, and an answer they can compare with their own. Even a short example can reveal a gap in our wording. If we can’t agree on what the answer should be, we’ve found a question for the author.','Sketch a proposed exercise with a starting point and a possible answer.')
    reading('scope-exercise','Separate a question from a claim','Let’s check our reading. Write one sentence you’re confident the author would agree with. Under it, write a second sentence that sounds reasonable but would need more context. Try to point to the words that justify the first one. For the second, say exactly what extra information you’d need before you could make that claim.','Place a confirmed statement beside an open question.')
    reading('draft','Rewrite one passage','What if the reader only had a minute between classes? I’d put the goal in the first line and the first action in the second. Try that rewrite now. Read it aloud once, and listen for the spot where you need to explain a word you just used. That’s the spot I’d expand before sharing the page with anyone else.','Read a shorter version aloud and note any missing context.')
    reading('request','Ask the author','If I were sending feedback to '+tour.owner+', I’d give the location first. I’d mention '+firstFile+', quote the sentence I was reading, and say what I expected to find next. Then I’d ask one question the author can answer directly. Would a beginner be able to complete this with what’s on the page, or should they read something else first?','Point to the source link. Draft a question for the author.')
    reading('revision','Review a future revision','Imagine opening a revised copy of these notes next term. I’d pull up the original alongside it and look for changes that affect what the reader actually has to do. A rewritten introduction might be easier to follow. A change to an exercise could also change the answer. In that case, I’d keep a copy of both versions and label the date of each.','Show the current revision and identify one comparison to make in future.')
  }
  if(!docsOnly&&length>=300){
    reading('trial','Design a small trial','For a first trial of '+target.name+', I’d use the smallest example we can explain by hand. Before touching the keyboard, I’d write down the expected result and one thing that would count as a failure. That takes a few seconds. It also stops us from changing our explanation halfway through to fit whatever happened to appear on screen.','Keep a prediction visible beside the example.',7)
    reading('edge','Test one boundary','Try changing just one thing. For a text field, you might leave it empty. For a list, you might repeat the first item. For a setting, you could ask what happens when it’s missing. Choose one case that makes sense for this project. I’d record whether we expect a useful message, a default value, or a refusal to continue. Then we know exactly which behavior to test.','Choose one relevant edge case and ask for a predicted outcome.')
    reading('debug','Find the first difference','Suppose the example worked on your laptop yesterday and fails on mine today. I’d compare the commit, the runtime version and the folder we used. Next I’d check which optional features each of us enabled. If those match, I’d go back to our map and find the first step where the outputs differ. That gives us a much smaller problem to investigate.','Trace the first point where two hypothetical runs could differ.')
    reading('report','Record a useful failure','If that test fails, what would the maintainer need in order to help? I’d save the shortest input that still produces the problem, write down the exact version we tested, and include the result we expected beside the one we got. Before sharing logs, I’d remove personal data and credentials. Then I’d try to reproduce the problem one more time from those notes alone.','Sketch a reproducible report using fictional inputs only.')
    reading('change','Protect a working example','For a proposed change, I’d keep our original example around. Once the new case passes, I’d bring back the first example and try it again. That gives us two useful checks. One shows whether the change solved the new problem. The other tells us whether someone who already relied on the original behavior could still use it.','Put the original and changed examples side by side.')
  }
  reading('repeat','Hand the example to a teammate','Now let’s swap roles. You’re explaining '+target.name+' and I’ve just joined the group. Give me the quickest route back to the example we used. Which file would you open? What would you ask me to look for? If I lose my place, I should be able to use your notes to get back to the exact line on screen.','Ask a volunteer to retrace the selected source.',10)
  reading('confidence','Decide what to share','One more practical decision. Suppose someone asks whether they can use this tomorrow. What would you feel comfortable promising? I’d start with the part we could point to in the project itself. Then I’d name the one question we haven’t answered that matters most for their situation. That gives them a useful next step and an honest sense of what we know.','Invite one question from someone who might use this project.',10)
  reading('handover','Save the walkthrough','When I share this walkthrough with someone else, I’ll include the revision link and the example we used. I’ll keep my own suggestions separate so the reader can tell which details came from '+tour.owner+' and which were ideas we explored together. That distinction makes it much easier to carry the discussion forward when the project changes.','Show the guide export and the source link.',10)
  reading('recall','Explain it from memory','Let’s close the file for a moment. Name one thing you remember about '+target.name+'. Can you also remember where we saw it? Open the file again and check the wording. If what you remembered was broader than the actual sentence, try saying it once more with the missing condition included.','Pause for a short recap, then reopen the reference.',11)
  reading('next','Make a follow-up plan','Before we finish, choose one question worth following up. Who would be best placed to answer it, and what could we show them to make the question clear?','Write down one specific follow-up question.',12)
  if(length===600){
    if(!docsOnly) {
      reading('screen','Show a safe example','When I put '+firstFile+' on a projector, I’ll use a clean copy with a small example I made for the occasion. That way the audience can follow every line. I’ll also check the terminal history and close unrelated tabs before sharing. If a setting is private, we can leave its name on screen and explain what it controls without showing the value.','Show a prepared example with personal details removed.',11)
      reading('recovery','Plan for an interrupted run','What if the demonstration stops halfway through? The first question I’d ask is whether it’s safe to try the same step again. Reading a local file twice and sending a message twice have very different consequences. I’d look for instructions about what each step changes, and, if I couldn’t find them, I’d switch to our saved example while I checked.','Point to the last completed step and open the backup demo.',11)
      reading('scale','Plan a larger trial','If the result looked right for one example, I’d try a second experiment. Start with the same small case, repeat it several times, and compare the time taken on each attempt. Then change the size of the input and keep everything else fixed. If something slows down, we have a record of when it happened. We’d need to make those measurements before giving anyone a performance estimate.','Note a possible measurement and distinguish it from any observed result.',11)
    }
    reading('comparison','Compare two explanations','Let’s end the exercise with a small challenge. Explain '+target.name+' twice. The first time, imagine your listener has the source open and wants to know which line matters. The second time, imagine the same listener only wants to decide whether this material is relevant to them. Which details would you keep in both versions? Those are the details I’d put first when introducing the project.','Ask for two versions of the introduction.',12)
    reading('first-day','Prepare a first-day checklist','Imagine someone new to the team opens '+firstFile+' tomorrow. I’d leave them a short checklist with the location we used, the part they can check for themselves, and a question to bring back to the group. If they need to ask for the same information twice, I’d add it to the guide in the place they first looked for it.','Draft a checklist for a new reader.',12)
  }
  const close=section('close','Close with a next step',docsOnly?'I’d leave you with one question. What would help the next reader get started?':'We’ve traced the files. The next step is to check the example in a real run.',
    'Return to the original example. Leave the reference on screen.',last?.evidenceIds||refs)
  if(target.warnings.length&&!docsOnly)close('One detail to keep in mind. '+sentence(picker(target.warnings[0],150)),4)
  close('If you take one thing away, make it the link to the passage you found most useful. That’s where I’d start our next conversation.',11)

  const budget=Math.round(length*speakingRate/60)
  let used=0
  for(const {cue,text,priority,first} of passages.sort((a,b)=>a.priority-b.priority)){
    if(!text||(!first&&!cue.say))continue
    const count=words(text).length
    if(priority>0&&used+count>budget*1.035)continue
    cue.say=cue.say?cue.say+'\n\n'+text:text
    used+=count
  }
  const cues=outline.filter(c=>c.say)
  const questions:Question[]=[
    {question:'What does this project do?',answer:target.description,source:refs[0]},
    {question:'Where would you start reading?',answer:firstFile?'Start with '+firstFile+' at the selected revision.':'Ask the maintainer which example to read first.',source:fileRef},
    {question:'How do I get started?',answer:runnable.length?runnable.slice(0,5).map(s=>'In '+folder(s.cwd)+', review “'+s.command+'”.').join(' '):'No supported startup command was established for this target.',source:runnable[0]?.evidenceIds[0]||refs[0]},
    {question:'Does this project need an AI API key?',answer:phrase([ai?.summary||'The files leave AI requirements open.',status?status+'.':'',keys.length?'Look for '+keys.join(', ')+'. Keep the values private.':'']),source:ai?.evidenceIds[0]||refs[0]},
    {question:'What should I check before adopting it?',answer:checks.length?'Inspect what “'+checks[0].command+'” in '+folder(checks[0].cwd)+' tests before relying on it.':target.warnings[0]||'Ask for a reproducible test in your environment.',source:checks[0]?.evidenceIds[0]||refs[0]}
  ]
  if(last?.id==='summary')questions.push({question:'What does the example show?',answer:sentence(last.result)+' This is a source review. Verify the result in your own environment.',source:last.evidenceIds[0]})
  return {cues,questions,
    fallback:'Let’s use the saved example for '+target.name+'. We can follow the highlighted lines together and mark what still needs to be checked.',
    example:[project,tour.sha.slice(0,8),'Static review','',...target.steps.flatMap(s=>[s.input,s.action,s.result,''])].join('\n')}
}
