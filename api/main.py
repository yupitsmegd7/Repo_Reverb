"""Optional session-private API. The web client also works without this service."""
import asyncio
from contextlib import asynccontextmanager
import hashlib
import hmac
import json
import os
import re
import secrets
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from . import store
from .models import Edit, Render, ScenePatch, Submission, safe_json

Kind = Literal["renders", "tours"]
ORIGINS = os.getenv("WEB_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")


@asynccontextmanager
async def lifespan(app):
    store.migrate()
    yield


app = FastAPI(title="Repo Reverb", lifespan=lifespan)


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.headers.get("origin") and request.headers["origin"] not in ORIGINS:
        return JSONResponse({"detail": "Unrecognized origin"}, 403)
    # A production reverse proxy can inject an operator-only key after authenticating users.
    gateway = os.getenv("GATEWAY_SECRET")
    if gateway and not hmac.compare_digest(gateway.encode(), request.headers.get("x-gateway-secret", "").encode()):
        return JSONResponse({"detail": "Gateway authentication required"}, 403)
    if request.method in {"PUT", "POST"}:
        size = request.headers.get("content-length", "")
        limit = 100_000 if request.url.path == "/renders" else 2_000_000
        if (not size.isdigit() or len(size) > 9 or int(size) > limit or "transfer-encoding" in request.headers):
            return JSONResponse({"detail": "Provide a bounded request with a valid content length"}, 413)
        if int(size) and not request.headers.get("content-type", "").startswith("application/json"):
            return JSONResponse({"detail": "Supply JSON"}, 415)
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


app.add_middleware(CORSMiddleware, allow_origins=ORIGINS,
                   allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "Last-Event-ID"],
                   allow_methods=["GET", "POST", "PUT", "DELETE"])


@app.exception_handler(RequestValidationError)
async def invalid(request, error):
    issue = error.errors()[0]
    field = ".".join(str(s) for s in issue["loc"][1:]) or "request"
    return JSONResponse({"detail": f"Invalid {field}. {issue['msg'][:180]}"}, 422)


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def status(job):
    return {key: job[key] for key in ("id", "status", "message", "revision")}


def authorized(db, kind, job_id, auth, *, lock=False):
    job = db.lock(job_id) if lock else db.one("SELECT * FROM jobs WHERE id=?", (job_id,))
    if (not job or job["kind"] != kind or job["expires_at"] <= store.now()
            or not auth.startswith("Bearer ") or not hmac.compare_digest(sha(auth[7:]), job["owner_hash"])):
        raise HTTPException(404, "Job unavailable or expired")
    return job


def create(kind, payload, key, document=None):
    # Idempotency is opt-in and scoped by an unguessable client secret, never by public URL alone.
    if key is not None and not re.fullmatch("[A-Za-z0-9_-]{32,128}", key):
        raise HTTPException(400, "Use a fresh random UUID as the idempotency key")
    unique = kind + ":" + (key or secrets.token_hex(32))
    job_id = sha("id:" + unique)[:32]
    token = sha("owner:" + unique)
    digest = sha("analysis-v1:" + payload + (document or ""))
    when = store.now()
    with store.transaction(write=True) as db:
        if store.DSN:
            db.execute("SELECT pg_advisory_xact_lock(57300583)")
        old = db.lock(job_id)
        if old:
            if old["digest"] != digest:
                raise HTTPException(409, "This key belongs to another revision")
            return {**status(old), "token": token}
        if db.one("SELECT count(*) AS n FROM jobs")["n"] >= store.MAX_RETAINED:
            raise HTTPException(429, "Storage limit reached. Delete old jobs or wait for expiry.")
        total = db.one("SELECT count(*) AS n FROM jobs WHERE status IN ('queued','analyzing','rendering')")["n"]
        if total >= store.MAX_ACTIVE:
            raise HTTPException(429, "Worker queue full. Please try again later.")
        db.execute("""INSERT INTO jobs(id,owner_hash,kind,digest,payload,status,message,created_at,expires_at)
                      VALUES(?,?,?,?,?,'queued','Queued',?,?)""",
                   (job_id, sha(token), kind, digest, payload, when, when + store.TTL))
        if document:
            db.save(job_id, 1, document)
            db.event(job_id, "ready", "Tour saved")
        else:
            db.event(job_id, "queued", "Waiting for a worker")
        result = status(db.lock(job_id))
    if not document:
        store.enqueue(job_id)
    return {**result, "token": token}


