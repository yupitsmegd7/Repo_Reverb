import type { Target, Tour } from '../types.ts'
import { begin, finish, addDemo, dependencies } from './evidence.ts'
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
  return finish(ctx)
}
