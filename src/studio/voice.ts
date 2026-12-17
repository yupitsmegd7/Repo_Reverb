import type { Scene, Progress } from './script'

export const rate=48000
type Speech={samples:Float32Array;hz:number}
type Channel='Kokoro · Heart'|'Compact voice'
type Request={resolve:(value:Speech)=>void;reject:(error:Error)=>void;progress?:Progress}
let service:ReturnType<typeof loadCompact>|undefined
let worker:Worker|undefined,serial=0
const pending=new Map<number,Request>()
const cache=new Map<string,Speech>()
const main:Channel='Kokoro · Heart', compact:Channel='Compact voice'
const available=()=>typeof Worker!=='undefined'&&typeof window!=='undefined'&&typeof WebAssembly!=='undefined'
let retryAfter=0

// Reset the whole session on model errors. An aborted scene alone must not
// break other open tours or leave a CPU-intensive synthesis running.
function shutdown(error:Error){
  worker?.terminate();worker=undefined
  for(const job of [...pending.values()])job.reject(error)
  pending.clear()
}
function getWorker(){
  if(worker)return worker
  const engine=new Worker('/neural/engine.mjs',{type:'module',name:'Repo Reverb narration'})
  engine.onmessage=({data})=>{
    if(data.loaded){
      for(const req of pending.values())req.progress?.('Loading Kokoro voice · '+data.loaded+'%')
      return
    }
    const req=pending.get(data.id)
    if(!req)return
    if(data.error){shutdown(Error(data.error));return}
    req.resolve({samples:data.audio,hz:24000})
  }
  engine.onerror=()=>shutdown(Error('This browser could not start the neural voice.'))
  worker=engine
  return engine
}
function neural(text:string,pace:number,signal:AbortSignal,progress?:Progress){
  signal.throwIfAborted()
  const engine=getWorker(),id=++serial
  return new Promise<Speech>((resolve,reject)=>{
    const abort=()=>{
      clear()
      if(!pending.size)shutdown(Error('Stopped'))
      reject(signal.reason)
    }
    const timer=window.setTimeout(()=>shutdown(Error('The neural voice timed out.')),150000)
    const clear=()=>{
      clearTimeout(timer);pending.delete(id)
      signal.removeEventListener('abort',abort)
    }
    pending.set(id,{resolve:result=>{clear();resolve(result)},reject:error=>{clear();reject(error)},progress})
    signal.addEventListener('abort',abort,{once:true})
    engine.postMessage({id,text,pace})
  })
}

