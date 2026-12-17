import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import { subtitles, toSrt, transcript, type Scene, type Cut, type Progress } from './script'
import { narration, rate } from './voice'

const fps = 30
const accent = '#ffc2dc'
const ink = '#faf6f4'
const muted = '#b8aeb5'
const font = 'Arial, sans-serif'
const mono = 'monospace'

function frameTemplate(width: number, height: number, project: string, scenes: Scene[]) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', {alpha:false})
  if (!context) throw new Error('Canvas is unavailable for this browser.')
  const ctx = context
  const w = width / 2, h = height / 2
  const portrait = w < h
  const durationMs = scenes.at(-1)!.endMs
  const pad = portrait ? 36 : 58
  const size = w - 2 * pad
  const backdrop = document.createElement('canvas')
  backdrop.width = width
  backdrop.height = height
  const bg = backdrop.getContext('2d')!
  bg.scale(2, 2)
  const shade = bg.createRadialGradient(w*.88, 30, 20, w*.88, 30, w*.87)
  shade.addColorStop(0,'#38202e')
  shade.addColorStop(.55,'#1c141a')
  shade.addColorStop(1,'#0c0b0d')
  bg.fillStyle = shade
  bg.fillRect(0, 0, w, h)
  bg.fillStyle = '#ffedf320'
  for (let x = 0; x <= w; x+=19) for (let y = 0; y <= h; y+=19) bg.fillRect(x,y,1,1)
  bg.fillStyle = accent
  for (let n = 0; n < 3; n++) {
    bg.beginPath()
    bg.arc(pad+4+n*9, 38-Math.abs(n-1)*6, 3.8, 0, Math.PI*2)
    bg.fill()
  }
  bg.font = '600 14px ' + mono
  bg.fillStyle = ink
  bg.fillText(project.slice(0, portrait ? 24 : 48), pad+39,40)
  bg.fillStyle = accent
  bg.textAlign = 'right'
  bg.font = '13px ' + mono
  bg.fillText('REPO REVERB',w-pad,40)
  bg.fillStyle = '#ffffff22'
  bg.fillRect(pad, 61, size, 1)
  ctx.scale(2,2)
  const wrap = (text: string, maxWidth: number, count: number) => {
    const lines: string[] = []
    let line = ''
    for (const ch of text.slice(0, 220)) {
      if (ctx.measureText(line + ch).width > maxWidth) {
        if (lines.length === count - 1) {
          line = line.slice(0, -2) + '…'
          break
        }
        const split = line.lastIndexOf(' ')
        if (split > line.length * .45) {
          lines.push(line.slice(0, split))
          line = line.slice(split+1)
        } else {
          lines.push(line)
          line = ''
        }
      }
      line += ch
    }
    if (line.trim()) lines.push(line)
    return lines
  }
  const ref = scenes.map(s => {
    ctx.font = '600 ' + (portrait ? 34 : 43) + 'px ' + font
    const headline = wrap(s.title, size, portrait ? 2 : 1)
    const lines = (s.lines.length ? s.lines : [s.captionText]).slice(0,4)
    const fontSize = portrait ? 21 : lines.length > 3 ? 19 : 23
    ctx.font = fontSize + 'px ' + mono
    const rows = lines.map(l => wrap(l, size - 89, portrait ? 3 : lines.length > 3 ? 2 : 2))
    return { headline, rows, fontSize }
  })

  function draw(ms: number, idx: number) {
    const s = scenes[idx]
    const { headline, rows, fontSize } = ref[idx]
    const pos = Math.min(1, (ms - s.startMs) / (s.endMs - s.startMs))
    const shown = Math.min(rows.length - 1, Math.floor(pos * rows.length))
    const reveal = 1 - Math.pow(1 - Math.min(1, (ms - s.startMs) / 550), 4)
    ctx.drawImage(backdrop,0,0,w,h)
    ctx.fillStyle = accent
    ctx.fillRect(pad,60,ms/durationMs*size,2.3)
    ctx.save()
    ctx.translate(0, (1-reveal)*11)
    ctx.globalAlpha = .8 + .2 * reveal
    ctx.font = 'bold 13px ' + mono
    ctx.fillStyle = accent
    ctx.fillText(['OVERVIEW', 'INPUT', 'MECHANISM', 'SIMULATED EXAMPLE', 'SETUP', 'TAKEAWAY'][idx], pad, portrait ? 134 : 106)
    ctx.fillStyle = ink
    ctx.font = '600 ' + (portrait ? 34 : 43) + 'px ' + font
    headline.forEach((line,i)=>ctx.fillText(line, pad, (portrait ? 192 : 163) + i*41))
    const head = portrait ? 260 : 192
    const space = (portrait ? 455 : 227) / rows.length
    rows.forEach((row,i)=>{
      const y = head + space * (i+.5)
      ctx.fillStyle = i === shown ? '#39242e' : '#1a161a'
      ctx.strokeStyle = i === shown ? '#d08fa9' : '#48373e'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(pad, y-space/2+3, size, space-6, 10)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = i === shown ? accent : '#907883'
      ctx.beginPath()
      ctx.arc(pad+27,y, i === shown ? 5.5 : 3.5, 0, 2*Math.PI)
      ctx.fill()
      ctx.font = fontSize + 'px ' + mono
      ctx.fillStyle = i === shown ? accent : i < shown ? ink : muted
      row.forEach((line,n)=>ctx.fillText(line,pad+53,y + fontSize*.33 + (n-(row.length-1)/2)*(fontSize+3)))
    })
    ctx.restore()
  }
  return { canvas, draw }
}

