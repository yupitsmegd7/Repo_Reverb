"""Recreate the local English RosterTrim sample. No speech, text or keys are sent.

Requires Python 3.12, kokoro-onnx 0.6.1, soundfile and ffmpeg.
Use Kokoro-82M v1.0 from hexgrad (Apache-2.0) via thewh1teagle/kokoro-onnx (MIT).
Provide --model and --voices from its model-files-v1.0 release.
"""
import argparse
import hashlib
import html
import json
from pathlib import Path
import re
import subprocess
import numpy as np
import onnxruntime as rt
import soundfile as sf
from kokoro_onnx import Kokoro

RATE = 24000
# Keep questions lively and leave more space when comparing the two email addresses.
SPEEDS = ((.92, .94), (1.00, .97), (.95, .91, .92), (.88, .90, .95, .90, .91), (.90, .91, .93), (.92, .90))
BREAKS = ((1.1,), (.95,), (1., .77), (1., 1.14, 1.10, 1.3), (.85, 1.), (1.2,))
LONG_SPEEDS = (
    (.84, .80, .79, .81, .82), (.79, .81, .79, .83), (.81, .77, .78, .80, .77),
    (.83, .77, .80, .78, .79, .78, .79), (.84, .81, .82, .81, .82), (.79, .81, .80, .79)
)
LONG_BREAKS = (
    (.93, .40, 1.18, 1.06), (.92, 1.12, 1.04), (.80, 1.15, 1.03, .44),
    (.78, .67, 1.1, .89, 1.0, .41), (.81, 1.05, 1.17, 1.19), (.91, 1.13, .93)
)

def split(text,extended=False):
    if extended:
        return re.split(r'(?:(?<=[.?!])|(?<=an hour,)|(?<=to lowercase,)|(?<=by one,))\s+',text.strip())
    return re.split(r'(?<=[.?!])\s+',text.strip())

def stamp(ms,comma):
    return f'00:{ms//60000:02d}:{(ms//1000)%60:02d}{"," if comma else "."}{ms%1000:03d}'

def wrap(line):
    if len(line)>42:
        at=min((m.start() for m in re.finditer(r' ',line)),key=lambda n:abs(n-len(line)/2))
        line=line[:at]+'\n'+line[at+1:]
    return html.escape(line,quote=False)

def process(audio):
    # Transparent peak limiting, 70 Hz rumble filter and a small gain for speech.
    chain='highpass=f=70:p=2,volume=4.2dB,alimiter=limit=0.83:attack=5:release=70:level=false:latency=true'
    output=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-f','f32le','-ac','1','-ar',str(RATE),
        '-i','pipe:0','-af',chain,'-f','f32le','-ar',str(RATE),'-ac','1','pipe:1'],
        input=np.asarray(audio,'<f4').tobytes())
    data=np.frombuffer(output,dtype='<f4')
    assert len(data)==len(audio) and np.all(np.isfinite(data))
    return data

def synthesize(voice,text,speed):
    phonemes=voice.tokenizer.phonemize(text.replace('’',"'"),'en-us')
    phonemes=phonemes.replace('ˈɑːvə','ˈeɪvə').replace('ˌeɪs ɐ ænd','ˌeɪs ˈeɪ ænd').replace('ɾəl ɐ ænd','ɾəl ˈeɪ ænd')
    # "Duplicate" is an adjective before emails. "Use" is a verb here.
    phonemes=phonemes.replace('dˈuːplᵻkˌeɪt','dˈuːplɪkət').replace('jˈuːs nˈoʊd','jˈuːz nˈoʊd')
    # Articulate the command as two groups of spoken letters.
    phonemes=phonemes.replace('ˈɛm sˈiː aɪ','ˈɛm, sˈiː ˈaɪ')
    audio,rate=voice.create(phonemes,'af_heart',speed=speed,lang='en-us',is_phonemes=True)
    assert rate==RATE
    fade=np.linspace(0.,1.,round(rate*.008),dtype='float32')
    audio=audio.copy()
    audio[:len(fade)]*=fade
    audio[-len(fade):]*=fade[::-1]
    return audio

