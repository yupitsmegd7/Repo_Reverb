"""Exercise the shipped cuts and the re-timing path without re-encoding 3,600 frames."""
import json
import os
import wave
from unittest.mock import patch
from pathlib import Path
import re
import tempfile
import unittest

from .frames import Frame
from .render import SAMPLE, validate
from .speech import RATE, Voice, child, pcm, record, wrap_caption


class RenderChecks(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads(SAMPLE.read_text(encoding='utf-8'))
        self.folder = SAMPLE.parent

    def test_validation(self):
        self.assertEqual(6, len(validate(self.manifest)))
        self.manifest[2]['id'] = self.manifest[0]['id']
        with self.assertRaises(ValueError):
            validate(self.manifest)
        self.assertNotIn('<', wrap_caption('An untrusted string <script>abc</script>'))

    def test_long_script_validation(self):
        for scene in self.manifest:
            scene["spokenText"] = "a" * 500
        with self.assertRaisesRegex(ValueError, "2,200"):
            validate(self.manifest)
        for scene in self.manifest:
            scene["startMs"] *= 2
            scene["endMs"] *= 2
        self.assertEqual(validate(self.manifest)[-1]["endMs"], 120000)
        with patch.dict(self.manifest[-1], {"endMs": 116000}):
            with self.assertRaises(ValueError):
                validate(self.manifest)
        for scene in self.manifest:
            scene["spokenText"] = "a" * 750
        with self.assertRaisesRegex(ValueError, "4,400"):
            validate(self.manifest)

    def test_auto_selects_flite_when_model_is_missing(self):
        with patch.dict(os.environ, TOUR_VOICE="auto", KOKORO_MODEL="absent.onnx",
                        KOKORO_VOICES="absent.bin"):
            self.assertEqual(Voice().provider, "flite")
            os.environ["TOUR_VOICE"] = "kokoro"
            with self.assertRaises(FileNotFoundError):
                Voice()

    @patch.dict(os.environ, TOUR_VOICE="flite", TOUR_MUSIC="1", TOUR_ALIGNER_DIR="")
    def test_two_minute_mix_with_captions_and_music(self):
        for scene in self.manifest:
            scene["startMs"] *= 2
            scene["endMs"] *= 2
            for field in ("spokenText", "captionText"):
                scene[field] += " " + scene[field]
        scenes = validate(self.manifest)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            provider, cues = record(root, scenes, False, lambda msg: None)
            self.assertEqual(provider, "flite")
            with wave.open(str(root / "speech.wav")) as wav:
                self.assertEqual(wav.getnframes(), RATE * 120)
            self.assertEqual(scenes[-1]["endMs"], 120000)
            self.assertEqual({c["sceneId"] for c in cues}, {s["id"] for s in scenes})
            self.assertTrue(all(c["endMs"] <= d["startMs"] for c, d in zip(cues, cues[1:])))
            self.assertGreater(cues[-1]["endMs"], 110000)
            self.assertIn("00:01:", (root / "video.vtt").read_text())
            self.assertGreater(pcm(root, ["-i", "speech.wav"])[110 * RATE:].std(), 300)

    def test_caption_files(self):
        vtt = (self.folder/'sample.vtt').read_text(encoding='utf-8')
        srt = (self.folder/'sample.srt').read_text(encoding='utf-8')
        self.assertTrue(vtt.startswith('WEBVTT\n\n'))
        self.assertEqual(vtt.split('\n\n',1)[1], re.sub(r'(?<=\d),(?=\d{3})','.',srt))
        cues = re.findall(r'00:00:(\d+\.\d+) --> 00:00:(\d+\.\d+)',vtt)
        self.assertEqual(17,len(cues))
        prev = 0.
        for start, end in cues:
            self.assertLessEqual(prev,float(start))
            self.assertLess(float(start),float(end))
            prev = float(end)
        self.assertLessEqual(prev,60)
        self.assertEqual((self.folder/'sample.txt').read_text(encoding='utf-8').strip(),
                         '\n\n'.join(s['captionText'] for s in self.manifest))
        self.assertEqual(self.manifest[3]['demoStepIds'], ['read','normalize','decide','keep','skip','summary'])

    def test_movies(self):
        for file, size in [('sample.mp4',[1920,1080]),('portrait.mp4',[1080,1920])]:
            info = json.loads(child(['ffprobe','-v','error','-show_format','-show_streams','-of','json',file],
                                    self.folder))
            video, audio = info['streams']
            self.assertEqual([video['width'],video['height']],size)
            self.assertEqual(video['codec_name'],'h264')
            self.assertEqual(int(video['nb_frames']),1800)
            self.assertEqual(audio['codec_name'],'aac')
            self.assertAlmostEqual(float(info['format']['duration']),60,delta=1)
            samples = pcm(self.folder,['-i',file,'-vn'])
            for scene in self.manifest:
                a, b = scene['startMs'], scene['endMs']
                self.assertGreater(samples[24*a:24*b].std(),80)
                gray = child(['ffmpeg','-nostdin','-v','error','-ss',str((a+b)/2000),
                              '-i',file,'-frames:v','1','-vf','scale=180:180','-f','rawvideo',
                              '-pix_fmt','gray','pipe:1'],self.folder)
                self.assertEqual(len(gray),32400)
                self.assertGreater(max(gray),128)

    def test_edit_retimes_following_scenes(self):
        scenes = validate(self.manifest)
        scenes[0]['spokenText'] = scenes[0]['captionText'] = 'Count the signups.'
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            _, cues = record(root,scenes,False,lambda msg: None)
            self.assertNotEqual(scenes[1]['startMs'],5000)
            self.assertNotEqual(scenes[3]['startMs'],23000)
            self.assertEqual(scenes[-1]['endMs'],60000)
            self.assertTrue(all(c['endMs'] <= d['startMs'] for c,d in zip(cues,cues[1:])))
            for aspect in ('landscape','portrait'):
                frame = Frame(aspect,'Test <img/>',scenes,False)
                for i, s in enumerate(scenes):
                    image = frame.paint(i,s['startMs'])
                    self.assertEqual(image.size,(frame.w,frame.h))


if __name__ == '__main__':
    unittest.main()
