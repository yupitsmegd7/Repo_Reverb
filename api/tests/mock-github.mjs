// Loaded only by the isolated Python test. No network calls.
import { fixture } from '../../src/analysis/fixture.ts'

const files = Object.entries(fixture)
const revision = '1'.repeat(40)
const tree = 'a'.repeat(40)
const origin = 'https://api.github.com/repos/example/roster/'
const body = (value) => new Response(JSON.stringify(value), {headers:{'content-type':'application/json'}})
const digest = i => (i + 1).toString(16).padStart(40,'0')
globalThis.fetch = async (url, options) => {
  if (!url.startsWith(origin) || options.redirect !== 'error') throw new Error('Unexpected URL')
  const path = url.slice(origin.length)
  if (path === 'commits?sha=HEAD&per_page=1') return body([{sha:revision,commit:{tree:{sha:tree}}}])
  if (path === 'git/trees/' + tree + '?recursive=1') {
    return body({truncated:false,tree:files.map(([path,text],i)=>({
      type:'blob',mode:'100644',size:Buffer.byteLength(text),path,sha:digest(i)
    }))})
  }
  const i = files.findIndex((_,index) => path === 'git/blobs/' + digest(index))
  if (i < 0) throw new Error('Unexpected object')
  return body({sha:digest(i),encoding:'base64',content:Buffer.from(files[i][1]).toString('base64')})
}