@app.get("/health")
def health():
    with store.transaction() as db:
        active = db.one("SELECT COUNT(*) AS n FROM workers WHERE heartbeat>?", (store.now()-60,))["n"]
    queue = "database"
    if store.REDIS:
        try:
            with store.redis() as client:
                if client.ping():
                    queue = "redis"
        except Exception:
            queue = "database fallback"
    return {"database": "postgresql" if store.DSN else "sqlite", "queue": queue, "workers": active,
            "storage": "s3" if store.BUCKET else "local"}


@app.post("/tours", status_code=202)
def new_tour(body: Submission, idempotency_key: str | None = Header(None)):
    if body.url:
        return create("tours", safe_json({"url": body.url}), idempotency_key)
    return create("tours", "{}", idempotency_key, body.tour.document())


@app.post("/renders", status_code=202)
def new_render(body: Render, idempotency_key: str | None = Header(None)):
    return create("renders", safe_json(body.model_dump()), idempotency_key)


@app.post("/renders/{job_id}/regenerate", status_code=202)
def regenerate(job_id: str, body: ScenePatch, authorization: str = Header(""),
               idempotency_key: str | None = Header(None)):
    """A revised cut always has a separate ticket. A failed edit leaves the previous file available."""
    with store.transaction() as db:
        old = authorized(db, "renders", job_id, authorization)
    payload = json.loads(old["payload"])
    target = next((s for s in payload["scenes"] if s["id"] == body.sceneId), None)
    if not target:
        raise HTTPException(404, "Unknown scene")
    target["spokenText"] = body.spokenText
    target["captionText"] = body.captionText or body.spokenText
    payload["revision"] += 1
    try:
        checked = Render.model_validate(payload)
    except ValueError:
        raise HTTPException(422, "Check the narration length and scene text") from None
    return create("renders", safe_json(checked.model_dump()), idempotency_key)


def read_document(db, job, revision=None):
    row = db.one("SELECT document FROM tour_revisions WHERE job_id=? AND revision=?",
                 (job["id"], revision or job["revision"]))
    if not row:
        raise HTTPException(404, "Revision unavailable")
    return json.loads(row["document"])


@app.get("/{kind}/{job_id}")
def get_job(kind: Kind, job_id: str, authorization: str = Header("")):
    with store.transaction() as db:
        job = authorized(db, kind, job_id, authorization)
        data = status(job)
        if kind == "tours" and job["revision"]:
            data["tour"] = read_document(db, job)
        return data


@app.get("/tours/{job_id}/evidence")
def evidence(job_id: str, revision: int | None = None, authorization: str = Header("")):
    with store.transaction() as db:
        job = authorized(db, "tours", job_id, authorization)
        return read_document(db, job, revision)["evidence"]


@app.get("/tours/{job_id}/revisions/{revision}")
def previous(job_id: str, revision: int, authorization: str = Header("")):
    with store.transaction() as db:
        return read_document(db, authorized(db, "tours", job_id, authorization), revision)


@app.put("/tours/{job_id}")
def edit(job_id: str, body: Edit, authorization: str = Header("")):
    with store.transaction(write=True) as db:
        job = authorized(db, "tours", job_id, authorization, lock=True)
        if job["revision"] != body.revision or job["status"] != "ready":
            raise HTTPException(409, "Retrieve the latest completed revision before editing")
        before = read_document(db, job)
        if (body.tour.sha, body.tour.url) != (before["sha"], before["url"]):
            raise HTTPException(409, "Create a new tour to change repository or commit")
        if job["revision"] >= 100:
            raise HTTPException(409, "Create a new tour to keep more revisions")
        db.save(job_id, body.revision + 1, body.tour.document())
        db.event(job_id, "ready", "Revision saved")
        return status(db.lock(job_id))


