import type { Tour,Target } from './types.ts'
import { codeNotes } from './analysis/codeNotes.mjs'

export type Explanation = {title:string; text:string; evidenceIds:string[]}

// Keep summaries independent of the reader's presentation settings. No
// repository code is loaded or evaluated to produce an example.
export function explainProject(tour:Tour,target:Target,alt:boolean):Explanation[] {
  const steps:Explanation[]=[]
  const ref=(id:string)=>target.steps.find(s=>s.id===id)?.evidenceIds||[]
  const byId=new Map(tour.evidence.map(e=>[e.id,e]))
  const add=(title:string,text:string,ids:string[])=>{
    const evidenceIds=[...new Set(ids.filter(id=>byId.has(id)))]
    if(text && evidenceIds.length && !steps.some(s=>s.text===text)) steps.push({title,text,evidenceIds})
  }
  if(tour.sample&&target.id==='rostertrim'){
    add('Read the guest list','A CSV is a text file with columns separated by commas. The first line gives the column names. The three lines below it become three registrations.',ref('read').filter(id=>byId.get(id)?.path===(alt?'examples/distinct.csv':'examples/guests.csv')||byId.get(id)?.path==='src/roster.js'))
    add('Make a comparison key','The first email, `Ava@example.org`, becomes `ava@example.org`. The program removes spaces at both ends and converts letters to lowercase. It keeps the original row intact.',ref('normalize'))
    add('Decide what to keep',alt?'The last address contains a 2. Its key, `ava2@example.org`, is new, so the program saves another row even though the name is Ava again.':'The last address has extra spaces. Once they are gone, its key matches the first Ava. The program counts a duplicate and skips that row.',[...ref('decide'),...ref(alt?'keep':'skip')])
    add('Read the totals',alt?'The terminal prints `3 rows, 3 unique emails, 0 duplicates`. One extra digit changed which branch the program took.':'The terminal prints `3 rows, 2 unique emails, 1 duplicate`. Ava and Lee each have one saved row. The original file stays unchanged.',ref('summary').filter(id=>byId.get(id)?.path!=='test/roster.test.js'||byId.get(id)?.startLine===(alt?16:8)))
    return steps
  }
  const block=(title:string)=>target.overview?.find(b=>b.title===title)
  const use=(title:string,heading:string)=>{
    const b=block(title)
    if(b)add(heading,b.text,b.evidenceIds)
  }
  const entry=ref('action').map(id=>byId.get(id)).find(e=>e&&target.entries.includes(e.path))
  const io=block('Inputs and outputs')
  if(io)use('Inputs and outputs','What goes in and comes out')
  else if(block('Included examples'))use('Included examples','A documented example')
  else if(block('What it does'))use('What it does','What the project does')
  else use('Key features','What you can do')
  use('How it works','How the parts fit together')
  if(entry) {
    const notes=codeNotes(entry)
    const first=notes[0]
    const last=notes.slice().reverse().find(n=>/^(?:Print|Return|Send|Write)|back to the caller/.test(n.text))
    const work=notes.find(n=>n!==first&&n!==last&&/then |If |Save |Call |Append |Take |Read |Wait |Record /.test(n.text))
    const path=entry.path.split('/').at(-1)||'the source'
    if(first){
      add('Inside '+path,first.text+(work?' '+work.text:''),[entry.id])
      if(last&&last!==first)add('Where the result goes',last.text,[entry.id])
    } else use('Code structure','Where to start reading')
  } else use('Code structure','Where to start reading')
  const proof=ref('summary').map(id=>byId.get(id)).find(e=>e&&/(?:^|[./_])(?:test|spec)s?(?:[./_]|$)/i.test(e.path))
  if(proof) {
    const check=codeNotes(proof).find(n=>/^(?:This check|Compare |Check )/.test(n.text))
    if(check)add('How the test checks it',check.text+' This describes the test. Its result is unknown until you run it.',[proof.id])
  }
  if(!steps.length)use('Key features','What you can do')
  if(!steps.length&&target.claims[0])add('What the files describe',target.claims[0].text,target.claims[0].evidenceIds)
  if(block('Limitations'))use('Limitations','Where it can fall short')
  else use('What remains unclear','What the files leave open')
  return steps
}
