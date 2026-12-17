import { buildGraph, traced, unique, type Graph } from './graph.ts'
import { layout, ledger, wrapped } from './layout.ts'
import type { Target, Tour } from '../types'

function clean(s:string) {
  return s.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,' ').trim()
}
const xml=(s:string)=>clean(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
const plain=(s:string)=>clean(s).replace(/[^\p{L}\p{N} ._@/+\-(),?·–:]/gu,' ')
const refIds=(g:Graph)=>unique([...g.nodes,...g.links].flatMap(n=>n.evidence))
const evidence=(g:Graph)=>refIds(g).map((id,i)=>{
  const ref=g.sources.find(s=>s.id===id)!
  return '['+(i+1)+'] '+ref.path+' · L'+ref.startLine+'–'+ref.endLine
})

export function mermaid(g:Graph) {
  const ids=refIds(g)
  const index=(id:string)=>'N'+g.nodes.findIndex(n=>n.id===id)
  const notes=(ref:string[])=>ref.map(id=>ids.indexOf(id)+1).join(', ')
  const result=['%% '+plain(g.title)+' @ '+plain(g.commit),'%% '+plain(g.basis)+' / '+plain(g.context),
    '%% '+plain(g.legend)+'. Dotted lines mean inferred connections.','flowchart TD']
  for(const n of g.nodes) {
    const symbol=n.kind==='decision'?['{','}']:['[',']']
    result.push('  '+index(n.id)+symbol[0]+'"'+plain(n.label)+'"'+symbol[1])
    if(n.evidence.length) result.push('  %% '+index(n.id)+' sources '+notes(n.evidence))
  }
  for(const l of g.links) {
    result.push('  '+index(l.from)+(l.inferred?' -.->':' -->')+'|"'+plain(l.label)+'"| '+index(l.to))
    if(l.evidence.length) result.push('  %% Connection sources '+notes(l.evidence))
  }
  return [...result,'%% Evidence index',...evidence(g).map(e=>'%% '+plain(e))].join('\n')+'\n'
}

export function svgMap(g:Graph) {
  const scene=g.trace.length?layout(g):ledger(g)
  const activeLinks=traced(g).links.map(l=>l.id)
  const ids=refIds(g)
  const width=Math.max(scene.width+64,1050)
  const notes=evidence(g)
  const refs=(rr:string[])=>rr.map(id=>ids.indexOf(id)+1).join(', ')
  const mapping=g.nodes.flatMap((n,i)=>wrapped('N'+(i+1)+' / '+n.label+(n.members?.length?' · '+n.members.join(', '):'')+
    (n.evidence.length?' · sources '+refs(n.evidence):''),110,80))
  const connections=g.links.filter(l=>l.evidence.length).flatMap(l=>wrapped(
    'N'+(g.nodes.findIndex(n=>n.id===l.from)+1)+' '+l.label+' N'+(g.nodes.findIndex(n=>n.id===l.to)+1)+' · sources '+refs(l.evidence),110,80))
  const rows=[...mapping,...connections,'',...notes.flatMap(s=>wrapped(s,110,80))]
  const title=wrapped(g.title,54,5)
  const subtitle=[...wrapped('Commit '+g.commit+'   /   '+g.basis,109,5),...wrapped(g.context,109,20),
    g.legend+(g.links.some(l=>l.inferred)?' · Dashed lines are inferred.':' · Solid lines indicate source evidence.')]
  const top=62+title.length*37+subtitle.length*24
  const height=top+scene.height+118+rows.length*22
  let out='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+
    '<title>'+xml(g.title)+'</title><rect width="100%" height="100%" fill="#0a0c0e"/>'+
    '<defs><marker id="end" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#96ffcd"/></marker></defs>'
  const line=(s:string,x:number,y:number,size:number,color:string,center=false,mono=false)=>{
    out+='<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-family="'+(mono?'monospace':'Arial, sans-serif')+'" fill="'+color+'" text-anchor="'+(center?'middle':'start')+'">'+xml(s)+'</text>'
  }
  title.forEach((s,i)=>line(s,34,50+i*37,31,'#f5f6f5'))
  subtitle.forEach((s,i)=>line(s,34,49+title.length*37+i*24,14,i?'#c1c6cb':'#96ffcd',false,true))
  out+='<g transform="translate('+((width-scene.width)/2)+' '+top+')">'
  for(const a of scene.arrows) {
    const color=g.trace.length&&!activeLinks.includes(a.id)?'#637a72':'#96ffcd'
    out+='<path d="'+a.d+'" fill="none" stroke="'+color+'" stroke-width="2" marker-end="url(#end)"'+(a.inferred?' stroke-dasharray="6 5"':'')+'/>'
    line(a.label,a.x,a.y+4,13,'#96ffcd',true)
  }
  for(const b of scene.boxes) {
    const shape=b.kind==='decision'
      ? '<path d="M '+b.x+' '+(b.y-b.h/2)+' l '+b.w/2+' '+b.h/2+' l '+(-b.w/2)+' '+b.h/2+' l '+(-b.w/2)+' '+(-b.h/2)+' Z"'
      : '<rect x="'+(b.x-b.w/2)+'" y="'+(b.y-b.h/2)+'" width="'+b.w+'" height="'+b.h+'" rx="10"'
    const muted=g.trace.length&&!g.trace.includes(b.id)
    out+=shape+(muted?' fill="#141719" stroke="#59605d"/>':' fill="#12221c" stroke="#70c79f"/>')
    const id=g.nodes.findIndex(n=>n.id===b.id)+1
    line('N'+id,b.x,b.y-15,12,'#96ffcd',true,true)
    b.text.forEach((t,i)=>line(t,b.x,b.y+6+i*17,15,'#f5f6f5',true))
  }
  out+='</g>'
  line('Evidence index',34,top+scene.height+39,21,'#96ffcd')
  rows.forEach((s,i)=>line(s,34,top+scene.height+70+i*22,14,'#cad0d4',false,true))
  return out+'</svg>'
}
export const overviewMermaid=(tour:Tour,target:Target,alt=false)=>mermaid(buildGraph(tour,target,'flow',alt))
export const overviewSVG=(tour:Tour,target:Target,alt=false)=>svgMap(buildGraph(tour,target,'flow',alt))

const asBlob=(canvas:HTMLCanvasElement,type:string)=>new Promise<Blob>((resolve,reject)=>{
  canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image unavailable')),type,.97)
})

// The JPEG is embedded as a single bounded page, preserving the same layout as the SVG.
export function jpegPDF(jpg:Blob,width:number,height:number) {
  const bytes=new TextEncoder()
  const chunks:BlobPart[]=[]
  const offsets:number[]=[]
  let position=0
  const add=(s:string)=>{const a=bytes.encode(s); chunks.push(a);position+=a.byteLength}
  const begin=(n:number)=>{offsets[n]=position;add(n+' 0 obj\n')}
  const w=850, h=Math.round(w*height/width)
  add('%PDF-1.4\n')
  begin(1);add('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  begin(2);add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')
  begin(3);add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Map 4 0 R >> >> /Contents 5 0 R >>\nendobj\n')
  begin(4);add('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.size+' >>\nstream\n')
  chunks.push(jpg);position+=jpg.size;add('\nendstream\nendobj\n')
  const draw='q '+w+' 0 0 '+h+' 0 0 cm /Map Do Q\n'
  begin(5);add('<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream\nendobj\n')
  const table=position
  add('xref\n0 6\n0000000000 65535 f \n')
  for(let i=1;i<=5;i++) add(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+table+'\n%%EOF\n')
  return new Blob(chunks,{type:'application/pdf'})
}

export type Output='svg'|'png'|'pdf'|'mmd'
export async function saveMap(g:Graph,format:Output) {
  const source=format==='mmd'?new Blob([mermaid(g)],{type:'text/plain;charset=utf-8'}):new Blob([svgMap(g)],{type:'image/svg+xml;charset=utf-8'})
  let file=source
  if(format==='png'||format==='pdf') {
    const image=new Image()
    const url=URL.createObjectURL(source)
    try {
      image.src=url
      await image.decode()
      const scale=Math.min(3,14500/image.height,Math.sqrt(24000000/(image.width*image.height)))
      const canvas=document.createElement('canvas')
      canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale)
      const ctx=canvas.getContext('2d')
      if(!ctx) throw new Error('No drawing context')
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      file=format==='png'?await asBlob(canvas,'image/png'):jpegPDF(await asBlob(canvas,'image/jpeg'),canvas.width,canvas.height)
    } finally { URL.revokeObjectURL(url) }
  }
  const url=URL.createObjectURL(file)
  const link=document.createElement('a')
  link.href=url;link.download=g.title.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+g.commit.slice(0,7).replace(/[^a-zA-Z0-9]/g,'')+'.'+format
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
