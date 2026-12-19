# Endwise

An invite-only curling video review workspace for one club. Members share the game library. A recording, analysis results and corrections to an end are shared. Individual grade overrides, notes, flags and playback preferences stay in the browser.

## Deploy for the club

The [Render Blueprint](render.yaml) runs a single Node 24 web service behind HTTPS. SQLite, the model cache and MP4s live on one persistent volume. The proposed Standard service and 50 GB disk are **paid**. Check current rates and available storage before deploying. Gemini and OpenAI usage are billed separately.

1. Sign in to [Render](https://dashboard.render.com/), connect this GitHub repository, choose **New → Blueprint**, and select `main`. Review the service and disk before approving. Keep one instance. The disk, job lock and SQLite database belong to that instance.
2. Set `OPENAI_API_KEY` in the provider’s private settings. This is the only model key required for MP4 uploads. Use a dedicated OpenAI project with Responses API access and spending alerts. To also analyze public YouTube links, add `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey) and `YOUTUBE_API_KEY` restricted to YouTube Data API v3. Existing reviews can be opened without model keys.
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
npm run test:scan  # local synthetic video
node tests/overhead-end.js  # scripted 16-shot end with clear and obscured arrivals
TEST_REGION_CAPTURE=1 npm run test:scan  # Chromium tab capture with an isolated test player
```

Tests use isolated temporary data, synthetic curling records, a generated MP4 and simulated model responses. They make no billable inference calls. They test the workflow and invariants, not recognition accuracy. Never use production data for testing.

## Choose a full game

In **Analyze game** or **Overhead scan**, paste a YouTube link and click **Inspect**. Choose a matchup under **Full games** to fill the start and stop times. A timestamped link preselects the game containing that timestamp. With a plain link, the first game is selected by default. You can edit either time before starting.

Each game runs until the next listed matchup or the end of the recording, so it can include time between draws. The chapter menu keeps the individual YouTube timestamps available. When a feed skips end numbers, a chapter can cover several ends. If no matchup or draw markers are recognizable, use the chapter menu or set the times manually. Inspection uses YouTube metadata and makes no model calls.

## Overhead scan (beta)

**Overhead scan** works without model keys. It runs during playback and makes zero inference requests. For an existing YouTube game, select it in the library and open **Overhead scan**. Use **Try a saved shot** to test about one minute around a known delivery. For a new draw, enter its link, start and stop times on the full stream clock, and the first end number. Use club footage you have permission to analyze.

1. Choose **Load player** and **Share tab & scan**. Select the current Endwise tab in desktop Chrome or Edge over HTTPS or localhost. Play the video at normal speed. Keep the entire player visible. The browser must support Region Capture and YouTube must allow embedded playback. Stop scanning or close the dialog to end sharing.
2. Look for the cyan outlines on both 12-foot rings in the preview. To adjust either camera, pause playback and use **Align Home** or **Align Away**. Click the center of the button and a point on the outside of the ring in the preview. Resume from before the throw. Alignment affects future detections.
3. Stop the scan to review. Remove false detections and use **Add arrival here** for misses. Check end numbers, stone colors and target houses. The destination changing sides suggests a new end. A full alternating sequence of 16 can be numbered together. If an observation from the open game matches the time, color and camera, you can accept its rock number and supported call. The old grade is never copied.
4. Replay the setup to confirm the call independently of the outcome. Correct both diagrams by clicking to add or remove stones. Select **Target** to mark a custom draw or guard on the After diagram. The diagrams always show travel from left to right. Verify all stones in play, including guards or hits outside the frame. Mark both boards checked. Only mark **Final board** after verifying the end is over and before the stones were moved for cleanup.
5. **Save new game** creates a separate library entry with YouTube playback. The authenticated server validates coordinates and recomputes scores and grades. It saves observations, calls and the link. No video frames or audio are uploaded. **Download draft** saves a local file for **Load scan draft**. Drafts in the dialog are lost on refresh. To continue a saved scan, open it and choose **Continue from saved boards in a new copy**. Subsequent manual score corrections and browser-only overrides are separate from those boards.

To repeat a specific test, append `?scan=VIDEO_ID&from=0&to=1546&sheet=4` to the app URL. Times are seconds on the full stream. Opening this link after sign-in preselects the range. Playback and tab sharing still require the member to start them.

For a field test, **Download draft** includes a local `scan` section with the automatic detections before corrections, the number of frames examined and distinct media seconds sampled in this session. The ice counter uses a brightness threshold and cannot confirm that the rink was unobstructed. **Download scan report** is available after sampling if there were no detections. No images or audio are included. Compare the automatic rows to independently reviewed deliveries for missed and extra shots. A confirmed final board and the intended shot calls are needed to check the score and execution grades.

The YouTube Data API supplies metadata. Direct cross-origin iframe pixels are unavailable to Endwise. The tab-sharing flow requests a video-only stream, crops it to the player before attaching it to a video element, and processes only the lower half. It stops if that crop cannot be established. A blocked or black player, overlays, shadows, sweepers, perspective, timing jumps and clipped houses can cause missing or false detections. There is no paid fallback. Regular **Analyze game** and optional strategy reviews still use paid providers.

### What the scanner measures

The detector expects a 16:9 four-camera layout with overhead Home at bottom left and Away at bottom right. It filters colored regions by size, shape and dark stone edges, then checks for motion toward a house over at least three frames. It compares stable positions before and after arrival. A single matching departure on the opposite camera can anchor replay. Otherwise the estimated cue is 18 seconds before arrival. This mode does not measure splits.

The house count uses distance to the button, a 6-foot radius and an approximate 0.48-foot stone radius. A scoring boundary within 0.1 feet or competing distances within 0.2 feet can trigger a measurement warning. For an unresolved score, leave the final board unchecked and use **End scores & hammer → Fix end** once you have a reliable result.

The initial club accuracy rubric gives draws and guards 100%, 75%, 50% or 25% within 1, 2, 3 or 4 feet of the target, and 0% farther away. Draws must reach the house. Guards must stay outside in front. Generic takeouts count opposing stones removed from play. A double needs two, with half credit for one. Hit and stay and peel award half credit for a removal with the wrong shooter outcome. Verify that rocks really left play and that the intended opponent was removed. The average excludes unchecked shots, unknown calls and outcomes the rubric cannot resolve. Use the normal review controls for unusual calls. These are coaching estimates. Accuracy on club footage has yet to be established.

### Optional offline recording

**Open local MP4** plays a file on your device. Clear the YouTube field for a standalone draft. Only link a YouTube replay if the video clocks match. For offline batch processing, use Python 3, FFmpeg, ffprobe and Node 24. Python streams a 5 fps crop to the same JavaScript detector the browser uses. Only draft JSON is written. The command accepts a local file and times in seconds.

```sh
python3 tools/overhead.py game.mp4 --start 0 --stop 600 > first-ten-minutes.json
```

Open **Overhead scan → Load scan draft** and choose the same recording for review. Optional `--home X Y R` and `--away X Y R` specify each button center and outer radius in pixels on the 1024 × 288 bottom-half crop. The development tests use a synthetic compressed recording and a simulated YouTube player. The Region Capture test uses Chromium's real crop API.

## Analyze and review

- Choose **Analyze game → Upload MP4** and select the recording. Enter the times on the file clock, or leave the end blank to analyze to the end of the file. Choose **Astra** to use OpenAI for every model call. Endwise plays the private recording through a member-protected endpoint. Upload only recordings the club has permission to share. A matching YouTube link is optional.
- **YouTube link** sends only the public URL, time range and instructions to Gemini for video observations. The model is instructed to ignore audio. The server does not download the video. OpenAI receives the resulting structured observations to grade deliveries and review strategy. Both providers can charge for usage. Keep the selected range inside one draw. Playback depends on YouTube allowing embedding.
- For a paused Fast or Standard YouTube game, an administrator or the original uploader can select **Continue with MP4**. Use the same recording without cuts during play. Enter matching times for one instant. For a full copy, leave the times equal. If a trimmed file starts at the beginning of the selected draw, use the draw’s stream time and 0:00:00 on the MP4 clock. Attach the recording, check the replay and choose **Resume**. Existing observations and grades are kept. Remaining analysis uses the corresponding OpenAI models.
- Use recordings the club has permission to process and share. Get appropriate member consent and review provider data policies. OpenAI requests use `store:false`. This option does not guarantee zero provider retention. Members can inspect, download, correct and analyze games, cancel jobs and incur API charges. Only administrators and uploaders can delete games. Local notes and exports are outside server access controls.
- **Quick** is the default for public YouTube videos. Gemini scans overlapping clips at half a frame per second. OpenAI writes a provisional strategy review and grades complete ends. Individual clips can also receive low-confidence execution grades when there is evidence of both the broom target and the outcome. Each Quick analysis allows up to 24 model requests, including retries and resumes. The count is shared by Gemini and OpenAI. The limit applies to that job only. Later strategy jobs have separate costs.
- **Reading Quick results**. Check the linked clips before relying on the overlay. A reset to zero can follow the end of play. Team names in a chapter title do not establish stone colors. Automatic player assignments require 16 consistent observations with alternating colors, one target direction and plausible crossings. Incomplete sequences keep individually reviewable clips. Their estimated grades stay separate from individual player averages. Check the recording, then use **Confirm delivery & rock** or **Add shot** to save an identified delivery in the shared game. Verify the hammer in **End scores & hammer** first. Dashed lines indicate changes across ends that cannot be assigned to individual shots. Quick timings are approximate. It omits independent broom checks and cross-model audits.
- **Fast** and **Standard** check the call and execution separately. Standard samples more frames, revisits uncertain skip calls and audits high-risk grades. Both can use hundreds of requests. Try a short range first. **Log** includes reported usage by model and task for newly tracked requests. Interrupted calls can be missing. Only the providers can report the bill.
- **Model selection** is separate from quality. Choose **Neon + Astra** under **Analyze game → Models** for Gemini 4 Neon on YouTube and GPT-6.3 Astra with medium reasoning on grades and coaching. For MP4s, **Astra** handles silent frames and evaluations. The Astra fallback order is GPT-6.3 Astra, GPT-6.2 Astra, then GPT-6 Astra. Standard audits and tie-breaks exclude the models already used for that shot. Neon retries temporary capacity errors without switching to Flash Lite. More expensive models can increase the bill even with the same request limit.
- **Classic** remains preselected. Its video order comes from `GEMINI_MODELS` and its OpenAI order from `OPENAI_MODELS`. Supply three distinct OpenAI model IDs supporting structured outputs and images. Standard starts with the first, Quick and Fast start with the second. The Classic settings do not change the Neon or Astra models.
- **Saved games** retain their profile for resumes and repairs. Older games use Classic. Select a different profile in **Strategy → Review models** for a new paid decision review. Imported games have this control under **Advanced review**. A review uses saved observations and can check selected Standard overhead clips. It leaves execution grades and the game's original analysis profile in place. Model changes have separate cache keys. See **Log** for the model IDs used during a job.
- **Cancel** stops future work. An in-flight request may already have been billed. Resume an interrupted job from its saved game. Successful parsed calls are cached per game and exact request. The same uploader can also reuse Gemini observations from games created in the past seven days when the video ID, range, sampling rate, model list, prompt and schema are identical. Edited YouTube footage at an unchanged URL may invalidate old observations. **Fix end** updates the shared score and hammer chain. Save before repairing. Repair and re-grading reuse matching calls. Review warnings and camera detections against the recording before relying on results. Missing scoreboard values stay unknown unless the final overhead view supports a score or a member enters it.
- **Strategy** opens a coaching review based on the current game, including imported shots and local edits. Team focus, practice drills, replay links and score scenarios run locally without a model request. Generating a fresh decision review is a separate paid operation using saved server observations. Each model decision excludes the throw’s outcome and later shots. Form estimates use four virtual shots at the position’s prior for hits, draws or all calls. Same-type execution averages use earlier graded calls only.
- **Export CSV** and **Save JSON** include this browser's overrides. **Load CSV / JSON** opens an original shot CSV or Endwise JSON locally in view-only mode. CSV imports can be saved to the shared library with a new title. Endwise preserves the source win probabilities even when you change the end score. Imported strategy summaries and decision scores are calculated from the supplied calls, using shot confidence as a proxy. Enter missing scores and target houses through **End scores & hammer** → **Fix end**. The already-loaded viewer can read JSON offline. Signing in, reloading the site, accessing the club database and YouTube playback require a connection. Clear browser site data on shared devices.
- **Check or correct splits** lets a reviewer enter or flag a split without changing the grade. Filter **Shots** using **Check splits**. Both the source and revised times are included in exports. For a playable recording, **Measure splits from video** uses the playback clock at each crossing, including during slow motion. Pause and mark the same edge of the stone at each line. Missing or obscured lines should stay unmeasured. Corrections stay local to this account and browser.
- **Start at** defaults to Delivery, with Broom and House available. **Set start here** saves a per-shot playback adjustment locally without changing analysis timestamps. Use **Reset start** to clear it. J/K or down/up select shots, Space plays, left/right seek five seconds, Shift + left/right seek one second, B/D/H cue replay views, 1–4 zoom and Esc resets.

## Video evidence and timing

Fast and Standard use overlapping scans with a camera map based on the target house. A near-to-far crossing from 7 to 20 seconds qualifies for a delivery candidate. An unusually fast or slow Quick observation also needs a visible broom cue to qualify for a complete end. Alignment weighs stone color, time between deliveries and repeated stick use by position. Disagreement between detected and observed colors or a stick/slide mismatch within a pair prompts an identity check.

The execution pass reads the board before and after the throw and looks for the forward push from the hack. Only the structured pre-shot board, score entering the end, hammer and remaining rocks inform the separate call read. A tap can indicate the destination, while the final broom sets the line. Open **Why this call?** for the evidence. The execution grader sees the estimated call and actual result. There are no separate split requests. Existing split readings and manual corrections remain available.

Delivery playback starts one second before a visible push or an original CSV clip timestamp. With only a near-hog detection, the estimate is six seconds earlier. Replays stay within the selected range. CSV exports retain the analysis timestamp separately from the replay link. MP4 links require club membership and resolve relative to the app.

Gemini rotates through configured models on temporary capacity errors. If necessary it makes one delayed retry after gateway or service failures, subject to the job limit. Completed calls remain cached by exact request. Resuming skips already graded Fast and Standard ends. Repair or a changed prompt can require new paid requests.

Gemini 4 Neon uses medium reasoning and allows at least 16,384 output tokens because reasoning counts toward the response limit. For Standard YouTube analysis with Neon, `NEON_VIDEO_CONCURRENCY` sets how many independent clips the server can check at once (1 by default, up to 8). Requests start at least 2.1 seconds apart. The server saves deliveries in order and waits for the end before grading it. Higher concurrency can increase charges per minute and the number of requests already in flight when you cancel. Check your provider quotas before increasing it.

## Using Strategy

Select a team in **Team focus**. Use the numbered arrow to cycle through its coaching points. Replay a call and compare the intended play, likely reply and acceptable miss before looking at the execution grade. **Copy call link** opens that game, end and rock for another signed-in member of the same deployment. Local edits stay on your device.

**At the broom** follows the selected shot. **What if the score changed?** lets you try other margins, hammer assignments and numbers of remaining ends. The displayed win estimates describe the position after each hypothetical end result. The Club League model assumes a blank retains hammer and a tie leads to an extra end. These estimates are separate from the original probabilities on an imported chart. The table does not model shot difficulty, the number of available counters, or local tie rules. With incomplete observations, confirm score and hammer before drawing conclusions.

**Decision spotlights** links to higher-pressure and disputed calls with at least medium certainty. **Decisions** filters by team, end, certainty and the difference between call quality and execution. A made shot earns at least 75%. The outcome matrix skips low-certainty and ungraded shots. The decision index scores Good, Defensible, Questionable and Poor at 100, 70, 30 and 0. Certainty weights are 1, 0.8 and 0.25. Leverage uses the pre-shot probability spread divided by the spread for scoring versus conceding one in a tied opening end. The weighting range is 0.35–3.5×. Incomplete scores or hammer information switch the index to shot-phase weights. A hammer flip indicates scoring but cannot establish the number of points.

The recommendations combine [Curling Canada’s five-rock analysis](https://www.curling.ca/blog/2018/06/15/thiessen-blog-five-rock-fgz-a-positive-change-for-curling/), [its example of keeping hammer with a blank](https://www.curling.ca/blog/2020/03/03/no-risk-no-reward/), [USA Curling’s introduction](https://www.usacurling.org/intro-to-curling) and [World Curling’s rules](https://worldcurling.org/wp-content/uploads/2026/10/Rules-of-Curling-2026.pdf). The practice drills and tactical comparisons are Endwise suggestions. Check the league’s five-rock and no-tick rules. A shot label alone cannot establish the position of a stone or a rules violation.

## Operations

The limit defaults to 12 GiB per recording and 40 GiB of total reserved video space. Change `MAX_UPLOAD_GB` and `STORAGE_GB` to fit your disk, leaving room for SQLite, its WAL and model cache. Uploads use 8 MiB chunks. Abandoned partial uploads expire after 24 hours. Each saved game retains its recording until deletion. Schedule secure, consistent backups of the entire data directory, including SQLite journal files and MP4s, with the service stopped or via atomic volume snapshots. Test restoration on an isolated instance. Rotate provider keys privately.

Sessions use opaque, HttpOnly, SameSite=Strict cookies with a seven-day lifetime. The server stores session and invitation digests and salted scrypt password hashes. Login throttling is per email and network address. Only enable `TRUST_PROXY=1` behind a trusted proxy that appends the actual client IP to X-Forwarded-For and blocks direct connections. Keep FFmpeg, Node and the base image patched.
