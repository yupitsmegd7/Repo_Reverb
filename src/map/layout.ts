import type { Graph, Vertex, Link } from './graph'
export type Point = {x:number;y:number}
export type Box = Vertex & Point & {w:number;h:number;text:string[]}
export type Arrow = Link & Point & {d:string}
export type Scene = {width:number;height:number;boxes:Box[];arrows:Arrow[]}

export function wrapped(input:string, line=13, limit=2) {
  const lines:string[]=[]
  let s=input.replace(/\s+/g,' ').trim()
  while(s.length>line && lines.length<limit-1) {
    let split=s.lastIndexOf(' ',line)
    if(split<1 || (s.length-split-1>line && split<line/2)) {
      const sep=Math.max(s.lastIndexOf('/',line-1),s.lastIndexOf('.',line-1),s.lastIndexOf('-',line-1))
      split=sep>1 && s.length-sep-1<=line ? sep+1 : s.length<line+4 ? Math.ceil(s.length/2) : line
    }
    lines.push(s.slice(0,split).trim())
    s=s.slice(split).trim()
  }
  if(s || !lines.length) lines.push(s.length>line?s.slice(0,line-1)+'…':s)
  return lines
}

function box(v:Vertex,x:number,y:number,w=126,h=82):Box {
  const decision=v.kind==='decision'
  return {...v,x,y,w:decision?150:w,h:decision?106:h,text:wrapped(v.label,decision?9:Math.floor((w-14)/8.5))}
}

function connect(l:Link,a:Box,b:Box,vertical:boolean,offset=0,cx=0):Arrow {
  const s = Math.sign(vertical?b.y-a.y:b.x-a.x) || 1
  const x1=a.x+(vertical?offset:s*a.w/2), y1=a.y+(vertical?s*a.h/2:offset)
  const x2=b.x+(vertical?offset:-s*(b.w/2+3)), y2=b.y+(vertical?-s*(b.h/2+3):offset)
  const mx=(x1+x2)/2, my=(y1+y2)/2
  const d=vertical ? 'M'+x1+' '+y1+' C'+x1+' '+my+' '+x2+' '+my+' '+x2+' '+y2 :
    'M'+x1+' '+y1+' C'+mx+' '+y1+' '+mx+' '+y2+' '+x2+' '+y2
  const side = x1===x2 ? (offset<0?-1:1)*38 : (mx<cx ? -1 : 1)*(Math.abs(x1-x2)/2+28)
  return {...l,d,x:vertical?mx+side:mx,
    y:vertical?my:my+(offset>0?16:-16)}
}

export function layout(g:Graph,vertical=false):Scene {
  const ranks=[...new Set(g.nodes.map(n=>n.level))].sort((a,b)=>a-b)
  const groups=ranks.map(r=>g.nodes.filter(n=>n.level===r))
  const branch=Math.max(1,...groups.map(group=>group.length))
  const wide=!g.trace.length
  const pitch=wide?260:202
  const span=wide?192:158
  const height=vertical?Math.max(140,140+(ranks.length-1)*146):Math.max(204,138+(branch-1)*122)
  const width=vertical?Math.max(302,span*branch+6):Math.max(248,(ranks.length-1)*pitch+(wide?210:170))
  const boxes=groups.flatMap((group,i)=>group.map((v,j)=>{
    const offset=j-(group.length-1)/2
    const x=vertical?width/2+span*offset:width/2+(i-(ranks.length-1)/2)*pitch
    const y=vertical?70+i*146:height/2+122*offset
    return box(v,x,y,wide?164:126)
  }))
  const byId=new Map(boxes.map(b=>[b.id,b]))
  const arrows=g.links.map(l=>{
    const a=byId.get(l.from)!, b=byId.get(l.to)!
    const reverse=g.links.some(e=>l.to===e.from && l.from===e.to)
    const edge=connect(l,a,b,vertical,reverse?(l.from>l.to?18:-18):0,width/2)
    if(!vertical&&a.y!==b.y&&!reverse) {
      const end=Math.abs(a.y-height/2)>Math.abs(b.y-height/2)?a.y:b.y
      edge.y=end+(end<height/2?-16:16)
    }
    return edge
  })
  return {width,height,boxes,arrows}
}

// Render each connection separately in a dense export. Repeating shared endpoints
// avoids overlaps on cycles while preserving both directions and all source labels.
export function ledger(g:Graph):Scene {
  const boxes:Box[]=[]
  const arrows:Arrow[]=[]
  const touched=new Set<string>()
  let y=62
  for(const l of g.links) {
    const a=g.nodes.find(n=>n.id===l.from)!, b=g.nodes.find(n=>n.id===l.to)!
    const source=box(a,205,y,360), target=box(b,775,y,360)
    touched.add(a.id);touched.add(b.id)
    boxes.push(source,target)
    arrows.push(connect(l,source,target,false))
    y+=106
  }
  for(const v of g.nodes.filter(n=>!touched.has(n.id))) {
    boxes.push(box(v,490,y,360))
    y+=106
  }
  return {width:980,height:y,boxes,arrows}
}