const pause = (ms: number) => new Promise<void>(r => setTimeout(r,ms))
export async function encode(project: string, script: Scene[], portrait: boolean, progress: Progress, signal: AbortSignal): Promise<Cut> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('This browser lacks WebCodecs. Use a recent desktop Chromium browser over HTTPS or configure the local rendering service.')
  }
  const width = portrait ? 1080 : 1920, height = portrait ? 1920 : 1080
  const vconf: VideoEncoderConfig = {codec:'avc1.420028', width, height, framerate:fps, bitrate:2200000, latencyMode:'realtime'}
  if (!(await VideoEncoder.isConfigSupported(vconf)).supported) {
    vconf.codec = 'vp09.00.40.08'
    if (!(await VideoEncoder.isConfigSupported(vconf)).supported) throw new Error('This browser has no compatible HD video encoder. Try the local rendering service.')
  }
  const aconf: AudioEncoderConfig = {codec:'mp4a.40.2', sampleRate:rate, numberOfChannels:1, bitrate:96000}
  if (!(await AudioEncoder.isConfigSupported(aconf)).supported) {
    aconf.codec = 'opus'
    if (!(await AudioEncoder.isConfigSupported(aconf)).supported) throw new Error('This browser has no supported audio encoder. Try the local rendering service.')
  }
  const audio = aconf.codec === 'opus' ? 'opus' : 'aac'
  const video = vconf.codec.startsWith('avc') ? 'avc' : 'vp9'
  signal.throwIfAborted()
  const { samples, scenes, cues, voice } = await narration(script, progress, signal)
  signal.throwIfAborted()
  const durationMs = scenes.at(-1)!.endMs
  const frameCount = Math.round(fps * durationMs / 1000)
  if (!frameCount || samples.length !== Math.round(rate * durationMs / 1000)) throw new Error('The narration and scene timings do not match. Regenerate the video.')
  const muxer = new Muxer({
    target: new ArrayBufferTarget(), fastStart:'in-memory', firstTimestampBehavior:'offset',
    video: { codec:video, width, height, frameRate:fps },
    audio: { codec:audio, sampleRate:rate, numberOfChannels:1 }
  })
  let failure: Error | undefined
  const error = (e: Error) => { failure = e }
  let audioN = 0, videoN = 0
  const sound = new AudioEncoder({output:(c,m)=>{try {muxer.addAudioChunk(c,m); audioN++} catch(e){ error(e as Error) }},error})
  const picture = new VideoEncoder({output:(c,m)=>{try {muxer.addVideoChunk(c,m); videoN++} catch(e){ error(e as Error) }},error})
  try {
    sound.configure(aconf)
    picture.configure(vconf)
    const verify = () => {signal.throwIfAborted(); if (failure) throw failure}
    progress('Encoding narration')
    for (let k = 0; k < samples.length; k+=rate/2) {
      verify()
      const chunk = samples.subarray(k,k+rate/2)
      const data = new AudioData({format:'f32', numberOfChannels:1, numberOfFrames:chunk.length, sampleRate:rate, timestamp:Math.round(k*1e6/rate), data:chunk})
      sound.encode(data)
      data.close()
      if (sound.encodeQueueSize > 10) await pause(3)
    }
    await sound.flush()
    verify()
    const { canvas, draw } = frameTemplate(width,height,project,scenes)
    let idx = 0
    const stamp = (i: number) => Math.round(i * 1e6 / fps)
    for (let i = 0; i < frameCount; i++) {
      verify()
      const ms = stamp(i) / 1000
      const start = i === 0 || ms >= scenes[idx].endMs
      while (idx < scenes.length-1 && ms >= scenes[idx].endMs) idx++
      if (start || i%fps === 0) progress('Rendering scene ' + (idx+1) + ' of ' + scenes.length + ' · ' + Math.floor(i / frameCount * 100) + '%')
      const began = Date.now()
      while (picture.encodeQueueSize > 3) {
        verify()
        if (Date.now()-began > 30000) throw new Error('The video encoder stalled. Keep this tab active and retry.')
        await pause(4)
      }
      draw(ms,idx)
      const frame = new VideoFrame(canvas, {timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
      picture.encode(frame,{keyFrame:start || i%(fps*2) === 0})
      frame.close()
      if (i % 12 === 0) await pause(0)
    }
    await picture.flush()
    verify()
    if (videoN < frameCount / fps || !audioN) throw new Error('The encoded file is missing its video or audio track.')
    progress('Finalizing MP4 · 100%')
    muxer.finalize()
    const blob = new Blob([muxer.target.buffer], {type:'video/mp4'})
    if (!blob.size) throw new Error('Video encoding yielded an empty file.')
    const vtt = subtitles(cues)
    return {
      src:URL.createObjectURL(blob), scenes, vtt, srt:toSrt(vtt), text:transcript(scenes),
      label:voice + ' · ' + (video === 'avc' ? 'H.264' : 'VP9') + ' / ' + audio.toUpperCase()
    }
  } finally {
    if (picture.state !== 'closed') picture.close()
    if (sound.state !== 'closed') sound.close()
  }
}
