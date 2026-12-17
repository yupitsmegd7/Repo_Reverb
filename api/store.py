"""Storage shared by the HTTP service and worker. No secrets in queue messages."""
from contextlib import contextmanager
import os
from pathlib import Path
import re
import shutil
import sqlite3
import time

ROOT = Path(__file__).resolve().parents[1]
STATE = Path(os.getenv("STATE_DIR", str(ROOT / "artifacts" / "worker"))).resolve()
DSN = os.getenv("DATABASE_URL", "")
REDIS = os.getenv("REDIS_URL", "")
BUCKET = os.getenv("S3_BUCKET", "")
TTL = int(os.getenv("JOB_TTL_SECONDS", "86400"))
MAX_ACTIVE = int(os.getenv("MAX_ACTIVE_JOBS", "12"))
MAX_RETAINED = int(os.getenv("MAX_RETAINED_JOBS", "200"))
FILES = {"video.mp4": "video/mp4", "video.srt": "application/x-subrip",
         "video.vtt": "text/vtt", "video.txt": "text/plain", "scenes.json": "application/json"}
QUEUE = "repo-tour:work:v1"


def now():
    return int(time.time())


class Database:
    """Short, explicit transactions. Every SQL value is a bound parameter."""
    def __init__(self, conn):
        self.conn = conn

    def execute(self, query, params=()):
        return self.conn.execute(query.replace("?", "%s") if DSN else query, params)

    def one(self, query, params=()):
        row = self.execute(query, params).fetchone()
        return dict(row) if row else None

    def lock(self, job_id):
        return self.one("SELECT * FROM jobs WHERE id=?" + (" FOR UPDATE" if DSN else ""), (job_id,))

    def event(self, job_id, status, message):
        # Callers hold a per-job lock or created the row in this transaction.
        self.execute("UPDATE jobs SET status=?,message=? WHERE id=?", (status, message, job_id))
        self.execute("""INSERT INTO events(job_id,seq,created_at,status,message)
                       SELECT ?,COALESCE(MAX(seq),0)+1,?,?,? FROM events WHERE job_id=?""",
                     (job_id, now(), status, message, job_id))

    def save(self, job_id, revision, document):
        self.execute("INSERT INTO tour_revisions VALUES (?,?,?,?)", (job_id, revision, now(), document))
        self.execute("UPDATE jobs SET revision=? WHERE id=?", (revision, job_id))


@contextmanager
def transaction(*, write=False):
    if DSN:
        import psycopg
        from psycopg.rows import dict_row
        conn = psycopg.connect(DSN, row_factory=dict_row, connect_timeout=4)
    else:
        STATE.mkdir(mode=0o700, exist_ok=True, parents=True)
        conn = sqlite3.connect(STATE / "queue.db", timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        if write:
            conn.execute("BEGIN IMMEDIATE")
    try:
        yield Database(conn)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def migrate():
    sql = (Path(__file__).parent / "migrations" / "001_tours.sql").read_text(encoding="utf-8")
    with transaction(write=True) as db:
        if DSN:
            db.execute("SELECT pg_advisory_xact_lock(57300582)")
        for statement in sql.split(";"):
            if statement.strip():
                db.execute(statement)


def redis():
    import redis as client
    return client.Redis.from_url(REDIS, socket_connect_timeout=2, socket_timeout=5, decode_responses=True)


def enqueue(job_id):
    """Redis expedites delivery. SQL leases recover even after lost or duplicate notifications."""
    if REDIS:
        try:
            with redis() as broker:
                broker.lpush(QUEUE, job_id)
        except Exception:
            pass  # The committed SQL outbox will be scanned within three seconds.


def wait():
    if REDIS:
        try:
            with redis() as broker:
                item = broker.brpop(QUEUE, timeout=3)
                return item[1] if item else None
        except Exception:
            pass
    time.sleep(1)
    return None


def folder(job_id, run_id):
    if not all(isinstance(s, str) and re.fullmatch("[a-f0-9]{32}", s) for s in [job_id, run_id]):
        raise ValueError("Invalid artifact id")
    return STATE / "renders" / job_id / run_id


def s3():
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url=os.getenv("S3_ENDPOINT") or None,
                        config=Config(connect_timeout=4, read_timeout=20, retries={"max_attempts": 2}))


def publish(job_id, run_id):
    root = folder(job_id, run_id)
    for name in FILES:
        item = root / name
        if item.is_symlink() or not item.is_file() or not 0 < item.stat().st_size < 60_000_000:
            raise ValueError("Renderer did not return a valid export")
    if BUCKET:
        storage = s3()
        for name, kind in FILES.items():
            storage.upload_file(str(root / name), BUCKET, f"{job_id}/{run_id}/{name}",
                                ExtraArgs={"ContentType": kind})


def remove(job_id, run_id):
    if not run_id:
        return
    dest = folder(job_id, run_id)
    if BUCKET:
        keys = [{"Key": f"{job_id}/{run_id}/{name}"} for name in FILES]
        result = s3().delete_objects(Bucket=BUCKET, Delete={"Objects": keys})
        if result.get("Errors"):
            raise OSError("Object store cleanup failed")
    shutil.rmtree(dest, ignore_errors=True)
    try:
        dest.parent.rmdir()
    except OSError:
        pass