def checked(file,sha):
    with Path(file).open('rb') as stream:
        if hashlib.file_digest(stream,'sha256').hexdigest()!=sha:
            raise ValueError('Unexpected model file '+str(file))
    return str(file)

def record(scenes,output,model,voices):
    output.mkdir(parents=True,exist_ok=True)
    opt=rt.SessionOptions()
    opt.intra_op_num_threads=4
    opt.inter_op_num_threads=1
    opt.enable_cpu_mem_arena=False
    session=rt.InferenceSession(checked(model,'7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5'),opt,providers=['CPUExecutionProvider'])
    voice=Kokoro.from_session(session,checked(voices,'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d'))
    duration=scenes[-1]['endMs']
    if duration not in {60000,120000}:
        raise ValueError('Expected the one or two minute RosterTrim manuscript')
    extended=duration==120000
    pace,rests=(LONG_SPEEDS,LONG_BREAKS) if extended else (SPEEDS,BREAKS)
    mix=np.zeros(round(RATE*duration/1000),dtype=np.float32)
    cues=[]
    for i,(scene,speeds) in enumerate(zip(scenes,pace,strict=True)):
        start,end=[round(scene[k]*RATE/1000) for k in ('startMs','endMs')]
        spoken=split(scene['spokenText'],extended)
        words=split(scene['captionText'],extended)
        clips=[synthesize(voice,text,speed) for text,speed in zip(spoken,speeds,strict=True)]
        extra=end-start-sum(map(len,clips))
        if extra<round(.1*RATE*len(clips)):
            raise ValueError('Use a faster reading for scene '+str(i+1))
        weights=np.array([.58,*rests[i],.75])
        spaces=np.rint(weights*extra/weights.sum()).astype(int)
        pos=start+int(spaces[0])
        for clip,caption,rest in zip(clips,words,spaces[1:],strict=True):
            stop=pos+len(clip)
            mix[pos:stop]=clip
            cues.append({'sceneId':scene['id'],'text':caption,'startMs':round(pos*1000/RATE),
                         'endMs':round((stop+min(int(rest)//2,round(.12*RATE)))*1000/RATE)})
            pos=stop+int(rest)
        print(scene['id'],[round(len(c)/RATE,3) for c in clips], 'pauses',np.round(spaces/RATE,3),flush=True)
        assert abs(pos-end)<5
    mix=process(mix)
    sf.write(output/'speech.wav',mix,RATE,subtype='PCM_16')
    for i,scene in enumerate(scenes,1):
        start,end=[round(scene[k]*RATE/1000) for k in ('startMs','endMs')]
        sf.write(output/f'scene-{i:02}.wav',mix[start:end],RATE,subtype='PCM_16')
    for ext in ('vtt','srt'):
        headers=['WEBVTT',''] if ext=='vtt' else []
        for n,cue in enumerate(cues,1):
            begin,end=(stamp(cue[k],ext=='srt') for k in ('startMs','endMs'))
            headers.extend([str(n),begin+' --> '+end,wrap(cue['text']),''])
        (output/f'sample.{ext}').write_text('\n'.join(headers)+'\n',encoding='utf-8')
    (output/'cues.json').write_text(json.dumps(cues,indent=2)+'\n',encoding='utf-8')

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--sample',type=Path,default=Path('public/media/sample.json'))
    a.add_argument('--model',type=Path,default=Path('kokoro-v1.0.onnx'))
    a.add_argument('--voices',type=Path,default=Path('voices-v1.0.bin'))
    a.add_argument('--output',type=Path,default=Path('narration'))
    args=a.parse_args()
    record(json.loads(args.sample.read_text(encoding='utf-8')),args.output,args.model,args.voices)
