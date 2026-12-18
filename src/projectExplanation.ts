import type { Tour,Target,OverviewBlock,Evidence } from './types.ts'
import { codeNotes } from './analysis/codeNotes.mjs'

export type Explanation = OverviewBlock & {detail?:string}
const quote=(name:string)=>'`'+name+'`'

// A route registration identifies the request. Avoid assuming the response,
// the public base URL or whether the server is actually running.
function endpoint(entry:Evidence){
  const match=entry.excerpt.match(/^\s*@?(?:router|app)\.(get|post|patch|put|delete)\(\s*['"](\/[\w:./{}-]{0,70})['"]/i)
  if(!match||/password|token|secret|[\w-]{28}/i.test(match[2]))return
  const method=match[1].toUpperCase()
  const verb:Record<string,string>={GET:'ask for data',POST:'submit data for processing',PUT:'send a replacement',PATCH:'request a partial change',DELETE:'request removal'}
  const param=match[2].match(/(?:\{|:)(\w+)/)?.[1]
  return {text:'A client can '+verb[method]+' with '+quote(method)+'. This file pairs that method with '+quote(match[2])+'. When the two match, the server can hand the request to the function here.',
    detail:(param?'The '+quote(param)+' part is a placeholder. The actual URL supplies its value. ':'')+'A different method on the same path can reach different code. To find the response, follow the function to its return statement or the line that sends data back to the client.'}
}

function extraContext(text:string) {
  if(/React remembers/.test(text))return 'A render is React running the component to work out what to show. Each render sees its own snapshot. Setting a new value schedules an update, so reading that variable again in the same handler still gives you the old value.'
  if(/network response|promise for the response/.test(text))return 'A response can carry an error status. Look for a status check before the code reads the body. Even a successful response can contain data in an unexpected format.'
  if(/inside the loop|current one|next one/i.test(text))return 'A loop repeats a block of code. Follow one item first, then check which values survive into the next pass. With an empty collection, the body never runs.'
  if(/this branch|this condition|returns here/.test(text))return 'Read the condition as a yes-or-no question. A return ends the function immediately. Any lines below it in that function are skipped on that path.'
  if(/new list|keep only/.test(text))return 'Filtering can change the number of items. Mapping changes what each item becomes. Check which operation happens first to see which items reach the next step.'
  if(/file path|command-line argument/.test(text))return 'A command can supply a filename as an argument. The path tells the program where to look. Reading the file is the step that supplies its contents.'
  if(/whitespace|lowercase|uppercase|replaceAll|replace\(\)/.test(text))return 'These string operations produce a new value. Follow the assignment or return statement to see which part of the program can use the changed text.'
  if(/back to the caller|back to the code|to its caller|^Return /.test(text))return 'The caller is the piece of code that asked this function to do some work. It can save the answer, pass it to another function or display it. Returning a value alone leaves the screen unchanged.'
  if(/Print /.test(text))return 'Printing puts the value in the console. To find out whether another part of the project can reuse it, look for a separate return statement or a write to storage.'
}

// Keep summaries independent of the reader's display settings so the same
// reasoning and references are available in the guide and every export.
export function explainProject(tour:Tour,target:Target,alt:boolean):Explanation[] {
  const steps:Explanation[]=[]
  const ref=(id:string)=>target.steps.find(s=>s.id===id)?.evidenceIds||[]
  const byId=new Map(tour.evidence.map(e=>[e.id,e]))
  const add=(title:string,text:string,ids:string[],detail?:string)=>{
    const evidenceIds=[...new Set(ids.filter(id=>byId.has(id)))]
    if(text && evidenceIds.length && !steps.some(s=>s.text===text)) steps.push({title,text,evidenceIds,detail})
  }
  if(tour.sample&&target.id==='rostertrim'){
    const csv=alt?'examples/distinct.csv':'examples/guests.csv'
    add('Read the guest list','A CSV is a text file with columns separated by commas. The header names the columns. The three lines below it become three registrations.',
      ref('read').filter(id=>[csv,'src/roster.js','src/cli.js'].includes(byId.get(id)?.path||'')),
      'The command supplies '+quote(csv)+' as the file path. The program reads the whole file as text. '+quote('parseRows')+' splits it into lines, skips the header, drops blank lines and divides each row at the comma. A comma inside a quoted name would break this simple rule.')
    add('Make a comparison key','The first email, `Ava@example.org`, becomes `ava@example.org`. The program removes spaces at both ends and converts letters to lowercase. It keeps the original row intact.',ref('normalize'),
      'The order of the calls matters when you read the code. `trim()` cleans the ends of the text. The result goes into `toLowerCase()`. The program saves this second result as `key`, so it can compare two addresses without rewriting either one.')
    add('Decide what to keep',alt?'The last address contains a 2. Its key, `ava2@example.org`, is new, so the program saves another row even though the name is Ava again.':'The last address has extra spaces. Once they are gone, its key matches the first Ava. The program counts a duplicate and skips that row.',[...ref('decide'),...ref(alt?'keep':'skip')],
      'A set called `seen` remembers each key once. By row three it contains Ava’s and Lee’s keys. '+(alt?'`seen.has(key)` is false, so the program records the new key and appends the original row to `kept`.':'`seen.has(key)` is true. The program adds one to `duplicates`, then `continue` skips the lines that would have added the row to `kept`. A later correction under the same email would also be skipped.'))
    add('Read the totals',alt?'The terminal prints `3 rows, 3 unique emails, 0 duplicates`. One extra digit changed which branch the program took.':'The terminal prints `3 rows, 2 unique emails, 1 duplicate`. Ava and Lee each have one saved row. The original file stays unchanged.',ref('summary').filter(id=>byId.get(id)?.path!=='test/roster.test.js'||byId.get(id)?.startLine===(alt?16:8)),
      'Every row goes into exactly one count. Here, '+(alt?'3 kept + 0 skipped':'2 kept + 1 skipped')+' accounts for all 3 registrations. The test also checks which rows survived. A total alone cannot tell you whether the original spelling and order survived. Two people sharing one inbox would still count as a single address.')
    return steps
  }
  const block=(title:string)=>target.overview?.find(b=>b.title===title)
  const use=(title:string,heading:string,detail?:string)=>{
    const b=block(title)
    if(b)add(heading,b.text,b.evidenceIds,detail)
  }
  const entry=ref('action').map(id=>byId.get(id)).find(e=>e&&target.entries.includes(e.path))
  const io=block('Inputs and outputs')
  if(io)use('Inputs and outputs','What goes in and comes out',io.text.startsWith('The README shows ')?'Read the first quoted value as the starting point. The second is the answer the author expects. Check for small changes in spacing, punctuation and capitalization.':undefined)
  else if(block('Included examples'))use('Included examples','A documented example')
  else if(block('What it does'))use('What it does','What the project does')
  else use('Key features','What you can do')
  const launch=target.setup.find(s=>s.phase==='run'&&s.command&&!s.warning)
  if(launch?.command){
    const script=launch.command.match(/^(?:npm|pnpm|yarn|bun) (?:run )?([\w:-]+)$/)
    add('How to start it','From '+(launch.cwd==='.'?'the project root':quote(launch.cwd))+', '+quote(launch.command)+' is a launch command for this project.',launch.evidenceIds,
      script?'The package manager looks up '+quote(script[1])+' in the scripts section of '+quote('package.json')+'. That line tells you which program the command starts. Check setup and configuration before running it.':launch.explanation)
  }
  use('How it works','How the parts fit together')
  if(entry) {
    const route=endpoint(entry)
    if(route)add('What triggers the code',route.text,[entry.id],route.detail)
    const notes=codeNotes(entry)
    const first=notes[0]
    const last=notes.slice().reverse().find(n=>/^(?:Print|Return|Send|Write|The function ends|Read the length)|back to the caller|return its result/i.test(n.text))
    const event=notes.find(n=>n.text.startsWith('When ')&&n.text.includes('React calls'))
    const work=event&&event!==first?event:notes.find(n=>n!==first&&n!==last&&!n.text.startsWith('React remembers')&&/then |If |Save |Call |Append |Take |Read |Wait |Record |React runs/.test(n.text))
    const path=entry.path.split('/').at(-1)||'the source'
    if(first){
      const text=first.text+(work?' '+work.text:'')
      const branch=notes.find(n=>n!==first&&n!==work&&n!==last&&n.text.startsWith('If '))
      add('Inside '+path,text,[entry.id],extraContext(text))
      if(branch)add('Which path does it take?',branch.text,[entry.id],extraContext(branch.text))
      if(last&&last!==first)add('Where the result goes',last.text,[entry.id],extraContext(last.text))
    } else if(!route)use('Code structure','Where to start reading')
  } else use('Code structure','Where to start reading')
  const proof=ref('summary').map(id=>byId.get(id)).find(e=>e&&/(?:^|[./_])(?:test|spec)s?(?:[./_]|$)/i.test(e.path))
  if(proof) {
    const check=codeNotes(proof).find(n=>/^(?:This check|Compare |Check )/.test(n.text))
    if(check)add('How the test checks it',check.text+' This describes the test. Its result is unknown until you run it.',[proof.id],
      'The test sets up an input, calls the code and compares what it gets with an expected answer. Follow the two sides of the check to find the first place they disagree.')
  }
  if(!steps.length)use('Key features','What you can do')
  if(!steps.length&&target.claims[0])add('What the files describe',target.claims[0].text,target.claims[0].evidenceIds)
  if(block('Limitations'))use('Limitations','Where it can fall short')
  else use('What remains unclear','What the files leave open')
  return steps
}
