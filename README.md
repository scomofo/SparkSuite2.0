# SparkSuite

SparkSuite is a practice app for people learning an instrument as adults. It covers ten of them — guitar, piano, ukulele, mandolin, banjo, violin, lap steel, bass, drums, and vocals — and gives you a short session each day instead of a pile of menus: a warmup, something new, a review item picked from your weakest work, and a challenge to finish. There are also technique labs, theory tools, a tuner, and a stem mixer for playing along with songs.

The full spec — the daily loop, checkpoints, how microphone detection is routed and scored — is in [docs/full-spec.md](docs/full-spec.md).

## The daily loop

- **Studio** (`/`) is the home screen: pick up where you left off on the selected instrument, see your last seven days, switch instruments, look at recent sessions. A day counts once, even if you played three instruments.
- **Today** (`/today`) runs the session. If you pause or refresh, finished exercises stay finished; the one you were in the middle of restarts from its introduction. Each instrument keeps its own checkpoint, and checkpoints expire at the end of the local calendar day.
- **Progress** (`/progress`) shows your saved pieces, 28 days of activity, XP, lesson mastery, marks, and the eight most recent sessions for the selected instrument.

For physical instruments, input is microphone-first, with a live level meter before the count-in so you're not playing into a dead mic. Which detector runs depends on the cue: chords go to harmonic attack/chord analysis, single-note lines to pitch and onset detection, muted mandolin chops to a generic transient detector, vocals to pitch tracking. Drums are classified as kick, snare, hi-hat/cymbal, or tom from multi-band attack features — but only when the classifier is confident. Low-confidence hits aren't guessed at. Strum direction is graded only when the low/high attack timing separates cleanly; if the chord spectrum is ambiguous, scoring falls back to timing alone. All of this analysis happens locally in the browser. Audio is never recorded and never uploaded, and there's a visual-only, unscored mode for when a microphone isn't an option. Drums can also come from a MIDI kit (opt-in Web MIDI, General MIDI drum map).

## Guided learning

**Learn** (`/learn`) holds 80 lessons written for this app — eight per instrument, two at each of four stages (foundations, beginner, intermediate, advanced). Each lesson has an explanation, a concrete example, a three-part practice attempt, and an understanding check with feedback. Nothing is locked; prerequisites are suggestions.

- The **Try it** step in each lesson opens one of 80 guided exercises (`/techniques?lesson=<curriculum-id>`) with the right instrument, notes, rhythm, chord diagrams, and practice goal already loaded. Tempo runs 40–100 BPM, guides can be notes-plus-click, click-only, or visual-only, and there's a four-count lead-in.
- Lesson steps and answers save per instrument and survive calendar-day changes. Reviews come due 1, 3, 7, then 14 days after you explore a lesson. Reviewing early, or twice in one day, doesn't advance the schedule, and missing a date costs you nothing.
- A "milestone" here just means you reported an attempt and answered the check. It isn't a proficiency measurement, it doesn't award timing XP, and it doesn't complete a daily loop. Learning progress is stored separately from practice progress, under the `sparksuite.learning.v1` browser key.

**Start** (`/start`) is a short, skippable setup per instrument: your experience level (from zero to advanced) and a session length of roughly 2, 5, or 10 minutes. Experience chooses your starting lesson; it doesn't complete or lock the earlier ones. A two-minute preference gets you a pause after one lesson step. The "next action" logic resumes unfinished learning or a musical piece first, then a due review, then a first piece or the next lesson.

Each instrument also has one short original first piece at `/milestone?instrument=<instrument>` — guitar's is "Em to G, then home," drums' is "A groove with a landing," vocals' is "Here we go, back at home" — each with an optional variation. Play the whole piece, add a reflection, and the app saves the arrangement's tempo, guide, variation, and an optional note (up to 240 characters). Saved pieces live in **Progress** under "Music to come back to," one version per instrument. Replaying one restores its settings but doesn't overwrite the saved version until you save again. The full piece table is in the spec.

## Labs, theory, tuner, stems

- **Techniques** (`/techniques`) — one lab per instrument: fingerstyle for guitar, groove for bass, strum for ukulele, bow for violin, bar for lap steel, roll for banjo, pick for mandolin, hands for piano, breath for vocals. This is also where the shared lesson-practice player lives (fretboard, piano keyboard, bass neck, drum pads, chord diagrams).
- **Theory** (`/theory`) — an interactive circle of fifths and a theory fretboard.
- **Tuner** (`/tuner`) — a microphone tuner using YIN pitch detection (`src/lib/spark/tuner.ts`), with per-string targets for the selected instrument.
- **Stem Lab** (`/stems`) — load a song that's already split into stems (vocals, drums, bass, guitar, piano, other) and practise against it: per-stem gain, mute and solo, minus-one presets, an A–B loop. Mixes persist per song on the device, keyed by stem file names and durations. SparkSuite doesn't split songs itself — that's done beforehand with Demucs on your own computer. Stems are never re-aligned: sample 0 of every stem is the start of the song. See [docs/stems.md](docs/stems.md).
- **Skills** (`/skills`) and **Techniques** also browse the underlying exercise and riff libraries. The per-instrument riff sets have their own tests in `src/lib/spark/`.

## AI coach (optional)

The coach (`/coach`) reads the selected instrument's current lesson or project and suggests one practical next step, a stopping point, and a reflection question. Its pedagogy mapping (NAfME processes, CAST UDL supports) is documented in [docs/coach.md](docs/coach.md). Two ways to turn it on:

- **Your own key** — in **Settings → AI coach**, paste an OpenAI key. It's used for the current tab session only: held in memory, sent only with requests you explicitly make, gone on refresh.
- **Hosted pilot** — off by default. Needs `SPARK_COACH_ENABLED`, `OPENAI_API_KEY`, and `SPARK_COACH_ACCESS_CODE` on the server.

The server route (`src/routes/api/coach.ts`) calls OpenAI's Responses API with a fixed model and structured output; the model can't supply routes, completion status, or XP. And none of this is required — the normal learning path works with neither setup. `SPARK_COACH_ENABLED=false` disables both modes.

## Progress, sync, and backups

Progress saves locally first, so practice works offline. If sign-in and cloud sync are configured, the account snapshot also syncs suite progress and history, learning records and review schedules, instrument preferences, valid same-day loop checkpoints, and shared-phrase notes and stages. Cloud writes are revision-checked. If two computers have diverged, the app makes you choose — merge, restore from cloud, or replace the cloud copy — rather than silently overwriting, and a merge preserves additive XP deltas when there's a common sync baseline. Audio is never uploaded, and coach API keys and local recovery copies aren't part of the synced profile.

**Account & sync** (`/account`) also exports and imports a portable JSON backup. Importing keeps a local recovery copy first, and an imported backup doesn't automatically overwrite the cloud profile.

Sync needs a deployment with real sign-in and a persistent Postgres database: `VITE_AUTH_ENABLED=true`, `BETTER_AUTH_URL` set to the app's canonical public URL, `DATABASE_URL`, and the deployment's `GROK_AUTH_CLIENT_ID` / `GROK_AUTH_CLIENT_SECRET` (plus `GROK_AUTH_ISSUER` only for a non-default broker). Without those, stick to the local profile and JSON backups — don't assume progress follows you between computers.

## Development

Use Node 22.12+ (CI checks Node 22 and 24).

```sh
npm ci
npm run dev   # http://localhost:8083
```

`startup.sh` starts the dev server from any checkout location. `npm run build` produces the production build and runs the database migrations (`npm run db:migrate`); `npm run preview` serves the built output.

## Files

- `src/routes/` — `index` (Studio), `today`, `learn`, `practice`, `techniques`, `theory`, `tuner`, `stems`, `skills`, `progress`, `milestone`, `start`, `results`, `coach`, `account`, `settings`, `login`, and `api/coach.ts` plus `api/auth/`.
- `src/lib/spark/` — the application core:
  - `core.ts`, `types.ts`, `instruments.ts` — shared types and the ten instrument definitions.
  - `daily-plan.ts`, `session.ts`, `checkpoint.ts`, `practice.ts`, `progress.ts`, `activity.ts`, `milestones.ts` — the daily loop and its bookkeeping.
  - `curriculum.ts`, `learning.ts`, `learning-profile.ts`, `next-learning-action.ts`, `side-quests.ts` — the 80 lessons and the review schedule.
  - `audio.ts`, `acoustic-input.ts`, `mic-session.ts`, `strum-detection.ts`, `tuner.ts`, `midi-drums.ts` — input, detection, and tuning.
  - Per-instrument judging and riff libraries (`guitar.ts`, `bass.ts`, `open-string-judging.ts`, `vocal-judge.ts`, and the `*-riffs` modules), each with tests.
  - `theory.ts`, `stems.ts`, `stem-engine.ts` — theory tools and the Stem Lab engine.
  - `coach.ts`, `coach-pedagogy.ts`, `nafme.ts`, `udl.ts`, `psychology.ts` — coach context and its pedagogy mappings.
  - `storage.ts`, `profile-snapshot.ts`, `profile-sync-*.ts` — local persistence and account sync.
- `src/components/` — instrument surfaces (`fretboard.tsx`, `piano-keyboard.tsx`, `bass-neck.tsx`, `drum-pads.tsx`, `chord-diagram.tsx`, `circle-fifths.tsx`, `rhythm-highway.tsx`), lesson and session players, and the per-instrument labs in `src/components/labs/`, including `stem-lab.tsx`.
- `src/store/` — Zustand stores for practice state, learning state, and profile sync.
- `src/lib/server/coach.server.ts` — the server half of the coach.
- `docs/full-spec.md` — the full practice and progress specification.
- `docs/coach.md` — coach behaviour, configuration, and release checks.
- `docs/stems.md` — how to make stems with Demucs.
- `docs/adult-learning-validation.md` — what the adult-learning pass changed, and what it does and doesn't establish.
- `docs/handoff/` — per-instrument content notes and the content guide.
- `scripts/` — dev/preview tooling and the browser check suites (`browser-verify.mjs` and the per-feature `*-browser.mjs` scripts).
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

CI (`.github/workflows/ci.yml`) runs these on pull requests and pushes to `main`: Linux on Node 22 and 24, Windows on Node 24. The Linux Node 24 lane also runs `npm audit --audit-level=high` and the browser checks, and uploads the screenshots as the `browser-evidence` artifact. The browser checks need Playwright Chromium and a successful build; they cover desktop, 390px mobile, and 320px layouts, keyboard interaction, and exercise recovery through reloads and instrument switching, against both the dev server and the production build. One caveat the spec is upfront about: browser microphone testing uses a generated signal, so it isn't an acoustic accuracy benchmark.

This project started as a Grok App Builder export.
