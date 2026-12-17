import {useEffect,useRef} from 'react'
import {forms,sampleForm} from './forms'
import {meshPalette,pointLayer} from './pointLayer'

const {abs,min,max,sin,cos,sqrt,PI}=Math
const tau=2*PI
const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x)
const hold=4.4,exit=1.2
const cycle=[
  {name:'green',hue:145},{name:'blue',hue:214},{name:'violet',hue:271},
  {name:'red',hue:356},{name:'yellow',hue:51}
] as const

function seeded(){
  let seed=17671
  return ()=>{seed=(seed*16807)%2147483647;return seed/2147483647}
}

// The four supplied motion studies share a single projection. Displaced latitude
// lines form the sphere. Pointers drive a damped height field in front of it.
export default function Orb({paused}:{paused:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const freeze=useRef(paused)
  const wake=useRef<()=>void>(()=>{})
  useEffect(()=>{freeze.current=paused;wake.current()},[paused])
  useEffect(()=>{
    const el=canvas.current!,ctx=el.getContext('2d',{alpha:true})!
    if(!ctx)return
    const rnd=seeded()
    let burst=-20,w=0,h=0,r=0,raf=0,visible=true,px=0,py=0,tx=0,ty=0,then=0,time=0
    const control=el.parentElement!
    let layer:ReturnType<typeof pointLayer>,index=-1,carry=0,shown=false
    let startAlpha=0,form=0,startForm=0,alpha=0
    // The blossom tint is only the initial state. Colors and drawings wrap
    // independently, so the eighth click returns to the first drawing in violet.
    let tint=-1,hue=334,fromHue=hue,toHue=hue,palette=meshPalette(hue)
    const N=101,mid=(N-1)/2
    let wave=new Float32Array(N*N),next=new Float32Array(N*N)
    const velocity=new Float32Array(N*N)
    const motes=Array.from({length:1050},()=>{
      const ang=tau*rnd(),rad=0.81+rnd()**2*1.02
      return {x:rad*cos(ang)*1.11,y:rad*sin(ang)*.95,a:rnd()**2,d:rnd(),v:(rnd()-.5)*.035,k:(rnd()-.5)*.035,fx:0,fy:0}
    })
    const drawings:Float32Array[]=[]
    const position=new Float32Array(motes.length*2)
    const start=position.slice()
    const dots:number[]=[]
    for(let j=0;j<148;j++){
      const theta=(j+.5)/148*PI,seg=Math.floor(305*sin(theta))
      for(let i=0;i<seg;i++){
        const phi=(i+(j%2)/2)/seg*tau
        const x=sin(theta)*cos(phi),y=cos(theta),z=sin(theta)*sin(phi)
        const jitter=(rnd()-.5)*.006
        dots.push(x+jitter,y+jitter,z,4.2*x+2.8*y-1.2*z,3.7*z-3.1*y+1.7*x,7*y+3*z-2*x,rnd())
      }
    }
    const points=new Float32Array(dots)
    const chars=':.+*/|{}=#%&01;:'
    // Compute the next ripple on a fixed clock, independently of the display.
    function propagate(){
      for(let j=1;j<N-1;j++) for(let i=1;i<N-1;i++){
        const a=j*N+i,laplace=wave[a-1]+wave[a+1]+wave[a+N]+wave[a-N]-4*wave[a]
        velocity[a]=(velocity[a]+laplace*.4)*.94
        next[a]=max(-18,min(18,wave[a]+velocity[a]))
      }
      const swap=wave;wave=next;next=swap
    }
    function ripple(e:PointerEvent){
      if(freeze.current||!r)return
      const b=el.getBoundingClientRect(),x=(e.clientX-b.left-w*.5)/r,y=(e.clientY-b.top-h*.5)/r
      tx=x*.125;ty=y*.13
      const col=Math.round(mid+x*29),row=Math.round(mid+y*29)
      const click=e.type==='pointerdown'

      for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
        if(row+j<=0||row+j>=N-1||col+i<=0||col+i>=N-1)continue
        velocity[(row+j)*N+col+i]+=Math.exp(-(i*i+j*j)/5)*(click?18:1.9)
      }
      for(const p of motes) {
        const dx=p.x-x,dy=p.y-y,len=sqrt(dx*dx+dy*dy)+.001
        if(len<.48){const force=(.48-len)*(click?1.2:.11)/len;p.fx+=force*dx;p.fy+=force*dy}
      }
    }
    function morph(){
      index=(index+1)%forms.length
      tint=(tint+1)%cycle.length
      fromHue=hue
      // Follow the shortest hue arc, including when a click interrupts a fade.
      toHue=hue+((cycle[tint].hue-hue%360+540)%360-180)
      drawings[index]??=sampleForm(index,motes.length)
      // A second click starts at the exact position of the current animation.
      start.set(position)
      startForm=form;startAlpha=alpha
      burst=time-(freeze.current?1.2:0)
      shown=true
      control.setAttribute('aria-description',forms[index].name+' in '+cycle[tint].name)
      if(freeze.current&&w&&h)draw(0)
    }
    function away(){tx=ty=0}
    function satellite(x:number,y:number,s:number){
      ctx.save()
      ctx.translate(x,y)
      const glow=ctx.createRadialGradient(0,0,0,0,0,s*6)
      glow.addColorStop(0,palette.flare);glow.addColorStop(.19,palette.aura);glow.addColorStop(.5,palette.fringe);glow.addColorStop(1,palette.clear)
      ctx.fillStyle=glow;ctx.fillRect(-s*6,-s*6,s*12,s*12)
      ctx.fillStyle=palette.star;ctx.beginPath();ctx.arc(0,0,s,0,tau);ctx.fill()
      ctx.restore()
    }
    function orbit(angle:number,major:number,minor:number,start:number,front:boolean,alpha:number,speed:number){
      ctx.save()
      ctx.rotate(angle+py*.45)
      ctx.beginPath()
      ctx.ellipse(0,0,r*major,r*minor,0,front?0:PI,front?PI:tau)
      ctx.strokeStyle='rgba('+palette.orbit+','+alpha*(front?1:.58)+')';ctx.lineWidth=.75;ctx.stroke()
      const a=start+speed*time
      if((sin(a)>0)===front) satellite(r*major*cos(a),r*minor*sin(a),max(2.15,r*.015))
      ctx.restore()
    }
    function rings(front:boolean){
      orbit(-.51,1.58,.44,.94,front,.42,.088)
      orbit(-.54,1.48,.49,3.57,front,.23,.068)
      orbit(.81,1.38,.56,4.54,front,.26,-.06)
    }
    function draw(dt:number){
      ctx.clearRect(-w/2,-h/2,w,h)
      const follow=1-Math.exp(-3.7*dt),drag=Math.exp(-3.8*dt)
      px+=(tx-px)*follow;py+=(ty-py)*follow
      carry+=dt
      while(carry>=1/40){propagate();carry-=1/40}
      const a=time*.064+px+.35,b=py-.3+.1*sin(time*.11)
      const ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b)
      const roll=-.44,cr=cos(roll),sr=sin(roll)
      const base=max(.76,r/184)
      ctx.globalCompositeOperation='source-over'
      // A thin constellation of drifting dots from the creative portfolio.
      const age=time-burst
      if(hue!==toHue){
        hue=age>=.9?toHue:fromHue+(toHue-fromHue)*smooth(age/.9)
        palette=meshPalette(hue)
      }
      const active=shown&&age<hold+exit
      const leave=smooth((age-hold)/exit)
      const arrive=smooth(age/.87)
      form=active?(startForm+(1-startForm)*arrive)*(1-leave):0
      alpha=active?(startAlpha+(1-startAlpha)*smooth(age/.39))*(1-leave):0
      if(shown&&!active){
        shown=false
        control.setAttribute('aria-description',cycle[tint].name+' sphere')
      }
      const links=motes.slice(0,95)
      ctx.beginPath()
      for(let i=0;i<links.length;i++) for(let j=0;j<i;j++){
        const u=links[i],v=links[j],d=(u.x-v.x)**2+(u.y-v.y)**2
        if(d<.085){ctx.moveTo(u.x*r,u.y*r);ctx.lineTo(v.x*r,v.y*r)}
      }
      ctx.lineWidth=.6;ctx.strokeStyle=palette.links;ctx.stroke()
      ctx.font=(8*base)+'px monospace'
      for(let i=0;i<motes.length;i++){
        const p=motes[i]
        p.fx*=drag;p.fy*=drag
        if(i<95) {
          p.x+=p.v*dt*.56;p.y+=p.k*dt*.6
          if(abs(p.x)>1.52)p.v=-Math.sign(p.x)*abs(p.v)
          if(abs(p.y)>1.23)p.k=-Math.sign(p.y)*abs(p.k)
        }
        const u=p.x+sin(time*.3+p.a*16)*p.v*4+p.fx,v=p.y+cos(time*.4+p.d*10)*p.k*3+p.fy
        const x=u*r,y=v*r,taper=min(1,max(0,(w*.49-abs(x))/65),max(0,(h*.485-abs(y))/65))
        ctx.globalAlpha=taper*(p.a*.78+.07)
        ctx.fillStyle=i%3===0?palette.star:palette.dust
        const size=(.55+p.d**3*1.65)*base
        if(i%16===0)ctx.fillText(chars[Math.floor(p.d*chars.length)],x,y)
        else ctx.fillRect(x,y,size,size)
      }
      ctx.globalAlpha=1
      rings(false)
      const halo=ctx.createRadialGradient(0,0,0,0,0,r*1.38)
      halo.addColorStop(0,palette.core);halo.addColorStop(.54,palette.inner);halo.addColorStop(.76,palette.outer);halo.addColorStop(1,palette.clear)
      ctx.fillStyle=halo;ctx.fillRect(-r*1.4,-r*1.4,r*2.8,r*2.8)
      ctx.globalCompositeOperation='lighter'
      const ambient=1-.32*form
      ctx.globalAlpha=ambient*.75
      ctx.fillStyle=palette.glyph
      const sparse=r<120
      // Project a noise-deformed 3D shell. A second, loose population
      // scatters along its normals, with brighter ridges at grazing angles.
      for(let i=0;i<points.length;i+=7){
        if(sparse && i%3===0)continue
        const x=points[i],y=points[i+1],z=points[i+2],rand=points[i+6]
        const f=sin(points[i+3]+.34*time+sin(points[i+4]-.17*time)*1.35)
        const g=sin(points[i+4]-.225*time+f*.85)
        const k=cos(points[i+5]+.26*time+g*1.44)
        const q=.98+f*.088+g*.076+k*.05+sin(points[i+5]*2-time*.25)*.014
        const radius=q+(rand>.86?(rand-.90)*.72:0)
        const x1=ca*x+sa*z,z1=ca*z-sa*x
        const y1=cb*y-sb*z1,z2=sb*y+cb*z1
        const ux=(x1*cr-y1*sr)*radius,uy=(x1*sr+y1*cr)*radius
        const ix=Math.round(mid+ux*29),iy=Math.round(mid+uy*29),idx=iy*N+ix
        const surface=wave[idx]
        const x2=ux*r+(wave[idx-1]-wave[idx+1])*2.2,y2=uy*r+(wave[idx-N]-wave[idx+N])*2.2
        const edge=max(0,1-abs(z2)*2.15)
        const shine=.24+(.17*f+.18*g+.1*k)+edge*.5+.13*(rand-.35)-.1*uy+.155*cos(4*ux+3.5*uy+g+time*.21)
        let level=z2<-.04?shine*.35+.055:shine+.135
        level+=min(1,abs(surface)*.45)
        if(level<.065)continue
        const color=min(6,Math.floor(level*6.3))
        if(i%1155===0&&color>=2)ctx.fillText(chars[(i/7)%chars.length],x2,y2)
        else layer.light(x2,y2,base*(.58+.55*min(level,1)+.65*rand),palette.tones[color])
      }
      ctx.globalAlpha=ambient
      layer.draw(ctx)
      ctx.globalAlpha=1
      rings(true)
      // Move a second cloud from the halo to the selected drawing. Particle
      // delays stagger the arrival while the outline stays sharp at rest.
      if(active){
        ctx.save()
        ctx.globalCompositeOperation='source-over'
        const shade=ctx.createRadialGradient(0,0,0,0,0,r*1.04)
        shade.addColorStop(0,palette.shade);shade.addColorStop(.63,palette.veil);shade.addColorStop(1,palette.clear)
        ctx.globalAlpha=form;ctx.fillStyle=shade;ctx.fillRect(-r*1.05,-r*1.05,2.1*r,2.1*r)
        ctx.globalCompositeOperation='lighter'
        const target=drawings[index]
        const glow=sin(time*2.3)*.006+1
        for(let i=0;i<motes.length;i++){
          const p=motes[i],n=i*2
          const t=smooth((age-.13*p.d)/(.60+.16*p.a))
          const twist=4*t*(1-t)*(.13+.24*p.d)
          const x=target[n]*glow+p.v*1.15,y=target[n+1]*glow+p.k*1.15
          const ax=start[n]*(1-t)+x*t-start[n+1]*twist
          const ay=start[n+1]*(1-t)+y*t+start[n]*twist
          const release=smooth((age-hold-.16*p.d)/1.02)
          position[n]=ax*(1-release)+p.x*release
          position[n+1]=ay*(1-release)+p.y*release
          const size=(1.5+p.d)*base
          ctx.fillStyle=i%8?palette.figure:palette.spark
          ctx.globalAlpha=(.47+.48*p.a)*alpha
          ctx.fillRect(position[n]*r-size/2,position[n+1]*r-size/2,size,size)
        }
        ctx.restore()
      }else{
        for(let i=0;i<motes.length;i++) {
          position[i*2]=motes[i].x;position[i*2+1]=motes[i].y
        }
      }
      ctx.globalCompositeOperation='source-over'
      // A few precision marks, always anchored to the projection.
      for(const [u,v] of [[-1.06,-.83],[1.12,.79],[-1.39,.46],[.8,-1.05]]){
        const x=u*r+px*25,y=v*r+py*25
        ctx.beginPath();ctx.moveTo(x-4,y);ctx.lineTo(x+4,y);ctx.moveTo(x,y-4);ctx.lineTo(x,y+4);ctx.lineWidth=1;ctx.strokeStyle=palette.marks;ctx.stroke()
      }
    }
    function resize(){
      w=el.clientWidth;h=el.clientHeight;r=min(w/3.27,h/2.69)
      const dpr=min(window.devicePixelRatio||1,2)
      el.width=w*dpr;el.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,w*dpr/2,h*dpr/2)
      if(w&&h){layer=pointLayer(r,dpr);draw(0)}
      sync()
    }
    function running(){return visible&&!document.hidden&&!freeze.current&&w>0&&h>0}
    function sync(){
      if(running()&&!raf){then=0;raf=requestAnimationFrame(frame)}
      else if(!running()&&raf){cancelAnimationFrame(raf);raf=0}
    }
    function frame(ms:number){
      raf=0
      if(!running())return
      const dt=then?min(.055,(ms-then)*.001):0
      then=ms;time+=dt;draw(dt)
      raf=requestAnimationFrame(frame)
    }
    wake.current=sync
    const resizeObserver=new ResizeObserver(resize)
    const viewObserver=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()})
    resizeObserver.observe(el);viewObserver.observe(el)
    el.addEventListener('pointermove',ripple);el.addEventListener('pointerdown',ripple);el.addEventListener('pointerleave',away)
    control.addEventListener('click',morph)
    document.addEventListener('visibilitychange',sync)
    resize()
    return ()=>{
      wake.current=()=>{}
      cancelAnimationFrame(raf);resizeObserver.disconnect();viewObserver.disconnect()
      document.removeEventListener('visibilitychange',sync)
      control.removeEventListener('click',morph)
      el.removeEventListener('pointermove',ripple);el.removeEventListener('pointerdown',ripple);el.removeEventListener('pointerleave',away)
    }
  },[])
  return <button type="button" className="mesh-control" aria-label="Morph particle mesh to the next shape">
    <canvas ref={canvas} className="orb" aria-hidden="true"/>
  </button>
}
