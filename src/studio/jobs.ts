import type { Tour, Target, Settings } from '../types'
import { buildScenes, validScenes, transcript, toSrt, type Cut, type Scene, type Progress } from './script.ts'

export const api = (process.env.NEXT_PUBLIC_REPO_REVERB_API ?? process.env.NEXT_PUBLIC_REPO_TOUR_API ?? '').replace(/\/+$/,'')
type Ticket = { id: string, token: string, status: string, message: string }
type RenderProps = {tour: Tour, target: Target, settings: Settings, alt: boolean}
type State = {cut?: Cut, draft: Scene[], status: 'idle'|'working'|'failed'|'done'|'stopped', message: string}

export function videoLimits(settings:Settings) {
  return settings.videoLength === 120
    ? {duration:120,sceneLimit:1200,totalLimit:4400}
    : {duration:60,sceneLimit:600,totalLimit:2200}
}
function storageKey({tour,target,settings,alt}:RenderProps) {
  // Keep existing one-minute sessions intact. A longer script has its own
  // edits and render tickets, shared across portrait and landscape as before.
  const key = [tour.id,tour.sha,target.id,alt,settings.tone,settings.audience]
  return 'repo-tour-studio-' + JSON.stringify(settings.videoLength === 120 ? [...key,120] : key)
}
function read(key: string) {
  try { return sessionStorage.getItem(key) } catch { return null }
}
function save(key: string, value: string | null) {
  try {
    if (value == null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch { /* Memory state still works when storage is blocked. */ }
}
function release(cut?: Cut) {
  if (cut?.src.startsWith('blob:')) URL.revokeObjectURL(cut.src)
}

export function samplePath(portrait:boolean, duration:number) {
  if (duration===120) return portrait?'/media/long-portrait.mp4':'/media/long.mp4'
  return portrait?'/media/portrait.mp4':'/media/sample.mp4'
}
async function sample(portrait: boolean, scenes: Scene[], signal: AbortSignal): Promise<Cut> {
  const duration = scenes.at(-1)!.endMs / 1000
  const captions = await fetch(duration===120?'/media/long.vtt':'/media/sample.vtt',{signal})
  if (!captions.ok) throw new Error('The sample caption file could not be loaded.')
  const vtt = await captions.text()
  return { scenes, src:samplePath(portrait,duration),
    poster:portrait?'/media/portrait.jpg':'/media/poster.jpg',
    label:'Kokoro · Heart · H.264 / AAC', vtt, srt:toSrt(vtt), text:transcript(scenes) }
}

async function verifyVideo(cut: Cut, portrait: boolean, expectedMs:number, signal: AbortSignal) {
  if (!validScenes(cut.scenes) || Math.abs(cut.scenes.at(-1)!.endMs - expectedMs) > 1000 || !cut.vtt.startsWith('WEBVTT') || !cut.vtt.includes(' --> ')) throw new Error('The scene or caption data failed validation.')
  signal.throwIfAborted()
  const el = document.createElement('video')
  el.preload = 'metadata'
  el.muted = true
  el.playsInline = true
  await new Promise<void>((resolve,reject) => {
    function finish(error?: Error) {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      el.onloadedmetadata = el.onerror = null
      el.removeAttribute('src')
      el.load()
      if (error) reject(error)
      else resolve()
    }
    const timer = window.setTimeout(() => finish(new Error('Video loading timed out. Check your connection and retry.')), 30000)
    const stop = () => finish(signal.reason)
    signal.addEventListener('abort',stop)
    el.onloadedmetadata = () => {
      if (!Number.isFinite(el.duration) || Math.abs(el.duration - expectedMs/1000)>1 || el.videoWidth !== (portrait?1080:1920) || el.videoHeight !== (portrait?1920:1080)) {
        return finish(new Error('The video failed the duration or resolution check.'))
      }
      finish()
    }
    el.onerror = () => finish(new Error('The video could not be played in this browser. Check the connection or try a different browser.'))
    el.src = cut.src
  })
}

async function remote(props: RenderProps, scenes: Scene[], progress: Progress, signal: AbortSignal): Promise<Cut> {
  const {tour,target,settings} = props
  const ticketKey = storageKey(props) + settings.aspect + '-ticket'
  const payload = JSON.stringify({scenes, project:tour.name, aspect:settings.aspect, commit:tour.sha, target:target.id, settings})
  const request = async (url: string, options?: RequestInit) => {
    const res = await fetch(api + '/renders' + url, {signal:AbortSignal.any([signal,AbortSignal.timeout(45000)]),redirect:'error',...options})
    if (!res.ok) {
      const body = await res.json().catch(()=>({}))
      if (res.status === 404) save(ticketKey,null)
      throw new Error(body.detail || 'Renderer unavailable (' + res.status + ').')
    }
    return res
  }
  const cached = JSON.parse(read(ticketKey) || 'null')
  let ticket: Ticket
  if (cached?.payload === payload && cached?.ticket?.token) {
    ticket = cached.ticket
  } else {
    ticket = await (await request('', {method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:payload})).json()
    // Keep an owner handle for prior revisions so deleting the tour also removes them.
    const previous = cached?.ticket
    if (previous?.id && previous?.token) {
      save(storageKey(props) + '-' + previous.id + '-ticket', JSON.stringify({ticket:previous}))
    }
    save(ticketKey,JSON.stringify({payload,ticket}))
  }
  const base = '/' + encodeURIComponent(ticket.id)
  const headers = {Authorization:'Bearer ' + ticket.token}
  const cancel = () => {
    save(ticketKey,null)
    void fetch(api + '/renders' + base, {method:'DELETE',headers,redirect:'error'}).catch(()=>{})
  }
  signal.addEventListener('abort',cancel,{once:true})
  try {
    const deadline = Date.now() + 15 * 60 * 1000
    while (Date.now() < deadline) {
      const state = await (await request(base,{headers})).json() as Ticket
      if (state.status === 'ready') {
        progress('Fetching video and captions')
        const get = (filename: string) => request(base + '/' + filename,{headers})
        const [blob, manifest, vtt] = await Promise.all([
          get('video.mp4').then(r=>r.blob()),
          get('scenes.json').then(r=>r.json()) as Promise<Scene[]>,
          get('video.vtt').then(r=>r.text())
        ])
        if (!validScenes(manifest)) throw new Error('Renderer returned invalid scene timestamps.')
        const updated = scenes.map((s,i) => ({...s,startMs:manifest[i].startMs,endMs:manifest[i].endMs}))
        return {scenes:updated,src:URL.createObjectURL(blob),vtt,srt:toSrt(vtt),text:transcript(updated),label:'Local renderer · H.264 / AAC'}
      }
      if (state.status === 'failed' || state.status === 'cancelled') {
        save(ticketKey,null)
        throw new Error(state.message || 'Rendering stopped.')
      }
      progress(state.message || 'Waiting for a worker')
      await new Promise(r => setTimeout(r,1500))
    }
    throw new Error('The renderer has not finished. Retry to check the current job.')
  } finally {
    signal.removeEventListener('abort',cancel)
  }
}

function same(a: Scene[], b: Scene[]) {
  return a.length === b.length && a.every((s,i)=>s.captionText===b[i].captionText)
}
function savedDraft(props: RenderProps, original: Scene[]): Scene[] {
  try {
    const changes = JSON.parse(read(storageKey(props)) || '[]') as unknown[]
    const {sceneLimit} = videoLimits(props.settings)
    return original.map((s,i) => {
      const text = changes[i]
      return typeof text === 'string' && text !== s.captionText && text.length <= sceneLimit ? {...s,captionText:text,spokenText:text} : s
    })
  } catch { return original }
}

// Limit simultaneous HD encodes when switching aspect ratios or opening several tours.
let activeEncoder: Promise<void> = Promise.resolve()
async function localCut(project: string, draft: Scene[], portrait: boolean, progress: Progress, signal: AbortSignal) {
  let releaseSlot: () => void = () => {}
  const previous = activeEncoder
  activeEncoder = new Promise(resolve=>{releaseSlot = resolve})
  progress('Waiting for the browser encoder')
  // Cancel queued work immediately without letting another encode skip ahead.
  const waiting = () => new Promise<void>((resolve,reject)=>{
    const abort = () => reject(signal.reason)
    signal.throwIfAborted()
    signal.addEventListener('abort',abort,{once:true})
    previous.then(()=>{ signal.removeEventListener('abort',abort);resolve() })
  })
  try {
    await waiting()
    signal.throwIfAborted()
    const { encode } = await import('./browser')
    signal.throwIfAborted()
    return await encode(project,draft,portrait,progress,signal)
  } finally { void previous.then(releaseSlot) }
}

class Job {
  props: RenderProps
  original: Scene[]
  state: State
  controller?: AbortController
  subscribers = new Set<() => void>()
  constructor(props: RenderProps) {
    this.props = props
    this.original = buildScenes(props.tour,props.target,props.settings,props.alt)
    this.state = {draft:savedDraft(props,this.original),status:'idle',message:''}
  }
  snapshot = () => this.state
  subscribe = (fn: () => void) => {
    this.subscribers.add(fn)
    return () => {this.subscribers.delete(fn)}
  }
  update(patch: Partial<State>) {
    this.state = {...this.state,...patch}
    this.subscribers.forEach(fn=>fn())
  }
  change(index:number, text:string) {
    const next = this.state.draft.map((s,i)=>i!==index ? s : text===this.original[i].captionText ? this.original[i] : {...s,captionText:text,spokenText:text})
    this.update({draft:next})
    save(storageKey(this.props),same(next,this.original)?null:JSON.stringify(next.map(s=>s.captionText)))
  }
  start = () => {
    const draft = savedDraft(this.props,this.original)
    if (this.state.status === 'idle') {
      this.update({draft})
      void this.render()
    } else if (!same(draft,this.state.draft)) this.update({draft})
  }
  async render(browserOnly = false) {
    if (this.state.status === 'working') return
    const {tour,settings,alt} = this.props
    const draft = this.state.draft
    const portrait = settings.aspect === 'portrait'
    const {duration,sceneLimit,totalLimit} = videoLimits(settings)
    const fixture = tour.sample && !alt && same(draft,this.original)
    this.controller = new AbortController()
    const {signal} = this.controller
    const progress = (message: string) => { if (!signal.aborted) this.update({message}) }
    this.update({status:'working',message:fixture ? 'Opening sample video' : 'Preparing narration'})
    let result: Cut | undefined
    try {
      if (draft.some(s=>!s.captionText.trim())) throw new Error('Fill in every scene before rendering.')
      if (draft.some(s=>s.spokenText.length>sceneLimit)) throw new Error('Keep each scene to '+sceneLimit+' characters or fewer.')
      if (draft.reduce((n,s)=>n+s.spokenText.length,0)>totalLimit) throw new Error('Shorten the complete narration to '+totalLimit.toLocaleString('en')+' characters or fewer.')
      if (fixture) result = await sample(portrait,draft,signal)
      else if (api && !browserOnly) result = await remote(this.props,draft,progress,signal)
      else result = await localCut(tour.name,draft,portrait,progress,signal)
      progress('Checking playback')
      await verifyVideo(result,portrait,duration*1000,signal)
      signal.throwIfAborted()
      release(this.state.cut)
      this.update({cut:result,status:'done',message:''})
    } catch (error) {
      release(result)
      this.update(signal.aborted ? {status:'stopped',message:'Rendering cancelled.'} : {status:'failed',message:error instanceof Error ? error.message : 'Rendering failed.'})
    }
  }
}

const jobs = new Map<string,Job>()
export function jobFor(props: RenderProps) {
  const key = storageKey(props) + props.settings.aspect
  const current = jobs.get(key)
  if (current) return current
  if (jobs.size >= 4) {
    for (const [id,job] of jobs) {
      if (!job.subscribers.size) {
        job.controller?.abort()
        release(job.state.cut)
        jobs.delete(id)
        break
      }
    }
  }
  const job = new Job(props)
  jobs.set(key,job)
  return job
}
export function prepareVideo(tour:Tour,target:Target,settings:Settings,alt:boolean) {
  if (typeof window === 'undefined') return
  // Only the unchanged examples are already rendered. Defer all
  // in-browser speech synthesis until someone actually opens Video Studio.
  if (!api && (!tour.sample || alt)) return
  const job = jobFor({tour,target,settings,alt})
  if (api || same(savedDraft(job.props,job.original),job.original)) job.start()
}
export { same }

export function forgetVideo(tourId: string) {
  for (const [key,job] of jobs) {
    if (job.props.tour.id !== tourId) continue
    job.controller?.abort()
    release(job.state.cut)
    jobs.delete(key)
  }
  const prefix = 'repo-tour-studio-[' + JSON.stringify(tourId) + ','
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith(prefix)) continue
      if (api && key.endsWith('-ticket')) {
        try {
          const {ticket} = JSON.parse(read(key) || '{}')
          if (ticket?.token && ticket?.id) {
            void fetch(api + '/renders/' + encodeURIComponent(ticket.id), {method:'DELETE',headers:{Authorization:'Bearer ' + ticket.token},redirect:'error',keepalive:true}).catch(()=>{})
          }
        } catch { /* Ignore invalid local state. */ }
      }
      save(key,null)
    }
  } catch { /* Session storage may be disabled. */ }
}
