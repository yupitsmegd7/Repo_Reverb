import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sampleTour} from '../src/analysis/index.ts'
import {inspect} from '../src/analysis/inspect.ts'
import {buildScenes,validScenes,subtitles,toSrt,transcript} from '../src/studio/script.ts'

const settings={videoLength:120,audience:'Classmates',tone:'Conversational',length:300,aspect:'portrait'}
const inspectProject=files=>inspect({owner:'example',name:'demo',sha:'1'.repeat(40),total:Object.keys(files).length,files,skipped:[]})
function extended(tour,settingsOverride={},alternate=false) {
  const target=tour.targets[0]
  const scenes=buildScenes(tour,target,{...settings,...settingsOverride},alternate)
  assert.ok(validScenes(scenes))
  assert.deepEqual(scenes.map(s=>s.id),['problem','input','code','flow','setup','close'])
  assert.equal(scenes.at(-1).endMs,120000)
  assert.equal(scenes[0].startMs,0)
  for(const [index,s] of scenes.entries()){
    if(index)assert.equal(s.startMs,scenes[index-1].endMs)
    assert.ok(s.spokenText.length<=920)
    assert.ok(s.lines.length && s.demoStepIds.every(id=>target.steps.some(step=>step.id===id)))
  }
  const narration=scenes.map(s=>s.spokenText).join(' ')
  const count=narration.split(/\s+/).length
  assert.ok(count>=225&&count<=258, count+' words')
  assert.ok(narration.length<=3800)
  return scenes
}

test('the two-minute sample explains both email outcomes with matching long-form captions',()=>{
  const t=sampleTour()
  const normal=extended(t)
  const other=extended(t,{},true)
  assert.match(normal[3].lines.at(-1),/2 unique emails, 1 duplicate/)
  assert.ok(normal[3].demoStepIds.includes('skip'))
  assert.ok(!other.flatMap(s=>s.demoStepIds).includes('skip'))
  assert.match(other[3].lines.at(-1),/3 unique emails, 0 duplicates/)
  assert.ok(other[1].lines.includes('ava2@example.org'))
  assert.match(normal[4].captionText,/npm run demo/)
  assert.match(other[4].captionText,/npm test/)
  for(const scenes of [normal,other]){
    const captions=subtitles(scenes)
    assert.match(captions,/--> 00:02:00\.000/)
    assert.match(toSrt(captions),/--> 00:02:00,000/)
    assert.equal(transcript(scenes).trim().split('\n\n').length,6)
  }
})

test('an expanded URL tour explains the documented input and spelling change',()=>{
  const t=inspectProject({
    'README.md':"# Slug\n\nSlug creates URL slugs from text.\n\n## Usage\nimport slug from 'slug'\nslug('hello, dogs');\n//=> 'hello-dogs'",
    'index.js':"export function slug(input) { return input.replaceAll(' ', '-') }",
    'package.json':'{"name":"slug","scripts":{"start":"node index.js"}}'
  })
  const scenes=extended(t)
  assert.match(scenes[3].captionText,/hello, dogs/)
  assert.match(scenes[3].captionText,/hello-dogs/)
  assert.match(scenes[3].captionText,/hyphen/i)
  assert.match(scenes[4].captionText,/npm start/)
  assert.doesNotMatch(transcript(scenes),/RosterTrim|registration/i)
  const short=buildScenes(t,t.targets[0],{...settings,videoLength:60,length:600},false)
  assert.equal(short.at(-1).endMs,60000)
  assert.ok(transcript(short).length<transcript(scenes).length)
})

test('AI features, provider, private configuration and supported commands stay attached to the submitted project',()=>{
  const t=inspectProject({
    'README.md':'# Departures\n\nTrack bus departures in the browser.\n\n## Features\n- View live alerts.\n- Search buses by stop.\n\n## Setup\nRequires an OpenAI API key.\nnpm ci\nnode index.js',
    'index.js':"import OpenAI from 'openai'\nif(!process.env.OPENAI_API_KEY)throw Error('missing key')\nconst reply=await client.chat.completions.create({})\nconsole.log(reply)",
    'package.json':'{"name":"board","scripts":{"start":"node index.js","test":"node --test"}}',
    'package-lock.json':'{}'
  })
  const scenes=extended(t,{tone:'Technical',audience:'Engineers'})
  assert.match(scenes[1].captionText,/live alerts/)
  assert.match(scenes[3].captionText,/chat completion/)
  assert.match(scenes[4].captionText,/OpenAI/)
  for(const token of ['npm ci','npm start','OPENAI_API_KEY'])assert.ok(scenes[4].lines.includes(token))
})

test('sparse sources preserve uncertainty and unsupported lengths fail validation',()=>{
  for(const files of [{'README.md':'# Map\n\nA friendly travel guide.'},{'package.json':'{"name":"mystery"}'},{'app.py':'print(1)'}]){
    const t=inspectProject(files)
    for(const tone of ['Conversational','Concise','Technical']){
      const scenes=extended(t,{tone})
      assert.doesNotMatch(transcript(scenes),/RosterTrim|npm start|npm run dev|must have a key/)
      const invalid=structuredClone(scenes)
      invalid.at(-1).endMs=90000
      assert.equal(validScenes(invalid),false)
      invalid.at(-1).endMs=120000
      invalid[2].startMs=0
      assert.equal(validScenes(invalid),false)
    }
  }
})
