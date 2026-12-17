import type { AIInfo, AIProvider, Target } from '../types.ts'
import type { Context } from './evidence.ts'
import { redact } from './github.ts'

// Only report names that actually occur in the selected target. An SDK alone
// can point to a proxy, local server or optional feature.
// Each registration supplies recognized variable names, SDKs, a README
// alias, an optional API host pattern and an optional local runtime flag.
const services = [
  ['OpenAI', 'OPENAI_API_KEY OPENAI_KEY', 'openai @ai-sdk/openai @langchain/openai langchain_openai', /\bopenai\b/i, /\bapi\.openai\.com\b/i],
  ['Azure OpenAI', 'AZURE_OPENAI_API_KEY AZURE_OPENAI_KEY', '@azure/openai @ai-sdk/azure', /\bazure openai\b/i, /\.openai\.azure\.com\b/i],
  ['Anthropic', 'ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN', 'anthropic @anthropic-ai/sdk @ai-sdk/anthropic @langchain/anthropic langchain_anthropic', /\b(?:anthropic|claude)\b/i, /\bapi\.anthropic\.com\b/i],
  ['Google Gemini', 'GEMINI_API_KEY GOOGLE_GENERATIVE_AI_API_KEY GOOGLE_GENAI_API_KEY', '@google/generative-ai @google/genai @ai-sdk/google google.generativeai google.genai google-genai google-generativeai langchain_google_genai', /\b(?:gemini|google generative ai)\b/i, /\bgenerativelanguage\.googleapis\.com\b/i],
  ['OpenRouter', 'OPENROUTER_API_KEY', '@openrouter/ai-sdk-provider', /\bopenrouter\b/i, /\bopenrouter\.ai\/api\b/i],
  ['Groq', 'GROQ_API_KEY', 'groq groq-sdk @ai-sdk/groq', /\bgroq\b/i, /\bapi\.groq\.com\b/i],
  ['Mistral', 'MISTRAL_API_KEY', 'mistralai @mistralai/mistralai @ai-sdk/mistral', /\bmistral\b/i, /\bapi\.mistral\.ai\b/i],
  ['Cohere', 'COHERE_API_KEY CO_API_KEY', 'cohere cohere-ai @ai-sdk/cohere', /\bcohere\b/i, /\bapi\.cohere\.(?:ai|com)\b/i],
  ['DeepSeek', 'DEEPSEEK_API_KEY', '@ai-sdk/deepseek', /\bdeepseek\b/i, /\bapi\.deepseek\.com\b/i],
  ['xAI', 'XAI_API_KEY', '@ai-sdk/xai', /\b(?:xai|grok)\b/i, /\bapi\.x\.ai\b/i],
  ['Hugging Face Inference', 'HUGGINGFACEHUB_API_TOKEN HF_INFERENCE_API_TOKEN', '@huggingface/inference', /\b(?:hugging face inference|hf inference)\b/i, /\b(?:api-inference|router)\.huggingface\.co\b/i],
  ['Replicate', 'REPLICATE_API_TOKEN', 'replicate', /\breplicate\b/i, /\bapi\.replicate\.com\b/i],
  ['Vercel AI Gateway', 'AI_GATEWAY_API_KEY', '@ai-sdk/gateway', /\bai gateway\b/i, /\bai-gateway\.vercel\.sh\b/i],
  ['Together AI', 'TOGETHER_API_KEY TOGETHER_AI_API_KEY', 'together together-ai @ai-sdk/togetherai', /\btogether ai\b/i, /\bapi\.together\.xyz\b/i],
  ['Ollama', '', 'ollama langchain_ollama @langchain/ollama', /\bollama\b/i, /\b(?:localhost|127\.0\.0\.1):11434\b/i, true],
  ['LM Studio', '', '@lmstudio/sdk', /\blm studio\b/i, /\b(?:localhost|127\.0\.0\.1):1234\/v1\b/i, true],
  ['llama.cpp', '', 'llama_cpp llama-cpp-python node-llama-cpp', /\bllama\.cpp\b/i, undefined, true],
  ['Transformers', '', 'transformers @huggingface/transformers @xenova/transformers', /\btransformers\b/i, undefined, true]
] as const

