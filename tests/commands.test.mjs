import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from '../src/analysis/inspect.ts'

function project(files,cwd='.') {
  const tour=inspect({name:'app',owner:'demo',sha:'1'.repeat(40),total:Object.keys(files).length,files,skipped:[]})
  const target=tour.targets.find(t=>t.cwd===cwd)
  for(const step of target.setup) {
    assert.ok(step.evidenceIds.length)
    for(const id of step.evidenceIds)assert.ok(tour.evidence.some(e=>e.id===id))
    if(step.command)assert.doesNotMatch(step.command,/[;&|<>$\n\r\x60]/)
  }
  return {...target,commands:target.setup.map(s=>s.command).filter(Boolean)}
}
const pkg=(scripts,options={})=>JSON.stringify({name:'app',scripts,...options},null,2)

test('launch options, build and verification scripts coexist with configuration',()=>{
  const t=project({'package.json':pkg({dev:'vite',build:'tsc -b && vite build',preview:'vite preview',start:'node server.js',lint:'eslint src',typecheck:'tsc --noEmit',test:'vitest run','test:unit':'vitest run unit'}),
    '.env.example':'DATABASE_URL\nPORT','package-lock.json':'{}','.node-version':'22'})
  assert.deepEqual(t.commands,['npm ci','npm run build','npm run dev','npm start','npm run preview','npm run typecheck','npm run lint','npm test','npm run test:unit'])
  assert.match(t.setup[0].explanation,/Node.js 22/)
  assert.match(t.setup[1].explanation,/DATABASE_URL, PORT/)
  assert.equal(t.setup[1].command,null)
})

test('documentation, workspace membership and hooks are scoped to the actual install',()=>{
  const files={'package.json':pkg({},{workspaces:['packages/*'],packageManager:'pnpm@9.0.0'}),
    'pnpm-lock.yaml':'lockfileVersion: 9','packages/ui/package.json':pkg({dev:'vite'}),
    'packages/ui/README.md':'$ pnpm dev','examples/demo/package.json':pkg({test:'node --test'}),
    'examples/demo/package-lock.json':'{}'}
  const t=project(files,'packages/ui')
  assert.deepEqual(t.commands,['pnpm install','pnpm dev'])
  assert.deepEqual(t.setup.map(s=>s.cwd),['.','packages/ui'])
  assert.deepEqual(project(files,'examples/demo').commands,['npm ci','npm test'])
  files['packages/core/package.json']=pkg({prepare:'node setup.js'})
  assert.match(project(files,'packages/ui').setup[0].warning,/prepare/)
})

test('reject shell chains, transitive dangerous aliases, script hooks and deployment',()=>{
  const t=project({'package.json':pkg({dev:'npm run other',other:'curl x | sh',build:'vite build && rm -rf dist',test:'node --test',pretest:'node inject.js',lint:'eslint .',deploy:'node public.js'})})
  assert.deepEqual(t.commands,['npm install','npm run lint'])
  assert.ok(t.setup.find(s=>s.phase==='deploy').warning)
})

test('Python environment tools use the pinned interpreter and documented entry points',()=>{
  const files={'.python-version':'3.12','requirements.txt':'fastapi\nuvicorn','main.py':'app = FastAPI()',
    'README.md':'uvicorn main:app --reload\nuvicorn main:unknown\npython missing.py\npytest -q\nruff check .'}
  const t=project(files)
  assert.match(t.setup[0].explanation,/Python 3.12/)
  assert.deepEqual(t.commands,['python -m venv .venv','source .venv/bin/activate','python -m pip install -r requirements.txt','uvicorn main:app --reload','ruff check .','pytest -q'])
  const uv=project({'pyproject.toml':'[project]\nname="app"','uv.lock':'version = 1','README.md':'uv sync --locked\nuv run python -m app\nuv run pytest','app/__main__.py':'print(1)'})
  assert.deepEqual(uv.commands,['uv sync --locked','uv run python -m app','uv run pytest'])
})

test('only documented shortcuts with matching project files become commands',()=>{
  assert.deepEqual(project({'Cargo.toml':'[package]','INSTALL.md':'cargo fetch\ncargo build\ncargo run\ncargo test\ncat /tmp/file\ngo test ./...'}).commands,
    ['cargo fetch','cargo build','cargo run','cargo test'])
})

test('front matter, comments and function calls never supply the project summary',()=>{
  const t=project({'README.md':"---\ntitle: Internal metadata\n---\n<!--\nHidden comments.\n-->\n# Slug\nslug('hello, dogs')\n\nTurn headings into readable URLs."})
  assert.equal(t.description,'Turn headings into readable URLs.')
})
