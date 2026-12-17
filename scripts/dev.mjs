import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
const flags=process.argv.slice(2).filter(s=>s!=='--strictPort').map(s=>s==='--host'?'--hostname':s)
const next=createRequire(import.meta.url).resolve('next/dist/bin/next')
const dev=spawn(process.execPath,[next,'dev','--webpack',...flags],{stdio:'inherit'})
for (const s of ['SIGINT','SIGTERM']) process.on(s,()=>dev.kill(s))
dev.on('exit',c=>process.exitCode=c??0)
