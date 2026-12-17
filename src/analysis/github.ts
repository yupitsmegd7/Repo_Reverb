// GitHub is the only network boundary. Resolve the ref once, then follow object
// identifiers (never the URLs returned by GitHub or found in repository text).
export type Snapshot = {
  name:string; owner:string; sha:string; total:number; skipped:string[]
  files:Record<string,string>; sample?:boolean
}
export const invalidUrl = 'Enter a public GitHub URL such as https://github.com/owner/project.'
const digest = /^[0-9a-f]{40}$/i
const badPart = /(?:^\.|\.\.|[.]lock$|[.]$|@\{|[\\\s\u0000-\u001f\u007f:#?*^~[\]%])/i
export function parseUrl(value:string) {
  const trimmed = value.trim()
  if (trimmed.length>512 || !/^(https:\/\/)?github\.com\//i.test(trimmed) || /[\\\s?#\u0000-\u001f\u007f]/.test(trimmed)) throw Error(invalidUrl)
  const [owner,namePart,kind,...pieces] = trimmed.replace(/^(https:\/\/)?github\.com\//i,'').replace(/\/$/,'').split('/')
  const name = namePart?.replace(/\.git$/i,'')
  if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(owner) || !name || !/^(?!\.{1,2}$)[a-z\d_.-]{1,100}$/i.test(name)) throw Error(invalidUrl)
  let ref = 'HEAD'
  let type: 'default'|'branch'|'tag'|'explicit'|'commit' = 'default'
  if(kind!==undefined) {
    if (kind==='tree') {
      if (pieces[0]==='refs' && ['heads','tags'].includes(pieces[1])) {
        type = pieces[1]==='heads' ? 'branch' : 'tag'
        pieces.splice(0,2)
      } else type='explicit'
    }
    else if(kind==='releases' && pieces.shift()==='tag') type='tag'
    else if(kind==='commit' && pieces.length===1 && /^[a-f0-9]{7,40}$/i.test(pieces[0])) type='commit'
    else throw Error('Paste a repository URL or a link to a branch, tag or commit, without a file path.')
    try { ref = decodeURIComponent(pieces.join('/')) } catch { throw Error(invalidUrl) }
    if (!ref || ref==='@' || ref.split('/').some(x=>!x || badPart.test(x))) throw Error('Check the branch, tag or commit in your GitHub link.')
  }
  return {owner,name,ref,type}
}
export function validateUrl(value:string) {
  try {parseUrl(value); return true} catch {return false}
}

const exclude = /(?:^|\/)(?:node_modules|vendor|third_party|dist|build|coverage|__pycache__|out|generated|\.git|\.next|\.venv|venv|target|\.cache|\.yarn)(?:\/|$)|(?:\.min\.|\.generated\.|\.bundle\.)/i
const secretName = /(?:^|\/)(?:\.env(?:$|\.)|\.npmrc|\.pypirc|\.netrc|id_rsa|id_ed25519)|(?:secrets?|credential|\.pem$|\.p12$|\.key$|private[-_]?key)/i
const safeExample = /(?:^|\/)\.env\.(?:sample|example|template)$/i
const reserved = /(?:^|\/)(?:\.{1,2}|__proto__|prototype|constructor)(?:\/|$)|[\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/
const maxFile = 112*1024
const maxFiles = 20
const maxBytes = 840*1024
const maxCalls = 34

export function priority(path:string) {
  const name=path.split('/').pop() || ''
  const nested=Math.min(6,path.split('/').length-1)
  if (/^readme(?:\.(?:mdx?|rst|txt|markdown))?$/i.test(name)) return 0+nested*2
  if (/^(package\.json|pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|Gemfile|setup\.py|requirements(?:-dev)?\.txt|Pipfile|build\.gradle(?:\.kts)?)$/i.test(name)) return 1+nested
  if (/^(?:package-lock\.json|npm-shrinkwrap\.json|bun\.lock|yarn\.lock|pnpm-(?:lock|workspace)\.yaml|uv\.lock|poetry\.lock|Pipfile\.lock|\.ruby-version|\.nvmrc|\.node-version|\.python-version|\.tool-versions)$/i.test(name)) return 2+nested
  if (/^(?:index|app|main|server|cli|__main__|__init__|run|manage|mod|lib|page)\.(?:[cm]?[tj]sx?|py|go|java|rs|rb|php)$/i.test(name)) return 2+nested
  if (safeExample.test(path) || /^(?:ai|llm|openai|anthropic|gemini|providers?|settings|config|chat)\.(?:[cm]?[jt]sx?|py|go|rb|rs)$/i.test(name)) return 2+nested
  if (/^(?:license|licence|copying|install|quickstart|getting[-_]?started|usage)(?:\.[a-z]+)?$/i.test(name)) return 4+nested
  if (/^(?:Dockerfile|(?:docker-)?compose\.ya?ml|Makefile|Procfile)$/i.test(name) || /^\.github\/workflows\/.*\.ya?ml$/i.test(path)) return 6+nested
  if (/(?:^|\/)(?:examples?|demo|fixtures?|samples?)(?:\/|\.)/i.test(path) && /\.(?:[tj]sx?|py|csv|json|rs|go|md)$/i.test(name)) return 5+nested
  if (/(?:^|\/|\.|_)(?:tests?|spec)(?:\.|_|\/)/i.test(path) && /\.(?:[tj]sx?|[cm]js|py|go|rs|java)$/i.test(name)) return 7+nested
  if (/\.(?:[cm]?[tj]sx?|py|java|rb|rs|go|cpp|c|kt|php|swift|vue|svelte)$/i.test(name)) return 9+nested
  if (/\.(?:mdx?|rst|txt)$/i.test(name)) return 12+nested
  return 100
}

export function redact(content:string) {
  return content.replace(/\r\n?/g,'\n')
    .replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi,x=> '[private key removed]'+'\n'.repeat(x.split('\n').length-1))
    .replace(/(\b(?:auth|authorization|[\w-]{0,62}(?:token|secret|passwd|password|credential|openai[_-]?key|api[_-]?key|access[_-]?key|database_url|private[_-]?key)[\w-]{0,20})["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[^\n,]+)/gi,(match,prefix:string)=>{
      // Keep a bare, statically named environment lookup. Never pass through
      // literal values, fallback expressions or comments after a reference.
      const value=match.slice(prefix.length)
      const ref=/^(?:(?:process\.env|import\.meta\.env)\.[A-Z_][A-Z0-9_]{0,80}|(?:os\.getenv|os\.environ\.get)\(["'][A-Z_][A-Z0-9_]{0,80}["']\)|(?:os\.environ|process\.env)\[["'][A-Z_][A-Z0-9_]{0,80}["']\])(?=[ \t;})]*$)/.exec(value)
      return prefix+(ref?ref[0]:'"[redacted]"')
    })
    .replace(/\b(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|xox[baprs]-|AIza|AKIA|ASIA)[\w-]{8,}/g,'[redacted]')
    .replace(/\bBearer[ \t]+[\w./+=~-]{6,}/gi,'Bearer [redacted]')
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}\b/g,'[redacted]')
    .replace(/\b[\w-]+:\/\/[^\s/@]+:[^\s/@]+@/g,'[redacted]@')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g,'')
}
type Item={type:string; mode:string; size:number; path:string; sha:string}
type Tree={tree:Item[]; truncated:boolean}
type Commit = {sha:string; commit:{tree:{sha:string}}}

class GitHubError extends Error { status=0 }
async function limitedBody(r:Response, max:number) {
  if (Number(r.headers.get('content-length'))>max || !r.body) throw Error('GitHub returned too much data for one read.')
  const reader = r.body.getReader()
  const decoder = new TextDecoder()
  let text='',count=0
  while(true) {
    const chunk = await reader.read()
    if(chunk.done) break
    count+=chunk.value.length
    if(count>max) {
      await reader.cancel()
      throw Error('This repository is too large for one read. Try a smaller project.')
    }
    text+=decoder.decode(chunk.value,{stream:true})
  }
  return JSON.parse(text+decoder.decode()) as unknown
}

export async function snapshot(value:string, progress:(message:string)=>void, signal:AbortSignal):Promise<Snapshot> {
  signal.throwIfAborted()
  const {owner,name,ref,type}=parseUrl(value)
  const base='https://api.github.com/repos/'+owner+'/'+name
  const skipped:string[]=[]
  let calls=0,remaining=Infinity
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(85000)])
  async function api<T>(path:string,limit=524288):Promise<T> {
    if(++calls>maxCalls) throw Error('Reached the request limit for this tour.')
    let response:Response
    try {
      const request=AbortSignal.any([deadline,AbortSignal.timeout(18000)])
      response=await fetch(base+path,{headers:{Accept:'application/vnd.github+json'},redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:request})
    } catch {
      signal.throwIfAborted()
      throw Error('GitHub did not respond. Check your connection and the repository URL, then try again.')
    }
    const left=response.headers.get('x-ratelimit-remaining')
    if(left!==null) remaining=Math.min(remaining,Number(left))
    if(!response.ok) {
      const status=response.status
      const reset=Number(response.headers.get('x-ratelimit-reset'))
      const message=(status===429 || status===403) ? 'GitHub limited public requests. Try again '+(reset>0?'after '+new Date(reset*1000).toLocaleTimeString():'later')+'.'
        : status===404 ? 'Repository or revision unavailable. Check the URL and make sure the repository is public.'
        : status===409 ? 'This repository has no commits yet. Add a README and try again.'
        : status===422 ? 'GitHub cannot resolve that branch, tag or commit. Paste the project root or a full commit link.'
        : 'GitHub could not complete this read (HTTP '+status+'). Try again later.'
      throw Object.assign(new GitHubError(message),{status})
    }
    try { return (await limitedBody(response,limit)) as T }
    catch(e) {
      signal.throwIfAborted()
      if (e instanceof SyntaxError) throw Error('GitHub returned an incomplete response. Please retry.')
      if (e instanceof DOMException && e.name==='TimeoutError') throw Error('GitHub timed out. Try again or choose a smaller project.')
      throw e
    }
  }
  progress('Resolving '+owner+'/'+name)
  let revision=ref
  if(type==='explicit' && !digest.test(ref)) {
    // Git accepts branch and tag names with slashes. Match the whole ref only.
    const encoded=ref.split('/').map(encodeURIComponent).join('/')
    const lookups=await Promise.all(['heads','tags'].map(async ns=>{
      try {
        const result=await api<{ref:string}>('/git/ref/'+ns+'/'+encoded)
        return result.ref==='refs/'+ns+'/'+ref
      } catch(e) { if(e instanceof GitHubError && e.status===404) return false; throw e }
    }))
    if(lookups[0] && lookups[1]) throw Error('Both a branch and tag match. Choose /tree/refs/heads/'+ref+' or /releases/tag/'+ref+' after the repository name.')
    if(!lookups.some(Boolean) && !/^[0-9a-f]{7,40}$/i.test(ref)) throw Error('No matching branch or tag. Remove any folder path, check that the repository is public or paste a commit link.')
  }
  if (type==='branch' || type==='tag') revision='refs/'+(type==='branch'?'heads':'tags')+'/'+ref
  const [commit]=await api<Commit[]>('/commits?sha='+encodeURIComponent(revision)+'&per_page=1')
  if(!commit) throw Error('There are no commits to inspect yet.')
  if(!digest.test(commit.sha)||!digest.test(commit.commit?.tree?.sha)) throw Error('GitHub returned an invalid commit. Please try again.')
  const sha=commit.sha
  const treeSha=commit.commit.tree.sha
  progress('Reading the file tree at '+sha.slice(0,7))
  let listing:Tree
  try { listing=await api<Tree>('/git/trees/'+treeSha+'?recursive=1',24*1024*1024) }
  catch(e){
    if(!(e instanceof Error) || !/too much data|too large/.test(e.message)) throw e
    listing={tree:[],truncated:true}
  }
  let items=listing.tree
  if(listing.truncated) {
    const partial=new Map(items.map(i=>[i.path,i]))
    const queue=[{sha:treeSha,prefix:''}]
    for(let i=0;i<6 && queue.length && remaining>2;i++) {
      const dir=queue.shift()!
      const level=await api<Tree>('/git/trees/'+dir.sha,6*1024*1024)
      for(const entry of level.tree) {
        const path=dir.prefix+entry.path
        partial.set(path,{...entry,path})
        if(entry.type==='tree' && !exclude.test(path) && digest.test(entry.sha)) queue.push({sha:entry.sha,prefix:path+'/'})
      }
      queue.sort((a,b)=>Number(!/^(?:src|app|lib|docs|packages|examples)\//.test(a.prefix))-Number(!/^(?:src|app|lib|docs|packages|examples)\//.test(b.prefix)))
    }
    items=[...partial.values()]
    skipped.push('GitHub truncated the tree. Coverage is partial after a bounded directory scan.')
  }
  const blobs=items.filter(i=>i.type==='blob')
  if(!blobs.length) throw Error('No files were found at this revision. Try a different branch.')
  let ignored=0,large=0,other=0
  const scores=new Map<string,number>()
  const eligible=blobs.filter(i=>{
    if(!digest.test(i.sha) || !i.path || i.path.length>300 || i.mode==='120000' || reserved.test(i.path) || exclude.test(i.path) || (secretName.test(i.path) && !safeExample.test(i.path))) {ignored++;return false}
    if(i.size>maxFile){large++;return false}
    const score=priority(i.path)
    if(score>=100){other++;return false}
    scores.set(i.path,score)
    return true
  }).sort((a,b)=>scores.get(a.path)!-scores.get(b.path)!||a.path.length-b.path.length||a.path.localeCompare(b.path))
  if(ignored) skipped.push(ignored+' generated, vendored, linked or sensitive files excluded.')
  if(large) skipped.push(large+' files larger than 112 KB omitted.')
  if(other) skipped.push(other+' binary or lower-priority files omitted.')
  if(!eligible.length) throw Error('No readable README, manifest or source files were found within the size limit.')
  let budget=maxBytes
  const selected=eligible.filter(i=>{
    if(i.size>budget)return false
    budget-=i.size||0
    return true
  }).slice(0,Math.max(0,Math.min(maxFiles,maxCalls-calls,remaining)))
  if(!selected.length && remaining===0) throw Error('GitHub limited public requests. Try again after the API limit resets.')
  if(selected.length<eligible.length) skipped.push((eligible.length-selected.length)+' additional files outside the analysis budget.')
  const files:Record<string,string>=Object.create(null)
  let read=0
  progress('Found '+blobs.length+' files. Inspecting '+selected.length+' relevant files.')
  const getFile=async(i:Item) => {
    const data=await api<{encoding:string;content:string;sha:string}>('/git/blobs/'+i.sha,175000)
    if(data.sha!==i.sha || data.encoding!=='base64' || !data.content || data.content.length>159000) return null
    const bin=atob(data.content)
    if(bin.includes('\x00') || bin.length>maxFile) return null
    const text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(bin,c=>c.charCodeAt(0)))
    if(text.startsWith('version https://git-lfs.github.com/spec/v1')) return null
    return safeExample.test(i.path) ? text.split('\n').map(x=>x.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1]||'').join('\n') : redact(text)
  }
  let failed='',missed=0
  for(let start=0;start<selected.length && remaining>0;start+=4) {
    signal.throwIfAborted()
    const batch=selected.slice(start,start+Math.min(4,remaining))
    const results=await Promise.allSettled(batch.map(getFile))
    signal.throwIfAborted()
    for(const [i,result] of results.entries()) {
      if(result.status==='fulfilled' && result.value?.trim()) {
        files[batch[i].path]=result.value
        progress('Read '+(++read)+' of '+selected.length+' files')
      } else if(result.status==='rejected') {
        missed++
        if(result.reason instanceof GitHubError || result.reason?.message?.startsWith('GitHub did not')) failed=result.reason.message
      } else missed++
    }
    if(deadline.aborted || batch.length<4) break
  }
  if(!read) throw Error(failed || 'Selected files were empty, unavailable, binary or not UTF-8. Try another project.')
  if(read<selected.length) skipped.push((selected.length-read)+' selected files could not be read.'+(failed?' '+failed:missed?' Some were empty or unsupported.':' Request budget reached.'))
  return {owner,name,sha,files,total:blobs.length,skipped}
}
