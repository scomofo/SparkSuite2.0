# SparkSuite

A daily music-practice studio for ten instruments — guitar, piano,
ukulele, mandolin, banjo, violin, lap steel, bass, drums, and vocals.
Short guided loops connect warmups, new skills, review, and musical
challenges with technique labs, theory tools, a tuner, and a stem mixer.
It is built for an adult learner: small tasks, one obvious next action,
and progress you can always pick back up.

The complete practice and progress specification — the daily loop,
checkpoints, microphone detection routing and scoring rules — is in
[docs/full-spec.md](docs/full-spec.md). This README is the map; the spec
is the contract.

## The daily loop

- **Studio** (`/`) — continue with the selected instrument, see the last
  seven days across the suite, switch instruments, review recent
  sessions. A day counts once even if several instruments were played.
- **Today** (`/today`) — start or resume the instrument's guided loop:
  a warmup, new material, a review item drawn from your weakest work,
  and a closing challenge or groove. Pausing or refreshing preserves
  finished exercises; the current unfinished exercise restarts at its
  introduction. Each instrument keeps its own checkpoint, and
  checkpoints expire at the next local calendar day.
- **Progress** (`/progress`) — saved musical pieces alongside 28 days of
  activity, XP, lesson mastery, marks, and the eight most recent
  sessions for the selected instrument.

In the daily loop, physical-instrument input is microphone-first, with a
live input-level meter available before the count-in. Detector routing
follows the cue shape: simultaneous chord tones use harmonic
attack/chord analysis, single-note lines use pitch/onset detection,
muted mandolin chops use a generic transient detector, vocals use pitch
tracking, and drums classify kick, snare, hi-hat/cymbal, or tom from
multi-band attack features when confidence is high — low-confidence hits
are not guessed. Strum direction is graded only when low/high attack
timing is confidently separated; ambiguous chord spectra fall back to
timing-only scoring. Audio is analyzed locally in the browser and is
never recorded or uploaded. A visual-only, unscored option remains when
a microphone cannot be used. Drums can also be played from a MIDI kit
(opt-in Web MIDI input, General MIDI drum map).

## Guided learning

**Learn** (`/learn`) holds 80 original lessons — eight per instrument,
two at each of four stages: foundations, beginner, intermediate, and
advanced. Every lesson has an explanation, a concrete example, a
three-part practice attempt, and an understanding check with feedback.
All levels are open; prerequisites are suggestions, not locks.

- Each lesson's **Try it** step opens one of 80 guided exercises on the
  technique route (`/techniques?lesson=<curriculum-id>`), with the
  matching instrument, notes, rhythm, chord diagrams, and practice
  goal. Tempo is 40–100 BPM, with notes-plus-click, click-only, or
  visual-only guides and a four-count lead-in.
- Lesson steps and answers save per instrument and survive calendar-day
  changes. Reviews are offered 1, 3, 7, then 14 days after a lesson is
  explored; early or repeated same-day reviews do not advance the
  schedule, and missed dates remove nothing.
- A milestone means the learner reported an attempt and answered the
  check. It does not measure proficiency, award timing XP, or complete
  a daily loop — learning progress is stored separately from practice
  progress, under the `sparksuite.learning.v1` browser key.

**Start** (`/start`) is a skippable per-instrument setup: experience
level (starting from zero through advanced) and a session length of
about 2, 5, or 10 minutes. Experience picks the starting lesson without
completing or locking earlier ones; a two-minute preference offers a
pause after one lesson step. The next action resumes unfinished learning
or a musical piece first, then a due review, then a first piece or the
next lesson.

Each instrument also has one original short first piece at
`/milestone?instrument=<instrument>` — guitar's is "Em to G, then home,"
drums' is "A groove with a landing," vocals' is "Here we go, back at
home" — each with an optional musical variation. A whole-piece attempt
plus a reflection saves the arrangement's tempo, guide, variation, and
an optional 240-character note. Saved pieces live in **Progress** under
"Music to come back to," one version per instrument, and replay restores
their settings without overwriting the saved version until you save
again. The full piece table is in the spec.

