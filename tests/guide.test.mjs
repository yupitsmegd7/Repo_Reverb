import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sampleTour} from '../src/analysis/index.ts'
import {redact} from '../src/analysis/github.ts'
import {inspect} from '../src/analysis/inspect.ts'
import {setupPlan} from '../src/analysis/plan.ts'
const sha='5'.repeat(40)
const tourFor=files=>inspect({name:'guide',owner:'reader',sha,total:Object.keys(files).length,files,skipped:[]})
const commands=(t,g)=>setupPlan(t,g).map(s=>s.command).filter(Boolean)

test('sample setup starts in the extracted folder and is independent of network credentials',()=>{
  const t=sampleTour(),g=t.targets[0]
  assert.deepEqual(commands(t,g),['cd fixture','npm ci','npm run demo','npm test'])
  assert.equal(g.ai.status,'none')
  assert.equal(g.overview.length,3)
})
test('working folder changes between root install and package-specific launch',()=>{
  const t=tourFor({'package.json':'{"workspaces":["packages/*"]}','package-lock.json':'{}','packages/site/package.json':'{"scripts":{"dev":"vite"}}','packages/other/package.json':'{"dependencies":{"openai":"1.0.0"}}'})
  const g=t.targets.find(x=>x.cwd==='packages/site')
  assert.deepEqual(commands(t,g),['git clone --no-checkout https://github.com/reader/guide.git ./guide','cd ./guide','git switch --detach '+sha,'npm ci','cd ./packages/site','npm run dev'])
  assert.equal(g.ai.status,'none')
  assert.equal(t.targets.find(x=>x.cwd==='.').ai.status,'none')
  assert.equal(t.targets.find(x=>x.cwd==='packages/other').ai.status,'detected')
})
test('untrusted directory names stay out of copyable shell commands',()=>{
  const t=tourFor({'$(echo danger)/package.json':'{"scripts":{"dev":"vite"}}'})
  assert.ok(!commands(t,t.targets[0]).join(' ').includes('danger'))
  assert.equal(setupPlan(t,t.targets[0]).find(step=>step.heading==='Change directory').command,null)
})
test('environment variable names survive inspection but default values and literals are removed',()=>{
  const clean=redact('apiKey: process.env.OPENAI_API_KEY\napiKey: process.env.OPENAI_API_KEY || "secret123"\napi_key=os.getenv("GEMINI_API_KEY")\nAZURE_OPENAI_KEY="secret123"\nOPENAI_KEY=fake-value')
  assert.match(clean,/process.env.OPENAI_API_KEY/)
  assert.match(clean,/os.getenv\("GEMINI_API_KEY"\)/)
  assert.doesNotMatch(clean,/secret123|fake-value/)
})
test('multi-example projects show runnable entry points with AI requirements and private configuration',()=>{
  const t=tourFor({
    'README.md':'# Examples\n\nThese examples demonstrate the public client library for Node.js.\n\n## Examples\n- Files\n- [Chat completions](https://example.org)\n- Embeddings\n\n## Setup\nAn OpenAI API key is required.\ncp .env.example .env\nnode chat/index.js',
    'package.json':'{"name":"sample","description":"demo snippets","dependencies":{"openai":"latest"}}',
    'files/index.js':"import fs from 'node:fs'",'chat/index.js':"import OpenAI from 'openai'\nconst result = await client.chat.completions.create({})\nconsole.log(result)",
    '.env.example':'OPENAI_API_KEY'
  })
  const g=t.targets[0]
  assert.equal(g.ai.status,'required')
  assert.deepEqual(g.ai.providers[0].keys,['OPENAI_API_KEY'])
  assert.match(g.overview.map(b=>b.text).join(' '),/Files, Chat completions, and Embeddings/)
  assert.match(g.overview.map(b=>b.text).join(' '),/chat\/index.js requests a chat completion and prints to the console/)
  assert.deepEqual(commands(t,g).slice(-3),['npm install','cp -n .env.example .env','node chat/index.js'])
})
