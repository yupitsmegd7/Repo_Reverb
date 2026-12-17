"""Render an isolated six-scene project to a seekable one- or two-minute H.264/AAC video."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import time

import numpy as np

from .frames import Frame
from .speech import child, pcm, record
from .timing import duration_seconds, script_limit


ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / 'public/media/sample.json'


def clean(text, limit):
    if not isinstance(text, str) or len(text) > limit:
        raise ValueError('Unexpected text field or length')
    return re.sub(r'[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]', ' ', text).strip()


def validate(records):
    if not isinstance(records, list) or len(records) != 6:
        raise ValueError('Provide six scenes.')
    result = []
    timed = any("startMs" in record or "endMs" in record for record in records)
    prev = 0
    for scene in records:
        safe = {key: clean(scene[key], n) for key, n in
                [('id',64), ('title',140), ('spokenText',1200), ('captionText',1200)]}
        if not all(safe.values()) or not re.fullmatch('[a-zA-Z0-9_:-]+', safe['id']):
            raise ValueError('All scenes need an identifier, a title, narration and captions.')
        if not isinstance(scene['lines'], list) or len(scene['lines']) > 12:
            raise ValueError('Each scene must have at most twelve lines of text.')
        safe['lines'] = [clean(line,300) for line in scene['lines']]
        safe['demoStepIds'] = [clean(i,256) for i in scene.get('demoStepIds', [])[:64]]
        if 'claimIds' in scene:
            safe['claimIds'] = [clean(i,256) for i in scene['claimIds'][:64]]
        if 'shot' in scene:
            safe['shot'] = clean(scene['shot'], 40)
        if timed:
            start, end = scene.get('startMs'), scene.get('endMs')
            if (type(start) is not int or type(end) is not int or not prev <= start < end
                    or (not result and start != 0)):
                raise ValueError('Supply an ordered timeline starting at zero.')
            safe.update(startMs=start, endMs=end)
            prev = end
        result.append(safe)
    # Older CLI scripts had no timing fields and always targeted one minute.
    seconds = duration_seconds(prev) if timed else 60
    limit = script_limit(seconds)
    if len({s['id'] for s in result}) != 6 or sum(len(s['spokenText']) for s in result) > limit:
        raise ValueError(f'Use distinct scene IDs and limit narration to {limit:,} characters.')
    return result


def encode(folder, scenes, aspect, project, fixture, progress):
    seconds = duration_seconds(scenes[-1]['endMs'])
    frame = Frame(aspect, project, scenes, fixture)
    frame.paint(0, 0).save(folder/'poster.jpg', quality=93, optimize=True)
    args = ['ffmpeg', '-v', 'error', '-nostdin', '-y',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{frame.w}x{frame.h}', '-r', '30',
            '-i', 'pipe:0', '-i', 'speech.wav', '-map', '0:v:0', '-map', '1:a:0',
            '-c:v', 'libx264', '-threads', '3', '-preset', 'veryfast', '-crf', '20',
            '-maxrate', '4400k', '-bufsize', '4000k', '-pix_fmt', 'yuv420p', '-g', '60',
            '-c:a', 'aac', '-b:a', '96k', '-ar', '48000', '-movflags', '+faststart', 'cut.mp4']
    with subprocess.Popen(args, cwd=folder, stdin=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            begin = time.monotonic()
            index = -1
            for i in range(30 * seconds):
                ms = round(i*1000/30)
                if index < 0 or ms >= scenes[index]['endMs']:
                    index += 1
                    progress(f'Rendering scene {index+1} of 6')
                if time.monotonic() - begin > 750:
                    raise TimeoutError('Rendering exceeded 750 seconds.')
                proc.stdin.write(frame.paint(index, ms).tobytes())
            proc.stdin.close()
            if proc.wait(timeout=60):
                raise RuntimeError(proc.stderr.read(800).decode(errors='replace'))
        except BaseException:
            proc.kill()
            raise


def inspect(folder, scenes, aspect, cues):
    seconds = duration_seconds(scenes[-1]['endMs'])
    path = folder/'cut.mp4'
    info = json.loads(child(['ffprobe', '-v', 'error', '-print_format', 'json',
                             '-show_format', '-show_streams', 'cut.mp4'], folder))
    video, audio = info['streams']
    size = [1080,1920] if aspect == 'portrait' else [1920,1080]
    if (video['codec_name'] != 'h264' or [video['width'],video['height']] != size
        or audio['codec_name'] != 'aac' or video['r_frame_rate'] != '30/1'
        or int(video['nb_frames']) != 30 * seconds or abs(float(info['format']['duration']) - seconds) > 1):
        raise RuntimeError('Unexpected output codec, size, frame count or duration.')
    samples = pcm(folder, ['-i','cut.mp4','-vn']).astype('f4')
    prev = 0
    for cue in cues:
        start, end = cue['startMs'], cue['endMs']
        if not (prev <= start < end <= seconds * 1000):
            raise RuntimeError('Caption verification failed.')
        segment = samples[24*start:24*end]
        if not len(segment) or np.sqrt(np.mean(segment**2)) < 35:
            raise RuntimeError('An audio segment is silent.')
        prev = end
    for s in scenes:
        raw = child(['ffmpeg','-nostdin','-loglevel','error','-threads','1','-ss',str(s['startMs']/1000 + .1),
                     '-i','cut.mp4','-frames:v','1','-vf','scale=180:180','-pix_fmt','gray',
                     '-f','rawvideo','pipe:1'], folder)
        if len(raw) != 32400 or max(raw) < 120:
            raise RuntimeError('Blank frame after a scene transition.')
    return {'dimensions': size, 'duration': float(info['format']['duration']),
            'frameCount': int(video['nb_frames']), 'video':'h264', 'audio':'aac',
            'bytes':path.stat().st_size, 'captionCount':len(cues)}


def render(scenes, output_dir, aspect='landscape', project='RosterTrim', progress=None):
    """Supply an isolated job directory. Regenerating creates a new job, never overwrites a good video."""
    if aspect not in ('landscape','portrait'):
        raise ValueError('Aspect must be landscape or portrait.')
    folder = Path(output_dir).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    if (folder/'video.mp4').exists():
        raise FileExistsError('Choose a fresh directory for the next revision.')
    progress = progress or (lambda message: None)
    project = clean(project, 150)
    scenes = validate(scenes)
    fixture = [False]*6
    if project == 'RosterTrim' and SAMPLE.is_file():
        reference = validate(json.loads(SAMPLE.read_text(encoding='utf-8')))
        fields = ('id','title','spokenText','captionText','lines','demoStepIds')
        fixture = [all(a[f] == b[f] for f in fields) for a,b in zip(scenes,reference)]
    (folder/'script.json').write_text(json.dumps(scenes, indent=2), encoding='utf-8')
    progress('Checking narration and video support')
    provider, cues = record(folder, scenes, all(fixture), progress)
    encode(folder, scenes, aspect, project, fixture, progress)
    progress('Checking picture, narration and captions')
    status = inspect(folder, scenes, aspect, cues)
    status.update(voice=provider, fixture=all(fixture), aspect=aspect, music=os.getenv('TOUR_MUSIC')=='1')
    (folder/'export.json').write_text(json.dumps(status, indent=2), encoding='utf-8')
    (folder/'cut.mp4').replace(folder/'video.mp4')
    return str(folder/'video.mp4')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--input', type=Path, default=SAMPLE, help='Six scene JSON array')
    parser.add_argument('--project', default='RosterTrim')
    parser.add_argument('--aspect', choices=('landscape','portrait'),default='landscape')
    args = parser.parse_args()
    print(render(json.loads(args.input.read_text(encoding='utf-8')), args.output, args.aspect,
                 args.project, lambda m: print(m, flush=True)))