async function loadCompact(){
  const [{default:Engine},{default:config},{default:voice}]=await Promise.all([
    import('mespeak/src/ESpeak.js'),import('mespeak/src/mespeak_config.json',{with:{type:'json'}}),
    import('mespeak/voices/en/en-us.json',{with:{type:'json'}})
  ])
  // meSpeak 2.0.2's virtual filesystem can corrupt the pronunciation
  // dictionary after repeated invocations. Recycle the engine in short
  // batches, even across preview edits, retaining only the source data.
  const files={...config,[voice.dict_id]:voice.dict}
  const unpack=(data:string)=>Array.from(atob(data),ch=>ch.charCodeAt(0))
  const path='/espeak/espeak-data'
  let engine:InstanceType<typeof Engine>|undefined
  let uses=0
  return (text:string,speed:number)=>{
    if(!engine||uses>=16){
      const next=new Engine()
      next.FS.createPath('/','espeak/espeak-data/voices/en',true,true)
      next.FS.root.write=true
      for(const [name,data] of Object.entries(files))next.FS.createDataFile(path,name,unpack(data),true,false)
      next.FS.createDataFile(path+'/voices/en','en-us',unpack(voice.voice),true,false)
      engine=next
      uses=0
    }
    uses++
    engine.Module.arguments=['-w','wav.wav','-a','94','-p',text.endsWith('?')?'49':'45',
      '-s',String(speed),'-b','1','-v',voice.voice_id,'--path=/espeak','--',text]
    engine.run()
    const output=engine.FS.root.contents['wav.wav'].contents
    const wav=Uint8Array.from(output).buffer
    output.length=0
    return wav
  }
}
function pronounce(content:string){
  return content.replace(/[’‘]/g,"'").replace(/\bREADME(?:\.md)?\b/gi,'read me')
    .replace(/\bRosterTrim\b/g,'Roster Trim').replace(/\bGitHub\b/gi,'Git Hub')
    .replace(/\bNode\.js\b/gi,'Node J S').replace(/\bnpm ci\b/gi,'N P M, C I')
    .replace(/\b(npm|CLI|CSV|API|CPU|URL|AI|HTML|SQL|CSS|JSON|SDK|JS|TS|UI|PDF)\b/gi,word=>word.toUpperCase()==='JSON'?'Jason':word.toUpperCase().split('').join(' '))
    .replace(/([a-z])([A-Z][a-z])/g,'$1 $2').replace(/(\w)\/(?=\w)/g,'$1 slash ')
    .replace(/_(?=\w)/g,' ').replace(/\.(js|ts|tsx|md|py|txt|csv)\b/gi,(_,suffix:string)=>' dot '+suffix.toUpperCase().split('').join(' '))
    .replace(/[^a-zA-Z0-9 .,;?!'":()@/—\-\u00c0-\u024f]/g,' ').replace(/\s+/g,' ').trim()
}
function phrases(line:string){
  return line.trim().split(/(?<=[.!?])\s+/).flatMap(sentence=>{
    const out=[]
    let rest=sentence
    while(rest.length>202){
      const head=rest.slice(0,200)
      const cut=Math.max(head.lastIndexOf(', '),head.lastIndexOf('; '))
      const end=cut>90?cut+1:head.lastIndexOf(' ')>70?head.lastIndexOf(' '):200
      out.push(rest.slice(0,end));rest=rest.slice(end).trim()
    }
    if(rest)out.push(rest)
    return out
  })
}
async function lineAudio(text:string,channel:Channel,speed:number,signal:AbortSignal,progress?:Progress){
  signal.throwIfAborted()
  const line=pronounce(text)
  if(!/[a-zA-Z0-9]/.test(line))throw Error('The selected voice needs English narration. Edit the line and retry.')
  const key=channel+'|'+speed+'|'+line
  const hit=cache.get(key)
  if(hit)return hit
  let sound:Speech
  if(channel===main){
    sound=await neural(line,Math.min(1.33,Math.max(.78,speed/166)),signal,progress)
  }else{
    service??=loadCompact()
    const speech=await service
    signal.throwIfAborted()
    const wav=speech(line,speed)
    if(!wav||wav.byteLength<2200)throw Error('The local voice returned an empty line.')
    sound={hz:new DataView(wav).getUint32(24,true),samples:Float32Array.from(new Int16Array(wav,44),n=>n/32768)}
  }
  let start=0,end=sound.samples.length
  while(start<end&&Math.abs(sound.samples[start])<.0015)start++
  while(end>start&&Math.abs(sound.samples[end-1])<.0015)end--
  if(end<=start)throw Error('A voice segment was silent. Try a different sentence.')
  sound.samples=sound.samples.slice(Math.max(0,start-950),end+1600)
  if(cache.size>=90)cache.delete(cache.keys().next().value!)
  cache.set(key,sound)
  return sound
}
async function withVoice<T>(signal:AbortSignal,run:(channel:Channel)=>Promise<T>){
  signal.throwIfAborted()
  if(available()&&Date.now()>=retryAfter){
    try{return await run(main)}catch(e){
      signal.throwIfAborted()
      if(e instanceof RangeError)throw e
      retryAfter=Date.now()+60000
    }
  }
  // Start an entire take over if neural synthesis fails, never mix voices.
  return run(compact)
}

export async function synthesize(content:string,speed=154,signal=new AbortController().signal){
  return withVoice(signal,async channel=>{
    const parts:Speech[]=[]
    for(const text of phrases(content))parts.push(await lineAudio(text,channel,speed,signal))
    if(!parts.length)throw Error('Write the scene before sampling its voice.')
    const hz=parts[0].hz,pause=Math.round(hz*.21)
    const count=parts.reduce((sum,part)=>sum+part.samples.length+pause,0)
    const wav=new ArrayBuffer(44+count*2),header=new DataView(wav)
    const put=(pos:number,str:string)=>new Uint8Array(wav,pos,str.length).set(new TextEncoder().encode(str))
    put(0,'RIFF');header.setUint32(4,wav.byteLength-8,true);put(8,'WAVEfmt ')
    header.setUint32(16,16,true);header.setUint16(20,1,true);header.setUint16(22,1,true)
    header.setUint32(24,hz,true);header.setUint32(28,hz*2,true);header.setUint16(32,2,true)
    header.setUint16(34,16,true);put(36,'data');header.setUint32(40,count*2,true)
    const samples=new Int16Array(wav,44)
    let i=0
    for(const part of parts){
      for(const value of part.samples)samples[i++]=Math.round(Math.max(-1,Math.min(1,value))*32767)
      i+=pause
    }
    return wav
  })
}

type Reading=Speech&{index:number;captionText:string}
export async function narration(script:Scene[],progress:Progress,signal:AbortSignal){
  return withVoice(signal,async voice=>{
    const seconds=script.at(-1)!.endMs/1000
    const speak=async(speed:number)=>{
      const results:Reading[]=[]
      for(const [index,scene] of script.entries()){
        const caption=phrases(scene.captionText),spoken=phrases(scene.spokenText)
        const parts=caption.length===spoken.length?spoken:caption
        for(const [i,part] of parts.entries()){
          signal.throwIfAborted()
          progress(voice+' · Scene '+(index+1)+' of '+script.length+' · Line '+(i+1)+' of '+parts.length)
          await new Promise<void>(done=>setTimeout(done,0))
          const sound=await lineAudio(part,voice,speed,signal,progress)
          results.push({...sound,index,captionText:caption[i]})
        }
      }
      return results
    }
    const duration=(arr:Reading[])=>arr.reduce((n,l)=>n+l.samples.length/l.hz,0)
    const wordCount=script.reduce((sum,s)=>sum+s.spokenText.trim().split(/\s+/).length,0)
    const initialSpeed=voice===main?Math.max(136,Math.min(182,Math.round(wordCount*60/seconds*1.16))):154
    let lines=await speak(initialSpeed),total=duration(lines)
    const target=seconds-Math.min(seconds*.11,lines.length*.27+1.5)
    if(total>seconds*.985||total<seconds*.78){
      const speed=Math.min(209,Math.max(128,Math.round(initialSpeed*total/target)))
      if(Math.abs(speed-initialSpeed)>5){lines=await speak(speed);total=duration(lines)}
    }
    if(total>seconds*1.035)throw new RangeError('This script is too long for '+seconds+' seconds. Shorten a few sentences'+(seconds===60?' or try the two-minute version.':'.'))
    const samples=new Float32Array(rate*seconds),scenes:Scene[]=[]
    const cues:Array<Pick<Scene,'startMs'|'endMs'|'captionText'>>=[]
    // Leave a longer breath at chapter boundaries. Keep the original pitch
    // unless the reading exceeds the requested duration by a few percent.
    const gap=lines.map((l,i)=>l.index!==lines[i+1]?.index?1.85:/[?!]$/.test(l.captionText)?1.23:1)
    const unit=Math.max(0,seconds-total)/gap.reduce((a,b)=>a+b,0)
    let at=0,peak=0
    for(const [i,line] of lines.entries()){
      const {index,samples:source,hz,captionText}=line
      const until=i===lines.length-1?samples.length:Math.min(samples.length,at+Math.round(rate*(source.length/hz*Math.min(1,seconds/total)+gap[i]*unit)))
      const n=Math.min(until-at,Math.round(source.length*rate/hz))
      const pos=at+Math.max(0,Math.min(6800,Math.round((until-at-n)*.28)))
      for(let j=0;j<n;j++){
        const t=j*(source.length-1)/n,lo=Math.floor(t)
        const v=(source[lo]*(1-(t-lo))+source[lo+1]*(t-lo))*Math.min(1,j/120,(n-j)/160)
        samples[pos+j]=v
        peak=Math.max(peak,Math.abs(v))
      }
      const startMs=Math.round(at*1000/rate),endMs=Math.round(until*1000/rate)
      if(!scenes[index])scenes[index]={...script[index],startMs,endMs}
      else scenes[index].endMs=endMs
      cues.push({captionText,startMs,endMs})
      at=until
    }
    if(peak<.015||!Number.isFinite(peak))throw Error('The speech track is silent. Retry narration or choose the local renderer.')
    const gain=Math.min(2,.87/peak)
    for(let i=0;i<samples.length;i++)samples[i]*=gain
    return {samples,scenes,cues,voice}
  })
}
