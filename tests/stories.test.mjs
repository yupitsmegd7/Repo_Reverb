import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleTour } from '../src/analysis/index.ts'
import { inspect } from '../src/analysis/inspect.ts'
import { stories } from '../src/stories.ts'

const analyze = files => inspect({owner:'example', name:'kit', sha:'a'.repeat(40), files, total:Object.keys(files).length, skipped:[]})
function checked(tour, target=tour.targets[0], alt=false) {
  const posts = stories(tour, target, alt)
  assert.ok(posts.length)
  assert.equal(new Set(posts.map(s => s.id)).size, posts.length)
  const ids = new Set(tour.evidence.map(e => e.id))
  for (const post of posts) {
    assert.match(post.id, /^[a-z-]+$/)
    assert.ok(post.title && post.excerpt && post.sections.length)
    assert.ok(tour.evidence.some(e => e.path === post.file))
    for (const block of post.sections) {
      assert.ok(block.text && block.title)
      assert.ok(block.evidenceIds.length && block.evidenceIds.every(id => ids.has(id)))
      if (block.stepId) assert.ok(target.steps.some(step => step.id === block.stepId))
    }
  }
  return posts
}

test('each RosterTrim article links to real lines and follows the selected guest list', () => {
  const tour = sampleTour()
  const normal = checked(tour)
  const alt = checked(tour, tour.targets[0], true)
  assert.deepEqual(normal.map(s => s.id), ['matching', 'parsing', 'tests'])
  assert.deepEqual(alt.map(s => s.id), normal.map(s => s.id))
  assert.equal(normal[0].title, 'How RosterTrim spots a duplicate')
  const file = block => tour.evidence.find(e => e.id === block.evidenceIds[0]).path
  assert.equal(file(normal[0].sections[0]), 'examples/guests.csv')
  assert.equal(file(alt[0].sections[0]), 'examples/distinct.csv')
  assert.equal(normal[0].sections.at(-1).stepId, 'skip')
  assert.equal(alt[0].sections.at(-1).stepId, 'keep')
  assert.doesNotMatch(JSON.stringify(alt), /"stepId":"skip"/)
  assert.match(JSON.stringify(alt[0]), /ava2@example.org/)
})

test('a documented example stays distinct from the function body and actual execution', () => {
  const tour = analyze({
    'README.md':'# Slug\n\nSlug creates URL slugs from text.\n\n## Usage\nimport slug from "slug"\nslug("hello dogs");\n//=> "hello-dogs"',
    'index.js':'export function slug(input) { return input.replaceAll(" ", "-") }'
  })
  const [post] = checked(tour)
  assert.equal(post.title, 'Inside slug')
  assert.equal(post.file, 'index.js')
  assert.match(post.sections[0].text, /hello dogs.*hello-dogs/)
  assert.match(post.sections[1].text, /replaceAll/)
  assert.equal(post.sections[1].stepId, 'action')
  assert.doesNotMatch(JSON.stringify(post), /RosterTrim|registration/i)
})

test('source-only routes have an explanation without an invented response or execution', () => {
  const tour = analyze({'main.py':'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/greet")\ndef greet():\n    return "SECRET_UNQUOTED_EXAMPLE"'})
  const [post] = checked(tour)
  assert.match(post.title, /GET \/greet/)
  assert.match(post.sections[0].text, /handler/)
  assert.doesNotMatch(JSON.stringify(post), /SECRET_UNQUOTED_EXAMPLE|executed|passed/i)
})

test('articles and snippet links stay within their package in a monorepo', () => {
  const tour = analyze({
    'package.json':'{"name":"root-kit"}',
    'index.js':'export function rootOnly() {return 2}',
    'leaf/package.json':'{"name":"leaf-kit"}',
    'leaf/index.ts':'import a from "./helper"\nimport b from "node:fs"\nexport function leafOnly() {return a()}',
    'leaf/helper.ts':'export default function a() {return 4}'
  })
  const target = tour.targets.find(t => t.cwd === 'leaf')
  const posts = checked(tour,target)
  assert.ok(posts.some(s => s.id === 'imports'))
  assert.doesNotMatch(JSON.stringify(posts), /rootOnly|root-kit/)
  const ids = posts.flatMap(s => s.sections.flatMap(b => b.evidenceIds))
  assert.ok(ids.every(id => tour.evidence.find(e => e.id === id).path.startsWith('leaf/')))
})

test('a sparse project gives a reading guide and explains missing evidence', () => {
  for (const files of [{'README.md':'# Kit\n\nA guide to sorting.'},{'package.json':'{"name":"kit"}'}]) {
    const [post] = checked(analyze(files))
    assert.match(post.title, /^Reading /)
    assert.match(JSON.stringify(post), /do not establish a runnable entry point/)
    assert.doesNotMatch(JSON.stringify(post), /RosterTrim|npm start|npm run/)
  }
})

test('a one-line script has one snippet, and prose about outputs is not a string conversion', () => {
  const tour = analyze({'app.py':'print(1)'})
  const before = structuredClone(tour)
  const [post] = checked(tour)
  assert.equal(post.sections.length, 1)
  assert.deepEqual(tour, before)
  const docs = analyze({'README.md':'# Colors\n\nBrowse your photos.\n\n## Outputs\nA full-color chart.'})
  const [guide] = checked(docs)
  assert.match(JSON.stringify(guide), /full-color chart/)
  assert.doesNotMatch(JSON.stringify(guide), /Which characters changed/)
})
