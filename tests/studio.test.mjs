import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sampleTour } from '../src/analysis/index.ts'
import { buildScenes, subtitles, validScenes, toSrt } from '../src/studio/script.ts'
import { narration, rate } from '../src/studio/voice.ts'

const settings = {audience:'Classmates', tone:'Conversational', aspect:'landscape', length:120}
const fixture = sampleTour()
const scenes = buildScenes(fixture, fixture.targets[0], settings, false)
const alt = buildScenes(fixture, fixture.targets[0], settings, true)
const synth = script => narration(script,()=>{},new AbortController().signal)

test('each sample step links to a real scene and the alternate cut excludes the duplicate branch', ()=>{
  const ids = fixture.targets[0].steps.map(s=>s.id).sort()
  assert.deepEqual([...new Set(scenes.flatMap(s=>s.demoStepIds))].sort(),ids)
  assert.deepEqual([...new Set(alt.flatMap(s=>s.demoStepIds))].sort(),ids.filter(s=>s!=='skip'))
  assert.match(scenes[3].lines.at(-1),/2 unique emails, 1 duplicate/)
  assert.match(alt[3].lines.at(-1),/3 unique emails, 0 duplicates/)
  assert.ok(alt[1].lines.includes('ava2@example.org'))
  assert.ok(validScenes(scenes))
  assert.ok(validScenes(alt))
})

test('pre-rendered captions export with identical cue boundaries and one set of numbering', ()=>{
  const media = ext=>readFileSync(new URL('../public/media/sample.'+ext,import.meta.url),'utf8').trim().replaceAll('\r','')
  assert.equal(toSrt(media('vtt')).trim(),media('srt'))
})

test('measured narration is audible for each scene and retimes subsequent cues after an edit', async()=>{
  const initial = await synth(scenes)
  const revision = structuredClone(scenes)
  revision[0].captionText = revision[0].spokenText = 'Three registrations. How many confirmation emails would you send, and what details would you check first?'
  const after = await synth(revision)
  assert.ok(after.scenes[1].startMs>initial.scenes[1].startMs)
  assert.ok(validScenes(after.scenes))
  assert.equal(after.samples.length,60*rate)
  assert.equal(after.scenes.at(-1).endMs,60000)
  for (const s of after.scenes) {
    const audio = after.samples.subarray(s.startMs*rate/1000,s.endMs*rate/1000)
    assert.ok(audio.some(sample=>Math.abs(sample)>.02))
  }
  assert.ok(after.cues.length>after.scenes.length)
  assert.equal(after.cues[0].captionText,'Three registrations.')
  for (const [i,cue] of after.cues.entries()) {
    assert.equal(cue.startMs,i ? after.cues[i-1].endMs : 0)
    assert.ok(cue.endMs>cue.startMs)
  }
  const captions = subtitles(after.cues)
  assert.match(captions,/^WEBVTT/)
  assert.match(captions,/--> 00:01:00\.000/)
  assert.match(toSrt(captions),/--> 00:01:00,000/)
  assert.equal(scenes[1].startMs,5000)
})

test('cancellation interrupts browser narration without synthesizing more speech', async()=>{
  const c = new AbortController()
  c.abort()
  await assert.rejects(narration(alt,()=>{},c.signal),{name:'AbortError'})
})

test('repository scenes carry a documented input, result, and verified setup without substituting the fixture', async()=>{
  const { inspect } = await import('../src/analysis/inspect.ts')
  const tour = inspect({ owner:'example',name:'slug',sha:'f'.repeat(40),total:3,skipped:[],files:{
    'README.md':"# Slug\n\nSlug creates URL slugs from text.\n\n## Usage\nimport slug from 'slug'\nslug('hello, dogs');\n//=> 'hello-dogs'",
    'index.js':"export function slug(input) { return input.replaceAll(' ', '-') }",
    'package.json':JSON.stringify({name:'slug',scripts:{start:'node index.js'}})
  }})
  const storyboard=buildScenes(tour,tour.targets[0],settings,false)
  assert.match(storyboard[3].captionText,/hello, dogs/)
  assert.match(storyboard[3].captionText,/hello-dogs/)
  assert.ok(storyboard[4].lines.includes('npm start'))
  assert.doesNotMatch(JSON.stringify(storyboard),/RosterTrim/)
  assert.ok(validScenes((await synth(storyboard)).scenes))
})

test('the extended recording matches the editable script, captions and two-minute fallback', async()=>{
  const long = buildScenes(fixture, fixture.targets[0], {...settings,videoLength:120}, false)
  const media = ext=>readFileSync(new URL('../public/media/long.'+ext,import.meta.url),'utf8').trim().replaceAll('\r','')
  assert.deepEqual(JSON.parse(media('json')), long)
  assert.equal(toSrt(media('vtt')).trim(),media('srt'))
  assert.equal(media('txt'),long.map(scene=>scene.captionText).join('\n\n'))
  const take = await synth(long)
  assert.ok(validScenes(take.scenes))
  assert.equal(take.samples.length,120*rate)
  assert.equal(take.cues.at(-1).endMs,120000)
  assert.ok(take.cues.length > long.length)
})
