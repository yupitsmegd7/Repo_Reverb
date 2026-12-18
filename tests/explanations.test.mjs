import test from 'node:test'
import { workedExample } from '../src/workedExample.ts'
import assert from 'node:assert/strict'
import {sampleTour} from '../src/analysis/index.ts'
import {inspect} from '../src/analysis/inspect.ts'
import {stories} from '../src/stories.ts'
import {explainProject} from '../src/projectExplanation.ts'
import {codeNotes} from '../src/analysis/codeNotes.mjs'

const notes=(path,excerpt,startLine=1)=>codeNotes({path,excerpt,startLine,endLine:startLine+excerpt.split('\n').length-1})

test('the same guest list and the alternate list explain different decisions and totals',()=>{
  const tour=sampleTour()
  const target=tour.targets[0]
  for(const alt of [false,true]){
    const items=explainProject(tour,target,alt)
    const expected=alt?'3 rows, 3 unique emails, 0 duplicates':'3 rows, 2 unique emails, 1 duplicate'
    assert.equal(items.length,4)
    assert.ok(items.at(-1).text.includes(expected))
    const posts=stories(tour,target,alt)
    assert.ok(posts.every(post=>post.sections.every(s=>s.detail?.length>45)))
    assert.ok(posts[0].sections.at(-1).detail.includes(expected))
    assert.ok(items.every(item=>item.evidenceIds.length&&item.evidenceIds.every(id=>tour.evidence.some(e=>e.id===id))))
    assert.equal(tour.evidence.find(e=>e.id===items[0].evidenceIds[0]).path,alt?'examples/distinct.csv':'examples/guests.csv')
    const source=tour.evidence.find(e=>e.id===posts[0].sections[2].evidenceIds[0])
    const at=n=>codeNotes(source).find(note=>note.line===n)
    assert.match(at(13).text,/row.email.*whitespace.*lowercase.*key/)
    assert.match(at(14).text,/key.*already in.*seen/)
    assert.equal(at(15).endLine,16)
    assert.match(at(19).text,/row.*kept/)
  }
})

test('Python and JavaScript notes explain values using absolute line numbers',()=>{
  const js=notes('src/slugs.ts','export function slug(input) { return input.replaceAll(" ", "-") }\nconst keep = rows.filter(active).map(label)\nif (!valid) return false',23)
  assert.deepEqual(js.map(n=>n.line),[23,24,25])
  assert.match(js[0].text,/slug.*input.*replaceAll.*caller/)
  assert.match(js[1].text,/keep only.*new list.*keep/)
  assert.match(js[2].text,/valid.*false.*returns/)
  const py=notes('main.py','def clean(names):\n    results = []\n    for name in names:\n        email = name.strip().lower()\n        if email in seen:\n            results.append(email)\n    return results')
  assert.match(py.map(n=>n.text).join(' '),/clean.*names.*name.*whitespace.*lowercase.*email.*already in.*seen.*Append.*results.*called/)
  assert.equal(py.at(-1).line,7)
})

test('new explanations skip comments, string contents, private values and unsupported formats',()=>{
  assert.deepEqual(notes('README.md','return score'),[])
  assert.deepEqual(notes('main.py','# return fake\n"""\nprint(plain)\n"""\napi_key = "private"\nprint(password)'),[])
  assert.deepEqual(notes('app.js','// return result\n/*\nfoo.map(bar)\n*/\nconst label = "items.filter(x)"\nreturn secretToken'),[])
  assert.equal(notes('app.py','print(x)\nprint(x)').length,1)
})

test('the selected entry contains the last operation without spilling into a second definition',()=>{
  const files={'index.js':'export function clean(rows) {\n  const kept = []\n  for (const item of rows) {\n    if (!item) continue\n    kept.push(item)\n  }\n  return kept\n}\nfunction unrelated() { return 4 }'}
  const tour=inspect({owner:'demo',name:'clean',sha:'e'.repeat(40),files,total:1,skipped:[]})
  const explanation=explainProject(tour,tour.targets[0],false)
  assert.match(JSON.stringify(explanation),/kept.*back to the code that called/)
  const source=tour.evidence.find(e=>e.id===explanation[0].evidenceIds[0])
  assert.equal(source.endLine,8)
  assert.doesNotMatch(source.excerpt,/unrelated/)
})

