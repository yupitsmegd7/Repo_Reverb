import test from 'node:test'
import assert from 'node:assert/strict'
import { begin, dependencies } from '../src/analysis/evidence.ts'
import { connections } from '../src/analysis/connections.ts'
import { fixture } from '../src/analysis/fixture.ts'

function trace(files,scope=Object.keys(files)) {
  const ctx=begin({owner:'example',name:'kit',files,total:Object.keys(files).length,sha:'a'.repeat(40),skipped:[]})
  const items=connections(ctx,{entries:[scope[0]],dependencies:dependencies(ctx,ctx.paths)},scope)
  const refs=items.map(item=>item.evidenceIds.map(id=>ctx.tour.evidence.find(e=>e.id===id)))
  return {items,refs}
}

test('traces how one result becomes the next input, with call, definition and import links',()=>{
  const {items,refs}=trace(fixture)
  assert.equal(items.length,2)
  assert.match(items[0].detail,/stores the result in .rows./)
  assert.match(items[1].text,/with .rows./)
  assert.match(items[1].detail,/kept.*duplicates.*summary/)
  assert.deepEqual(refs[0].map(e=>[e.path,e.startLine]),[['src/cli.js',5],['src/roster.js',1],['src/cli.js',2]])
  assert.match(refs[1][1].excerpt,/return \{ kept, duplicates, summary \}/)
})

test('explains a Python alias, parameter and return without reading the next definition',()=>{
  const {items}=trace({
    'main.py':'from names import tidy as normalize\nname = normalize(row.label)',
    'names.py':'def tidy(text: str) -> str:\n    return text.strip().lower()\n\ndef number(items):\n    return len(items)'
  })
  assert.match(items[0].title,/normalize/)
  assert.match(items[0].text,/tidy.*row.label.*text/)
  assert.match(items[0].detail,/whitespace.*lowercase.*name/)
  assert.doesNotMatch(items[0].detail,/number/)
})

test('describes a passed prop and an awaited TypeScript call',()=>{
  const {items}=trace({
    'page.tsx':"import Card from './Card'\nimport { load } from './load'\nconst data = await load(id)\nreturn <Card item={data} />",
    'Card.tsx':'export default function Card({item}:Props) { return <span>{item}</span> }',
    'load.ts':'export const load = async (key:string) => fetch(key)'
  })
  assert.equal(items.length,2)
  assert.match(items[1].detail,/data.*item.*prop/)
  assert.match(items[0].detail,/waits.*data/)
})

test('skips examples, quoted and commented calls, absent exports, excluded scopes and sensitive names',()=>{
  const files={
    'main.js':"import { check, hidden } from './lib'\n/*\ncheck(a)\n*/\nconst docs = \x60\ncheck(b)\n\x60\nhidden(c)\ncheck(apiKey)",
    'lib.js':'export function check(x) { return x }\nfunction hidden(y) { return y }',
    'test/example.js':"import { check } from '../lib'\ncheck(id)",
    'main.py':'from util import fn\n"""\nfn(x)\n"""',
    'util.py':'def fn(x): return x'
  }
  assert.deepEqual(trace(files).items,[])
  files['main.js']+="\ncheck('never put this in prose')"
  assert.deepEqual(trace(files,['main.js']).items,[])
  const {items}=trace(files)
  assert.equal(items.length,1)
  assert.doesNotMatch(JSON.stringify(items),/never put|apiKey/)
})

test('orders calls by source location, skips hidden imports and limits the guide to three',()=>{
  const {items}=trace({
    'main.js':"import { last, third, second, first, local } from './lib'\nfunction run(local) {\n  local(id)\n  first(id)\n  second(id)\n  third(id)\n  last(id)\n}",
    'lib.js':['first','second','third','last','local'].map(name=>'export function '+name+'(value) { return value }').join('\n')
  })
  assert.deepEqual(items.map(c=>c.title.split('\x60')[3]),['first','second','third'])
})
