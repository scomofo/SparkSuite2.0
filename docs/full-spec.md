# SparkSuite

A daily music-practice studio for guitar, piano, ukulele, mandolin, banjo, violin, lap steel, bass, drums, and vocals. Short guided loops connect warmups, new skills, review, and musical challenges with technique labs, theory tools, and a tuner.

## Development

Use Node 22.12+ (CI checks Node 22 and 24).

```sh
npm ci
npm run dev
```

`startup.sh` also starts the development server from any checkout location. The existing environment wrapper, PWA branding, and Vercel build remain in place.

## Practice and progress

- **Studio:** continue with the selected instrument, see the last seven days across the suite, switch instruments, and review recent sessions. A day counts once even if several instruments were played.
- **Today:** start or resume the instrument's guided loop. Pausing or refreshing preserves finished exercises; the current unfinished exercise restarts at its introduction. Each instrument has its own checkpoint.
- **Progress:** revisit saved musical pieces alongside 28 days of activity, XP, lesson mastery, marks, and the eight most recent activity entries for the selected instrument.

Studio, Today and Results share a seven-day count across instruments. Progress distinguishes scored loops from learner-confirmed lesson, piece and loop practice. Self-reports are kept once per activity type and instrument for each of the last 60 logged dates. They survive backup and profile merge. They do not award XP, scored streaks or mastery. Playing a guide, skipping or hearing a reference alone leaves the count unchanged.

Today estimates playing time from the actual tempo, meter, bars and count-ins. Optional setup, listening and breaks take additional time. A scored exercise requires at least one credited hit. Results lists exercises without matches separately, excludes them from the scored average and lets the player confirm unscored practice after a visual pass or a mic run with no matches. Only a loop with credited hits in every exercise earns the completion bonus. Older scores are preserved. If a guitar learner is still working on string orientation after two loops below 70%, a short review alternates between Em and the opening change at a slower tempo. After a player meets every lesson threshold for an instrument, two different songs rotate by date.

Progress is saved locally first so practice remains available offline. When you sign in with a real account and cloud sync is configured, the account snapshot also syncs suite progress and history, learning records and review schedules, instrument preferences, valid same-day loop checkpoints, and shared-phrase notes/stages. Without configured sign-in, progress remains on this browser until you export and import a JSON backup. Checkpoints expire at the next local calendar day, when the curriculum/plan changes, or when the saved progress changes. Finishing clears the checkpoint; restoring one does not award XP or mark a day complete. In the daily guided loop, physical-instrument input is microphone-first. A live input-level meter is available as soon as microphone access is enabled, including before the count-in, so you can confirm that sound is reaching the browser before starting a scored attempt. Detector routing follows the cue shape: simultaneous chord tones use harmonic attack/chord analysis, single-note string and keyboard lines use pitch/onset detection, muted mandolin chops use a generic transient detector, vocals use pitch tracking, and drums classify kick, snare, hi-hat/cymbal, or tom from multi-band attack features when confidence is high. Strummed chords are checked for sounding-note coverage when the spectrum is clear; down/up direction is graded only when low/high attack timing is confidently separated. A microphone cannot see hand or finger placement, and ambiguous chord spectra fall back to timing-only scoring. Drum attacks use low/mid/high spectral shape to classify kick, snare, hi-hat/cymbal, or tom, but this remains a heuristic and low-confidence hits are not guessed. Audio is analyzed locally in the browser and is not recorded or uploaded. A visual-only, unscored option remains available when a microphone cannot be used.

## Checking microphone input

In a scored daily loop, choose **Enable microphone** before the count-in. The live signal bar should move as soon as you play, even before the lesson begins. The app shows the actual input in use and, when multiple microphone devices are available, offers a **Microphone source** selector. During a scored exercise it also shows how many instrument attacks were recognized. This distinguishes three separate problems:

- **No bar movement:** the selected input is silent or not the right microphone. Check system/browser permission and switch to the microphone closest to the instrument.
- **Bar moves but no recognized attacks:** audio capture works, but the instrument detector is rejecting the sound. Try a stronger isolated strum/note with headphones for the metronome; this is not proof the learner played incorrectly.
- **Attacks recognized but no credited hits:** check the timing cues and instrument/pitch assessment. A recognized attack is not automatically a correctly played lesson event.

The analyser uses a long FFT for detecting pitches and chord notes, but a short recent-audio window for detecting strum attacks so the event is not diluted. **Browser testing uses a generated microphone signal, not an acoustic accuracy benchmark.** Acceptance on real instruments, microphones and rooms remains necessary; do not interpret a moving level bar as verified musical correctness. Raw microphone audio remains on-device.

## Guided learning

**Learn** adds 80 original lessons: eight each for guitar, piano, ukulele, mandolin, banjo, violin, lap steel, bass, drums, and vocals. Every path has two lessons at each stage: foundations, beginner, intermediate, and advanced. Lessons progress from first sounds and a steady pulse to instrument-specific harmony, rhythmic control, interpretation, and an independent arrangement or performance project. These are a practical learning path, not a certification or a complete substitute for instrumental instruction.