@app.post("/{kind}/{job_id}/retry", status_code=202)
def retry(kind: Kind, job_id: str, authorization: str = Header("")):
    with store.transaction(write=True) as db:
        job = authorized(db, kind, job_id, authorization, lock=True)
        if job["status"] not in ("failed", "cancelled") or job["payload"] == "{}":
            raise HTTPException(409, "Only failed or cancelled jobs can be retried")
        if job["attempt"] >= 3:
            raise HTTPException(409, "Retry limit reached. Correct the issue and submit a new job.")
        db.event(job_id, "queued", "Waiting to retry")
        result = status(db.lock(job_id))
    store.enqueue(job_id)
    return result


@app.post("/{kind}/{job_id}/cancel")
def cancel(kind: Kind, job_id: str, authorization: str = Header("")):
    with store.transaction(write=True) as db:
        job = authorized(db, kind, job_id, authorization, lock=True)
        if job["status"] in ("analyzing", "rendering", "queued"):
            db.event(job_id, "cancelled", "Cancelled by owner")
        return status(db.lock(job_id))


@app.delete("/{kind}/{job_id}")
def delete(kind: Kind, job_id: str, authorization: str = Header("")):
    with store.transaction(write=True) as db:
        job = authorized(db, kind, job_id, authorization, lock=True)
        db.execute("UPDATE jobs SET expires_at=0, status='cancelled', payload='{}' WHERE id=?", (job_id,))
        db.execute("DELETE FROM tour_revisions WHERE job_id=?", (job_id,))
    store.remove(job_id, job["run_id"])
    with store.transaction(write=True) as db:
        db.execute("DELETE FROM jobs WHERE id=?", (job_id,))
    return {"id": job_id, "status": "cancelled"}


@app.get("/{kind}/{job_id}/events")
def events(kind: Kind, job_id: str, authorization: str = Header(""), last_event_id: int = Header(0)):
    with store.transaction() as db:
        authorized(db, kind, job_id, authorization)

    def next_events(after):
        with store.transaction() as db:
            job = authorized(db, kind, job_id, authorization)
            rows = db.execute("SELECT seq,status,message FROM events WHERE job_id=? AND seq>? ORDER BY seq",
                              (job_id, after))
            return [dict(row) for row in rows], job["status"]

    async def stream():
        seq = last_event_id
        while True:
            try:
                rows, stage = await asyncio.to_thread(next_events, seq)
            except HTTPException:
                return
            for row in rows:
                seq = row["seq"]
                yield f"id: {seq}\ndata: {json.dumps(row)}\n\n"
            if stage in ("ready", "failed", "cancelled"):
                return
            if not rows:
                yield ": waiting\n\n"
            await asyncio.sleep(1)
    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"X-Accel-Buffering": "no"})


@app.get("/renders/{job_id}/{name}")
def download(job_id: str, name: str, authorization: str = Header("")):
    with store.transaction() as db:
        job = authorized(db, "renders", job_id, authorization)
    if name not in store.FILES or job["status"] != "ready":
        raise HTTPException(404, "Artifact unavailable")
    if store.BUCKET:
        stream = store.s3().get_object(Bucket=store.BUCKET, Key=f"{job_id}/{job['run_id']}/{name}")["Body"]

        def chunks():
            try:
                yield from stream.iter_chunks(256 * 1024)
            finally:
                stream.close()
        return StreamingResponse(chunks(), media_type=store.FILES[name])
    path = store.folder(job_id, job["run_id"]) / name
    if not path.is_file():
        raise HTTPException(404, "Artifact missing. Submit another render.")
    return FileResponse(path, media_type=store.FILES[name])
