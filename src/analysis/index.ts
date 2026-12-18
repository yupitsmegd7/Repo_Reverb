import type { Target, Tour } from '../types.ts'
import { begin, finish, addDemo, dependencies } from './evidence.ts'
import { connections } from './connections.ts'
import { fixture } from './fixture.ts'
import { snapshot } from './github.ts'
import { inspect, inspectTarget } from './inspect.ts'
export { validateUrl } from './github.ts'

export async function analyze(url:string, progress:(message:string)=>void, signal:AbortSignal):Promise<Tour> {
  const data=await snapshot(url,progress,signal)
  signal.throwIfAborted()
  progress('Checking setup commands and source links')
  const tour=inspect(data)
  progress('Built '+tour.targets.length+' project guide'+(tour.targets.length===1?'':'s'))
  return tour
}

// Human-reviewed reference facts for a fixed, tested local snapshot. Use the
// same extraction, line references, import graph and integrity checks as a URL.
export function sampleTour():Tour {
  const ctx=begin({owner:'Sample',name:'RosterTrim',sample:true,sha:'eff03b164b4c6c318fc1b49db52cc63bb3daac55',
    files:fixture,total:Object.keys(fixture).length,skipped:[]})
  const {cite,tour}=ctx
  const extracted=inspectTarget(ctx)
  const roster='src/roster.js'
  const tests='test/roster.test.js'
  const t:Target={...extracted,id:'rostertrim',name:'RosterTrim',audience:'Workshop organizers',
    description:'RosterTrim reads a registration CSV and keeps the first row for each distinct email address.',
    stack:['Node.js 20','JavaScript','CSV'],entries:['src/cli.js',roster],
    dependencies:dependencies(ctx,ctx.paths),warnings:[],steps:[],claims:[]}
  const readme=cite('README.md',1,3)
  const input=[cite('examples/guests.csv',1,4),cite('examples/distinct.csv',1,4),cite(roster,1,6),cite('src/cli.js',4,4)]
  const key=cite(roster,12,2)
  const seen=cite(roster,9,6)
  const retain=cite(roster,18,2)
  const skip=cite(roster,14,4)
  const total=cite(roster,21,3)
  const asserts=[cite(tests,8,7),cite(tests,16,6)]
  t.claims=[
    {id:'purpose',basis:'documented',text:t.description,evidenceIds:[readme]},
    {id:'read-csv',basis:'source',text:'The CLI splits each line into a name and email, skipping the header.',evidenceIds:input},
    {id:'matching',basis:'source',text:'Spaces at the ends and differences in capitalization do not change the comparison key.',evidenceIds:[key,seen]},
    {id:'policy',basis:'source',text:'A set tracks normalized addresses. Keeping the first row preserves the original spelling but drops later corrections.',evidenceIds:[seen,retain,skip]},
    {id:'check',basis:'source',text:'Two tests check the original list and a second list with a different third address.',evidenceIds:asserts},
    {id:'limits',basis:'documented',text:'Quoted commas are unsupported. A count of unique inboxes cannot confirm attendance.',evidenceIds:[cite('README.md',22,3)]}
  ]
  addDemo(t,'read','examples/guests.csv','Read three registration rows.','Ava@example.org, lee@example.org, ava@example.org',input,'expected')
  addDemo(t,'normalize','Ava@example.org','Trim spaces and convert letters to lowercase.','ava@example.org',[key],'expected')
  addDemo(t,'decide','ava@example.org','Check whether the set already contains the email key.','No for the first Ava, yes for the last.',[seen],'expected')
  addDemo(t,'keep','A new address','Remember the key and keep the original row.','Ava@example.org and lee@example.org',[retain],'expected')
  addDemo(t,'skip','A repeated address','Count the duplicate and move to the next row.','1 duplicate',[skip],'expected')
  addDemo(t,'summary','The retained rows and duplicate count','Print the registration totals.','3 rows, 2 unique emails, 1 duplicate',[total,...asserts,cite('src/cli.js',7)],'expected')
  tour.targets=[t]
  t.connections=connections(ctx,t,ctx.paths)
  // The fixture is fixed. Explain the two handoffs in terms of real guest rows.
  for(const link of t.connections){
    const call=tour.evidence.find(e=>e.id===link.evidenceIds[0])
    if(call?.path!=='src/cli.js')continue
    if(call.startLine===5){
      link.text='The file starts as one long piece of text called `csv`. In `cli.js`, the program hands that text to `parseRows` in `roster.js`.'
      link.detail='The parser skips the header and turns the remaining lines into three records. Each record has a name and an email. Back in `cli.js`, the variable `rows` now holds that list.'
      link.evidenceIds[1]=cite(roster,1,6)
    }
    if(call.startLine===6){
      link.text='The next line passes `rows` to `trimRoster`. It compares the emails and returns three values together. The caller saves them in `result`.'
      link.detail='`result.kept` holds the original rows that made the cut. `result.duplicates` counts the skipped rows. The terminal prints only `result.summary`, the sentence with the totals.'
      link.evidenceIds[0]=cite('src/cli.js',6,2)
    }
  }
  return finish(ctx)
}