## Labs, theory, tuner, stems

- **Techniques** (`/techniques`) — per-instrument labs: fingerstyle for
  guitar, groove for bass, strum for ukulele, bow for violin, bar for
  lap steel, roll for banjo, pick for mandolin, hands for piano, breath
  for vocals, plus the shared lesson-practice player (fretboard, piano
  keyboard, bass neck, drum pads, chord diagrams).
- **Theory** (`/theory`) — an interactive circle of fifths and a theory
  fretboard.
- **Tuner** (`/tuner`) — microphone tuner using YIN pitch detection
  (`src/lib/spark/tuner.ts`), with per-string targets for the selected
  instrument.
- **Stem Lab** (`/stems`) — load a song already split into stems
  (vocals, drums, bass, guitar, piano, other) and practise against it:
  per-stem gain, mute and solo, minus-one presets, and an A–B loop.
  Per-song mixes persist on the device, keyed by stem file names and
  durations. SparkSuite does not split songs itself — separation is done
  beforehand with Demucs on your own computer, and stems are never
  re-aligned: sample 0 of every stem is the start of the song. See
  [docs/stems.md](docs/stems.md).
- **Skills** (`/skills`) and **Techniques** browse the underlying
  exercise and riff libraries; per-instrument riff sets are covered by
  their own tests in `src/lib/spark/`.

## AI coach (optional)

The coach (`/coach`) reads the selected instrument's current lesson or
project and offers one practical next step, a stopping point, and a
reflection question. Its pedagogy mapping (NAfME processes, CAST UDL
supports) is in [docs/coach.md](docs/coach.md). Two ways in:

- **Your own key** — in **Settings → AI coach**, paste an OpenAI key to
  use for the current tab session only. It is held in memory, sent only
  with requests you explicitly make, and cleared on refresh.
- **Hosted pilot** — disabled by default; requires `SPARK_COACH_ENABLED`,
  `OPENAI_API_KEY`, and `SPARK_COACH_ACCESS_CODE` on the server.

The server route (`src/routes/api/coach.ts`) calls OpenAI's Responses
API with a fixed model and structured output; the model cannot supply
routes, completion status, or XP. The normal learning path works with
neither setup. `SPARK_COACH_ENABLED=false` disables both modes.

## Progress, sync, and backups

Progress is saved locally first, so practice remains available offline.
With sign-in and cloud sync configured, the account snapshot also syncs
suite progress and history, learning records and review schedules,
instrument preferences, valid same-day loop checkpoints, and
shared-phrase notes and stages. Cloud writes are revision-checked; if
two computers have diverged, the app offers an explicit merge, cloud
restore, or cloud replacement instead of silently overwriting, and the
merge preserves additive XP deltas when a common sync baseline exists.
Audio is never uploaded, and coach API keys and local recovery copies
are not part of the synced profile.

**Account & sync** (`/account`) also exports and imports a portable JSON
backup. Importing first keeps a local recovery copy, and an imported
backup does not automatically overwrite the cloud profile.

Sync requires a deployment with real sign-in and a persistent Postgres
database: `VITE_AUTH_ENABLED=true`, `BETTER_AUTH_URL` set to the app's
canonical public URL, `DATABASE_URL`, and the deployment's
`GROK_AUTH_CLIENT_ID` / `GROK_AUTH_CLIENT_SECRET` (plus
`GROK_AUTH_ISSUER` only for a non-default broker). Without those, use
the local profile and JSON backups; do not assume progress is synced
between computers.

## Development

Use Node 22.12+ (CI checks Node 22 and 24).

```sh
npm ci
npm run dev   # http://localhost:8083
```

