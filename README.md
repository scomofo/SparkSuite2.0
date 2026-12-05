# SparkSuite

A daily music-practice studio for guitar, piano, ukulele, mandolin, banjo,
violin, lap steel, bass, drums, and vocals. Short guided loops connect
warmups, new skills, review, and musical challenges with technique labs,
theory tools, and a tuner.

## Development

Use Node 22.12+ (CI checks Node 22 and 24).

```sh
npm ci
npm run dev
```

`startup.sh` also starts the development server from any checkout location.

Progress is saved locally first, so practice remains available offline;
with sign-in and cloud sync configured, progress also syncs to your
account. A JSON export/import backup is available either way.

## Full specification

The complete practice and progress specification — the daily loop,
checkpoints, microphone detection routing and scoring rules — is in
[docs/full-spec.md](docs/full-spec.md).
