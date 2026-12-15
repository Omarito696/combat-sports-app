# FightTracker

React + Vite combat sports app connected to [Omarito696/combat-sports-app](https://github.com/Omarito696/combat-sports-app) and Supabase project `uutpqhebfybvsdajbdwv`.

## Run locally

Use Node.js 22 or later, then `npm ci`.

Real mode: copy `.env.example` to `.env.local`, supply the project's URL and **publishable** key, and run `npm run dev`. The existing local checkout is already configured. Sign in or register with Supabase Auth. No privileged database credentials belong in Vite environment variables. `.env.local` is ignored by Git.

Simulation: run `npm run dev:simulation` in another terminal. This starts a separate origin (port 5174 by default) with a persistent SIMULATION banner and a local demo identity. Complete onboarding to try profile persistence. It starts with an empty sports catalog. All simulation records stay in browser localStorage under `combat-sports:simulation:v1`. To reset the sandbox, remove that key using browser developer tools. Simulation mode creates no Supabase client and never falls back to the real backend.

If a port is occupied, Vite prints the alternative URL. Do not run both modes on the same origin.

## Database and authentication

`supabase/schema.sql` is the schema snapshot for a fresh project; it was applied to the connected project using Supabase migrations. Do not reapply it to an initialized database. Future changes should use reviewed migrations.

There are 15 entity tables. All have RLS enabled. Catalog reads are public; writes require a server-managed `app_metadata.role = admin` claim. Personal profiles, predictions, lineups, league memberships and leagues are owner-scoped. Score/resolution columns cannot be written by the browser. Backend scoring requires trusted server credentials. No simulated records were seeded into Supabase; the real catalog is intentionally empty until verified sports data is imported.

The real client rejects simulation provenance, and database constraints only accept `data_origin = real`. Provenance labels cannot establish factual accuracy: administrators must still verify source data before importing it. Random fallback ratings, AI live commentary generation, and date-based automatic completion writes have been removed. Fighters without stored ratings are unavailable in the lineup picker.

Email/password, email confirmation, Google OAuth, and password recovery use Supabase Auth. Configure Google provider credentials separately if Google login is needed. In Supabase Auth URL Configuration, allow each local URL used (for example `http://localhost:5173`, `http://127.0.0.1:5173`, and their `/reset-password` paths) plus deployed URLs. Confirmation emails may contain links rather than codes, depending on the project template. Complete real email confirmation/OAuth flows with your own account; no test accounts are created by this setup.

The former Base44 LLM integration is deliberately unavailable. AI/news generation requires a separately implemented trusted service; the app never substitutes generated content for live sports facts. No automatic real sports ingestion or scoring service is installed.

League records currently use owner-only visibility. Cross-account invite joins and public leaderboards need dedicated server APIs before enabling them for real users; the simulation store can exercise local league creation.

## UFC catalog sync

`node scripts/sync-ufc.js` checks one upcoming and one completed UFC card using the server-side `UFCALENDAR_API_KEY` in `.env.local`. Pass one or two UFCalendar event slugs to check specific cards. A default run uses six requests and does not write to the database.

Add `--publish` only when you intend to expose the selected data through the public catalog. Set `FIGHT_CATALOG_ADMIN_TOKEN` to a current access token for an existing app catalog admin. The run writes event, bout, and fighter records and adds confirmed result entries to the fight ticker. A refresh of the same card updates the same records. The importer enriches one fighter per card and does not generate in-round commentary.

Use `--refresh` to check the current or next card and the latest completed card in the past three days. When there is no recent result to refresh, the second slot rotates through later announced cards. It uses at most three UFCalendar requests per run and skips profile lookups. The GitHub Actions UFC catalog workflow runs this mode daily after the workflow is on the default branch and the repository has the `VITE_SUPABASE_URL` variable plus `UFCALENDAR_API_KEY` and `FIGHT_CATALOG_SERVER_KEY` secrets. Use a Supabase server key for the latter. Keep both keys out of frontend configuration. Reserve free-tier requests for manual backfills and avoid repeated workflow dispatches.

For detailed statistics, run `node scripts/sync-ufc.js --stats <UFCalendar bout ID> --publish` after importing the completed bout. Pass up to two IDs. Publishing uses two calls for a finish and three for a decision. When a refresh imports a completed card and enough quota remains, it also checks up to one bout whose stats have never been checked. A manual stats run can retry a bout after the provider adds data.

The UFC ticker reads automated confirmed results. During the event window or while a bout is live, it checks the app database every five seconds. These checks use no UFCalendar requests.

The workflow also checks for an ongoing UFC card every two hours. It checks the stored start time before calling UFCalendar, then refreshes only that card if the free quota can also cover the remaining daily schedule checks. These runs can add confirmed results during an event and the daily refresh catches results that arrive after the fight-night window. To request an extra refresh, dispatch the workflow with an event slug. That targeted run uses one provider request.

The workflow also accepts space-separated `bout_ids` for up to two completed bouts or `fighter_ids` for up to six fighters already in the UFC catalog. Profile refreshes use one request per fighter and preserve existing values where the source omits a field. Leave the other inputs blank.

For a targeted PFL card refresh, dispatch the same workflow with one or two event slugs in `pfl_event_slugs`. Each card uses one shared UFCalendar request to import the event, linked fighters, bouts, and settled results. PFL imports retain existing profiles for fighters already in the catalog. Use `pfl_fighter_ids` to enrich up to six imported PFL profiles. Fight-night checks include imported PFL events between three and seven hours after their first session starts, subject to the shared quota. These checks import settled results.

### Before enabling paid UFC live coverage

Run `node --test tests/ufc-live*.test.js` to replay sample WebSocket frames through the relay and render the fight ticker. The relay runs one provider connection and serves updates only for its configured UFC card. The app shows the clock, available stats and actions, and the final result until it appears in the catalog.

For a paid-feed test, run `node server/ufc-live-relay.js` with the server-only `UFCALENDAR_API_KEY` and the card's `UFC_LIVE_EVENT_SLUG` set. Start or build the frontend with `VITE_UFC_LIVE_ENABLED=true`. Vite forwards `/api/ufc-live` to the local relay on port 3002. For a hosted frontend, configure the same path on the app's origin to reach the running relay. Leave the frontend flag unset until testing with the server-side feed.

For PFL MENA 12, inspect the scheduled workflow runs during the December 11 card and compare the app's result entries with PFL's post-event report. Verify exactly one `fight_end` entry per settled bout and record any missing matchups. A successful run outside the card window only verifies that the job skips provider calls there.

After the December quota resets on January 1 at 00:00 UTC, use the UFCalendar event endpoints for `ufc-fight-night-2026-12-05` and `pfl-2026-11-14` to select provider bout IDs. Refresh the 14 completed UFC bouts in batches of at most two using the workflow's `bout_ids` input. Include one decision from the PFL Dubai card to check totals, rounds, and judges' scorecards. Verify the stored stats in the app before spending quota on the rest of the PFL card.

Near the monthly cap, the scheduled run holds back one request per remaining UTC day for schedule discovery. It refreshes card details when quota permits, prioritizing a live or recently completed event.

## Olympic wrestling archive

The Olympic wrestling importer uses the bracket snapshot in `scripts/data/olympic-wrestling.json`. Each division includes a pinned Wikipedia source revision. The snapshot contains normalized match facts from those articles and is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It excludes article prose, photos, and logos. The app retains links to the source revisions on match pages.

The app also loads `src/data/olympicWrestlingMetadata.json` on demand. Its standings are normalized from the published Wikipedia division tables under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Its birth dates and heights come from referenced [CC0 Wikidata statements](https://www.wikidata.org/wiki/Wikidata:Licensing) linked through the wrestler's Wikipedia article. Conflicting values and imprecise birth dates are omitted. Medal placements come from the final standings, independently of the original bracket outcomes.

Run `node scripts/import-paris-wrestling.js` to verify the archive without database writes. The **Import Paris 2024 wrestling archive** workflow publishes the historical divisions using stable event, athlete, match, and result IDs. Scores from older period-based brackets are shown by period. Walkovers may have no score. The archive records the outcomes in the source brackets, including original bouts where later medal reallocations changed the standings. Munich 1972, Montreal 1976, Moscow 1980, Los Angeles 1984, and Seoul 1988 include men's freestyle and Greco-Roman. Mexico City 1968 includes the ten divisions with published individual bout tables. Historical classification and penalty points are used to identify winners and are excluded from technical scores. A results row can be absent when a source lists a draw, double disqualification, bye, or an unresolved outcome.

## Additional wrestling competitions

`scripts/data/additional-wrestling.json` contains normalized Wikipedia facts under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It covers the 2025 UWW Senior Worlds, 2025 and 2026 NCAA Division I men's finals, and RAF event pages. Each event retains its source revision. The archive is a snapshot. Scheduled RAF matchups may change. The 2026 European Championships use pinned Wikipedia brackets across all 30 divisions. The 2026 Pan-American Championships and Bill Farrell Memorial use individual bout facts from linked USA Wrestling reports, including technical scores or finish times where reported. Those snapshots cover reported matches, with no assumed play-by-play.

Run `node scripts/import-paris-wrestling.js --additional` to validate this snapshot. Choose **additional** when dispatching the wrestling import workflow to publish these records. The importer preserves existing linked athlete profiles and publishes result entries only for completed matches.

The World Championships standings for 2022–2026 come from pinned Wikipedia division tables under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). They load separately from the match snapshots and link to their own source revisions.

The inaugural 2026 NCAA women’s finals use the Wikipedia results table with the 117 lb runner-up corrected against the [official NCAA bracket](https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/wrestling_champs_records/NC_WWR.pdf#page=10).

### Wrestling announcements and results

The **Review upcoming wrestling cards** GitHub workflow runs every three hours. Download its `wrestling-source-report` artifact for official RAF card differences, NCAA schedule and recap links, USA Wrestling regional and national event links, UWW calendar leads, and RAF YouTube announcement links. It records source errors in the report. Run it locally with `python -m pip install -r scripts/wrestling-monitor-requirements.txt`, then `python scripts/monitor-wrestling.py --output /tmp/wrestling-source-report.json --delta /tmp/raf-result-delta.json`. Validate the delta without writes using `node scripts/import-paris-wrestling.js --raf-results=/tmp/raf-result-delta.json`.

| Evidence | Use |
| --- | --- |
| Official RAF card entry | Strong evidence of an announced pairing. Additions and missing pairs go to review. An omission on its own does not establish a cancellation or replacement. |
| NCAA school probable lineup or press notes | Provisional. A school or host starting sheet can confirm a lineup. The official dual recap or match book confirms who actually wrestled and the result. |
| RAF official result plus a pinned Wikimedia result | Eligible for automatic publishing when an existing scheduled bout, named winner, method evidence and both final scores agree. The workflow updates that bout in place. Missing, conflicting or corrected results go to review. |
| Organizer period or action detail | RAF period points are published as cumulative checkpoints only when all reported periods reconcile to both totals. Explicit RAF takedown totals are included when the final result agrees and the period scores reconcile. USA Wrestling match notes and official NCAA recaps can supply selected actions and penalties after review. The monitor flags scorebooks, scoring summaries, and media leads. The app labels these actions as selected and links to the source. |
| UWW official calendar, draws and reports | Calendar and source links support review. Bulk results-book redistribution requires separate clearance under the applicable terms. A calendar date does not establish individual matchups. |
| Video titles, interviews, social posts and news | Leads. The workflow monitors RAF's public YouTube channel feed and links to eligible media on watched websites. Private social accounts and YouTube caption downloads are outside this workflow. |

The full scan also checks upcoming UWW event pages named in the catalog, USA Wrestling organizer links, InterMat articles, and the public video feeds from RAF, UWW, USA Wrestling, and FloWrestling. Reports preserve which lead came from an organizer or an independent outlet. FloWrestling links are for review. The monitor does not fetch its score feeds or paywalled pages. Iowa's official recap format supplies individual results for review. Its published probable-lineup tables are flagged as provisional. A final recap can establish who wrestled after a lineup change. The monitor uses UWW's public structured calendar metadata when event links are client-rendered and follows near-term event pages for draw and results links. Northern Iowa recap rows are also checked. Source disagreements with a uniquely matched catalog bout appear as review items in the report.

The RAF closeout window runs through seven days after the event. A result-only scan also runs twice an hour Friday through Monday UTC. Match Updates displays recorded scorecard actions and selected sourced actions once a bout completes. Automatic results can appear on the next successful run after both sources agree. The review snapshot importer can publish confirmed additions and corrections. Preserve the event title, stage and athlete keys to update a known bout in place. Mark the event completed after the full card is verified. Cito's free tier is for noncommercial evaluation. See [Cito pricing](https://docs.citoapi.com/pricing/) and [Cito terms](https://www.citoapi.com/terms/).

### Wrestling live ticker

`node --test tests/wrestling-live-ticker.test.js` replays a sample match through the local relay to the rendered ticker. For a real event, connect an authorized source adapter to `WRESTLING_LIVE_FEED_URL`, set `WRESTLING_LIVE_FEED_TOKEN` server-side if required, then run `node server/wrestling-live-relay.js`. The relay polls one HTTPS endpoint for the card, and the app uses its own origin's `/api/wrestling-live` route. Vite proxies that path to port 3003. The production in-bout ticker is paused pending an affordable authorized feed. Enable the frontend with `VITE_WRESTLING_LIVE_ENABLED=true` only after the feed is configured.

The source adapter returns JSON with a `bouts` array. Each entry uses the app's bout UUID as `id`, an ISO timestamp in `updatedAt`, and a `phase` of `waiting`, `wrestling`, `break`, or `finished`. When supplied, `period` and `clockRemaining` are numeric, `running` indicates a running countdown, and `points` and `cautions` use corner keys `a` and `b`. Action rows may carry `period`, `side`, `label`, `clockRemaining`, and `points`. A finished entry uses `result.winner`, `result.method`, and `result.official`. Leave unknown fields empty. The relay hides stale live clocks and distinguishes provisional results from official ones.

For college matches, the wrestling Events filter links to [Takedown LIVE](https://www.levelchanger.com/takedown-live). Its [branded team embed](https://www.levelchanger.com/takedown-live-embed) is documented for a team's own website and requires that team's Takedown account. Its [team export documentation](https://support.levelchanger.com/hc/en-us/articles/360026991011-Frequently-Asked-Questions) describes sharing CSV reports when the scoring team supplies the data. Coverage depends on which teams broadcast. The ticker still needs an authorized source for in-app ingestion.

## Checks

- `npm test`: simulation persistence and prevention of simulated writes through the real adapter.
- `npm run test:connection`: read-only catalog probes, private profile visibility, and rejected anonymous writes using the browser key.
- `npm run lint`: ESLint.
- `npm run build` and `npm run build:simulation`: production builds for each mode.
- `npm run typecheck`: existing project-wide JavaScript inference/component typing issues remain; this check is not currently clean.

Browser verification completed real-mode sign-in rendering and simulation onboarding/profile persistence after reload. Database role tests verified owner isolation, denied cross-user/catalog writes, protected scores, and rolled back their temporary data. Security advisors reported no findings. Dependency audit reported five inherited findings (four moderate, one high); resolving them requires dependency review/upgrades. Vite also reports a bundle size warning.

GitHub Actions runs installation, isolation tests, and a simulation build on push and pull requests. Production builds must use real-mode configuration, never the simulation build.

Run the **Wrestling ticker replay** workflow to exercise the in-bout relay without an upstream account. It checks the pre-bout state, running clock, outage, penalty, and final result with synthetic observations. For a local relay, run `node server/wrestling-live-relay.js --replay=tests/fixtures/wrestling-live-replay.json`. Each frame has elapsed time `atMs` and a `bouts` snapshot, with `null` representing a simulated outage. The normal production relay uses the authorized HTTPS adapter.

## Judo catalog

The judo archive starts with Paris 2024 individual Olympic divisions. The snapshot contains normalized bout facts under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) from linked Wikipedia revisions. The official IJF results provide a reference for placements. Scores reflect the recorded ippon and waza-ari columns. The scoring labels leave the technique and cause of the finish unspecified. Upcoming IJF tournament dates link to the official event pages. Individual matchups depend on confirmed draws.

Run `node scripts/import-paris-wrestling.js --judo` to validate the data. For a published IJF draw, run `node scripts/stage-judo-draw.js draw.json` to check a complete snapshot, then add `--write` to stage it in the catalog. The input contains `eventSource`, the official `source` ending in `/draw`, `publishedAt`, and `pairings`. Each pairing contains `stage`, `weight`, and `white` and `blue` objects with `key`, `name`, `country` and NOC `code`. Include only named matchups and use the same athlete key as the catalog when one exists. The checklist is draw publication and source rights, followed by batch validation of the whole snapshot. The production import retires superseded draw matchups still marked as scheduled. The **Import judo catalog** workflow publishes the snapshot. Judo records have their own identifier namespace.

For verified IJF contest results, use the same command with a batch containing `eventSource`, `source` ending in `/contests`, `publishedAt`, and `results`. Each entry uses the draw pairing fields plus `winner` (0 for white, 1 for blue), `method`, and optional `scores` and elapsed `finishTime`. Run without `--write` to validate the batch. A staged batch keeps unrelated matchups and previously reported stats. Use the catalog keys and existing corner order. A conflicting published winner requires a separately reviewed correction. Merging the catalog update triggers the production import.


Tokyo 2020 individual brackets and Tokyo and Paris mixed-team individual bouts are included. Profile birth dates and heights come from referenced [CC0 Wikidata statements](https://www.wikidata.org/wiki/Wikidata:Licensing). Profile bout totals describe the recorded matches, excluding walkovers. Individual Olympic medal labels use sourced finals and bronze matches.

The **Review judo draws and results** workflow checks pinned-source candidates three times a day through Wikimedia and records official IJF draw, entries, contests, and result links for review. The official links are reference pages. When an organizer publishes a draw time, the report flags whether that time has passed and records how many pairings are already in the catalog. A Wikipedia revision alone does not establish that a draw or result is ready to publish. IJF’s [terms of use](https://ijf.org/page/terms-of-use-en) restrict commercial use of its service content. Automated IJF score ingestion, media reuse, and in-bout updates require a suitable authorized source.

Athens 2004, Beijing 2008, London 2012, Rio 2016, Baku Worlds 2026, and finalist results for the 2026 Paris, Tokyo, Tbilisi, Dushanbe, and Ulaanbaatar Grand Slams are also included. Historical Athens, Beijing, and London scores retain the published notation. The 523 Athens and 525 Beijing bouts cover all 14 divisions at each Games, including repechage and both bronze matches in every division. Division totals were checked against the official results books. Atlanta 1996 adds 502 bouts across all 14 divisions, with medal bouts and available bracket results. Sydney 2000 adds 524 bouts across 14 divisions. Some Sydney preliminary contests and numerical scores are missing from the linked brackets. Paris 2024 and Baku explicitly marked penalties appear beside match scores. Licensed Commons photos have credits and license links on the athlete profiles. The local relay can validate judo score and penalty fields with synthetic observations. There is no production live judo provider configured.

Judoka profiles with an unambiguous [Wikidata IJF identifier](https://www.wikidata.org/wiki/Property:P4559) link to official IJF career results and contest history. In-app totals still count the bouts in this catalog. The local judo replay accepts explicitly reported `throw_attempt` and `submission_attempt` actions with an optional technique and clock. The replay also accepts explicitly reported `osaekomi_attempt`, `osaekomi_start`, and `toketa` actions with an optional `holdDuration` in seconds. These actions do not add points. An unscored hold from the Linz 2024 women’s -52 kg final is included on its bout page. Recorded actions are a partial account unless a source provides full coverage. Fight pages connect to the live panel when `VITE_JUDO_LIVE_ENABLED=true` and the relay has an authorized judo feed. The relay also accepts `throw_scored`, `osaekomi_scored`, and `submission_finished` actions in source order. The setting is disabled by default. Production still needs an authorized source that records those events. For a video-based trial, use footage supplied with permission for analysis, align the clock to the official scoreboard, and store candidate actions locally in source order. Compare candidate labels and athlete attribution against scored rounds and annotated attempts before using them in a live feed. The score stream alone cannot observe unscored actions. The text-only relay instead accepts `JUDO_TEXT_FEED_URL` and comma-separated `JUDO_TEXT_SOURCE_PREFIXES` for licensed publisher pages or account paths. An upstream adapter supplies a current bout snapshot with the catalog fight ID, phase, two exact judoka names, source URL, and ordered updates with `sequence`, `judoka`, `text` and `source`. The bridge accepts explicit calls such as `Throw attempt: Uchi-mata` or `Scoring hold: Kesa-gatame`, preserves source links, and ignores uncertain prose. A source adapter needs documented permission and a verified mapping from its contest IDs to app fights before enabling production. No video is required for this route.

### Additional judo and ADCC coverage

The historic judo archive includes attributed Barcelona 1992, Seoul 1988 and Los Angeles 1984 brackets. Coverage varies by round and excludes the Seoul women's demonstration tournament. The World Tour archive includes gold-medal bouts from the 2026 Astana, Abu Dhabi and Budapest Grand Slams and the Linz, Qingdao and Zagreb Grand Prix. Paris 2024 individual finals show contest times and available recorded scoring actions with links to the official contest sheets.

ADCC Worlds 2022, 2024 and 2026 appear under BJJ. The snapshot covers recorded finals and superfights, with scores, methods and times where the selected sources establish them. Run `node scripts/import-paris-wrestling.js --adcc` to validate the archive.

The judo review workflow also writes a coverage report for every catalog event. It counts sourced scores, finish times, penalties, recorded actions, and available athlete profile fields. Run `node scripts/audit-judo-coverage.js` to generate it locally. The 2026 continental finals snapshots cover Africa, Asia, Europe, Oceania, and Pan America. A division with a listed champion and no finalist does not create a bout.
