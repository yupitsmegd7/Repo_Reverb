"""Local narration and measured line cues. Text never enters a filter expression."""
import html
import json
import os
from pathlib import Path
import re
import subprocess
import textwrap
import wave

import numpy as np

from .timing import DURATIONS, duration_seconds


RATE = 24000
FRAME_MS = 1000 / 30


def duration(samples):
    return round(len(samples) * 1000 / RATE)


def write_wav(file, samples):
    with wave.open(str(file), 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(samples.astype('<i2').tobytes())


def child(args, cwd, data=None, timeout=30):
    result = subprocess.run(args, cwd=cwd, input=data, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout, check=False)
    if result.returncode:
        raise RuntimeError(f'{args[0]} failed: {result.stderr.decode(errors="replace")[-400:]}')
    return result.stdout


def pcm(folder, source, data=None):
    args = ['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1', *source,
            '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-t', str(max(DURATIONS) + 6), 'pipe:1']
    return np.frombuffer(child(args, folder, data), '<i2')


class Voice:
    """Only operator-supplied model and voice names are used."""
    def __init__(self):
        self.words = {}
        choice = os.getenv('TOUR_VOICE', 'auto')
        self.provider = 'flite' if choice == 'auto' else choice
        model, voices = os.getenv('KOKORO_MODEL'), os.getenv('KOKORO_VOICES')
        if choice == 'kokoro' or (choice == 'auto' and model and voices):
            try:
                if not (model and voices and Path(model).is_file() and Path(voices).is_file()):
                    raise FileNotFoundError('Set KOKORO_MODEL and KOKORO_VOICES to local files.')
                from kokoro_onnx import Kokoro
                import onnxruntime as ort
                # Limit per-job CPU usage and release working memory between lines.
                options = ort.SessionOptions()
                options.intra_op_num_threads = 4
                options.inter_op_num_threads = 1
                options.enable_cpu_mem_arena = False
                session = ort.InferenceSession(model, options, providers=['CPUExecutionProvider'])
                self.synth = Kokoro.from_session(session, voices)
                self.provider = 'kokoro'
            except (ImportError, OSError, RuntimeError, ValueError):
                if choice == 'kokoro':
                    raise
        elif self.provider not in ('flite', 'windows'):
            raise ValueError('Choose auto, flite, kokoro or windows for TOUR_VOICE.')

    def __call__(self, text, folder, stem):
        # Only spoken text is normalized. Keep the original caption spelling.
        text = text.replace('’', "'").replace('RosterTrim', 'Roster Trim')
        text = re.sub(r'\bnpm ci\b', 'N P M C I', text)
        text = re.sub(r'\b(?:npm|API|CSV|CLI|URL|SDK|AI|SQL)\b',
                      lambda found: ' '.join(found.group().upper()), text)
        if self.provider == 'kokoro':
            samples, rate = self.synth.create(text, voice=os.getenv('KOKORO_VOICE', 'af_heart'),
                                              speed=1.0, lang='en-us')
            audio = pcm(folder, ['-ar', str(rate), '-ac', '1', '-f', 'f32le', '-i', 'pipe:0'],
                        np.asarray(samples, '<f4').tobytes())
        else:
            (folder / 'speech.txt').write_text(text, encoding='utf-8')
            if self.provider == 'windows':
                child(['powershell.exe', '-NoProfile', '-NonInteractive', '-File',
                       str(Path(__file__).with_name('speak.ps1').resolve())], folder)
                audio = pcm(folder, ['-i', 'speech.wav'])
                (folder / 'speech.wav').unlink()
                (folder / 'words.json').replace(folder / (stem + '.words.json'))
            else:
                audio = pcm(folder, ['-f', 'lavfi', '-i', 'flite=textfile=speech.txt:voice=rms'])
            (folder / 'speech.txt').unlink()
        voiced = np.flatnonzero(np.abs(audio.astype('i4')) > 100)
        if not len(voiced):
            raise RuntimeError('No speech was detected. Check the configured local voice.')
        # Keep 35 ms of lead-in and 85 ms of release per spoken line.
        lead = max(0, int(voiced[0]) - 840)
        trimmed = audio[lead:voiced[-1] + 2040]
        if self.provider == 'windows':
            raw = json.loads((folder / (stem + '.words.json')).read_text(encoding='utf-8-sig'))
            self.words[stem] = [(w['word'], max(0, w['audioMs']-lead*1000/RATE)/max(1,duration(trimmed)))
                                for w in raw]
        return trimmed


def stamp(ms, comma=False):
    return f'00:{ms//60000:02}:{ms//1000%60:02}{"," if comma else "."}{ms%1000:03}'


def wrap_caption(text):
    if len(text) <= 42:
        return html.escape(text, quote=False)
    # Prefer a balanced two-line break. Keep unbroken tokens (e.g. paths) intact.
    choices = [m.start() for m in re.finditer(' ', text)]
    if choices and len(text) <= 90:
        at = min(choices, key=lambda n: abs(n - len(text)/2))
        wrapped = text[:at] + '\n' + text[at+1:]
    else:
        wrapped = textwrap.fill(text, 43, break_long_words=False)
    return html.escape(wrapped, quote=False)


def export(folder, scenes, cues):
    (folder / 'scenes.json').write_text(json.dumps(scenes, indent=2), encoding='utf-8')
    (folder / 'cues.json').write_text(json.dumps(cues, indent=2), encoding='utf-8')
    (folder / 'video.txt').write_text(
        '\n\n'.join(s['captionText'] for s in scenes) + '\n', encoding='utf-8')
    for ext in ('vtt', 'srt'):
        lines = ['WEBVTT', ''] if ext == 'vtt' else []
        for i, c in enumerate(cues, 1):
            begin, end = [stamp(c[k], ext == 'srt') for k in ('startMs', 'endMs')]
            lines += [str(i), f'{begin} --> {end}',
                      wrap_caption(c['text']), '']
        (folder / ('video.' + ext)).write_text('\n'.join(lines) + '\n', encoding='utf-8')


def split_lines(scene):
    split = lambda text: re.split(r'(?<=[.?!])\s+', text.strip())
    spoken, caption = split(scene['spokenText']), split(scene['captionText'])
    if len(caption) != len(spoken):
        return [(scene['spokenText'], scene['captionText'])]
    pairs = []
    for line, display in zip(spoken, caption):
        if line == display and len(line) > 80:
            frags = textwrap.wrap(line, width=72, break_long_words=False)
            pairs.extend(zip(frags, frags))
        else:
            pairs.append((line, display))
    if not 1 <= len(pairs) <= 24:
        raise ValueError('Use one to twenty-four spoken lines in each scene.')
    return pairs


def align(folder, native, cues):
    """Keep only matched words. The timed sentence is authoritative on a mismatch."""
    model = None
    path = os.getenv('TOUR_ALIGNER_DIR')
    if path and not native and Path(path).is_dir():
        try:
            from faster_whisper import WhisperModel
            model = WhisperModel(path, device='cpu', compute_type='int8', local_files_only=True)
        except (ImportError, OSError, RuntimeError, ValueError):
            return
    if not (native or model):
        return
    for cue in cues:
        audio = folder / cue['audio']
        start = cue['startMs']
        end = cue['endMs']
        if audio.stem in native:
            with wave.open(str(audio), 'rb') as wav:
                span = wav.getnframes() * 1000 / wav.getframerate()
            words = [(word, round(pos * span)) for word, pos in native[audio.stem]]
        elif model:
            try:
                segments, _ = model.transcribe(str(audio), language='en', beam_size=1,
                                               word_timestamps=True, condition_on_previous_text=False)
                words = [(w.word, round(w.start*1000)) for seg in segments for w in seg.words]
            except (OSError, RuntimeError, TypeError, ValueError):
                continue
        else:
            continue
        tokens = cue['text'].split()
        def letters(token):
            return re.sub(r'[^a-z0-9]', '', token.lower())
        if ([letters(word) for word, _ in words] == [letters(w) for w in tokens]
            and all(0 <= ms < end-start for _,ms in words)
            and all(a[1] < b[1] for a,b in zip(words,words[1:]))):
            cue['words'] = [{'text':token, 'startMs':start+ms} for token,(_,ms) in zip(tokens,words)]


def record(folder, scenes, sample, progress):
    seconds = duration_seconds(scenes[-1].get('endMs', 60000))
    target = seconds * 1000
    voice = Voice()
    progress(f'Preparing {seconds}s of narration with {voice.provider}')
    # Isolated working directory also contains the encoding and synthesis preflight.
    test = voice('Ready.', folder, 'check')
    child(['ffmpeg', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:d=0.2',
           '-ar', str(RATE), '-ac', '1', '-f', 's16le', '-i', 'pipe:0',
           '-t', '0.2', '-c:v', 'libx264', '-c:a', 'aac', '-f', 'null', '-'], folder, test.tobytes())
    voices = []
    lengths = []
    for i, scene in enumerate(scenes):
        progress(f'Recording scene {i+1} of 6')
        clips = []
        for j, (line, caption) in enumerate(split_lines(scene)):
            stem = f'line-{i+1:02}-{j+1:02}'
            audio = voice(line, folder, stem)
            clips.append([stem, caption, audio])
        voices.append(clips)
        lengths.append(sum(duration(c[2]) for c in clips) + 160 * len(clips) + 180)
    if sum(lengths) > 1.175 * target:
        raise ValueError(f'Too much narration for {seconds} seconds. Shorten the script and retry.')
    if sample and seconds == 60 and voice.provider == 'flite':
        cuts = [0, 5000, 12000, 23000, 42000, 53000, 60000]
    else:
        # Reassign durations after each edit. Reserve a two-second visual minimum.
        # Reserve enough room for short pauses in a scene with many brief lines.
        minimum = np.array([max(2000, 400 + len(c) * 150) for c in voices])
        weights = np.maximum(np.asarray(lengths) - minimum, 100)
        shares = minimum + (target - minimum.sum()) * weights / weights.sum()
        cuts = [0] + [round(round(ms / FRAME_MS) * FRAME_MS)
                      for ms in np.cumsum(shares)[:-1]] + [target]
    mix = np.zeros(seconds * RATE, dtype=np.float32)
    cues = []
    for i, (scene, clips) in enumerate(zip(scenes, voices)):
        start, end = cuts[i:i+2]
        scene.update(startMs=start, endMs=end)
        available = end - start
        length = sum(duration(c[2]) for c in clips)
        tempo = max(0.96, length / (available - 180 - 120 * len(clips)))
        if tempo > 1.22:
            raise ValueError(f'Shorten the narration in scene {i+1} and retry.')
        for c in clips:
            if abs(tempo - 1) > 0.018:
                c[2] = pcm(folder, ['-ar', str(RATE), '-ac', '1', '-f', 's16le', '-i', 'pipe:0',
                                   '-af', f'atempo={tempo:.6f}'], c[2].tobytes())
        gap = (available - sum(duration(c[2]) for c in clips)) / (len(clips) + 1)
        if gap < 15:
            raise ValueError(f'Voice overran scene {i+1}. Please shorten this scene.')
        pos = start + gap
        for stem, caption, audio in clips:
            begin = round(pos * RATE / 1000)
            mix[begin:begin+len(audio)] = audio
            write_wav(folder / (stem + '.wav'), audio)
            cues.append(dict(startMs=round(pos), endMs=round(pos + duration(audio) + min(120, gap/2)),
                             text=caption, sceneId=scene['id'], audio=stem + '.wav'))
            pos += duration(audio) + gap
    if os.getenv('TOUR_MUSIC') == '1':
        # Optional original sustained chords with slow attacks, well below the voice.
        chords = ((146.83,220,329.63), (130.81,196,293.66), (174.61,220,329.63))
        for j, chord in enumerate(chords * (seconds // 15)):
            t = np.arange(5*RATE)/RATE
            mix[j*5*RATE:(j+1)*5*RATE] += 115*np.sin(np.pi*t/5)**1.3 * sum(
                np.sin(2*np.pi*t*f) for f in chord)
    mix *= 28500 / np.max(np.abs(mix))
    write_wav(folder / 'speech.wav', mix)
    align(folder, voice.words, cues)
    export(folder, scenes, cues)
    return voice.provider, cues
