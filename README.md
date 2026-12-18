# Repo Reverb

Turn a public GitHub link into a project guide, an interactive workflow map, a narrated video and speaker notes. Start with **Try a sample repo** to see a working example. **Customize** lets you choose an audience, tone, video format, video length and talk length before you start.

The landing page pairs a looping cherry tree with garden illustrations, serif headlines and animated text. The muted background plays automatically with no overlay buttons or captions. Under **Capabilities**, move over the mesh for water ripples. Click, tap or use Enter or Space to draw code brackets, a rocket, a heartbeat, Saturn, a cube, a butterfly and a Git branch. Each gesture starts from the current positions and fades to the next color over 0.9 seconds. Green, blue, violet, red and yellow repeat independently of the shapes. The particles return to orbit in their new color. Reduced motion gives you still drawings.

## How Repo Reverb works

Paste a public GitHub link or open **Try a sample repo**. On the Project Guide, choose **How it works** for the shortest path through the example. Each step links to the lines behind it. Open a walkthrough and switch between **Plain English** for the main idea and **In depth** for the reasoning and individual code operations. Select a line number beside a note to highlight the matching code.

Select **File connections** to follow a value across files. For example, `src/cli.js` calls `parseRows(csv)`. That function lives in `src/roster.js`. The caller saves the list it gets back as `rows` and gives that list to `trimRoster(rows)`. The next line prints only the summary. Use the three links under a connection to inspect the use, definition and import.

### Follow one registration

Ava signs up as `Ava@example.org`. Lee registers next. Another Ava types ` ava@example.org ` with spaces. Should the organizer send two invitations or three?

1. The program reads the file as text. It drops the header and turns the other three lines into records with a name and an email.
2. It removes the spaces at the ends of each email and converts letters to lowercase. Both versions of Ava’s email now have the same comparison key, `ava@example.org`.
3. A set stores the keys the program has already seen. The first Ava and Lee each add a new key. The last row matches an existing key, so the program counts it as a duplicate. It keeps the two original rows and prints the totals.
4. Choose **Different inbox**. Changing the last email to `ava2@example.org` creates a third key. Both people named Ava now stay on the list. This is why the totals count distinct addresses and cannot establish attendance.

Select any of the three rows to compare the raw email with its key and see how many rows the program has kept so far. Use **In depth** to see why the first spelling survives, how the duplicate branch skips an update and why the two totals must add up to three.

### What happens with your own repository

The browser resolves the GitHub link to a specific commit and reads selected text files. It looks for manifests, documentation, imports, entry points, example inputs and tests. If it finds several packages, you can switch the current package in the guide.

The analyzer connects each finding to a file and a line range. For example, if the README shows a function turning “hello dogs” into “hello-dogs”, the guide can point out that the space at position six became a hyphen. It then looks for the function in the source. A documented example is an expected result. An assertion shows a check the author wrote. Neither proves that this version passed a test.

For a supported text function, **Follow one value** shows the input and the result of each operation. For instance, trimming `"  Hello World  "` gives `"Hello World"`, lowercasing gives `"hello world"`, and replacing each space with a dash gives `"hello-world"`. Each line links back to the function. The guide uses a README example when the function name and calculated result match. Otherwise it labels the input as illustrative. It skips unsupported operations instead of running repository code.

When a local import, a direct use and a definition line up, **How files work together** shows up to three connections. A React component can pass an input called a prop to a child. A function can pass its result back to the caller. Dynamic imports and indirect calls may be missing. These examples and their source references are included in the guide exports.

The reader explains recognized JavaScript, TypeScript and Python operations in the displayed excerpts. It skips unsupported lines. A shortened excerpt can omit later branches, and an import alone cannot show that a function ran. Open the original source to check the full context. The guide, workflow, video and presenter notes share the same selected target and revision.

## What a tour includes

Open **Project Guide** to browse the walkthroughs. Select a cover or headline to read the explanation alongside the referenced code. **Copy** copies the snippet without the line numbers. **View source** opens the corresponding file and range, and **Show in workflow** jumps to the matching step when available. **All walkthroughs** returns to the guide. Use the shortcuts beside the project name to skip directly to setup instructions, API requirements or the workflow map.

The guide opens with a featured walkthrough, related articles and a single reading column. Articles use the files selected for the current target and revision. The displayed date is the tour creation date. No CMS or additional API key is needed. The sample has three articles covering how the tool compares addresses, parses CSV input and tests its results. The number of walkthroughs for other projects depends on what the selected files establish.

1. **Project overview** explains the project's purpose, supported features, example inputs and results, entry points and limitations when the selected files provide evidence. Open the file icons to inspect the cited lines. For projects with multiple packages, use the target menu to switch guides.
2. **AI API** identifies supported hosted providers or local runtimes. An explicit requirement or a credential check can establish that a key is needed for a feature. An SDK dependency or variable name alone leaves the requirement unconfirmed. The panel shows variable names and never asks for their values. A partial scan can miss integrations. Check the source links and keep credentials private.
3. **Setup & commands** starts with a fresh clone and pins the commit. It lists the working directory, package manager and runtime when available. The guide groups install, configuration, build, launch, checks, lint and tests, with a separate review note for deployment scripts. Some commands are alternatives. Inspect scripts before running them. Missing files, hooks and conflicting instructions can limit what the guide offers for copying.
4. **Workflow Map**, **Video Studio** and **Presenter** share the same example. Select a step to examine its inputs, outputs and evidence. Export the guide as HTML, Markdown, PDF via print, or JSON. Exports include the walkthroughs. The JSON also includes each target’s overview, AI findings, original setup evidence and ordered setupPlan.