`startup.sh` also starts the development server from any checkout
location. `npm run build` produces the production build and runs the
database migrations (`npm run db:migrate`); `npm run preview` serves
the built output.

## Files

- `src/routes/` — `index` (Studio), `today`, `learn`, `practice`,
  `techniques`, `theory`, `tuner`, `stems`, `skills`, `progress`,
  `milestone`, `start`, `results`, `coach`, `account`, `settings`,
  `login`, and `api/coach.ts` plus `api/auth/`.
- `src/lib/spark/` — the application core:
  - `core.ts`, `types.ts`, `instruments.ts` — shared types and the ten
    instrument definitions.
  - `daily-plan.ts`, `session.ts`, `checkpoint.ts`, `practice.ts`,
    `progress.ts`, `activity.ts`, `milestones.ts` — the daily loop and
    its bookkeeping.
  - `curriculum.ts`, `learning.ts`, `learning-profile.ts`,
    `next-learning-action.ts`, `side-quests.ts` — the 80 lessons and
    the review schedule.
  - `audio.ts`, `acoustic-input.ts`, `mic-session.ts`,
    `strum-detection.ts`, `tuner.ts`, `midi-drums.ts` — input,
    detection, and tuning.
  - per-instrument judging and riff libraries (`guitar.ts`, `bass.ts`,
    `open-string-judging.ts`, `vocal-judge.ts`, and the `*-riffs`
    modules), each with tests.
  - `theory.ts`, `stems.ts`, `stem-engine.ts` — theory tools and the
    Stem Lab engine.
  - `coach.ts`, `coach-pedagogy.ts`, `nafme.ts`, `udl.ts`,
    `psychology.ts` — coach context and its pedagogy mappings.
  - `storage.ts`, `profile-snapshot.ts`, `profile-sync-*.ts` — local
    persistence and account sync.
- `src/components/` — instrument surfaces (`fretboard.tsx`,
  `piano-keyboard.tsx`, `bass-neck.tsx`, `drum-pads.tsx`,
  `chord-diagram.tsx`, `circle-fifths.tsx`, `rhythm-highway.tsx`),
  lesson and session players, and the per-instrument labs in
  `src/components/labs/` including `stem-lab.tsx`.
- `src/store/` — Zustand stores for practice state, learning state, and
  profile sync.
- `src/lib/server/coach.server.ts` — the server half of the coach.
- `docs/full-spec.md` — the full practice and progress specification.
- `docs/coach.md` — coach behaviour, configuration, and release checks.
- `docs/stems.md` — how to make stems with Demucs.
- `docs/adult-learning-validation.md` — what the adult-learning pass
  changed and what it does and does not establish.
- `docs/handoff/` — per-instrument content notes and the content guide.
- `scripts/` — dev/preview tooling and the browser check suites
  (`browser-verify.mjs` and the per-feature `*-browser.mjs` scripts).
- `migrations/` — auth and profile-sync database migrations.

## Verification

```sh
npm test              # node scripts/run-tests.mjs — discovers every
                      # *.test.mjs under scripts/ and *.test.ts under
                      # src/ (47 test files) and refuses a zero-test run
npm run test:scripts  # scaffold/tooling tests only
npm run test:src      # application tests only
npm run build
npm run typecheck
npm run lint
node scripts/browser-verify.mjs
```

CI (`.github/workflows/ci.yml`) runs these on pull requests and pushes
to `main`: Linux on Node 22 and 24, Windows on Node 24. The Linux
Node 24 lane additionally runs `npm audit --audit-level=high` and the
browser checks, and uploads the screenshots as the `browser-evidence`
artifact. The browser checks require Playwright Chromium and a
successful build; they cover desktop, 390px mobile, and 320px layouts,
keyboard interaction, and exercise recovery through reloads and
instrument switching, against both the development server and the
production build. Browser microphone testing uses a generated signal —
it is not an acoustic accuracy benchmark, and the spec says so.

Exported from a Grok App Builder project.
