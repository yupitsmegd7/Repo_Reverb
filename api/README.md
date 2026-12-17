# Local API and render worker

The published static app can use its bundled sample and browser-side tools without a server. Enable this service for durable jobs, local FFmpeg narration, revision history, or server-side public GitHub reads. A configured worker receives the submitted URL and scene text. No paid video or language model account is needed.

## Start locally with Docker Compose

Use Node.js 24 and Docker Compose v2. From the project root, run these commands in a POSIX shell. The first command creates a new local environment file with a random database password. If that file already exists, preserve it and supply the missing values from the example.

```sh
test -e .env || node -e "const fs=require('fs');fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace('POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD='+require('crypto').randomBytes(32).toString('hex')),{flag:'wx',mode:0o600})"
docker compose up --build -d
docker compose ps
curl http://localhost:8000/health
npm ci
npm run dev
```

Open [the app](http://localhost:3000). A healthy stack reports PostgreSQL, Redis and at least one worker. The migration runs at service startup under a database lock. The web build reads `NEXT_PUBLIC_REPO_REVERB_API` when it starts. The previous variable `NEXT_PUBLIC_REPO_TOUR_API` is still accepted when the new variable is unset. Clear both and restart or rebuild to switch back to browser-only processing.

The database, Redis append-only log and exported files live in named volumes. To reuse an existing installation’s volumes, set `COMPOSE_PROJECT_NAME` to its original project name before starting Compose. Use `docker compose logs -f api worker` to diagnose startup. Stop the web process with Ctrl+C, then run `docker compose down`. Retain the volumes and database password for the next launch.

## Start without containers

Use Python 3.12, Node.js 24, FFmpeg with Flite, libx264 and AAC, FFprobe, and DejaVu Sans plus DejaVu Sans Mono. On Debian, the relevant system packages are `ffmpeg` and `fonts-dejavu-core`. From the repository root, run these in three terminals. The first creates a virtual environment. Both Python processes default to the same SQLite database in `artifacts/worker` when no database or Redis URL is supplied.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt
.venv/bin/python -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

```sh
.venv/bin/python -m api.worker
```

```sh
npm ci
NEXT_PUBLIC_REPO_REVERB_API=http://localhost:8000 npm run dev
```

For Windows, use the virtual environment's `Scripts/python.exe`, set variables using PowerShell, and keep the same working directory. Compose is the simplest option if the local FFmpeg build lacks Flite.

## Check the service

Run in a Python environment with the listed packages. The tests use an isolated SQLite database, the real Node parser fixture and a worker subprocess. The full render additionally synthesizes and validates an entire video and exercises authorized downloads and deletion.

```sh
python -m unittest discover -s api/tests -v
TEST_FULL_RENDER=1 python -m unittest discover -s api/tests -v
```

For an online smoke test with a repository of your choice, paste its public URL in the web app. Verify the commit and source links against GitHub. Open Video Studio and inspect the six scenes, play the exported MP4 and edit one line. A new render receives a new ticket so the original survives a failed change.

## API contract

The interactive schema is at [localhost:8000/docs](http://localhost:8000/docs). Create operations return a private `token` and `id`. Supply `Authorization: Bearer <token>` on every subsequent request for that item. Store the token in the creating session and keep it out of URLs and logs. Initialization supports a private random `Idempotency-Key` header, such as a newly generated UUID. Reuse it only to retry an identical request. The payload fingerprint covers script text, commit, target, analysis version, settings and revision.

| Request | Body or result |
| --- | --- |
| `POST /tours` | Send `{"url":"https://github.com/owner/project"}` to enqueue public analysis, or `{"tour":...}` to save a completed analysis. |
| `GET /tours/{id}` | Read status, message, revision and completed tour. |
| `GET /tours/{id}/evidence` | Return the evidence list. Optional query parameter `revision` selects a saved revision. |
| `PUT /tours/{id}` | Send `{"revision":1,"tour":...}`. A stale revision or change of commit returns HTTP 409. |
| `GET /tours/{id}/revisions/{revision}` | Read a saved tour document. |
| `POST /renders` | Send `project`, `aspect` and six scenes in the shape of `public/media/sample.json`. Include `commit`, `target`, `settings`, `analysisVersion` and `revision` for replay. |
| `GET /renders/{id}` | Poll for `queued`, `rendering`, `ready`, `failed` or `cancelled`. A tour job uses `analyzing` during processing. |
| `POST /renders/{id}/regenerate` | Send `sceneId`, `spokenText` and optional `captionText`. A separate job remeasures and encodes the revised cut. |
| `GET /renders/{id}/{name}` | Fetch `video.mp4`, `video.srt`, `video.vtt`, `video.txt` or `scenes.json` after validation. |
| `GET /{kind}/{id}/events` | Read server-sent events via authenticated fetch. Send `Last-Event-ID` to resume. |
| `POST /{kind}/{id}/cancel` or `/retry` | Stop an active job or requeue a failed or cancelled one. Up to three total attempts. |
| `DELETE /{kind}/{id}` | Revoke access, cancel outstanding work and remove that item's revisions or artifacts. Tour and render tickets are independent. |

A render accepts six ordered scenes starting at zero. Send the final scene’s `endMs` as `60000` for a one-minute film or `120000` for two minutes. If supplied, `settings.videoLength` must match the timeline in seconds. The separate `settings.length` controls the presenter. A scene accepts up to 1,200 characters for each narration and caption field. The total spoken text limit is 2,200 characters for the short film and 4,400 for the extended film. The worker retimes the scenes and captions using measured speech. For supported voices and setup, see the [local renderer guide](../renderer/README.md).

A tour target can include an `overview` array and an `ai` assessment. Each overview block, assessment and provider cites the tour’s own `evidenceIds`. Provider `keys` contain environment variable names only. Never submit credential values. The assessment status can be `required`, `optional`, `detected`, `local`, `none` or `unknown`. A `detected` integration alone does not establish that a key is required. Older tours without these fields remain valid.

## Operations and deployment

- Deploy the Next.js frontend to Vercel using Node 24, `npm ci`, `npm run build` and the static `out` directory. Leave the API variable unset for browser-only mode. Set it to a private HTTPS API gateway before a worker-backed build. Rebuild when this address changes.
- Host the API and worker as persistent services using the supplied Dockerfile and Compose service commands. The worker needs CPU time, persistent scratch space and access to the GitHub API. Each job uses its own directory. Jobs run one at a time per worker. Additional workers must share PostgreSQL, Redis and artifact storage.
- Put public traffic behind an authenticated, rate-limited gateway. Restrict `WEB_ORIGINS` to exact allowed HTTPS origins separated by commas, with no trailing slash. The local configuration binds only to loopback. CORS alone cannot protect public job creation. For a gateway, configure `GATEWAY_SECRET` only in the service and gateway. Have the gateway strip inbound copies of `X-Gateway-Secret` and inject its own after sign-in. Use a same-origin API route for cookie-authenticated access. Forward bearer headers, preserve content lengths and disable buffering on event streams.
- Configure `DATABASE_URL` and `REDIS_URL` through the server secret store, with TLS on external connections. PostgreSQL stores job leases, events and tour revisions. Redis pushes IDs to idle workers. SQL polling covers an interrupted Redis notification. An expired lease is eligible for retry. The sample limits submissions to 12 active jobs and 200 retained jobs. Results expire after 86,400 seconds. Adjust `MAX_ACTIVE_JOBS`, `MAX_RETAINED_JOBS` and `JOB_TTL_SECONDS` to match your storage budget. Workers periodically remove expired records and artifacts.
- Share a persistent `STATE_DIR` on the API and worker, or configure a private S3-compatible bucket through `S3_BUCKET`, optional `S3_ENDPOINT`, region and server-side credentials. Grant get, put and delete only for the designated bucket. Use a lifecycle rule for abandoned objects and verify expiry in backups. Local rendering intermediates are removed after an object-store upload.
- Flite is bundled with the Debian FFmpeg package used here. `TOUR_MUSIC=1` enables the optional quiet original score. For local Kokoro, install `kokoro-onnx==0.6.1` in the worker environment and configure `KOKORO_MODEL` and `KOKORO_VOICES` with absolute file paths. The default voice is `af_heart`. Set `KOKORO_VOICE` to change it. With `TOUR_VOICE=auto` the worker prefers local Kokoro and falls back to Flite if the files or optional package are missing. Use `TOUR_VOICE=kokoro` to require Kokoro. Supply licensed weights from trusted local files. For Docker, extend the image and mount those files read-only. For optional word alignment, install `faster-whisper` and point `TOUR_ALIGNER_DIR` at a local model directory. The stock Compose image uses Flite and measured line cues. The Windows speech adapter requires a local Windows worker and permitted PowerShell execution.
- Text extraction uses the same checked-in TypeScript parser as the browser. GitHub URLs are validated before network access. Submitted repositories are never installed or run. The child renderer receives a clean environment, local speech settings and validated text. A Python audit hook blocks renderer socket calls. The worker container itself needs network access for storage and analysis. For high-isolation hosting, additionally restrict the renderer's operating-system network namespace and limit service egress.
- If GitHub reports a rate limit, respect the reset time. If narration fails, review the reported error, check local FFmpeg filters and voice files, then retry. The guide and presenter remain usable. A job with no progress and zero active workers in `/health` needs the worker process started.
