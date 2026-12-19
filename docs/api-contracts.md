# API Contracts

All timestamps are ISO-8601 UTC strings. Event creation and display use `Asia/Kolkata`. Successful responses return JSON; errors use `{ "error": { "code": "...", "message": "...", "details"?: {} } }`.

## Public event

- `GET /api/events/:slug` returns `{ event: { id, slug, title, description, startsAt, endsAt, posterUrl, isOpen } }`. `isOpen` is evaluated server-side.
- `GET /api/events/:slug/submission-status` returns exactly `{ signedIn, submitted }`. A registered signed-in account receives `signedIn: true`; `submitted` is true only after that account has a completed submission for the event. An in-progress submission returns `submitted: false` and can be replaced with a fresh initiation. Anonymous or unregistered requests receive `{ signedIn: false, submitted: false }`; no account or submission identity is exposed.
- `POST /api/events/:slug/submissions/initiate` accepts `{ name, place, deviceId, media: { audio: { contentType, sizeBytes, durationSeconds? } } }` or the corresponding `media.video` form, or a one-item media array. Exactly one audio **or** video asset is required; zero or both are rejected. Names and places may be duplicated. Submission is anonymous unless the requester is signed in to a registered account, in which case the record is associated with that account. A completed account submission blocks another initiation. A fresh initiation by the same account atomically marks any incomplete prior submission and its assets failed, then starts a new submission; the prior upload token can no longer complete it. Failed submissions do not block another attempt. The endpoint validates event state, per-asset size/duration, device and event caps, and preserves the existing per-IP/device rate limits. It returns `{ submissionId, uploadToken, assets: [{ assetId, kind, objectKey, partSizeBytes, uploadId }] }`. The event/device submission cap increments once for a participant, not once per asset. Existing upload-token part and completion retries continue to work until a later fresh initiation replaces that incomplete submission.
- `POST /api/submissions/:submissionId/assets/:assetId/parts/:partNumber/url` accepts `{ uploadToken }` and returns `{ url, expiresAt }` for a single multipart part, signed for its expected content length. A client must not receive R2 credentials.
- `POST /api/submissions/:submissionId/complete` accepts `{ uploadToken, assets: [{ assetId, parts: [{ partNumber, etag }] }] }` and returns `{ submissionId, status: "uploaded" }` only after the selected audio or video asset is complete and the stored object's size/type match the declaration. Retries are idempotent; partial failures remain resumable in the active page session.
- `GET /api/events/:slug/videos` requires a registered user and returns one record per participant, including available audio/video metadata, not media bytes.
- `GET /api/submissions/:submissionId/assets/:assetId/playback` requires a registered user or authorized admin and returns `{ url, expiresAt }` with a short-lived signed URL. Anonymous playback is denied.

## Admin

- `GET /api/admin/events` lists events visible to the admin.
- `POST /api/admin/events` accepts `{ title, description, startsAt, endsAt }`.
- `GET /api/admin/events/:eventId` returns event details and share link.
- `PATCH /api/admin/events/:eventId` updates event details.
- `POST /api/admin/events/:eventId/poster-upload` returns a short-lived upload URL for the public-assets bucket.
- `GET /api/admin/events/:eventId/submissions` lists one participant submission per row, with participant details, scores, winner/prize state, and its audio plus optional video asset metadata.
- `PATCH /api/admin/submissions/:submissionId` accepts `{ score?, isWinner?, prizeInfo? }`. Prize details are admin-only.
- `GET /api/admin/users` lists pending/approved users; `PATCH /api/admin/users/:userId` accepts `{ role: "admin" | "user", approved: boolean }`. Only the seeded super admin may change a user's role or approval status.

All admin endpoints require a valid Google OAuth session and server-side authorization. Unapproved users cannot use admin APIs. Submission media is stored in a private R2 bucket; the custom domain `event.kamazhi.co.in` is reserved for public event assets such as posters. R2 object lifecycle deletes submitted audio/video after 90 days.

The additive `002_account_submissions.sql` migration adds nullable account association and a partial unique index for active/completed account submissions. Existing anonymous records remain unlinked. Apply it after the initial schema, for example with `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_account_submissions.sql`.
