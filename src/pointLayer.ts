// Recompute the full lighting ramp once per hue change, outside the point loop.
// HSV keeps the glowing outlines saturated during transitions across the wheel.
export function meshPalette(hue:number){
  const h=((hue%360)+360)%360/60
  const rgb=(value:number,saturation:number)=>[5,3,1].map(n=>{
    const k=(n+h)%6
    return Math.round(value*(1-saturation*Math.max(0,Math.min(k,4-k,1))))
  })
  const ink=(value:number,saturation:number,opacity=1)=>'rgba('+rgb(value,saturation).join(',')+','+opacity+')'
  return {
    tones:[rgb(44,.69),rgb(77,.75),rgb(124,.79),rgb(163,.64),rgb(196,.49),rgb(232,.29),rgb(255,.08)],
    core:ink(10,.6),inner:ink(21,.71),outer:ink(55,.78,.53),clear:ink(56,.7,0),
    shade:ink(8,.62,.99),veil:ink(8,.62,.92),
    orbit:rgb(255,.43).join(','),flare:ink(255,.33),aura:ink(255,.58,.33),fringe:ink(255,.78,.085),
    star:ink(255,.18),links:ink(255,.48,.17),dust:ink(232,.58),glyph:ink(255,.48),
    figure:ink(255,.75),spark:ink(255,.12),marks:ink(255,.28,.54)
  }
}

// Accumulate the lights into one small, reusable bitmap. Fractional coverage
// keeps a dot moving smoothly across pixel boundaries without per-dot draw calls.
export function pointLayer(radius:number,ratio:number) {
  const el=document.createElement('canvas')
  const scale=Math.min(1.65,ratio)
  const mid=Math.ceil(radius*1.4*scale)
  const width=mid*2
  el.width=width;el.height=width
  const ctx=el.getContext('2d',{alpha:false})!
  const bitmap=ctx.createImageData(width,width)
  const pixels=bitmap.data
  function light(x:number,y:number,size:number,rgb:number[]){
    const left=x*scale+mid,top=y*scale+mid
    const right=left+size*scale,bottom=top+size*scale
    if(left<0||top<0||right>width||bottom>width)return
    for(let j=top|0;j<bottom;j++){
      const coverage=Math.min(j+1,bottom)-Math.max(j,top)
      let offset=4*(j*width+(left|0))
      for(let i=left|0;i<right;i++){
        const weight=coverage*(Math.min(i+1,right)-Math.max(i,left))
        pixels[offset]+=rgb[0]*weight
        pixels[offset+1]+=rgb[1]*weight
        pixels[offset+2]+=rgb[2]*weight
        pixels[offset+3]=255
        offset+=4
      }
    }
  }
  function draw(dest:CanvasRenderingContext2D){
    ctx.putImageData(bitmap,0,0)
    const side=mid/scale
    dest.drawImage(el,-side,-side,side*2,side*2)
    pixels.fill(0)
  }
  return {light,draw}
}