**Repo Reverb itself requires no AI API key.** The app inspects text and project manifests locally and uses deterministic rules to assemble the guide. The browser synthesizes speech and renders video. Reading a public repository needs GitHub network access. The bundled sample works without contacting GitHub.

## Start the website

Install Node.js 24 with npm and Git. For a fresh checkout, run these commands in your terminal. If you have the project folder open already, start with `npm ci`.

```sh
git clone https://github.com/yupitsmegd7/Repo_Reverb.git
cd Repo_Reverb
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Try a sample repo**. Stop the server with Ctrl+C. No credentials or separate model setup are needed. The predev and prebuild scripts verify the voice model and copy its runtime from the installed packages into `public/neural/runtime/`. Leave `NEXT_PUBLIC_REPO_REVERB_API` unset for the default browser-only setup.

For a production static build run `npm run build`. Serve the generated `out/` at the root of a web origin. For example, use `python -m http.server 8080 --directory out` and open [localhost:8080](http://localhost:8080). Use HTTPS on a deployed origin for clipboard and WebCodecs support. The site uses static assets and fragment navigation.

## Deploy to Vercel

For GitHub deployments, import the repository into Vercel and choose **Next.js**. Leave **Root Directory** at the repository root where the main `package.json` and `next.config.mjs` live. Leave the **Output Directory** override off. If the logs mention `api/.next`, clear the `api` root in the project’s build settings and redeploy. The `api/` folder contains a separate Python service.

For a terminal deployment, run these commands from the repository root with Node.js 24 and npm installed. The Vercel CLI runs through `npx` without a global install.

```sh
npx --yes vercel@latest login
npx --yes vercel@latest deploy --prod
```

On the first run, choose your Vercel account or team. Create a project named `repo-reverb` or link the matching project if it already exists. Keep the root directory at `./` and use the checked-in settings. The CLI prints the production URL. For later releases, run just the second command from the same folder.

[vercel.json](vercel.json) uses the **Next.js** preset and runs `npm ci` and `npm run build`. Vercel handles the output directory. A local static build still writes `out/`. The npm prebuild step verifies the voice model and copies its files into the build. You can run those same two npm commands locally to check the build before deploying.

The browser version needs no API keys, database or environment variables. Leave `NEXT_PUBLIC_REPO_REVERB_API` and its legacy alias `NEXT_PUBLIC_REPO_TOUR_API` unset. [.vercelignore](.vercelignore) excludes the optional Python API, renderer, local environment files and generated assets from the upload. To use server-side jobs, [host the API separately](api/README.md) and set its public HTTPS URL before rebuilding the website.

After deployment, open **Try a sample repo**. Check **Project Guide** and play a sample in **Video Studio**. Edit one line and preview its voice to verify that the deployed speech files load.

## Walk through RosterTrim

1. Open the sample and select **Setup commands**. Download **RosterTrim.zip**, extract it and start in the folder containing `fixture`. Inspect the install and demo commands. **View source** reveals the contributing lines. The short revision for this fictional project identifies the local fixture.
2. In **Workflow Map**, play row 1, then row 3. `Ava@example.org` and the final ` ava@example.org ` share a lowercase, trimmed key. The first row stays. The last row takes the duplicate branch.
3. Switch the final address to `ava2@example.org`. The fixture now has three unique addresses. Return to the original example to use the pre-rendered videos.
4. Select a graph node or connection. **Watch this step** opens the corresponding scene. The default duplicate decision and result are explained at 00:23. Use **Present this step** to move to the related speaking cue.
5. Choose a one-minute or two-minute video in **Video Studio**, in landscape or portrait. Edit a line of narration, preview its voice and regenerate the cut. Each length keeps a separate draft. Download the MP4, SRT, VTT or transcript. The previous cut stays available while the replacement renders.
6. Select **Presenter**, choose an audience and pick a 1, 2, 5 or 10 minute script. The default is 5 minutes. Edit or rehearse the notes at your own pace. Space toggles playback. Left and right switch cues. Up and down change speed. The plus and minus keys change text size. Escape exits.
7. Use **My tours** to reopen or delete a session tour. Export a guide or script before closing the tab if you want a permanent copy.

To verify the bundled sample, run these commands from the Repo Reverb source root or the folder containing the extracted sample directory.

```sh
cd fixture
npm ci
npm run demo
npm test
```

The expected summary is `3 rows, 2 unique emails, 1 duplicate`. The alternate test expects `3 rows, 3 unique emails, 0 duplicates`. The count measures distinct inboxes. It cannot establish attendance.

## What is analyzed

- Public GitHub repositories, optional .git suffixes, branches, tags and commit links. The URL parser rejects credentials, other hosts and unsupported path types. All reads use GitHub API object IDs pinned to the resolved commit. No submitted code, README links, scripts or workflows run in the analyzer or renderer.
- The default limits are 20 prioritized text files, 112 KiB per file, 840 KiB of selected content, 34 GitHub requests and up to eight target directories. Anonymous GitHub limits can reduce coverage. See **Inspection scope** for the actual count and omissions.
- Extraction uses deterministic manifest parsing, import and symbol patterns, documented commands, examples and tests. JavaScript, TypeScript and Python receive the most interpretation. Other languages have narrower setup and documentation coverage. This is a bounded static review. Inferred flows are marked and should be verified against the linked code before making a claim about runtime behavior.
- A description, command or limitation can be missing when the evidence is insufficient. Unsupported commands and conflicting package managers are withheld. Always inspect the project and its scripts before running a copied command on your own computer.
- Browser analysis contacts the GitHub API directly and keeps the tour, narration changes and presenter edits in session storage. A refresh restores the tour and can restart in-progress browser work. Video blobs are kept in memory and may be rendered again after a refresh. The application never commits to submitted repositories or publishes user tours. A configured private worker also stores revision and job data as described in the API guide.

## Video and worker options

The pre-rendered sample uses the Kokoro Heart synthetic English voice. All four videos are 30 fps with H.264 video and AAC audio. The captions follow the recorded speech. The files in `public/media/` include timed captions, scripts and posters.

| Length | Landscape (1920 × 1080) | Portrait (1080 × 1920) |
| --- | --- | --- |
| 1 minute | [Sample](public/media/sample.mp4) | [Sample](public/media/portrait.mp4) |
| 2 minutes | [Extended](public/media/long.mp4) | [Extended](public/media/long-portrait.mp4) |

For new repositories and edits, open **Video Studio** in a current Chromium browser. The first time the browser generates new speech, it loads about 105 MB of model and runtime files from the site. The four ready-made samples skip that download. A Web Worker runs Kokoro locally with ONNX Runtime Web. The default setup keeps your script on the device. No paid voice service or AI API key is required. When the model cannot run, the browser uses the smaller [meSpeak](https://github.com/mikolalysenko/mespeak) voice by Norbert Landsteiner, distributed under the GPL. See [voice credits and licenses](public/neural/NOTICE.txt).

Keep the tab active during encoding. Longer scripts can take several minutes on slower devices. The browser draws scenes on a canvas and encodes with WebCodecs and mp4-muxer. It prefers H.264 and AAC, with VP9 or Opus fallback where available. The player reports the actual codecs. A device without suitable encoders can still open the guide, view the storyboard, edit speech, export the script and watch bundled videos.

For durable processing or consistent H.264/AAC results, follow [the API and deployment guide](api/README.md). The optional service uses FastAPI, a Node subprocess sharing the same analyzer, a persistent Python worker, PostgreSQL, Redis and file storage with an S3 option. A SQLite mode works without Docker. Point `NEXT_PUBLIC_REPO_REVERB_API` to your own service before starting or building Next.js. Configuring the service starts rendering in the background. The [render guide](renderer/README.md) covers FFmpeg, Flite, optional local Kokoro weights, Windows speech and timing. The local renderer uses Pillow instead of a browser to draw the frames. Source analysis and narration templates are deterministic. No language model or paid provider is connected.

## Check the build

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Set `REPO_REVERB_LIVE_TEST=1` for the optional live GitHub check in the Node suite. For example, use `REPO_REVERB_LIVE_TEST=1 npm test` in a POSIX shell. After installing the Python dependencies, run the following checks.

```sh
python -m unittest -v renderer.test_render
python -m unittest discover -s api/tests -v
```

Set `TEST_FULL_RENDER=1` on the second command to regenerate and download a full sample through the service. The reference build was checked using real GitHub responses, the browser renderer, and local SQLite with Flite and FFmpeg. The Docker, PostgreSQL, Redis, S3, Windows speech and optional word-alignment configurations require separate verification.

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/app`, `src/Home.tsx`, `src/Orb.tsx` | Entry form, preview, session navigation and interactive particle art |
| `src/analysis`, `src/types.ts` | GitHub reader, static rules, evidence integrity and shared model |
| `src/Workspace.tsx`, `src/Guide.tsx` | Tabs, source drawer, commands and illustrated guide exports |
| `src/Journal.tsx`, `src/stories.ts`, `src/Excerpt.tsx` | Article index, source-linked explanations and code excerpts |
| `src/map` | Graph layout, trace, viewer and diagram exports |
| `src/studio`, `src/presenter` | Media generation, scene editing, speech writing and rehearsal |
| `public/garden`, `public/neural`, `scripts/prepare-voice.mjs` | Landing page artwork, speech engine and model setup |
| `fixture`, `tests` | Reproducible example and regression tests |
| `api`, `renderer`, `docker-compose.yml` | Optional local services, migrations, storage and rendering |
