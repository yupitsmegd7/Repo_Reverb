"""All tests use disposable SQLite storage. Opt in to a genuine FFmpeg render separately."""
import copy
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import store, worker
from api.main import app


def auth(info):
    return {"Authorization": f"Bearer {info['token']}"}


class TestService(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        sandbox = patch.multiple(store, STATE=Path(folder.name), DSN="", REDIS="", BUCKET="")
        sandbox.start()
        self.addCleanup(sandbox.stop)
        env = patch.dict(os.environ, GATEWAY_SECRET="", TOUR_VOICE="flite")
        env.start()
        self.addCleanup(env.stop)
        self.client = self.enterContext(TestClient(app))
        self.video = {"project": "RosterTrim", "aspect": "landscape",
                      "scenes": json.loads((store.ROOT / "public/media/sample.json").read_text(encoding="utf-8"))}

    def test_job_ownership_and_lifecycle(self):
        key = {"Idempotency-Key": secrets.token_hex(32)}
        info = self.client.post("/renders", json=self.video, headers=key).json()
        self.assertEqual(info["status"], "queued")
        with patch.object(store, "MAX_RETAINED", 1):
            self.assertEqual(self.client.post("/renders", json=self.video).status_code, 429)
        self.assertEqual(self.client.post("/renders", json=self.video, headers=key).json(), info)
        self.video["aspect"] = "portrait"
        self.assertEqual(self.client.post("/renders", json=self.video, headers=key).status_code, 409)
        path = "/renders/" + info["id"]
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.get(path, headers=auth(info)).json()["status"], "queued")
        self.assertEqual(self.client.delete(path, headers={"Authorization": "Bearer wrong"}).status_code, 404)
        job = worker.claim()
        self.assertIsNone(worker.claim())
        self.assertTrue(worker.progress(job, "Rendering scene 1 of 6"))
        result = self.client.post(path + "/cancel", headers=auth(info))
        self.assertEqual(result.json()["status"], "cancelled")
        self.assertFalse(worker.progress(job, "Rendering scene 2 of 6"))
        self.assertIn("Rendering scene 1 of 6", self.client.get(path + "/events", headers=auth(info)).text)
        self.assertEqual(self.client.post(path + "/retry", headers=auth(info)).status_code, 202)
        self.assertNotEqual(job["run_id"], worker.claim()["run_id"])
        self.assertEqual(self.client.delete(path, headers=auth(info)).status_code, 200)
        self.assertEqual(self.client.get(path, headers=auth(info)).status_code, 404)

    def test_url_timing_and_secrets(self):
        for url in ["http://github.com/a/b", "https://user:pass@github.com/a/b",
                    "https://github.com.fake/a/b", "https://github.com/a/b/tree/../x",
                    "https://github.com/user/repo?auth_token=secret", "file:///etc/passwd"]:
            r = self.client.post("/tours", json={"url": url})
            self.assertEqual(r.status_code, 422, url)
            self.assertNotIn(url, r.text)
        self.assertEqual(self.client.post("/tours", json={"url": "github.com/a/b/tree/fix/feature"}).status_code, 202)
        invalid = copy.deepcopy(self.video)
        invalid["scenes"][1]["startMs"] = 1
        self.assertEqual(self.client.post("/renders", json=invalid).status_code, 422)
        invalid = copy.deepcopy(self.video)
        invalid["scenes"][0]["captionText"] = "ghp_" + "A" * 37
        self.assertEqual(self.client.post("/renders", json=invalid).status_code, 422)
        self.assertEqual(self.client.post("/renders", json=self.video, headers={"Origin": "https://example.invalid"}).status_code, 403)

    def test_two_minute_scene_and_script_limits(self):
        def submit():
            return self.client.post("/renders", json=self.video).status_code

        scenes = self.video["scenes"]
        for scene in scenes:
            scene["spokenText"] = "x" * 400
        self.assertEqual(submit(), 422)  # Too much text for the short film.
        for scene in scenes:
            scene["startMs"] *= 2
            scene["endMs"] *= 2
        self.video["settings"] = {"videoLength": 120}
        scenes[0]["spokenText"] = "x" * 1200
        self.assertEqual(submit(), 202)
        for change in [{"videoLength": 60}, {"videoLength": 90}]:
            with patch.dict(self.video["settings"], change):
                self.assertEqual(submit(), 422)
        with patch.dict(scenes[0], {"spokenText": "x" * 1201}):
            self.assertEqual(submit(), 422)
        with patch.dict(scenes[5], {"endMs": 110000}):
            self.assertEqual(submit(), 422)
        for scene in scenes:
            scene["spokenText"] = "x" * 740
        self.assertEqual(submit(), 422)

    def test_expiry_and_recovery(self):
        info = self.client.post("/renders", json=self.video).json()
        attempt = worker.claim()
        folder = store.folder(info["id"], attempt["run_id"])
        folder.mkdir(parents=True)
        (folder / "unfinished").write_text("temporary")
        with store.transaction(write=True) as db:
            db.execute("UPDATE jobs SET lease_until=0")
        self.assertEqual(worker.claim()["attempt"], 2)
        self.assertFalse(folder.exists())
        with store.transaction(write=True) as db:
            db.execute("UPDATE jobs SET expires_at=0")
        worker.sweep()
        with store.transaction() as db:
            self.assertIsNone(db.one("SELECT * FROM jobs"))
            self.assertIsNone(db.one("SELECT * FROM events"))

    def test_worker_failure_is_visible(self):
        info = self.client.post("/renders", json=self.video).json()
        with patch.dict(os.environ, TOUR_VOICE="unsupported"):
            worker.perform(worker.claim())
        status = self.client.get("/renders/" + info["id"], headers=auth(info)).json()
        self.assertEqual(status["status"], "failed")
        self.assertIn("TOUR_VOICE", status["message"])

    def test_node_worker_with_mock_github(self):
        info = self.client.post("/tours", json={"url": "https://github.com/example/roster"}).json()
        command = worker.command

        def mock_fetch(job, folder):
            args, env, limit = command(job, folder)
            args[1:1] = ["--import", str(store.ROOT / "api/tests/mock-github.mjs")]
            return args, env, limit

        with patch.object(worker, "command", mock_fetch):
            worker.perform(worker.claim())
        response = self.client.get("/tours/" + info["id"], headers=auth(info)).json()
        self.assertEqual(response["status"], "ready", response["message"])
        tour = response["tour"]
        self.assertFalse(tour["sample"])
        self.assertGreater(tour["read"], 2)
        self.assertEqual(tour["sha"], "1" * 40)
        self.assertTrue(all(tour["sha"] in item["permalink"] for item in tour["evidence"]))

    def test_revise_scene(self):
        old = self.client.post("/renders", json=self.video).json()
        path = "/renders/" + old["id"]
        change = {"sceneId": "problem", "spokenText": "Should we send three confirmations?"}
        info = self.client.post(path + "/regenerate", headers=auth(old), json=change).json()
        self.assertNotEqual(info["id"], old["id"])
        with store.transaction() as db:
            revised = json.loads(db.one("SELECT payload FROM jobs WHERE id=?", (info["id"],))["payload"])
        self.assertEqual(revised["revision"], 1)
        self.assertEqual(revised["scenes"][0]["captionText"], change["spokenText"])
        self.assertEqual(revised["scenes"][1]["spokenText"], self.video["scenes"][1]["spokenText"])

    def test_tour_details_and_legacy_round_trip(self):
        target = {"id": "app", "name": "Example", "cwd": ".", "claims": [], "steps": [],
                  "dependencies": [], "setup": []}
        tour = {"id": "sample", "name": "Example", "owner": "sample", "sample": True,
                "url": "", "sha": "sample", "targets": [target], "evidence": [
                    {"id": "e1", "sha": "sample", "path": "README.md", "startLine": 1, "endLine": 1,
                     "permalink": "#source-e1", "excerpt": "Enable optional summaries with OPENAI_API_KEY."}]}

        def round_trip():
            info = self.client.post("/tours", json={"tour": tour}).json()
            saved = self.client.get("/tours/" + info["id"], headers=auth(info)).json()
            self.assertEqual(saved["tour"], tour)

        round_trip()
        block = {"title": "Summaries", "text": "The app can summarize notes.", "evidenceIds": ["e1"]}
        provider = {"name": "OpenAI", "status": "optional", "keys": ["OPENAI_API_KEY"],
                    "detail": "Enable summaries.", "evidenceIds": ["e1"]}
        ai = {"status": "optional", "summary": "Summaries are optional.", "providers": [provider],
              "evidenceIds": ["e1"]}
        target.update(overview=[block], ai=ai)
        round_trip()
        for item, field, bad in [(block, "evidenceIds", ["missing"]), (ai, "evidenceIds", ["missing"]),
                                 (provider, "evidenceIds", ["missing"]), (provider, "status", "maybe"),
                                 (ai, "status", "maybe"), (provider, "keys", ["OPENAI_API_KEY=value"])]:
            with self.subTest(field=field, bad=bad), patch.dict(item, {field: bad}):
                self.assertEqual(self.client.post("/tours", json={"tour": tour}).status_code, 422)

    def test_persist_real_analysis(self):
        code = "import {sampleTour} from './src/analysis/index.ts'; console.log(JSON.stringify(sampleTour()))"
        tour = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=store.ROOT))
        info = self.client.post("/tours", json={"tour": tour}).json()
        self.assertEqual(info["revision"], 1)
        path = "/tours/" + info["id"]
        self.assertEqual(self.client.get(path + "/evidence", headers=auth(info)).json(), tour["evidence"])
        updated = copy.deepcopy(tour)
        updated["targets"][0]["description"] = "A user edit."
        body = {"tour": updated, "revision": 1}
        self.assertEqual(self.client.put(path, headers=auth(info), json=body).json()["revision"], 2)
        self.assertEqual(self.client.put(path, headers=auth(info), json=body).status_code, 409)
        self.assertEqual(self.client.get(path + "/revisions/1", headers=auth(info)).json(), tour)
        self.assertEqual(self.client.get(path, headers=auth(info)).json()["tour"], updated)
        link = updated["targets"][0]["connections"][0]
        for ids in [["absent"] * 3, link["evidenceIds"][:2]]:
            with patch.dict(link, evidenceIds=ids):
                self.assertEqual(self.client.post("/tours", json={"tour": updated}).status_code, 422)
        updated["targets"][0]["steps"][0]["evidenceIds"] = ["absent"]
        self.assertEqual(self.client.post("/tours", json={"tour": updated}).status_code, 422)

    @unittest.skipUnless(os.getenv("TEST_FULL_RENDER") == "1", "Set TEST_FULL_RENDER=1 to encode the full minute")
    def test_render_and_download(self):
        info = self.client.post("/renders", json=self.video).json()
        worker.perform(worker.claim())
        path = "/renders/" + info["id"]
        state = self.client.get(path, headers=auth(info)).json()
        self.assertEqual(state["status"], "ready", state["message"])
        for file in store.FILES:
            self.assertEqual(self.client.get(path + "/" + file).status_code, 404)
            data = self.client.get(path + "/" + file, headers=auth(info))
            self.assertEqual(data.status_code, 200)
            self.assertGreater(len(data.content), 100)
        self.assertEqual(self.client.get(path + "/payload.json", headers=auth(info)).status_code, 404)
        self.assertEqual(self.client.get(path + "/video.mp4", headers={**auth(info), "Range": "bytes=0-100"}).status_code, 206)
        self.assertEqual(self.client.delete(path, headers=auth(info)).status_code, 200)
        self.assertFalse((store.STATE / "renders" / info["id"]).exists())
