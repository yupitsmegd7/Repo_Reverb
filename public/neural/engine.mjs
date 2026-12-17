// English neural narration in a dedicated worker. No project text is sent
// across the network. The six weight files are fetched from this site.
import * as ort from './runtime/ort.wasm.min.mjs'
import {phonemize} from './runtime/phonemizer.mjs'
ort.env.wasm.numThreads=1
ort.env.wasm.wasmPaths=new URL('./runtime/',import.meta.url).href
ort.env.logLevel='error'

async function load(path){
  const response=await fetch(new URL(path,import.meta.url))
  if(!response.ok)throw Error('Unable to load voice component.')
  return response
}
async function setup(){
  const weights=new Uint8Array(92361116)
  let offset=0
  for(let step=0;step<6;step+=2){
    const pair=await Promise.all([step,step+1].map(async n=>
      new Uint8Array(await (await load('./runtime/part'+n+'.bin')).arrayBuffer())))
    for(const part of pair){weights.set(part,offset);offset+=part.length}
    self.postMessage({loaded:Math.round(100*offset/weights.length)})
  }
  if(offset!==weights.length)throw Error('Incomplete voice model.')
  const [model,voice,vocab]=await Promise.all([
    ort.InferenceSession.create(weights,{executionProviders:['wasm'],enableCpuMemArena:false}),
    load('./af_heart.bin').then(r=>r.arrayBuffer()).then(b=>new Float32Array(b)),
    load('./phonemes.json').then(r=>r.json())
  ])
  if(voice.length!==510*256)throw Error('Invalid voice data.')
  return {model,voice,vocab}
}
async function read(text,pace){
  const {model,voice,vocab}=await ready
  const tokens=[]
  // Restore punctuation between phonetic clauses so the model hears the
  // difference between a question, a list, and a sentence ending.
  for(const piece of text.split(/([,!.?;:—…]+\s*|\s+[-–]\s+)/)){
    if(!piece)continue
    if(/^[,!.?;:—…]+$/.test(piece.trim())){tokens.push(piece.trim()[0]);continue}
    if(!piece.trim()||/^[-–]$/.test(piece.trim())){tokens.push(',');continue}
    const parts=await phonemize(piece.trim(),'en-us')
    if(tokens.length)tokens.push(' ')
    tokens.push(...parts.join(' ').replace(/tʃ/g,'ʧ').replace(/dʒ/g,'ʤ').replace(/r/g,'ɹ').replace(/ɬ/g,'l').replace(/ɚ/g,'əɹ').replace(/eɪ/g,'A').replace(/aɪ/g,'I').replace(/ɔɪ/g,'Y').replace(/aʊ/g,'W').replace(/oʊ/g,'O').replace(/əʊ/g,'Q').replace(/g/g,'ɡ'))
  }
  const seq=tokens.map(x=>vocab[x]).filter(n=>n!=null)
  if(seq.length<1||seq.length>510)throw Error('Split the reading into shorter phrases.')
  const inputs=new ort.Tensor('int64',BigInt64Array.from([0,...seq,0],BigInt),[1,seq.length+2])
  const style=new ort.Tensor('float32',voice.slice((seq.length-1)*256,seq.length*256),[1,256])
  const speed=new ort.Tensor('float32',new Float32Array([pace]),[1])
  const result=await model.run({input_ids:inputs,style,speed})
  const samples=result[model.outputNames[0]].data.slice()
  if(samples.length<1000||!Number.isFinite(samples[Math.floor(samples.length/2)]))throw Error('Empty recording')
  return samples
}
let ready
let queue=Promise.resolve()
self.onmessage=({data:{id,text,pace}})=>{
  queue=queue.then(async()=>{
    ready??=setup()
    const audio=await read(text,pace)
    self.postMessage({id,audio},[audio.buffer])
  }).catch(error=>self.postMessage({id,error:String(error.message)}))
}