Each lesson has an explanation, a concrete example, a three-part practice attempt, and an understanding check with feedback. Selected lessons include optional synthesized pitch references. All levels are available; prerequisites are suggestions for learners who need the earlier concepts.

- **One step:** default to a small starting task, then offer a natural stopping point. A whole-lesson option keeps the three stages together. Time estimates are guides; nothing is timed or automatically advanced.
- **Return:** save the exact lesson step and answer separately for each instrument. These checkpoints survive calendar-day changes. Studio and Today point back to the current learning step.
- **Review:** offer one previously explored idea after 1, 3, 7, then 14 days. Early or repeated same-day reviews do not advance the schedule. New lessons stay available, and missed review dates remove nothing.
- **Honest progress:** a milestone means the learner reported an attempt and answered the check. It does not measure instrumental proficiency, award timing XP, or complete a daily practice loop. Existing practice data remains unchanged in its own storage.
- **Storage:** learning uses `sparksuite.learning.v1` as the browser's working copy. Corrupt entries are sanitized, unknown lessons are ignored, and failed saves are reported. With Account & sync configured, this learning state is included in the account snapshot; otherwise it remains local and can be moved with a JSON backup.

### Matching lesson practice

Every lesson opens one of **80 guided exercises** from the lesson's **Try it** step; the final two per instrument are three-stage projects. The existing technique route accepts `?lesson=<curriculum-id>` and selects the matching instrument, notes, rhythm, chord diagrams, and short practice goal. For example, `?lesson=guitar-em-to-g` opens four bars of Em → G with a strum on each beat 1 and preparation counts between changes. General technique-lab links continue to work.

- Choose 40–100 BPM and notes with a click, click only, or a visual-only guide. Each pass has a four-count lead-in and stops automatically. Stop, Escape, leaving the page, and hiding the tab cancel playback. Returning never starts it automatically.
- Tempo, guide choice, and the practice check-in save with the lesson across reloads, days, and instrument changes. Studio and Today resume an unfinished guided exercise directly. Playback position is intentionally restarted from the count-in after a pause.
- The learner explicitly records an attempt and chooses a reflection. Either reflection allows continuing to the lesson's understanding check; retry advice is specific to the exercise. Playback alone does not record an attempt, complete a lesson, award XP, or alter review dates.
- Synthesized pitch/rhythm guides and reusable chord diagrams, keyboards, bass necks, and drum pads support practice with an instrument. No microphone is requested and no instrumental accuracy is inferred. Written practice remains available for all 80 lessons.

### Personal starting points and first pieces

**Studio** and **Today** offer a skippable setup at `/start`: choose an instrument, experience (starting from zero through advanced), and about 2, 5, or 10 minutes. Preferences save independently for each instrument and remain editable. Experience chooses the starting lesson without completing or locking earlier lessons. With a two-minute preference, guitar lessons go straight from the introduction to practice and offer a pause after the written attempt. The other paths offer a pause after each step. Choosing five or ten minutes keeps the lesson together. Time is a planning preference, with no countdown.

The next action resumes unfinished learning or a musical piece, respecting the most recently chosen kind of work. After a delayed review, a new lesson can lead while another review stays available. A first piece can take priority as soon as its preparation is complete. Help preserves the original completion and schedules a shorter review interval when due. Changing setup keeps both existing places. Existing learners can continue without filling in setup.

Each learning path also opens one original short piece at `/milestone?instrument=<instrument>`. All pieces remain available even before their preparation lessons:

| Instrument | First piece                  | Optional musical change                           |
| ---------- | ---------------------------- | ------------------------------------------------- |
| Guitar     | Em to G, then home           | Add a second strum in the first three bars        |
| Piano      | A little question and answer | Hold the last C through the final count           |
| Ukulele    | Three chords and a return    | Add a downstroke on beat 3                        |
| Mandolin   | Two courses and a return     | Chop on beats 2 and 4 in the first three bars     |
| Banjo      | Roll home to G               | Hammer on to fret 2 in the first roll             |
| Violin     | Open strings and a first finger | Slur D–E in one bow in the first three bars    |
| Lap steel  | Home, away, and home         | Slide the bar into every change                   |
| Bass       | Roots that come back home    | Leave space on beats 2 and 4                      |
| Drums      | A groove with a landing      | Put a tom in the final fill                       |
| Vocals     | Here we go, back at home     | Raise the second phrase and descend to the ending |

For beginner guitar, Studio offers the E–F–E reference, individual notes and tuner before setup. The first lesson leads straight to practice. The first piece supports isolating the Em → G change in bars 1–2 and slowing the original pattern by 10 BPM down to 40 BPM. Compare synthesized versions or tap the two downbeats. Only the last two tap intervals and their tempos are saved with the piece. This measures the taps, with no microphone or playing grade. The optional four-bar Stem Lab track follows the chosen tempo with bass and drums and starts with the guitar muted. Imported stems remain available separately.

