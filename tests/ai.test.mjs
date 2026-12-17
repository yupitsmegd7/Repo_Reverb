import { test } from 'node:test'
import assert from 'node:assert/strict'
import { begin } from '../src/analysis/evidence.ts'
import { analyzeAI } from '../src/analysis/ai.ts'
import { redact } from '../src/analysis/github.ts'

function check(files, {cwd='.',scope=Object.keys(files),skipped=[]}={}) {
  const ctx=begin({owner:'org',name:'project',sha:'a'.repeat(40),files,total:Object.keys(files).length,skipped})
  const ai=analyzeAI(ctx,{cwd},scope)
  const evidence=ctx.tour.evidence
  for (const provider of ai.providers) {
    assert.ok(provider.evidenceIds.length)
    for (const id of provider.evidenceIds) {
      assert.ok(ai.evidenceIds.includes(id))
      assert.ok(evidence.some(e=>e.id===id && scope.includes(e.path)))
    }
  }
  return {...ai,evidence}
}

test('required README steps survive GitHub redaction, with source lines and no values',()=>{
  const readme=redact('# Chat\n## Required environment variables\nexport OPENAI_API_KEY="private-value"')
  const ai=check({'README.md':readme,'.env.example':'OPENAI_API_KEY','server.ts':'import OpenAI from "openai"'})
  assert.equal(ai.status,'required')
  assert.deepEqual(ai.providers.map(p=>p.name),['OpenAI'])
  assert.deepEqual(ai.providers[0].keys,['OPENAI_API_KEY'])
  assert.deepEqual(ai.evidence.map(e=>e.startLine).sort(),[1,1,2,3])
  assert.doesNotMatch(JSON.stringify(ai),/private-value/)
})

test('docs distinguish alternatives, opt-in services and provider names without guessed keys',()=>{
  const ai=check({'README.md':'You need either an Anthropic API key or a Gemini API key.\nOptional: GROQ_API_KEY\nNo OpenAI API key is required.'})
  assert.equal(ai.status,'optional')
  assert.equal(ai.providers.length,4)
  assert.ok(ai.providers.every(p=>p.status==='optional'))
  assert.deepEqual(ai.providers.flatMap(p=>p.keys),['GROQ_API_KEY'])
})

test('credential guards are stronger evidence than SDK imports and environment examples',()=>{
  const ai=check({'app.ts':'if (!process.env.ANTHROPIC_API_KEY) {\n throw Error("Missing key")\n}',
    'bot.py':"key = os.environ['GEMINI_API_KEY']\nsecret = os.getenv('MISTRAL_API_KEY')",
    '.env.example':'OPENAI_API_KEY=not-a-real-value\nNEXT_PUBLIC_GROQ_API_KEY'})
  assert.equal(ai.status,'required')
  assert.deepEqual(ai.providers.filter(p=>p.status==='required').map(p=>p.name),['Anthropic','Google Gemini'])
  assert.equal(ai.providers.find(p=>p.name==='OpenAI').status,'detected')
  assert.equal(ai.providers.find(p=>p.name==='Mistral').status,'detected')
  assert.match(ai.providers.find(p=>p.name==='Groq').detail,/client bundles/)
  assert.equal(ai.evidence[0].endLine,2)
  assert.doesNotMatch(JSON.stringify(ai),/not-a-real-value/)
})

test('an SDK or endpoint alone does not establish a required key',()=>{
  const ai=check({'package.json':'{"dependencies":{"@anthropic-ai/sdk":"1"},"devDependencies":{"openai":"1"}}',
    'requirements.txt':'groq==0.9\n# openai\n',
    'server.js':'fetch("https://api.mistral.ai/v1/chat/completions")'})
  assert.equal(ai.status,'detected')
  assert.deepEqual(ai.providers.map(p=>p.name),['Anthropic','Groq','Mistral'])
  assert.ok(ai.providers.every(p=>!p.keys.length))
})

test('local OpenAI-compatible runtimes do not imply an OpenAI API requirement',()=>{
  const ai=check({'app.py':"from openai import OpenAI\nai = OpenAI(base_url='http://localhost:11434/v1')",
    'README.md':'Start Ollama with ollama serve. It provides an OpenAI-compatible API.'})
  assert.equal(ai.status,'local')
  assert.deepEqual(ai.providers.map(p=>p.name),['Ollama'])
})

test('unrelated AI prose, test fixtures, generic tokens, other workspaces and dev packages are ignored',()=>{
  const files={'apps/main/README.md':'A book on AI. Inspired by OpenAI.',
    'apps/main/index.js':'// process.env.OPENAI_API_KEY\nconsole.log("AI")',
    'apps/main/tests/unit.py':'import anthropic','apps/main/foo.test.js':'import OpenAI from "openai"',
    'apps/main/.env.example':'API_KEY\nHF_TOKEN\nGOOGLE_API_KEY','apps/main/.env':'MISTRAL_API_KEY=private',
    'apps/main/package.json':'{"devDependencies":{"openai":"1"}}','apps/main/package-lock.json':'{"openai":"1"}',
    'apps/other/index.js':'fetch("https://api.openai.com")'}
  assert.equal(check(files,{cwd:'apps/main'}).status,'none')
  assert.equal(check(files,{scope:['apps/main/index.js']}).status,'none')
})

test('unknown indicates insufficient coverage and conflicting evidence stays uncertain',()=>{
  assert.equal(check({'README.md':'# Intro'}).status,'unknown')
  assert.equal(check({'main.py':'print(42)'},{skipped:['Coverage is partial.']}).status,'unknown')
  const ai=check({'README.md':'Optional ANTHROPIC_API_KEY','main.py':"token = os.environ['ANTHROPIC_API_KEY']"})
  assert.equal(ai.status,'detected')
  assert.match(ai.providers[0].detail,/disagrees/)
})

test('ambiguous Google credentials need a corresponding AI import',()=>{
  const ai=check({'bot.py':"from google import genai\nconfig=os.getenv('GOOGLE_API_KEY')"})
  assert.equal(ai.status,'detected')
  assert.deepEqual(ai.providers[0].keys,['GOOGLE_API_KEY'])
})

test('local runtime configuration, generic AI variables and aliases preserve only visible names',()=>{
  const ai=check({'.env.sample':'OLLAMA_HOST\nLLM_API_KEY\nAZURE_OPENAI_KEY=sample-secret'})
  assert.equal(ai.providers.find(p=>p.name==='Ollama').status,'local')
  assert.deepEqual(ai.providers.find(p=>p.name==='AI service').keys,['LLM_API_KEY'])
  assert.deepEqual(ai.providers.find(p=>p.name==='Azure OpenAI').keys,['AZURE_OPENAI_KEY'])
  assert.doesNotMatch(JSON.stringify(ai),/sample-secret/)
})

test('Python project requirements are distinguished from optional and development sections',()=>{
  const ai=check({'pyproject.toml':'[project]\ndependencies = ["fastapi", "openai>=1"]\n[project.optional-dependencies]\ndev = ["anthropic"]'})
  assert.deepEqual(ai.providers.map(p=>p.name),['OpenAI'])
  assert.equal(ai.status,'detected')
})
