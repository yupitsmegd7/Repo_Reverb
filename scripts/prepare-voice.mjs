// Make the pinned inference runtime and weights same-origin static assets.
// Only an actual request for new speech causes the browser to fetch them.
import { mkdir, copyFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const dest='public/neural/runtime'
await mkdir(dest,{recursive:true})
const ort='node_modules/onnxruntime-web/dist/'
for(const name of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs']){
  await copyFile(ort+name,dest+'/'+name)
}
await copyFile('node_modules/phonemizer/dist/phonemizer.js',dest+'/phonemizer.mjs')
const hash=createHash('sha256')
for(let n=0;n<6;n++){
  const file='node_modules/kokoro-q8-shards/kokoro-q8.part'+n+'.bin'
  hash.update(await readFile(file))
  await copyFile(file,dest+'/part'+n+'.bin')
}
if(hash.digest('hex')!=='fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478')throw Error('The Kokoro model failed its integrity check.')