A two-minute setup starts with one bar and a natural pause. A first-bar attempt saves a return point for the whole piece; it cannot save a completed version. A whole-piece attempt plus either reflection allows saving the arrangement's tempo, guide, variation, and an optional 240-character note. These are self-reported attempts and arrangement settings, not audio recordings or instrumental grades. They do not award timing XP, complete daily loops, or complete lessons.

**Music to come back to** in Progress holds one saved version per instrument. A new attempt preserves that version until the learner explicitly saves again. Replay restores its settings and note, waits for the learner to start playback, and leaves the old version available during the new attempt. Saves use the existing browser-local learning key and survive day changes; older v1 learning saves remain readable. They continue to work without signing in or enabling cloud sync, and are included in the profile snapshot when sync is configured.


## Account sync and portable backups

Sign in from **Account & sync** using Google or X to keep a learner profile available on multiple computers. This requires a deployment with real sign-in enabled and a persistent Postgres database: configure `VITE_AUTH_ENABLED=true`, `BETTER_AUTH_URL` to the app's canonical public URL, `DATABASE_URL`, and the deployment's `GROK_AUTH_CLIENT_ID` and `GROK_AUTH_CLIENT_SECRET` (plus `GROK_AUTH_ISSUER` only when using a non-default broker). Do not use the shared live-preview credentials for a public deployment. If these settings are not provisioned, keep using the local profile and JSON backups; do not assume progress is synced between computers. Once configured, SparkSuite syncs instrument preferences, daily practice progress and history, lesson completion and review scheduling, milestones, saved shared-phrase notes/stages, and valid same-day session checkpoints. Audio is never uploaded, and temporary coach API keys and local recovery copies are not part of the synced profile.

The browser keeps a local copy for offline use, and local practice loads immediately even if account sign-in or the cloud service is slow. Cloud sync runs alongside the local experience; if local work changes while a cloud response is in flight, SparkSuite preserves that work and retries rather than applying a stale snapshot. Cloud writes are revision-checked; if two computers have diverged, SparkSuite offers an explicit merge, cloud restore, or cloud replacement instead of silently overwriting one copy. The merge combines independent lesson records, mastery and history, and preserves additive XP deltas when a common sync baseline exists.

**Account & sync** also exports and imports a portable JSON backup. Importing first keeps a local recovery copy, and an imported backup does not automatically overwrite the cloud profile. Keep an export somewhere you control as an additional recovery option.

The short stages, visible next action, and recoverable place apply [W3C cognitive accessibility guidance](https://www.w3.org/TR/coga-usable/). They are design choices to support attention and memory; actual learner usability still needs feedback from adults with ADHD.

## Verification

```sh
npm test
npm run build
npm run typecheck
npm run lint
node scripts/browser-verify.mjs
```

CI runs these checks on pull requests and main on Linux Node 22/24 and Windows Node 24. The Linux Node 24 lane also checks desktop, 390px mobile, and 320px layouts, keyboard interaction, exercise recovery through reloads and instrument switching, and single session finalization against development and production builds. Screenshots and verdicts are attached as the `browser-evidence` workflow artifact. The Linux Node 24 lane rejects dependency advisories at high severity or above.

The browser checks require Playwright Chromium and a successful build. `scripts/browser-verify.mjs` starts the development server, checks the app's development and built output, and stops its production QA preview afterward. Evidence saves in the checkout's `screenshots/` directory (`/workspace/screenshots` in the hosted sandbox). Smoke checks wait for usable content and reject empty/loading output, horizontal overflow, application errors, required branding/auth warnings, and production baseline divergence. Fixture pages exercise these failure gates before the app checks run. The learning checks cover pacing, feedback, exact-step recovery, all ten instruments, advanced access, review scheduling, and failed saves on both builds. The lesson UX suite preserves answer/reload recovery, inline-help audio cleanup, instrument isolation, and supported versus independent review spacing. Guided-practice checks also cover all 80 exercise links, bounded playback, tempo and reflection recovery, the return to the understanding check, and legacy/invalid technique links.

Personalized-learning checks cover all four starting levels on all ten instruments, 2/5/10 minute scopes, existing-save compatibility, unfinished-work precedence, first-bar and reflection guards, independent saved versions, replay settings and notes, mobile layouts, and failed saves.

## Progress-aware coach

SparkSuite includes an optional AI coach. It uses the learner's current lesson or project to offer one practical next step, with NAfME musical processes and UDL supports informing the guidance. In **Settings → AI coach**, a learner can add their own OpenAI key for the current tab session; refreshing or closing the page clears it. Requests are made only when they ask and use their OpenAI account. A separately configured hosted pilot can use an app-owner key and private access code. The normal learning path remains available without either setup. See [coach behavior, configuration, and release checks](docs/coach.md).
