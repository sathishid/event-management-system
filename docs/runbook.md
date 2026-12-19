# Operations Runbook

## Environment

Configure these values in the deployment platform; do not commit real credentials:

| Variable | Purpose |
|---|---|
| `APP_BASE_URL` | HTTPS application URL; OAuth callback origin |
| `DATABASE_URL` | Managed PostgreSQL connection string |
| `AUTH_SECRET` | Auth.js session encryption secret |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google OAuth client credentials |
| `SUPER_ADMIN_EMAIL` | The single seeded super-admin Gmail address supplied by the owner |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Server-side R2 S3-compatible credentials |
| `R2_PRIVATE_BUCKET` | Private participant audio/video bucket |
| `R2_PUBLIC_BUCKET` | Public event-poster bucket |
| `R2_PUBLIC_ASSETS_DOMAIN` | `event.kamazhi.co.in` |
| `R2_ENDPOINT` | S3-compatible R2 endpoint for the account |
| `R2_SIGNED_URL_TTL_SECONDS` | Short playback/upload URL validity |

Never expose R2 credentials, OAuth secrets, database URLs, or signed URLs in client bundles, logs, or support screenshots. Rotate keys through the provider console if exposure is suspected.

## Database setup

For step-by-step Docker, Google OAuth, and R2 setup, see the [beginner's setup guide](getting-started.md). To use a locally installed `psql`, make sure `DATABASE_URL` is exported in your shell first; values in `.env` are loaded by the app but not automatically exported to your terminal. Then apply the initial schema from the repository root:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_initial.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_account_submissions.sql
```

The migration creates the default group. The configured `SUPER_ADMIN_EMAIL` is provisioned as the super admin on that Gmail account's first successful Google sign-in; do not insert a second super-admin row manually.

## Cloudflare R2

1. Create separate private-submissions and public-event-assets buckets.
2. Keep the submissions bucket private; serve media only through authenticated short-lived signed URLs.
3. Bind `event.kamazhi.co.in` to the public-assets bucket for poster and Open Graph images. Do not place participant recordings in that bucket.
4. Configure bucket CORS for the deployed app origin and required multipart methods/headers only.
5. Add a lifecycle rule to the private submissions bucket for the `submissions/` prefix, deleting objects after 90 days. Do not apply that rule to the public-assets bucket.
6. Verify multipart upload completion and signed playback against synthetic files in staging.
7. Restrict the application's R2 token to object read/write on the private bucket and object write on the public-assets bucket. Lifecycle configuration is operator-managed and does not require bucket-management permissions in the running app.

## Deployment checklist

- Set HTTPS application URL and registered Google OAuth callback.
- Set all values from `.env.example` in Railway's secure variables. No production credentials are required for local unit tests.
- Apply database migrations and verify the single super-admin is seeded from `SUPER_ADMIN_EMAIL`.
- Check R2 bucket privacy, custom domain, CORS, multipart upload, and 90-day expiration.
- Verify expired event submissions are rejected server-side and anonymous playback is denied.
- Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.
- Run the 80-participant staging scenario before production release.

## Recovery

- Incomplete multipart uploads should be aborted after a bounded cleanup interval; completed submission media is subject to the 90-day R2 lifecycle rule.
- If upload authorization fails, inspect API logs for request ID and configuration error; never request a participant's OAuth/R2 credentials.
- If an upload is interrupted, the participant can resume only while the page session still holds the captured media. Closing/reloading the page loses that in-memory media by design.
- If the app is unavailable, keep the event link closed until API health and database connectivity recover; do not accept media through ad hoc public links.
