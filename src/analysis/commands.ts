import type { SetupStep, Target } from '../types.ts'
import type { Context } from './evidence.ts'

const basename=(s:string)=>s.split('/').at(-1)!
const full=(cwd:string,p:string)=>cwd==='.'?p:cwd+'/'+p
export function parseObject(text:string):Record<string,unknown> {
  if(!text)return {}
  try{ const value=JSON.parse(text); if(value && typeof value==='object' && !Array.isArray(value))return value }catch{ /* Other files may still establish setup. */ }
  return {}
}
export function lookup(ctx:Context,path:string,re:RegExp) {
  return (ctx.lines[path]||[]).findIndex(line=>line.length<1400 && re.test(line))+1
}

type Phase=SetupStep['phase']
type Manifest=Record<string,unknown>
function objectOf(x:unknown):Manifest {
  return x && typeof x==='object' && !Array.isArray(x) ? x as Manifest : {}
}
function version(x:unknown) {
  return typeof x==='string' && /^[v\d*^~<>=! .|,+x-]{1,50}$/.test(x) && /\d/.test(x) ? x.trim() : ''
}

// Match entire commands, including inline examples, never an executable prefix of
// a longer line. Keep the source line and directory attached to the example.
function examples(ctx:Context,files:string[],cwd:string) {
  const examples=new Map<string,{file:string;line:number}>()
  for(const file of files) {
    let inTarget=true,hidden=false
    for(const [i,raw] of ctx.lines[file].entries()) {
      if(hidden || raw.includes('<!--')){hidden=!raw.includes('-->');continue}
      if(!raw || raw.length>500)continue
      const line=raw.trim().replace(/^(?:[-*]|\d+\.)\s+/, '')
      if(/^(?:#{1,6} |~~~|\x60{3})/.test(line)) {inTarget=true;continue}
      const inline=line.match(/^(?:run|use|try|start with|install with|test with|build with)\s+\x60([^\x60]+)\x60(?:[.,]|\s|$)/i)
      const cmd=(inline?.[1]??line.replace(/^\x60([^\x60]*)\x60$/,'$1')).trim().replace(/^\$\s+/,'').replace(/[ \t]+/g,' ')
      if(/^cd\s+/.test(cmd)) {
        const dir=cmd.slice(3).replace(/^\.\//,'').replace(/\/$/,'')
        inTarget=dir==='.'?inTarget:dir===(cwd==='.'?ctx.tour.name:cwd)
        continue
      }
      if(!inTarget || cmd.length>180 || examples.has(cmd))continue
      examples.set(cmd,{file,line:i+1})
    }
  }
  return examples
}

function workflow(ctx:Context,t:Target,local:string[],readme:string) {
  const {files,lines,cite}=ctx
  const path=(name:string)=>full(t.cwd,name)
  const exists=(name:string)=>Object.hasOwn(files,path(name))
  const guides=local.filter(p=>/^(?:install|quickstart|getting[-_]?started|usage)(?:\.(?:mdx?|rst|txt|markdown))?$/i.test(basename(p)))
  const docs=examples(ctx,[...new Set([readme,...guides].filter(Boolean))],t.cwd)
  const documented=(command:string)=>{
    const source=docs.get(command)
    return source?[cite(source.file,source.line)]:[]
  }
  const ref=(name:string,re?:RegExp,length=1)=>cite(name,re?lookup(ctx,name,re)||1:1,length)
  const warn=(message:string)=>{if(!t.warnings.includes(message))t.warnings.push(message)}
  const add=(phase:Phase,command:string|null,explanation:string,evidenceIds:string[],warning?:string,cwd=t.cwd,shell='Terminal')=>{
    if(warning)warn(warning)
    if(command && t.setup.some(s=>s.command===command && s.cwd===cwd))return
    t.setup.push({id:t.id+'-'+phase+'-'+t.setup.length,phase,command,explanation,cwd,shell,
      evidenceIds:[...new Set(evidenceIds)],...(warning?{warning}:{})})
  }
  return {ctx,t,files,lines,cite,path,exists,doc:[...docs.keys()],documented,ref,warn,add}
}
type Workflow=ReturnType<typeof workflow>

const scriptRoles:Record<string,[Phase,string]>={
  dev:['run','Start the development process. Stop it with Ctrl+C when finished.'],
  demo:['run','Run the project demo.'],
  example:['run','Run the bundled example.'],
  serve:['run','Start the project’s local server.'],
  build:['build','Build the project using its package script.'],
  start:['run','Start the application.'],
  preview:['run','Preview the built application locally.'],
  test:['test','Run the test suite defined in package.json.'],
  lint:['lint','Run the project’s linter.'],
  typecheck:['check','Check types using the project configuration.'],
  'type-check':['check','Check types using the project configuration.'],
  'check-types':['check','Check types using the project configuration.'],
  check:['check','Run the checks defined in package.json.'],
  'format:check':['check','Check code formatting.'],
  'test:unit':['test','Run the unit tests.'],
  'test:integration':['test','Run integration tests after configuring the required services.'],
  'test:e2e':['test','Run end-to-end tests. Check whether the app must be running first.'],
  'test:ci':['test','Run the automated test suite.'],
  'test:coverage':['test','Run tests with coverage.'],
  coverage:['test','Collect test coverage.'],
  compile:['build','Compile the project.'],
  watch:['run','Watch the project for changes. Stop with Ctrl+C.'],
  storybook:['run','Start the component explorer.'],
}
function role(key:string):[Phase,string]|undefined {
  if(Object.hasOwn(scriptRoles,key))return scriptRoles[key]
  const base=key.match(/^(build|dev|start|serve|test|lint|check|typecheck|preview):[a-zA-Z0-9_-]{1,32}$/)?.[1]
  if(base && !/(?:fix|deploy|publish|migrat|reset|clean|push|release|upload)/i.test(key))
    return [scriptRoles[base][0],'Run the “'+key+'” script defined in package.json.']
}
// Static checks only. An innocuous script name never authorizes execution.
// Reject unrecognized shell syntax, hooks and command chaining, except simple
// sequences of known tools. Inspect npm run aliases recursively with a depth cap.
const tool=/^(?:node|tsx|tsc|ts-node|tsup|vite|vitest|next|nuxt|astro|webpack|rollup|esbuild|parcel|react-scripts|vue-cli-service|vue-tsc|svelte-check|ng|nest|nodemon|jest|mocha|ava|playwright|cypress|eslint|prettier|biome|turbo|nx|storybook|tap|nyc|c8|tsdown|babel|electron|expo|gatsby|remix|react-router|bun|bunx|deno|serve|vitepress|tailwindcss|standard|xo|tsc-alias|rspack|rsbuild|tsc-watch)$/
function reviewScript(scripts:Manifest,key:string,checked=new Set<string>()):boolean {
  const body=scripts[key]
  if(typeof body!=='string' || !body.trim() || body.length>700 || checked.size>=8 ||
    checked.has(key) || scripts['pre'+key] || scripts['post'+key])return true
  checked.add(key)
  const parts=body.split('&&')
  return parts.some(part=>{
    const command=part.trim()
    if(!/^[a-zA-Z0-9_./:@= *,+~-]+$/.test(command) ||
      /(?:^|\s)(?:-e|--eval|--print|--require|--import|--loader|--exec|--fix|--write|--host|deploy|publish|release|exec|install|add|remove|delete|rm|sh|bash|curl|wget|sudo|npx|bunx)(?:\s|=|$)|\.\.\/|:\/\//i.test(command))return true
    const nested=command.match(/^(?:npm|pnpm|bun|yarn) run ([\w:-]+)$/)
    if(nested)return reviewScript(scripts,nested[1],checked)
    const binary=command.split(' ')[0]
    return !tool.test(binary) || (binary==='bun' && !/^bun (?:test|build)\b/.test(command)) ||
      (binary==='node' && /(?:^| )-(?:p|r|e)/.test(command))
  })
}

const lockMap:Record<string,string>={'package-lock.json':'npm','npm-shrinkwrap.json':'npm','pnpm-lock.yaml':'pnpm','yarn.lock':'yarn','bun.lock':'bun'}
// Limit workspace inference to direct paths and simple wildcard layouts. A
// separate example package can have a different package manager.
function workspaceMembers(ctx:Context,root:Manifest) {
  const locations=Array.isArray(root.workspaces)?root.workspaces:objectOf(root.workspaces).packages
  const globs:string[]=Array.isArray(locations)?locations.filter(v=>typeof v==='string'):[]
  const yaml=ctx.lines['pnpm-workspace.yaml']||[]
  let reading=false
  for(const line of yaml) {
    if(/^\w/.test(line))reading=/^packages:\s*$/.test(line)
    const glob=reading && line.match(/^\s*-\s*["']?(!?[\w*/@.-]+)["']?\s*(?:#.*)?$/)?.[1]
    if(glob)globs.push(glob)
  }
  return ctx.paths.filter(p=>{
    if(!p.endsWith('/package.json'))return false
    const folder=p.slice(0,-'/package.json'.length).split('/')
    let included=false
    for(const pattern of globs) {
      const parts=pattern.replace(/^!?(\.\/)?/,'').replace(/\/$/,'').split('/')
      const deep=parts.at(-1)==='**'
      if(deep)parts.pop()
      if((deep?folder.length>=parts.length:folder.length===parts.length) &&
        parts.every((s,i)=>s==='*'||s===folder[i])) {
        if(pattern.startsWith('!'))return false
        included=true
      }
    }
    return included
  })
}
function nodeSetup(w:Workflow,pkg:Manifest) {
  const {ctx,t,files,lines,cite,path,doc,documented,ref,warn,add}=w
  const packageFile=path('package.json')
  const root=parseObject(files['package.json'])
  const members=workspaceMembers(ctx,root)
  const workspace=members.includes(packageFile)
  const installDir=workspace?'.':t.cwd
  const locks=Object.keys(lockMap).map(n=>full(installDir,n)).filter(p=>files[p])
  const explicit=new Set(locks.map(l=>lockMap[basename(l)]))
  const metadata=[cite(packageFile,1,5),...locks.map(p=>cite(p,1,4))]
  if(installDir==='.' && files['pnpm-workspace.yaml']) {
    metadata.push(cite('pnpm-workspace.yaml',1,5))
    explicit.add('pnpm')
  }
  if(workspace && root.workspaces)metadata.push(ref('package.json',/"workspaces"\s*:/,4))
  const manifests:[string,Manifest][]=[[packageFile,pkg]]
  if(workspace)manifests.push(['package.json',root])
  let pinManager='',invalidManager=false
  for(const [file,manifest] of manifests) {
    if(manifest.packageManager===undefined)continue
    const pin=typeof manifest.packageManager==='string' && manifest.packageManager.match(/^(npm|pnpm|yarn|bun)@(\d+(?:\.\d+){0,2})(?:[-+].*)?$/)
    metadata.push(ref(file,/"packageManager"\s*:/))
    if(!pin){invalidManager=true;continue}
    explicit.add(pin[1])
    pinManager=pin[1]+' '+pin[2]
  }
  const installDocs=doc.filter(l=>/^(?:npm (?:i|ci|install)|pnpm (?:i|install)(?: --frozen-lockfile)?|yarn(?: install(?: --(?:immutable|frozen-lockfile))?)?|bun (?:i|install)(?: --frozen-lockfile)?)$/.test(l))
  for(const command of installDocs) {
    explicit.add(command.split(' ')[0])
    metadata.push(...documented(command))
  }
  let ci=false
  if(workspace || t.cwd==='.')for(const file of ctx.paths.filter(p=>/^\.github\/workflows\/.*\.ya?ml$/i.test(p))) {
    if(/working-directory\s*:/.test(files[file]))continue
    const n=lookup(ctx,file,/^\s*(?:- )?run:\s*(npm|pnpm|yarn|bun)\s+(?:ci|install)\s*$/)
    if(!n)continue
    const cmd=lines[file][n-1].split(':')[1].trim()
    explicit.add(cmd.split(' ')[0])
    metadata.push(cite(file,n))
    if(cmd==='npm ci')ci=true
  }
  const scripts=objectOf(pkg.scripts)
  const docScripts=doc.flatMap(line=>{
    const parsed=line.match(/^(npm|pnpm|yarn|bun) (run )?([\w:-]+)$/)
    if(!parsed || !role(parsed[3]) || (parsed[1]==='npm' && !parsed[2] && !['test','start'].includes(parsed[3])))return []
    return [{line,pm:parsed[1],key:parsed[3]}]
  })
  if(!explicit.size)for(const item of docScripts) {
    explicit.add(item.pm)
    metadata.push(...documented(item.line))
  }
  const pm=[...explicit][0] || 'npm'
  const pin=['.nvmrc','.node-version'].map(path).find(p=>files[p]) || ['.nvmrc','.node-version'].find(p=>files[p])
  const nodeMatch=/\bnode(?:\.js)?\s+(?:version\s+)?([v\d><=~^]+(?:\.\d+){0,2}\+?)/i
  const readmeVersion=doc.find(l=>nodeMatch.test(l))
  const documentedVersion=version(readmeVersion?.match(nodeMatch)?.[1])
  const engine=version(objectOf(pkg.engines).node)
  const nodeVersion=(pin && version(lines[pin][0])) || documentedVersion || engine
  const minimum=/^>=\s*(\d+)/.exec(engine)
  const major=(x:string)=>Number(x.match(/\d+/)?.[0])
  if(minimum && nodeVersion && major(nodeVersion)<Number(minimum[1]))warn('The documented Node version '+nodeVersion+' conflicts with the package requirement '+engine+'. Verify the runtime before installing.')
  const runtime=nodeVersion?'Node.js '+nodeVersion:'Node.js'
  if(pin)metadata.push(cite(pin,1))
  if(readmeVersion)metadata.push(...documented(readmeVersion))
  if(engine)metadata.push(ref(packageFile,/"node"\s*:/))
  if(pin && documentedVersion && major(nodeVersion)!==major(documentedVersion))warn('The README recommends Node '+documentedVersion+', but '+pin+' pins '+nodeVersion+'. Verify which version to use.')
  t.stack.unshift(runtime)
  if(explicit.size>1 || invalidManager || !Object.keys(pkg).length) {
    const conflict=explicit.size>1?'Package managers disagree ('+[...explicit].join(', ')+'). Check the lockfile against the README and manifest.':invalidManager?'The package manager declaration is unsupported.':'The package manifest could not be parsed safely.'
    add('install',null,'Confirm the package setup before installing.',metadata,conflict,installDir)
    return
  }
  const explanation=(explicit.size?'Use '+(pm==='bun'&&!nodeVersion?'':runtime+' and ')+(pinManager||pm)+'. ':'Use '+runtime+'. This example uses npm because no package manager is pinned. ')+(workspace?'Install dependencies at the workspace root.':locks.length?'Install dependencies from the project lockfile.':'Install dependencies from package.json in the source checkout.')
  const install=pm==='npm'?(locks.length?'npm ci':'npm install'):installDocs.find(c=>c.includes(' --'))||pm+' install'
  let caution=''
  const strict=ci || installDocs.includes('npm ci')?'npm ci':install.includes(' --')?install:''
  if(!locks.length && strict)caution='The project specifies '+strict+', but no matching lockfile was inspected. Check the project root before installing.'
  if(installDir==='.')for(const p of members)if(p!==packageFile)manifests.push([p,parseObject(files[p])])
  for(const [file,manifest] of manifests) {
    const hooks=objectOf(manifest.scripts)
    const hook=['preinstall','install','postinstall','prepare','preprepare','postprepare','prepublish','dependencies'].find(k=>typeof hooks[k]==='string')
    if(!hook)continue
    caution='Review the “'+hook+'” hook in '+file+' before installing. It may execute automatically.'
    metadata.push(ref(file,new RegExp('"'+hook+'"\\s*:')))
    break
  }
  add('install',caution?null:install,explanation,metadata,caution,installDir)
  const scriptRef=ref(packageFile,/"scripts"\s*:/,9)
  for(const {line,pm:manager,key} of docScripts) {
    if(manager===pm && typeof scripts[key]==='string')continue
    const warning=manager!==pm?'The README uses '+manager+', but the manifest or lockfile indicates '+pm+'.':'The README suggests “'+line+'”, but '+packageFile+' has no “'+key+'” script.'
    add(role(key)![0],null,'Resolve the mismatch before using this command.',[...documented(line),scriptRef],warning)
  }
  const keys=[...new Set([...Object.keys(scriptRoles),...Object.keys(scripts)])].filter(key=>role(key) && typeof scripts[key]==='string' && (scripts[key] as string).trim())
  for(const key of keys.slice(0,48)) {
    if(key==='test' && /no test specified/i.test(scripts[key] as string))continue
    const [phase,description]=role(key)!
    const docs=docScripts.filter(d=>d.key===key && d.pm===pm)
    const run=pm+' run '+key
    const shorthand=pm+' '+key
    const command=pm!=='bun' && (key==='test' || key==='start' || (pm!=='npm' && documented(shorthand).length))?shorthand:run
    const scriptLine=ref(packageFile,new RegExp('"'+key+'"\\s*:'))
    const refs=[...docs.flatMap(d=>documented(d.line)),scriptLine]
    const warning=reviewScript(scripts,key)?'Review the script “'+key+'” in '+packageFile+' before running it. The command or its hooks need manual review.':undefined
    const detail=ctx.tour.sample && key==='demo'?'Read examples/guests.csv and print the registration summary.':key==='start' && keys.includes('build')?'Start the application after a successful build.':description
    add(phase,warning?null:command,detail,refs,warning)
  }
  if(keys.length>48)warn('Only the first 48 recognized package scripts are shown. See package.json for additional tasks.')
  const deploy=Object.keys(scripts).find(k=>/^(?:deploy|publish|release)(?::[\w-]+)?$/.test(k))
  if(deploy)add('deploy',null,'The “'+deploy+'” script may publish changes outside your machine.',[ref(packageFile,new RegExp('"'+deploy+'"\\s*:'))],'Review the destination, credentials and permissions before deployment.')
  for(const cmd of doc) {
    const file=cmd.match(/^node (?:\.\/)?((?:[\w-]+\/)*[\w-]+\.[cm]?js)$/)?.[1]
    if(file && !file.startsWith('-') && w.exists(file))add('run',cmd,'Run the JavaScript entry point documented by the project.',[...documented(cmd),cite(path(file))])
  }
  if(!t.setup.some(s=>s.phase==='run')) {
    const imported=doc.find(l=>/^(?:import [\w{}*, ]+ from |(?:const|let|var) \w+ = require\()[\x27"][\w@./-]+[\x27"]\)?;?$/.test(l))
    if(imported)add('run',null,'The README shows a library import. '+imported,documented(imported))
    else add('run',null,'No start script or documented example was confirmed.',[scriptRef])
  }
}

function pythonSetup(w:Workflow) {
  const {ctx,t,files,lines,cite,path,exists,doc,documented,ref,add}=w
  const pyproject=path('pyproject.toml')
  const config=files[pyproject]||''
  const pin=exists('.python-version')?path('.python-version'):''
  const spec=/^\s*(?:requires-python|python)\s*=\s*["']([^"'\n]{1,50})["']/m
  const specified=version(config.match(spec)?.[1])
  const pyVersion=(pin && version(lines[pin][0])) || specified
  const runtime='Python'+(pyVersion?' '+pyVersion:'')
  const versions=pin?[cite(pin)]:specified?[ref(pyproject,spec)]:[]
  t.stack=t.stack.filter(v=>v!=='Python')
  t.stack.unshift(runtime)
  const requirements=exists('requirements.txt')
  const localPackage=exists('setup.py') || /^\s*\[(?:build-system|project)\]/m.test(config)
  const managers=[
    {name:'uv',lock:'uv.lock',cmd:'uv sync',active:exists('uv.lock') || /^\s*\[tool\.uv(?:\.|\])/m.test(config) || (!!config && doc.some(l=>/^uv sync(?: --(?:locked|frozen))?$/.test(l)))},
    {name:'Poetry',lock:'poetry.lock',cmd:'poetry install',active:exists('poetry.lock') || /^\s*\[tool\.poetry(?:\.|\])/m.test(config) || (!!config && doc.includes('poetry install'))},
    {name:'Pipenv',lock:'Pipfile.lock',cmd:'pipenv install',active:exists('Pipfile')}
  ].filter(m=>m.active)
  const manager=managers[0]
  if(manager) {
    const metadata=managers.flatMap(m=>[m.lock,m.name==='Pipenv'?'Pipfile':'pyproject.toml'].filter(exists).map(name=>cite(path(name),1,5)))
    const cmd=manager.name==='uv' && exists(manager.lock)?doc.find(l=>/^uv sync --(?:locked|frozen)$/.test(l))||manager.cmd:manager.cmd
    const warning=managers.length>1?'More than one Python dependency tool is configured. Confirm which tool owns this environment.':
      manager.name!=='Pipenv' && !config?'The Python project manifest was unavailable. Check the dependency files first.':undefined
    add('install',warning?null:cmd,'Use '+runtime+' and '+manager.name+' to install the project dependencies in an isolated environment.',[...metadata,...documented(cmd),...versions],warning)
    if(warning)return
  } else if(requirements || localPackage) {
    const file=path(requirements?'requirements.txt':config?'pyproject.toml':'setup.py')
    const python=doc.some(l=>/^python3 (?:-m (?:pip|venv)|[\w./-]+\.py)/.test(l))?'python3':'python'
    add('prepare',python+' -m venv .venv','Create a fresh virtual environment using '+runtime+'. Use an empty .venv directory you control.',[...documented(python+' -m venv .venv'),...versions,cite(file,1,4)])
    add('prepare','source .venv/bin/activate','Activate your new environment in Bash or Zsh. In Windows PowerShell use .\\.venv\\Scripts\\Activate.ps1 instead.',[...documented('source .venv/bin/activate'),cite(file,1,4)],undefined,t.cwd,'Bash or Zsh')
    const pip=(suffix:string)=>doc.find(c=>['pip ','pip3 ','python -m pip ','python3 -m pip '].some(prefix=>c===prefix+'install '+suffix))
    if(requirements) {
      const cmd=pip('-r requirements.txt')||python+' -m pip install -r requirements.txt'
      add('install',cmd,'Install the dependencies from requirements.txt in the active environment. Review the list first.',[cite(file,1,8),...documented(cmd),...versions])
    }
    if(exists('requirements-dev.txt') && pip('-r requirements-dev.txt')) {
      const cmd=pip('-r requirements-dev.txt')!
      add('install',cmd,'Install the documented development and test dependencies.',[...documented(cmd),cite(path('requirements-dev.txt'),1,5)])
    }
    const local=pip('-e .')||pip('.')
    if(localPackage && (!requirements || local)) {
      const source=config?pyproject:path('setup.py')
      const cmd=local||python+' -m pip install .'
      add('install',cmd,local?.endsWith('-e .')?'Install the checkout in editable mode so local changes take effect.':'Install the local package in the active environment.',[ref(source,/^\s*\[(?:project|build-system)\]/,7),...documented(cmd),...versions])
    }
  }
  const modulePath=(name:string,executable=false)=>{
    const stem=name.replaceAll('.','/')
    return [stem+'.py',stem+(executable?'/__main__.py':'/__init__.py')].find(exists)
  }
  for(const command of doc) {
    const wrapped=command.match(/^(uv|poetry|pipenv) run /)
    if(wrapped && wrapped[1]!==manager?.name.toLowerCase())continue
    const cmd=command.slice(wrapped?.[0].length||0)
    const script=cmd.match(/^(?:(?:python3?|py) (?:\.\/)?|(?:python3? -m )?streamlit run (?:\.\/)?)((?:[\w-]+\/)*[a-zA-Z_][\w-]*\.py)(?: (?:runserver|check|test|--help))?$/)
    const module=cmd.match(/^(?:python3?|py) -m ([a-zA-Z_]\w*(?:\.\w+)*)(?: --help)?$/)
    const uvicorn=cmd.match(/^(?:python3? -m )?uvicorn ([a-zA-Z_]\w*(?:\.\w+)*):([a-zA-Z_]\w*)(?: --reload)?$/)
    const flask=cmd.match(/^(?:python3? -m )?flask(?: --app ([a-zA-Z_]\w*(?:\.\w+)*))? run$/)
    let source:string|undefined
    let phase:Phase='run'
    let description='Run the entry point documented by the project.'
    if(script && !script[1].startsWith('-') && exists(script[1])) {
      source=script[1]
      if(cmd.endsWith(' test'))phase='test'
      if(cmd.endsWith(' check'))phase='check'
      if(cmd.endsWith(' runserver'))description='Start the development server. Stop it with Ctrl+C.'
      if(cmd.endsWith(' --help'))description='Print the command-line usage and available options.'
    } else if(uvicorn) {
      source=modulePath(uvicorn[1])
      if(source && !lookup(ctx,path(source),new RegExp('^\\s*'+uvicorn[2]+'\\s*(?::[^=]+)?=')))continue
      description='Serve the documented ASGI application locally with Uvicorn. Stop with Ctrl+C.'
    } else if(flask) {
      source=modulePath(flask[1]||'app')
      description='Start the Flask development server. Stop with Ctrl+C.'
    } else if(/^(?:(?:python3?|py) -m )?pytest(?: -[qvx])?(?: tests\/?)?$|^(?:python3?|py) -m unittest(?: discover)?(?: -v)?$/.test(cmd))phase='test'
    else if(/^(?:python3? -m )?(?:ruff check|flake8|pylint|black --check)(?: \.)?$/.test(cmd))phase='lint'
    else if(/^(?:python3? -m )?(?:mypy|pyright)(?: \.)?$/.test(cmd))phase='check'
    else if(module)source=modulePath(module[1],true)
    if(!source && phase==='run')continue
    if(phase!=='run')description=phase==='test'?'Run the documented Python tests.':phase==='lint'?'Run the documented Python style checks.':'Run the documented project checks.'
    if(manager && !wrapped)description+=' Use the environment created by '+manager.name+'.'
    add(phase,command,description,[...documented(command),...(source?[cite(path(source),1,4)]:[])])
  }
  const imported=doc.find(l=>/^(?:from [\w.]+ import \w+|import [\w.]+)(?: as \w+)?$/.test(l))
  if(imported && !t.setup.some(s=>s.phase==='run'))add('run',null,'Import the package in Python using “'+imported+'”.',documented(imported))
}

function otherSetup(w:Workflow) {
  const {t,path,exists,doc,documented,cite,add}=w
  const tools:[string,string,string,Partial<Record<Phase,string[]>>][]=[
    ['Cargo.toml','Rust','Cargo',{install:['cargo fetch'],build:['cargo build','cargo build --release'],run:['cargo run','cargo run --release'],test:['cargo test'],check:['cargo check','cargo fmt --check'],lint:['cargo clippy']}],
    ['go.mod','Go','Go',{install:['go mod download'],build:['go build','go build ./...'],run:['go run .','go run main.go'],test:['go test ./...','go test -v ./...'],check:['go vet ./...']}],
    ['pom.xml','Java','Maven',{build:['mvn compile','mvn package','mvn clean package'],run:['mvn spring-boot:run'],test:['mvn test'],check:['mvn verify']}],
    ['build.gradle','Java','Gradle',{build:['gradle build'],run:['gradle run','gradle bootRun'],test:['gradle test'],check:['gradle check']}],
    ['build.gradle.kts','JVM','Gradle',{build:['gradle build'],run:['gradle run','gradle bootRun'],test:['gradle test'],check:['gradle check']}],
    ['Gemfile','Ruby','Bundler',{install:['bundle install'],run:['bundle exec rails server','bundle exec rails s','bundle exec jekyll serve'],test:['bundle exec rails test','bundle exec rspec','bundle exec rake test'],lint:['bundle exec rubocop']}],
  ]
  for(const [file,language,tool,steps] of tools)if(exists(file)) {
    t.stack.unshift(language)
    for(const [phase,cmds] of Object.entries(steps))for(const cmd of cmds) {
      if(!doc.includes(cmd) || (cmd==='go run main.go' && !exists('main.go')))continue
      add(phase as Phase,cmd,'Follow the documented '+language+' workflow using '+tool+'.',[...documented(cmd),cite(path(file),1,5)])
    }
  }
  const compose=['compose.yaml','compose.yml','docker-compose.yml','docker-compose.yaml'].find(exists)
  const docker=doc.find(l=>/^docker[ -]compose up(?: --build)?(?: -d)?$/.test(l))
  if(compose && docker)add('run',null,'The project documents Docker Compose as a startup option.',[...documented(docker),cite(path(compose),1,6)],'Review images, mounts, ports and privileges in '+compose+' before starting services.')
}

const order:Record<Phase,number>={prepare:0,install:1,configure:2,build:3,run:4,check:5,lint:6,test:7,deploy:8}
export function setup(ctx:Context,t:Target,local:string[],readme:string,pkg:Manifest) {
  const w=workflow(ctx,t,local,readme)
  if(w.exists('package.json'))nodeSetup(w,pkg)
  if(['pyproject.toml','requirements.txt','setup.py','Pipfile'].some(w.exists) || (t.entries.some(p=>p.endsWith('.py')) && w.doc.some(l=>/^(?:python3?|py|uvicorn|streamlit|flask) /.test(l))))pythonSetup(w)
  otherSetup(w)
  for(const example of local.filter(p=>/^\.env\.(?:sample|example|template)$/i.test(basename(p)))) {
    const keys=w.lines[example].map((k,i)=>({k,i})).filter(({k})=>/^[A-Za-z_][A-Za-z\d_]{0,99}$/.test(k))
    if(!keys.length)continue
    const names=[...new Set(keys.map(item=>item.k))]
    const more=names.length>24?' and '+(names.length-24)+' more':''
    const template=basename(example)
    const init=w.doc.find(cmd=>cmd==='cp '+template+' .env'||cmd==='cp -n '+template+' .env')
    if(init)w.add('configure','cp -n '+template+' .env','Create a local .env from the example if one does not exist. In PowerShell, copy the template manually and keep any existing .env file.',[...w.documented(init),w.cite(example,1)],undefined,t.cwd,'Bash or Zsh')
    w.add('configure',null,'Review '+template+' for '+names.slice(0,24).join(', ')+more+'. Set required values locally. Keep credentials out of version control.',keys.slice(0,24).map(x=>w.cite(example,x.i+1)))
  }
  if(t.setup.some(s=>s.phase==='install') && !t.setup.some(s=>s.phase==='run')){
    const first=t.entries[0]||local.find(path=>/^(?:requirements\.txt|pyproject\.toml|setup\.py|Pipfile|Cargo\.toml|go\.mod|Gemfile)$/.test(basename(path)))
    if(first)w.add('run',null,'The inspected files establish installation but no launch command. Check the project documentation for an entry point and any required arguments.',[w.cite(first,1,4)])
  }
  t.setup.sort((a,b)=>order[a.phase]-order[b.phase])
}
