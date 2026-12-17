import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleTour } from '../analysis/index.ts'
import { inspect } from '../analysis/inspect.ts'
import { buildPresentation, cueSheet, timeScript, words } from './script.ts'

const preferences = { length: 120, audience: 'Classmates', tone:'Conversational', aspect:'landscape' }
const tour=sampleTour()
const target=tour.targets[0]
const source = id=>tour.evidence.find(e=>e.id===id)

test('both sample branches preserve linked cues, total and source lines',()=>{
  for(const alt of [false,true])for(const length of [120,600]){
    const {cues,questions,example}=buildPresentation(tour,target,{...preferences,length},alt)
    assert.equal(new Set(cues.map(c=>c.id)).size,cues.length)
    assert.equal(questions.length,5)
    assert.ok(questions.every(q=>source(q.source)))
    for (const c of cues) {
      assert.ok(target.steps.some(step=>step.id===c.stepId))
      assert.ok(c.evidenceIds.length && c.evidenceIds.every(id=>source(id)))
    }
    assert.equal(cues[4].stepId,alt?'keep':'skip')
    const summary=alt?'3 rows, 3 unique emails, 0 duplicates':'3 rows, 2 unique emails, 1 duplicate'
    assert.ok(example.includes(summary))
    assert.ok(cues.at(-1).action.includes(summary))
    assert.ok(source(cues.at(-1).evidenceIds[0]).excerpt.includes(summary))
  }
})

test('spoken durations are close to each target across all audiences, lengths, tones and example variants',()=>{
  for (const audience of ['Classmates','Interviewers','Hackathon judges','Engineers'])
    for(const length of [60,120,300,600]) for(const tone of ['Conversational','Technical','Concise']) for(const alt of [false,true]) {
      const {cues}=buildPresentation(tour,target,{...preferences,audience,length,tone},alt)
      const timed=timeScript(cues)
      assert.ok(Math.abs(timed.at(-1).end-length)<=length*.1,[audience,length,tone,alt,timed.at(-1).end].join(' '))
      assert.match(cues[0].say,/^Let me show you/)
      for(const [i,c] of timed.entries()) if(i) assert.equal(c.start,timed[i-1].end)
    }
})

test('edits shift downstream timecodes and screen directions do not count as speech',()=>{
  const talk=buildPresentation(tour,target,preferences,false)
  const cues=timeScript(talk.cues)
  const changed=[...talk.cues]
  changed[0]={...changed[0],action:'Pause. '.repeat(100)}
  assert.equal(timeScript(changed).at(-1).end,cues.at(-1).end)
  changed[0]={...changed[0],say:changed[0].say+' Listen.'.repeat(130)}
  const updated=timeScript(changed)
  assert.equal(updated[1].start,cues[1].start+60)
  assert.equal(updated[0].count,words(changed[0].say).length)
  const text=cueSheet(tour,target,preferences,talk,updated)
  assert.ok(text.includes(talk.example)&&text.includes(talk.fallback))
  assert.match(text,/Do on screen/)
})

test('a documentation-only tour preserves attribution and leaves unsupported launches out',()=>{
  const docs=inspect({owner:'ExampleOrg',name:'notes',sha:'c'.repeat(40),files:{'README.md':'# Course notes\nNotes for the term with exercises.'},total:1,skipped:[]})
  for (const length of [60,120,300,600]) {
    const result=buildPresentation(docs,docs.targets[0],{...preferences,length},false)
    const speech=result.cues.map(c=>c.say).join(' ')
    assert.match(speech,/notes by ExampleOrg/)
    assert.doesNotMatch(speech,/RosterTrim|npm run|npm ci|python -m/)
    assert.ok(Math.abs(timeScript(result.cues).at(-1).end-length)<=length*.12)
    assert.ok(cueSheet(docs,docs.targets[0],preferences,result,timeScript(result.cues)).includes('/blob/'+docs.sha+'/README.md'))
  }
})

test('the long sample is a complete workshop with additional distinct scenes and a timed export',()=>{
  const config={...preferences,length:600}
  const result=buildPresentation(tour,target,config,false)
  const {cues}=result
  assert.ok(cues.length>=12)
  assert.ok(cues.some(c=>c.say.includes('no API key')))
  assert.ok(cues.some(c=>c.say.includes('parser still splits')))
  assert.ok(cues.some(c=>c.say.includes('memory')))
  assert.equal(new Set(cues.map(c=>c.say)).size,cues.length)
  const edited=cues.map((c,i)=>i?c:{...c,say:c.say+'\n\nHere is my first observation.'})
  const file=cueSheet(tour,target,config,result,timeScript(edited))
  assert.match(file,/Running order/)
  assert.match(file,/Here is my first observation/)
  assert.match(file,/Cue 13 /)
})

test('a detailed walkthrough names dependencies, AI configuration, installation and real checks',()=>{
  const files={
    'package.json':JSON.stringify({name:'reader',scripts:{dev:'node index.js',build:'vite build',test:'node --test'}}),
    'package-lock.json':'{}',
    'index.js':"import OpenAI from 'openai'\nexport function ask() {}",
    'README.md':'# Reader\n\nSummarize short articles.\n\n## Features\n- Imports saved documents.\n\n## Setup\nRequires an OpenAI API key.\nnpm ci\nnpm run dev',
    '.env.example':'OPENAI_API_KEY'
  }
  const live=inspect({name:'reader',owner:'ExampleOrg',sha:'c'.repeat(40),files,total:5,skipped:[]})
  for(const length of [300,600]){
    const result=buildPresentation(live,live.targets[0],{...preferences,length},false)
    const speech=result.cues.map(c=>c.say).join(' ')
    assert.match(speech,/OPENAI_API_KEY/)
    assert.match(speech,/npm ci/)
    assert.match(speech,/npm run dev/)
    assert.match(speech,/npm test/)
    assert.match(speech,/Imports saved documents/)
    assert.match(speech,/index.js references openai/)
    assert.ok(!speech.includes('RosterTrim'))
    assert.ok(result.cues.every(c=>c.evidenceIds.length&&c.evidenceIds.every(id=>live.evidence.some(e=>e.id===id))))
    assert.ok(Math.abs(timeScript(result.cues).at(-1).end-length)<length*.08)
  }
})

test('a very small source file yields a timed guided review without imagined setup steps',()=>{
  const t=inspect({name:'micro',owner:'ExampleOrg',sha:'b'.repeat(40),files:{'index.js':'export const sample=1'},total:1,skipped:[]})
  const {cues}=buildPresentation(t,t.targets[0],{...preferences,length:600},false)
  assert.ok(timeScript(cues).at(-1).end>=540)
  assert.doesNotMatch(cues.map(c=>c.say).join(' '),/npm |python |RosterTrim|OPENAI_API_KEY/)
})
