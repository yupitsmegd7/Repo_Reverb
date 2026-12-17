# Local video renderer

The sample uses six trusted motion templates and local English narration. An unmodified sample scene keeps its original artwork when another scene changes. Other scenes use the project name, title and supporting lines supplied by Video Studio. Templates draw plain text with Pillow. They never open repository files, load web pages or execute code from the project.

## Render a sample

Run the commands from the project root in a Python 3.11+ virtual environment. Install FFmpeg with ffprobe, libx264, AAC and Flite support, plus the DejaVu fonts. Debian provides these in the `ffmpeg` and `fonts-dejavu-core` packages. Inter and DM Mono are used when available in the renderer's system font directories.

```sh
python -m pip install -r api/requirements.txt
python -m renderer.render artifacts/sample-landscape
python -m renderer.render artifacts/sample-portrait --aspect portrait
python -m unittest -v renderer.test_render
```

Use a fresh output directory for each revision. To render an edit, copy `public/media/sample.json`, change both `spokenText` and `captionText` for the relevant line, and pass the copy with `--input edited.json`. Use `--project "Project name"` for another project. Supply exactly six scenes. Spoken text can spell out a command while captions preserve its literal spelling.

### One or two minutes

Set the first scene’s `startMs` to zero. Each subsequent scene should start at the previous scene’s `endMs`. Set the final `endMs` to `60000` or `120000`. The renderer measures the voice and adjusts intermediate boundaries to leave natural pauses. A legacy CLI script with no timestamps defaults to 60 seconds. A long talk should use the full two-minute timeline and a complete script for that length.

| Film length | Suggested words | Maximum spoken characters | Frames at 30 fps |
| --- | --- | --- | --- |
| 60 seconds | 110–130 | 2,200 | 1,800 |
| 120 seconds | 225–255 | 4,400 | 3,600 |

Each scene accepts up to 1,200 characters in each of `spokenText` and `captionText`. Character limits guard the input size. Pronunciation and punctuation also affect timing, so the worker can ask for shorter text if the recording would have to be rushed. Review `scenes.json` for the measured scene times and `video.vtt` for caption times.

The Python entry point `renderer.render.render(scenes, output_dir, aspect, project, progress)` takes the same JSON array and an optional callback for progress messages. It returns the absolute MP4 path. Rendering is CPU intensive. Queue it outside interactive requests.

## Artifacts

| File | Contents |
| --- | --- |
| `script.json`, `scenes.json` | Input text and the measured scene boundaries |
| `line-*.wav`, `speech.wav` | Isolated narration clips and the full 60- or 120-second mix |
| `cues.json` | Sentence timings, source clip names and verified word offsets where available |
| `video.vtt`, `video.srt`, `video.txt` | External captions and transcript |
| `poster.jpg`, `video.mp4`, `export.json` | First frame, seekable H.264/AAC file and inspection results |

Attach one external subtitle track to the player. The pictures have no embedded captions. FFmpeg checks the stream formats, the expected frame count at 30 fps, duration, orientation, audio energy for each caption and a decoded frame after every scene transition. A failed cut stays out of the final MP4 path.

## Voice options

The default `TOUR_VOICE=auto` selects Kokoro when its optional Python package and local files are available. It falls back to FFmpeg’s Flite RMS voice if the package or files are missing. No paid voice service is involved. All supplied model paths must point to trusted files placed on the worker by its operator.

For a local neural voice, install the optional runtime in your Python environment and supply licensed model files. Use absolute paths so an isolated worker can find them. For example, after placing the weights under `models/`, run the following commands from the repository root.

```sh
python -m pip install kokoro-onnx==0.6.1
export KOKORO_MODEL="$PWD/models/kokoro-v1.0.onnx"
export KOKORO_VOICES="$PWD/models/voices-v1.0.bin"
export KOKORO_VOICE=af_heart
export TOUR_VOICE=auto
python -m renderer.render artifacts/narrated-tour --input public/media/sample.json
```

- Set `TOUR_VOICE=flite` for a lightweight offline voice.
- Set `TOUR_VOICE=kokoro` to require the local model. Check `export.json` for the provider used by a successful render.
- Select another voice with `KOKORO_VOICE` if it exists in your voice file. The default is `af_heart`.
- On Windows, `TOUR_VOICE=windows` selects the System.Speech adapter. It records native word and character offsets. Use it only where the local PowerShell policy permits signed or local scripts. If a policy blocks it, use a permitted voice or another machine.
- To add optional word alignment, install `faster-whisper` and point `TOUR_ALIGNER_DIR` to an existing local model directory. The renderer keeps offsets only when recognized words agree with the caption. Otherwise it uses measured line boundaries.
- Set `TOUR_MUSIC=1` to mix in an original quiet chord progression.

Optional model files, PowerShell, and alternate language voices are outside the default build. If a requested provider cannot start or a script is too long for a natural reading, retain the last successful result, correct the configuration or shorten the script, and submit a new revision.
### Rebuild the sample audio

The two original RosterTrim readings use the US English `af_heart` voice from [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M), published by hexgrad with Apache-2.0 weights. [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) is the MIT-licensed Python inference wrapper. Its release provides the ONNX conversion and voice pack below. The model card records the provenance of the training data. These commands download the model once. Speech generation runs locally.

From the Repo Reverb source directory, use Python 3.12, Node 24, FFmpeg and a Bash-compatible shell. Keep the model files outside the project.

```sh
export AUDIO_DIR="$(mktemp -d)"
python -m venv "$AUDIO_DIR/env"
"$AUDIO_DIR/env/bin/python" -m pip install kokoro-onnx==0.6.1 soundfile==0.14.0 onnxruntime==1.32.0
base=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
curl -fL "$base/kokoro-v1.0.onnx" -o "$AUDIO_DIR/kokoro-v1.0.onnx"
curl -fL "$base/voices-v1.0.bin" -o "$AUDIO_DIR/voices-v1.0.bin"
node --input-type=module -e "import {sampleTour} from './src/analysis/index.ts';import {buildScenes} from './src/studio/script.ts';let t=sampleTour();console.log(JSON.stringify(buildScenes(t,t.targets[0],{videoLength:120},false)))" > "$AUDIO_DIR/longer.json"
"$AUDIO_DIR/env/bin/python" renderer/narrate_sample.py --sample public/media/sample.json --output "$AUDIO_DIR/short" --model "$AUDIO_DIR/kokoro-v1.0.onnx" --voices "$AUDIO_DIR/voices-v1.0.bin"
"$AUDIO_DIR/env/bin/python" renderer/narrate_sample.py --sample "$AUDIO_DIR/longer.json" --output "$AUDIO_DIR/extended" --model "$AUDIO_DIR/kokoro-v1.0.onnx" --voices "$AUDIO_DIR/voices-v1.0.bin"
```

Each output directory contains a mono 24 kHz PCM track (`speech.wav`), six individual scene recordings, measured `cues.json`, and subtitles in both VTT and SRT format. The script checks model hashes and uses custom pronunciation and pacing tuned to the bundled sample scripts. Adjust the per-sentence pacing when the original scripts change.