const keyOwners = new Map<string,string>()
const packages = new Map<string,string>()
for (const [name,keys,modules] of services) {
  for (const key of keys.split(' ')) if (key) keyOwners.set(key,name)
  for (const mod of modules.split(' ')) packages.set(mod,name)
}
for (const key of ['AI_API_KEY','LLM_API_KEY']) keyOwners.set(key,'AI service')
const publicPrefix=/^(?:NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_|EXPO_PUBLIC_)/
const ignore=/(?:^|\/)(?:node_modules|vendor|\.github|__tests__|__mocks__|examples?|demo|samples?|fixtures?|tests?|specs?|mocks?)(?:\/|$)|(?:^|[._/-])(?:tests?|spec|mocks?|fixtures?)(?:[._-]|$)|\.d\.ts$/i
const code=/\.(?:[cm]?[tj]sx?|py|rs|go|java|kt|swift|php|vue|svelte|cpp|c|rb)$/i
const optional=/\b(?:optional(?:ly)?|not (?:strictly )?(?:required|needed|necessary)|only (?:required |needed )?(?:if|for|when)|if (?:you|using|enabled)|can skip|one of|either|without|no (?:\w+ ){0,4}(?:key|token)|no [A-Z_]+_(?:KEY|TOKEN)|does(?:n['’]t| not) (?:need|require))\b/i
const required=/\b(?:requires?|required|mandatory|must|needs?|needed|prerequisites?|necessary)\b/i
const credential=/\b(?:api[ -]?key|api token|access token|api credentials?|auth token)\b/i

type Status=AIInfo['status']
type Clue={path:string;line:number;length?:number;status:Status;key?:string;via:'docs'|'key'|'sdk'|'endpoint'|'guard'}
const rank:Status[]=['required','detected','optional','local','none','unknown']
const unique=(items:string[])=>[...new Set(items)]

function documentation(text:string):Status {
  if (/\b(?:cannot|can['’]t|won['’]t|will not) (?:run|start|work) without\b/i.test(text)) return 'required'
  if (optional.test(text) || /\bor\b/i.test(text) && /\b(?:key|token|[A-Z_]+_KEY)\b/i.test(text)) return 'optional'
  return required.test(text)?'required':'detected'
}

// Record runtime dependencies only. A development package or a transitive
// lockfile entry says very little about the application a user wants to run.
function dependencies(text:string) {
  try {
    const deps=JSON.parse(text)?.dependencies
    return deps && typeof deps==='object'?Object.keys(deps).filter(name=>packages.has(name)):[]
  } catch { return [] }
}

export function analyzeAI(ctx:Context,target:Target,scope:string[]):AIInfo {
  const found=new Map<string,Clue[]>()
  const ambiguous:Clue[]=[]
  let reviewed=false
  const add=(name:string,clue:Clue)=>{
    const list=found.get(name) || []
    if (!list.some(hit=>hit.key===clue.key && hit.via===clue.via && hit.status===clue.status)) list.push(clue)
    found.set(name,list)
  }

  for (const path of scope) {
    if (target.cwd!=='.' && !path.startsWith(target.cwd+'/')) continue
    const relative=target.cwd==='.'?path:path.slice(target.cwd.length+1)
    const lines=ctx.lines[path]
    if (!lines || ignore.test(relative)) continue
    const docs=/(?:^|\/)(?:readme|install|quickstart|getting[-_]?started|usage|setup|configuration|environment)(?:\.(?:mdx?|rst|txt|markdown))?$/i.test(path)
    const env=/(?:^|\/)\.env\.(?:sample|example|template)$/i.test(path)
    const manifest=/(?:^|\/)package\.json$/i.test(path)
    const python=/(?:^|\/)(?:requirements\.txt|pyproject\.toml)$/i.test(path)
    const source=code.test(path)
    if (!source && !docs && !env && !manifest && !python && !/(?:^|\/)(?:Dockerfile|(?:docker-)?compose\.ya?ml)$/.test(path)) continue
    if (source || manifest || python) reviewed=true
    if (manifest) {
      for (const mod of dependencies(ctx.files[path])) {
        const index=lines.findIndex(line=>line.includes('"'+mod+'"'))
        if (index>=0) add(packages.get(mod)!,{path,line:index+1,status:'detected',via:'sdk'})
      }
      continue
    }

    let heading=-1,dev=false
    for (const [i,raw] of lines.entries()) {
      if (raw.length>1200 || !raw.trim()) continue
      const line=raw.trim()
      if (docs && /^#{1,6}\s/.test(line)) heading=i
      if (python && /^\[[\w.-]+\]/.test(line)) dev=/\b(?:dev|test|group|optional)\b/i.test(line)
      if (dev || !docs && !env && /^(?:\/\/|#|\/\*|\*)/.test(line)) continue
      const at={path,line:i+1}
      const docStatus=docs || env?documentation(line):'detected'
      const section=docs && heading>=0 && heading<i && i-heading<=12?documentation(lines[heading]):'detected'
      const docClue:Clue={...at,status:docStatus==='detected'?section:docStatus,via:'docs'}
      const keys=line.match(/\b[A-Z][A-Z0-9_]{1,65}_(?:KEY|TOKEN)\b/g) || []
      for (const key of keys) {
        const base=key.replace(publicPrefix,'')
        const provider=keyOwners.get(base)
        const clue:Clue={...docClue,key,via:docs?'docs':'key'}
        if (source) {
          const next=lines[i+1]?.slice(0,180)||''
          const guard=/\bif\s*\(?\s*(?:!|not\s)/.test(line) && /\b(?:throw|raise|exit|panic)\b/.test(line+' '+next)
          if (guard || line.includes("os.environ['"+key+"']") || line.includes('os.environ["'+key+'"]')) {
            clue.status='required'
            clue.via='guard'
            if (guard && !/\b(?:throw|raise|exit|panic)\b/.test(line)) clue.length=2
          }
        }
        if (provider) {
          add(provider,clue)
          if (section!=='detected' && docStatus==='detected') add(provider,{path,line:heading+1,status:section,via:'docs'})
        }
        else if (/^(?:GOOGLE_API_KEY|HF_TOKEN|HUGGINGFACE_API_TOKEN)$/.test(base)) ambiguous.push(clue)
      }
      if (/\b(?:OLLAMA_HOST|OLLAMA_BASE_URL)\b/.test(line)) add('Ollama',{...at,status:'local',via:'endpoint'})
      if (source || python) {
        const mod=python
          ? line.match(/^["']?([\w.-]+)(?=[\s<>=~!["',]|$)/)?.[1]
          : line.match(/(?:^|\s)(?:from\s+|import\s*(?:\(\s*)?|require\s*\(\s*)["']([\w@./-]+)["']/)?.[1]
            || line.match(/^(?:from|import)\s+([\w.]+)/)?.[1]
        const sdk=mod && packages.get(mod)
        if (sdk) add(sdk,{...at,status:'detected',via:'sdk'})
        if (python && /^dependencies\s*=\s*\[/.test(line)) {
          for (const [,pkg] of line.matchAll(/["']([\w.-]+)(?=[\s<>=~!["'])/g)) {
            const provider=packages.get(pkg)
            if (provider) add(provider,{...at,status:'detected',via:'sdk'})
          }
        }
        if (/^from google import genai\b/.test(line)) add('Google Gemini',{...at,status:'detected',via:'sdk'})
      }

      if (!docs && !line.includes('://')) continue
      for (const [name,,,alias,endpoint,local] of services) {
        if (endpoint?.test(line)) add(name,{...at,status:'detected',via:'endpoint'})
        if (!docs || !alias.test(line)) continue
        if (local) {
          if (/\b(?:run|serve|pull|local(?:ly)?|start|install)\b/i.test(line)) add(name,{...at,status:'local',via:'docs'})
        } else if (credential.test(line) && !(name==='OpenAI' && /\b(?:azure openai|openai[- ]compatible)\b/i.test(line))) add(name,docClue)
      }
    }
  }

  // A generic Google key can be for Maps, and HF tokens also grant model
  // downloads. Associate them only with corroborating AI integrations.
  for (const clue of ambiguous) {
    const name=clue.key!.endsWith('GOOGLE_API_KEY')?'Google Gemini':'Hugging Face Inference'
    if (found.has(name)) add(name,clue)
  }

  const cite=(clue:Clue)=>{
    const id=ctx.cite(clue.path,clue.line,clue.length)
    // Fetched snapshots are already redacted. Protect local snapshots too.
    const evidence=ctx.tour.evidence.find(item=>item.id===id)!
    evidence.excerpt=redact(evidence.excerpt).replace(/(\b(?:[A-Z_]+_)?OPENAI_KEY["']?\s*[:=][ \t]*)[^\n,]+/g,'$1"[redacted]"')
    return id
  }
  const providers:AIProvider[]=[]
  for (const [name,clues] of found) {
    const local=services.find(service=>service[0]===name)?.[5]
    // The OpenAI SDK can also be used against a compatible server.
    if (name==='OpenAI' && clues.every(c=>c.via==='sdk') &&
      [...found].some(([other,hits])=>other!=='OpenAI' && hits.some(c=>c.via==='endpoint' || other==='Azure OpenAI'))) continue
    const needed=clues.some(c=>c.status==='required')
    const choice=clues.some(c=>c.status==='optional')
    const status=local?'local':needed===choice?'detected':needed?'required':'optional'
    const keys=unique(clues.flatMap(c=>c.key?[c.key]:[]))
    let detail=local?'This integration supports local inference. Check the model and runtime setup before starting.':
      needed && choice?'The evidence disagrees about whether credentials are required. Check the selected feature.':
      status==='required'?clues.some(c=>c.via==='guard')?'The code checks for credentials on this execution path.':'The project documentation lists credentials as required.':
      status==='optional'?'The documentation describes a conditional feature or an alternative provider.':
      keys.length?'A credential variable is referenced. Check whether your chosen feature needs it.':
      'An integration is visible. The inspected files do not establish a key requirement.'
    if (keys.some(k=>publicPrefix.test(k))) detail+=' Keep private keys out of client bundles.'
    const evidenceIds=unique(clues.sort((a,b)=>Number(a.status==='detected')-Number(b.status==='detected')).map(cite))
    providers.push({name,status,keys,detail,evidenceIds})
  }
  providers.sort((a,b)=>rank.indexOf(a.status)-rank.indexOf(b.status))
  const incomplete=ctx.tour.skipped.some(message=>/partial|budget|could not be read/i.test(message))
  const status=providers[0]?.status || (reviewed && !incomplete?'none':'unknown')
  const summaries:Record<Status,string>={
    required:'At least one feature requires AI credentials. Configure the relevant provider before using it.',
    optional:'AI credentials depend on which features or providers you use.',
    detected:'An AI integration was found. Check whether your selected workflow needs credentials.',
    local:'Local model support was found. No hosted AI key requirement was identified in the inspected files.',
    none:'No AI API requirement was found in the inspected files.',
    unknown:'The available files are insufficient to confirm whether an AI API is needed.'
  }
  const evidenceIds=unique(providers.flatMap(p=>p.evidenceIds))
  return {status,summary:summaries[status],providers,evidenceIds}
}
