import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleTour } from '../analysis/index.ts'
import { buildGraph, cycleAt, modes, neighborhood, pageOf, traced } from './graph.ts'
import { layout } from './layout.ts'
import { svgMap, mermaid } from './exports.ts'

const tour=sampleTour()
const target=tour.targets[0]
test('Original CSV and the alternate third address follow different evidence-backed paths',()=>{
  for(const mode of ['flow','data']) {
    const first=buildGraph(tour,target,mode,false,0)
    const last=buildGraph(tour,target,mode,false,2)
    const edit=buildGraph(tour,target,mode,true,2)
    assert.deepEqual(first.trace,['read','normalize','decide','keep','summary'])
    assert.deepEqual(last.trace,['read','normalize','decide','skip','summary'])
    assert.deepEqual(edit.trace,first.trace)
    assert.deepEqual(first.links.map(e=>e.id),last.links.map(e=>e.id))
    assert.equal(first.nodes[1].after,last.nodes[1].after)
    assert.equal(edit.nodes[1].after,'ava2@example.org')
    assert.equal(last.nodes.at(-1).after,'3 rows, 2 unique emails, 1 duplicate')
    assert.equal(edit.nodes.at(-1).after,'3 rows, 3 unique emails, 0 duplicates')
    assert.equal(traced(first).links[2].label,'No')
    assert.equal(traced(last).links[2].label,'Yes')
    assert.ok(traced(edit).nodes.every(n=>n.step&&target.steps.some(s=>s.id===n.step)))
    assert.ok(edit.sources.some(s=>s.path==='examples/distinct.csv'&&edit.nodes[0].evidence.includes(s.id)))
  }
})
test('Workflow endpoints resolve, evidence is pinned, and labels stay inside each diagram',()=>{
  for(const mode of Object.keys(modes)) {
    const graph=buildGraph(tour,target,mode)
    const local=graph.trace.length?graph:neighborhood(graph,'')
    for(const n of graph.nodes)assert.ok(n.evidence.length>0,n.label)
    for(const edge of graph.links){
      assert.ok(graph.nodes.some(n=>n.id===edge.from))
      assert.ok(graph.nodes.some(n=>n.id===edge.to))
      assert.ok(edge.evidence.length)
      for(const id of edge.evidence)assert.ok(tour.evidence.some(e=>e.id===id&&e.sha===tour.sha))
    }
    for(const vertical of [true,false]){
      const {boxes,arrows,width,height}=layout(local,vertical)
      assert.ok(boxes.every(b=>b.x-b.w/2>=0&&b.y-b.h/2>=0&&b.x+b.w/2<=width&&b.y+b.h/2<=height))
      for(const a of arrows)assert.ok(a.x-a.label.length*4>=0 && a.x+a.label.length*4<=width && a.y>0 && a.y<height)
    }
    const svg=svgMap(graph)
    assert.ok(svg.includes(tour.sha))
    assert.ok(svg.includes('Evidence index'))
    assert.equal((svg.match(/marker-end=/g)||[]).length,graph.links.length)
    assert.ok(mermaid(graph).includes(tour.sha))
  }
})
test('Imported files never become implicit execution steps. Cycles can be inspected in both directions.',()=>{
  const extra={from:'src/roster.js',to:'src/cli.js',evidenceIds:[tour.evidence[0].id]}
  const data={...target,dependencies:[...target.dependencies,extra]}
  const graph=buildGraph(tour,data,'dependencies')
  const cli=graph.nodes.find(n=>n.label==='cli.js')
  const cycle=cycleAt(graph,cli.id)
  assert.equal(cycle.length,2)
  assert.equal(neighborhood(graph,cli.id,'in').links.length,1)
  assert.equal(neighborhood(graph,cli.id,'out').links.length,2)
  assert.ok(!buildGraph(tour,data).nodes.some(n=>n.label==='node:fs'))
  const test=graph.nodes.find(n=>n.label==='roster.test.js')
  const centered=neighborhood(graph,test.id)
  const a=pageOf(centered,test.id,0,2), b=pageOf(centered,test.id,1,2)
  assert.equal(a.pages,2)
  assert.equal(a.part.links.length+b.part.links.length,centered.links.length)
})
test('Untrusted labels are text in both diagram exports, and inferred relationships stay dashed',()=>{
  const unsafe='</text><script>bad()</script>\n%%{init: {}}%%'
  const real={...tour,sample:false,name:unsafe}
  const steps=target.steps.slice(0,2).map(s=>({...s,result:unsafe}))
  const g=buildGraph(real,{...target,steps},'data')
  const svg=svgMap(g)
  const md=mermaid(g)
  assert.ok(g.links.every(l=>l.inferred))
  assert.ok(svg.includes('stroke-dasharray'))
  assert.ok(md.includes('-.->'))
  assert.doesNotMatch(svg,/<script|onload=/i)
  assert.doesNotMatch(md,/<script|%%\{/i)
})