const project=files=>inspect({owner:'demo',name:'project',sha:'f'.repeat(40),files,total:Object.keys(files).length,skipped:[]})

test('each sample row explains the key and accounts for every registration',()=>{
  const tour=sampleTour()
  const t=tour.targets[0]
  for (const alt of [false,true]) {
    const {rows,source}=workedExample(tour,t,alt)
    assert.equal(tour.evidence.find(e=>e.id===source).path,alt?'examples/distinct.csv':'examples/guests.csv')
    assert.deepEqual(rows.map(r=>r.kept),[1,2,alt?3:2])
    assert.deepEqual(rows.map(r=>r.duplicates),[0,0,alt?0:1])
    assert.equal(rows.at(-1).first,alt?undefined:1)
    assert.equal(rows[0].email,'Ava@example.org')
    assert.equal(rows[0].key,'ava@example.org')
    assert.ok(explainProject(tour,t,alt).every(e=>e.detail.length>80))
    assert.equal(t.connections.length,2)
    assert.ok(t.connections.every(c=>c.evidenceIds.length===3&&c.evidenceIds.every(id=>tour.evidence.some(e=>e.id===id))))
  }
})

test('a documented helper takes precedence over an unrelated index file',()=>{
  const tour=project({
    'README.md':'# Slug\n\n## Usage\nimport {slug} from "slug"\nslug("Hello there")\n//=> "hello-there"',
    'index.js':'export function unrelated() { return 0 }',
    'src/slug.ts':'export function slug(text: string) {\n  return text.toLowerCase().replaceAll(" ", "-")\n}'
  })
  const target=tour.targets[0]
  assert.equal(target.entries[0],'src/slug.ts')
  const example=workedExample(tour,target,false)
  assert.equal(example.basis,'documented')
  assert.deepEqual(example.steps.map(s=>s.value),['hello there','hello-there'])
  assert.deepEqual(example.evidenceIds.map(id=>tour.evidence.find(e=>e.id===id).path),['src/slug.ts','README.md'])
})

test('explains a web route without claiming a successful request or printing literals',()=>{
  const tour=project({'main.py':'@app.get("/people/{id}")\ndef person(id):\n    return "private-value"'})
  const result=JSON.stringify(explainProject(tour,tour.targets[0],false))
  assert.match(result,/GET.*people.*placeholder/)
  assert.doesNotMatch(result,/private-value/)
  assert.equal(workedExample(tour,tour.targets[0],false),undefined)
})

test('the launch script selects a real entry and follows the imported helper into its own file',()=>{
  const tour=project({
    'package.json': JSON.stringify({name:'tools',scripts:{start:'node src/cli.js'}}),
    'index.js':'function unused() {}',
    'src/cli.js':"import {label} from './text.js'\nconst slug = label(input)",
    'src/text.js':'export function label(value) { return value.trim().toLowerCase() }'
  })
  const t=tour.targets[0]
  assert.equal(t.entries[0],'src/cli.js')
  assert.match(JSON.stringify(explainProject(tour,t,false)),/launch command/)
  const example=workedExample(tour,t,false)
  assert.equal(example.basis,'illustrative')
  assert.equal(example.steps.at(-1).value,'hello world')
})

test('a React guide connects the state, its update and the event without showing initial literals',()=>{
  const tour=project({'page.tsx':"import { useState } from 'react'\nexport default function Page() {\n const [label, setLabel] = useState<string>('personal name')\n return <button onClick={rename}>{label}</button>\n}"})
  const steps=explainProject(tour,tour.targets[0],false)
  const inside=steps.find(s=>s.title.includes('page.tsx'))
  assert.match(inside.text,/React remembers .label.*setLabel.*user clicks.*rename/)
  assert.match(inside.detail,/render.*snapshot/)
  assert.doesNotMatch(JSON.stringify(steps),/personal name/)
})

test('a README can describe non-ASCII input without inventing an execution trace',()=>{
  const tour=project({'README.md':"## Usage\nslugify('I ♥ Dogs');\n//=> 'i-love-dogs'",'index.js':'export function slugify(text, options) { return transform(text, options) }'})
  const target=tour.targets[0]
  assert.match(explainProject(tour,target,false)[0].text,/I ♥ Dogs.*i-love-dogs/)
  assert.equal(workedExample(tour,target,false),undefined)
})
