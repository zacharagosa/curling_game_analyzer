# Endwise

An invite-only curling video review workspace for one club. Members share the game library. A recording, analysis results and corrections to an end are shared. Individual grade overrides, notes, flags and playback preferences stay in the browser.

## Deploy for the club

The [Render Blueprint](render.yaml) runs a single Node 24 web service behind HTTPS. SQLite, the model cache and MP4s live on one persistent volume. The proposed Standard service and 50 GB disk are **paid**. Check current rates and available storage before deploying. Gemini and OpenAI usage are billed separately.

1. Sign in to [Render](https://dashboard.render.com/), connect this GitHub repository, choose **New → Blueprint**, and select `main`. Review the service and disk before approving. Keep one instance. The disk, job lock and SQLite database belong to that instance.
2. Enter `OPENAI_API_KEY`, `GEMINI_API_KEY` and `YOUTUBE_API_KEY` in the provider's private settings. Use a dedicated OpenAI project with Responses API access, spending alerts and appropriate rate limits. Enable YouTube Data API v3 in Google Cloud and restrict the Google key to that API. Create the separate Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey). Direct YouTube analysis needs all three keys. For manual MP4 ranges only OpenAI is required. The app can review exported files without any API keys.
3. After the health check passes, use the service's private Shell to create the first administrator. Replace the address with your own.
   ```sh
   node server/admin.js invite you@example.org
   ```
   On the HTTPS site, select **Activate account** and enter the same email, the private code printed in the shell, and a new password of 12 or more characters. Never paste the code into a public issue or repository. There is no default account, shared password or public registration.
4. Use **Members → Invite** for verified club members. Send each code privately to the exact address invited, together with the site's URL. The app does not send emails. Possession of the code is the check, so use the club directory to verify each recipient. Invitations expire in 48 hours and work once. Reissuing an invite replaces the old code. **Revoke** invalidates that account's sessions and unused invitations. Already downloaded files cannot be recalled. For a forgotten password use `node server/admin.js reset member@example.org` from the private shell, then deliver the replacement code privately.
5. Check signed-out access in another browser and run one short clip before sharing the HTTPS URL. A signed-out request to `/api/games` should return 401. If you add a custom domain, set `APP_ORIGIN` to its exact HTTPS origin without a trailing slash. Otherwise Render's `RENDER_EXTERNAL_HOSTNAME` sets the origin. Automatic deployments are off so a push won't interrupt a recording analysis. Redeploy manually from Render.

For another host, build the [Dockerfile](Dockerfile) with BuildKit, mount a persistent disk at `/var/lib/endwise`, set `APP_ORIGIN=https://your-domain` and the API keys, and route HTTPS to the container's port (3000 by default). Run the admin command inside the running container. Use a reverse proxy allowing at least 8 MiB per request and serving the app at the domain root. Do not expose the raw HTTP port. The entrypoint sets volume permissions, then runs Node as the non-root node user. The service needs outbound HTTPS to api.openai.com, generativelanguage.googleapis.com and www.googleapis.com. The browser needs YouTube for embedded playback.

## Local development

Requires Node 24.10+, npm, FFmpeg and ffprobe on PATH. Run at the repository root.

```sh
cp .env.example .env  # on first setup only, enter keys privately
npm ci
npm run build
npm run admin -- invite you@example.org
npm start
```

Open the local server on port 3000, then activate the invitation. Rebuild after editing the client. `npm run dev` builds and starts the server. Local HTTP is for development only. Production requires HTTPS and secure cookies.

```sh
npm test
npm run smoke  # after building, uses /usr/bin/chromium or CHROMIUM_PATH
```

Tests use isolated temporary data, synthetic curling records, a generated MP4 and simulated model responses. They make no billable inference calls. They test the workflow and invariants, not recognition accuracy. Never use production data for testing.

## Analyze and review

- Choose **Analyze game**. Paste a public YouTube URL or ID. **Inspect** reads the title, duration and chapter timestamps in the description. Automatically generated chapters are not available through this API. Select a chapter or type a range in h:mm:ss. Use the beginning of the first end for meaningful score and hammer chains. A short clip starting mid-game has no reliable earlier context.
- **YouTube link** sends only the public URL, time range and instructions to Gemini for video observations. The model is instructed to ignore audio. The server does not download the video. OpenAI receives the resulting structured observations to grade deliveries and review strategy. Both providers can charge for usage. Keep the selected range inside one draw. Playback depends on YouTube allowing embedding.
- Alternatively, select **Upload MP4** and provide an MP4 with the same time origin and layout as the stream. The server does not download from YouTube. It stores the upload, samples frames with FFmpeg, and sends labeled stills, game context and structured analysis requests to OpenAI. Audio is excluded. The player uses YouTube or the member-protected upload. Hiding the app does not make a public YouTube video private.
- Use recordings the club has permission to process and share. Get appropriate member consent and review provider data policies. OpenAI requests use `store:false`. This option does not guarantee zero provider retention. Members can inspect, download, correct and analyze games, cancel jobs and incur API charges. Only administrators and uploaders can delete games. Local notes and exports are outside server access controls.
- **Quick** is the default for public YouTube videos. Gemini scans overlapping clips at half a frame per second. OpenAI writes a provisional strategy review and grades complete ends. Individual clips can also receive low-confidence execution grades when there is evidence of both the broom target and the outcome. Each Quick analysis allows up to 24 model requests, including retries and resumes. The count is shared by Gemini and OpenAI. The limit applies to that job only. Later strategy jobs have separate costs.
- **Reading Quick results**. Check the linked clips before relying on the overlay. A reset to zero can follow the end of play. Team names in a chapter title do not establish stone colors. Automatic player assignments require 16 consistent observations with alternating colors, one target direction and plausible crossings. Incomplete sequences keep individually reviewable clips. Their estimated grades stay separate from individual player averages. Check the recording, then use **Confirm delivery & rock** or **Add shot** to save an identified delivery in the shared game. Verify the hammer in **End scores & hammer** first. Dashed lines indicate changes across ends that cannot be assigned to individual shots. Quick timings are approximate. It omits independent broom checks, repeated timing passes and cross-model audits.
- **Fast** and **Standard** do separate per-rock checks and can make hundreds of requests. Standard adds denser timing passes and independent audits. Test a short range first. Token breakdowns reflect provider reports and may omit interrupted calls. Monitor both providers for actual charges. Set spending limits where available. Budget alerts alone may allow additional charges.
- **Model selection** is separate from quality. Choose **Neon + Astra** under **Analyze game → Models** for Gemini 4 Neon on YouTube and GPT-6.3 Astra with medium reasoning on grades and coaching. For MP4s, **Astra** handles silent frames and evaluations. The Astra fallback order is GPT-6.3 Astra, GPT-6.2 Astra, then GPT-6 Astra. Standard audits and tie-breaks exclude the models already used for that shot. Neon retries temporary capacity errors without switching to Flash Lite. More expensive models can increase the bill even with the same request limit.
- **Classic** remains preselected. Its video order comes from `GEMINI_MODELS` and its OpenAI order from `OPENAI_MODELS`. Supply three distinct OpenAI model IDs supporting structured outputs and images. Standard starts with the first, Quick and Fast start with the second. The Classic settings do not change the Neon or Astra models.
- **Saved games** retain their profile for resumes and repairs. Older games use Classic. Select a different profile in **Strategy → Review models** for a new paid decision review. Imported games have this control under **Advanced review**. A review uses saved observations and can check selected Standard overhead clips. It leaves execution grades and the game's original analysis profile in place. Model changes have separate cache keys. See **Log** for the model IDs used during a job.
- **Cancel** stops future work. An in-flight request may already have been billed. Resume an interrupted job from its saved game. Successful parsed calls are cached per game and exact request. **Fix end** updates the shared score and hammer chain. Save before repairing. Repair and re-grading reuse matching calls. Review warnings and camera detections against the recording before relying on results. Missing scoreboard values stay unknown unless the final overhead view supports a score or a member enters it.
- **Strategy** opens a coaching review based on the current game, including imported shots and local edits. Team focus, practice drills, replay links and score scenarios run locally without a model request. Generating a fresh decision review is a separate paid operation using saved server observations. Each model decision excludes the throw’s outcome and later shots. Form estimates use four virtual shots at the position’s prior for hits, draws or all calls. Same-type execution averages use earlier graded calls only.
- **Export CSV** and **Save JSON** include this browser's overrides. **Load CSV / JSON** opens an original shot CSV or Endwise JSON locally in view-only mode. CSV imports can be saved to the shared library with a new title. Endwise preserves the source win probabilities even when you change the end score. Imported strategy summaries and decision scores are calculated from the supplied calls, using shot confidence as a proxy. Enter missing scores and target houses through **End scores & hammer** → **Fix end**. The already-loaded viewer can read JSON offline. Signing in, reloading the site, accessing the club database and YouTube playback require a connection. Clear browser site data on shared devices.
- **Check or correct splits** lets a reviewer enter or flag a split without changing the grade. Filter **Shots** using **Check splits**. Both the source and revised times are included in exports. For a playable recording, **Measure splits from video** uses the playback clock at each crossing, including during slow motion. Pause and mark the same edge of the stone at each line. Missing or obscured lines should stay unmeasured. Corrections stay local to this account and browser.
- Keyboard controls include J/K or down/up for shots, Space to play, left/right to seek five seconds, B/D/H to cue, 1–4 to zoom and Esc to reset.

## Video evidence and timing

Fast and Standard use overlapping scans with a camera map based on the target house. A near-to-far crossing from 7 to 20 seconds qualifies for a delivery candidate. An unusually fast or slow Quick observation also needs a visible broom cue to qualify for a complete end. Alignment weighs stone color, time between deliveries and repeated stick use by position. Disagreement between detected and observed colors or a stick/slide mismatch within a pair prompts an identity check.

The broom pass sees the score and slot. The execution and timing passes receive the camera direction and timestamp without the intended call, player or hammer. Published shots appear as observations before end-level grading. Raw readings remain in the details. New estimates take the median of readings in the 1.5–7 s back-to-hog and 5.5–22 s hog-to-hog ranges. Conflicting passes get flagged. A free-running stone with a finish inconsistent with its timing can lose its hog-to-hog estimate. These are checks for review, since ice conditions and camera sampling vary. Existing imported splits stay unchanged.

Gemini rotates through configured models on temporary capacity errors. If necessary it makes one delayed retry after gateway or service failures, subject to the job limit. Completed calls remain cached by exact request. Resuming skips already graded Fast and Standard ends. Repair or a changed prompt can require new paid requests.

## Using Strategy

Select a team in **Team focus**. Use the numbered arrow to cycle through its coaching points. Replay a call and compare the intended play, likely reply and acceptable miss before looking at the execution grade. **Copy call link** opens that game, end and rock for another signed-in member of the same deployment. Local edits stay on your device.

**At the broom** follows the selected shot. **What if the score changed?** lets you try other margins, hammer assignments and numbers of remaining ends. The displayed win estimates describe the position after each hypothetical end result. The Club League model assumes a blank retains hammer and a tie leads to an extra end. These estimates are separate from the original probabilities on an imported chart. The table does not model shot difficulty, the number of available counters, or local tie rules. With incomplete observations, confirm score and hammer before drawing conclusions.

**Decision spotlights** links to higher-pressure and disputed calls with at least medium certainty. **Decisions** filters by team, end, certainty and the difference between call quality and execution. A made shot earns at least 75%. The outcome matrix skips low-certainty and ungraded shots. The decision index scores Good, Defensible, Questionable and Poor at 100, 70, 30 and 0. Certainty weights are 1, 0.8 and 0.25. Leverage uses the pre-shot probability spread divided by the spread for scoring versus conceding one in a tied opening end. The weighting range is 0.35–3.5×. Incomplete scores or hammer information switch the index to shot-phase weights. A hammer flip indicates scoring but cannot establish the number of points.

The recommendations combine [Curling Canada’s five-rock analysis](https://www.curling.ca/blog/2018/06/15/thiessen-blog-five-rock-fgz-a-positive-change-for-curling/), [its example of keeping hammer with a blank](https://www.curling.ca/blog/2020/03/03/no-risk-no-reward/), [USA Curling’s introduction](https://www.usacurling.org/intro-to-curling) and [World Curling’s rules](https://worldcurling.org/wp-content/uploads/2026/10/Rules-of-Curling-2026.pdf). The practice drills and tactical comparisons are Endwise suggestions. Check the league’s five-rock and no-tick rules. A shot label alone cannot establish the position of a stone or a rules violation.

## Operations

The limit defaults to 12 GiB per recording and 40 GiB of total reserved video space. Change `MAX_UPLOAD_GB` and `STORAGE_GB` to fit your disk, leaving room for SQLite, its WAL and model cache. Uploads use 8 MiB chunks. Abandoned partial uploads expire after 24 hours. Each saved game retains its recording until deletion. Schedule secure, consistent backups of the entire data directory, including SQLite journal files and MP4s, with the service stopped or via atomic volume snapshots. Test restoration on an isolated instance. Rotate provider keys privately.

Sessions use opaque, HttpOnly, SameSite=Strict cookies with a seven-day lifetime. The server stores session and invitation digests and salted scrypt password hashes. Login throttling is per email and network address. Only enable `TRUST_PROXY=1` behind a trusted proxy that appends the actual client IP to X-Forwarded-For and blocks direct connections. Keep FFmpeg, Node and the base image patched.
