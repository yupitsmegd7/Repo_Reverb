// Each drawing lives in a 200-unit square centered on the mesh. Sample by
// path length once per drawing so curved strokes have the same particle density.
export const forms=[
  {name:'Code',path:'M-31 -36 L-74 0 -31 36 M15 -53 L-15 53 M31 -36 L74 0 31 36'},
  {name:'Rocket',path:'M-39 6 Q-4 -61 59 -59 Q61 4 -6 39 Z M-26 -15 Q-56 -19 -68 17 L-39 9 M15 26 Q19 56 -17 68 L-9 39 M-39 21 L-23 37 Q-33 57 -61 61 Q-57 32 -39 21 Z M6 -20 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M27 -54 Q32 -32 54 -27 M-59 -45 h16 m-8 -8 v16 M44 48 h12 m-6 -6 v12'},
  {name:'Heartbeat',path:'M0 64 C-14 51 -68 17 -68 -19 C-68 -61 -23 -71 0 -39 C23 -71 68 -61 68 -19 C68 17 14 51 0 64 Z M-46 1 H-22 L-12 -19 3 24 14 -7 21 1 H46'},
  {name:'Saturn',path:'M-49 2 A49 49 0 1 1 30 39 M-45 18 A49 49 0 0 0 30 39 M-48 3 C-102 38 -77 48 6 17 C90 -14 98 -43 38 -31 M-30 -38 Q-10 -32 22 -43 M-43 -23 Q-4 -21 34 -35 M-48 -6 Q4 -6 45 -19 M-63 -43 h16 m-8 -8 v16 M51 45 h16 m-8 -8 v16 M67 17 h8 m-4 -4 v8'},
  {name:'Cube',path:'M0 -72 62 -36 62 36 0 72 -62 36 -62 -36 Z M-62 -36 L0 0 62 -36 M0 0 V72 M-31 -54 L31 -18 31 18 0 36 -31 18 -31 -18 31 -54 M-62 0 L-31 18 M62 0 L31 18'},
  {name:'Butterfly',path:'M0 11 C-12 -21 -52 -65 -71 -53 C-85 -44 -65 9 -39 10 C-79 24 -47 82 -20 51 Q-4 33 0 11 C12 -21 52 -65 71 -53 C85 -44 65 9 39 10 C79 24 47 82 20 51 Q4 33 0 11 Z M0 9 Q-5 -26 -19 -31 M0 9 Q5 -26 19 -31 M-58 -36 Q-25 -18 -8 6 Q-42 7 -58 -36 M58 -36 Q25 -18 8 6 Q42 7 58 -36 M-8 12 Q-31 11 -36 40 Z M8 12 Q31 11 36 40 Z'},
  {name:'Git branch',path:'M-54 -48 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M-54 48 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M22 -39 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M-38 -32 V32 M38 -23 C38 32 -38 -5 -38 32'}
] as const

export function sampleForm(index:number,count:number){
  const pen=document.createElementNS('http://www.w3.org/2000/svg','path')
  pen.setAttribute('d',forms[index].path)
  const length=pen.getTotalLength()
  const data=new Float32Array(count*2)
  // A coprime stride distributes adjacent particles across the outline.
  for(let i=0;i<count;i++){
    const point=pen.getPointAtLength(length*((i*337)%count+.5)/count)
    data[i*2]=point.x/103
    data[i*2+1]=point.y/103
  }
  return data
}
