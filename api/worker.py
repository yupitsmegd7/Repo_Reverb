"""Claim a durable job, stream real progress, and atomically commit a checked result."""
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import sys
import time

from . import store
from .models import SECRET, Tour

WORKER_ID = secrets.token_hex(16)
ACTIVE = {"rendering", "analyzing"}


def heartbeat(db):
    db.execute("""INSERT INTO workers VALUES (?,?)
                  ON CONFLICT(id) DO UPDATE SET heartbeat=excluded.heartbeat""",
               (WORKER_ID, store.now()))


def sweep():
    when = store.now()
    with store.transaction(write=True) as db:
        heartbeat(db)
        db.execute("DELETE FROM workers WHERE heartbeat<?", (when - 600,))
        expired = [dict(r) for r in db.execute(
            "SELECT id,run_id FROM jobs WHERE expires_at<=? LIMIT 50", (when,))]
    for item in expired:
        store.remove(item["id"], item["run_id"])
        with store.transaction(write=True) as db:
            db.execute("DELETE FROM jobs WHERE id=? AND expires_at<=?", (item["id"], when))


def claim(hint=None):
    when = store.now()
    with store.transaction(write=True) as db:
        heartbeat(db)
        query = """SELECT * FROM jobs WHERE expires_at>? AND
                   (status='queued' OR (status IN ('rendering','analyzing') AND lease_until<?))
                   ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,created_at LIMIT 1"""
        job = db.one(query + (" FOR UPDATE SKIP LOCKED" if store.DSN else ""), (when, when, hint or ""))
        if not job:
            return None
        if job["attempt"] >= 3:
            db.event(job["id"], "failed", "Worker timed out repeatedly. Submit a new job.")
            return None
        run = secrets.token_hex(16)
        job_id = job["id"]
        db.execute("UPDATE jobs SET attempt=attempt+1,run_id=?,lease_until=? WHERE id=?", (run, when + 90, job_id))
        if job["kind"] == "renders":
            db.event(job_id, "rendering", "Checking narration and encoder")
        else:
            db.event(job_id, "analyzing", "Starting repository inspection")
        old_run = job["run_id"]
        current = db.lock(job_id)
    if old_run:
        store.remove(job_id, old_run)
    return current


def owns(row, run):
    return bool(row and row["status"] in ACTIVE and row["run_id"] == run and row["expires_at"] > store.now())


def progress(job, message=None, lease=90):
    with store.transaction(write=True) as db:
        row = db.lock(job["id"])
        if not owns(row, job["run_id"]):
            return False
        heartbeat(db)
        db.execute("UPDATE jobs SET lease_until=? WHERE id=?", (store.now() + lease, job["id"]))
        if message and message != row["message"]:
            db.event(job["id"], row["status"], message)
    return True


def command(job, folder):
    # Pass only the variables needed for local synthesis. No API or storage secrets.
    env = {name: os.environ[name] for name in (
        "PATH", "LANG", "SYSTEMROOT", "TOUR_MUSIC", "TOUR_VOICE",
        "KOKORO_MODEL", "KOKORO_VOICES", "KOKORO_VOICE", "TOUR_ALIGNER_DIR") if name in os.environ}
    env.update(PYTHONPATH=str(store.ROOT), PYTHONUTF8="1", OPENBLAS_NUM_THREADS="1",
               HOME=str(folder), TMPDIR=str(folder), TEMP=str(folder), TMP=str(folder))
    if job["kind"] == "tours":
        url = json.loads(job["payload"])["url"]
        return ["node", "--max-old-space-size=384", str(store.ROOT / "api/analyze.mjs"),
                url, "tour.json"], env, 90
    (folder / "payload.json").write_text(job["payload"], encoding="utf-8")
    return [sys.executable, "-P", "-m", "api.synthesize"], env, 900


def stop(process):
    if process.poll() is not None:
        return
    if os.name == "posix":
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    else:
        process.kill()
    process.wait()


def run_child(job, folder):
    args, env, limit = command(job, folder)
    start = time.monotonic()
    events = folder / "events.jsonl"
    error = ""
    with events.open("wb") as log, events.open("rb") as stream:
        proc = subprocess.Popen(args, cwd=folder, stdin=subprocess.DEVNULL, stdout=log,
                                stderr=subprocess.DEVNULL, env=env, start_new_session=(os.name == "posix"))
        try:
            while True:
                done = proc.poll() is not None
                for line in stream:
                    try:
                        event = json.loads(line.decode("utf-8"))
                    except (UnicodeError, ValueError):
                        continue
                    message = str(event.get("message") or event.get("error") or "")[:280].strip()
                    if not message or SECRET.search(message):
                        continue
                    if "error" in event:
                        error = message
                    elif not progress(job, message):
                        return "Cancelled"
                if done:
                    return "" if proc.returncode == 0 else (error or "Worker stopped unexpectedly. Check the runtime and retry.")
                if time.monotonic() - start > limit:
                    return "Time limit reached. Try a smaller repository or retry the video."
                if not progress(job):
                    return "Cancelled"
                time.sleep(0.75)
        finally:
            stop(proc)


def perform(job):
    job_id, run = job["id"], job["run_id"]
    folder = store.folder(job_id, run)
    keep = False
    failed = ""
    try:
        folder.mkdir(parents=True, mode=0o700)
        failed = run_child(job, folder)
        if failed or not progress(job, "Checking the export", 240):
            return
        document = None
        if job["kind"] == "tours":
            try:
                tour = Tour.model_validate_json((folder / "tour.json").read_bytes())
                document = tour.document()
            except ValueError:
                failed = "Source checks failed. The analysis could not be verified."
                return
        else:
            store.publish(job_id, run)
        with store.transaction(write=True) as db:
            row = db.lock(job_id)
            if not owns(row, run):
                return
            if document:
                db.save(job_id, row["revision"] + 1, document)
            db.event(job_id, "ready", "Tour ready" if document else "Video ready")
        keep = not document
    except FileNotFoundError:
        failed = "Missing worker executable or output file. Check Node, FFmpeg and voice setup."
    except Exception as exc:
        failed = f"{type(exc).__name__} while processing the job. Check worker storage and dependencies."
    finally:
        if failed:
            with store.transaction(write=True) as db:
                if owns(db.lock(job_id), run):
                    db.event(job_id, "failed", failed)
        if not keep:
            store.remove(job_id, run)
        elif store.BUCKET:
            shutil.rmtree(folder, ignore_errors=True)


def main():
    store.migrate()
    hint = None
    last_cleanup = 0
    while True:
        try:
            if time.monotonic() - last_cleanup > 30:
                sweep()
                last_cleanup = time.monotonic()
            job = claim(hint)
            if job:
                perform(job)
                hint = None
            else:
                hint = store.wait()
        except Exception as exc:
            print(f"Worker retry after {type(exc).__name__}", file=sys.stderr, flush=True)
            time.sleep(4)


if __name__ == "__main__":
    main()
