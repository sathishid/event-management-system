# Devotional Song Recording & Review

Mobile-first event recording and review platform. Participant audio/video is stored in Cloudflare R2; Google Drive is not used.

## Requirements

- Node.js 22 or newer
- PostgreSQL 16 or newer
- Cloudflare R2 account for staging/production media integration
- Google OAuth client for sign-in

## Local development

New to Docker, Google OAuth, or Cloudflare R2? Follow the [beginner's setup guide](docs/getting-started.md) for step-by-step instructions.

1. Copy `.env.example` to `.env` and set local PostgreSQL and OAuth values. Keep `.env` out of source control.
2. Install and start:

   ```sh
   npm install
   npm run dev
   ```

3. Run checks:

   ```sh
   npm test
   npm run typecheck
   npm run lint
   npm run build
   ```

Database setup/migration commands and required environment variables are documented in [docs/runbook.md](docs/runbook.md).

For Railway deployment, follow the [Railway deployment guide](docs/railway-deployment.md).

## Product decisions

- One group in v1; database records include `group_id`.
- The super-admin Gmail address is provided at deploy time through `SUPER_ADMIN_EMAIL`.
- Anonymous participants must provide their name and place. Each submission contains exactly one audio or video recording.
- Signed-in users can submit once per event; matching names and places are allowed for anonymous participants, subject to the device limit.
- Tamil is the default language; visitors can switch to English (India).
- Limits: 20 MB audio, 200 MB video, 30-minute video duration, 200 submissions/event.
- Event cutoff is enforced by the API in Asia/Kolkata time.
- Submitted media is private, signed for playback, and expires from R2 after 90 days. Event posters use the public R2 assets bucket and the `event.kamazhi.co.in` custom domain.
- The PWA caches static app-shell resources only. Capture and upload require connectivity; media is not persisted locally.
