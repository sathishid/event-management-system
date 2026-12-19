# Implementation Plan: Devotional Song Recording & Review Platform

**Date**: 2026-12-17 | **Source**: [doc/devotional-song-recording-review-platform.md](doc/devotional-song-recording-review-platform.md)  
**Status**: Core application implemented; acceptance and release validation remain in progress.

## Summary

Build a mobile-first web platform for devotional event submissions, using Next.js, PostgreSQL, and Cloudflare R2 as the primary media store. Participants enter through a shareable event link and can submit exactly one audio or video recording without an account. Admins manage events and review/rank submissions on a phone. Media objects expire from R2 after three months; there is no Google Drive integration.

Implementation is divided into bounded agent workstreams with an API/schema contract gate before parallel UI work. An integration owner coordinates shared interfaces, resolves conflicts, and accepts the completed work against the test scenarios in this plan.

PWA scope confirmed by the user: installable PWA with an app shell, update handling, and clear offline status. Recording submissions and uploads require a network connection; offline media queueing, background sync, and push notifications are out of MVP scope.

## Implementation Checkpoint

The integrated workspace now contains the Next.js scaffold, database migration, Google OAuth/admin authorization, event and submission APIs, direct multipart R2 storage, participant/admin screens, and the installable PWA shell. Unit tests, typecheck, lint, and production build pass.

The following work is still required before this plan can be considered complete:

- Add and run the planned browser E2E matrix, 80-participant load scenario, and release-evidence report (T016, T020, T024, T027-T031).
- Verify PostgreSQL, Google OAuth, R2 CORS/multipart, the operator-managed 90-day lifecycle rule, and supported mobile browsers in a configured staging environment.
- Video duration and per-device limits are currently validated from client-provided metadata/identifiers; they are not tamper-proof server-side checks. Treat those limits as client-side safeguards until server-side media inspection and a stronger participant/device policy are implemented.
- R2 lifecycle configuration is operator-managed as documented in `docs/runbook.md`; the runtime app credential does not need bucket-lifecycle administration permissions.

## Technical Context

**Language/Version**: TypeScript / Node.js (versions to be pinned during scaffold)  
**Primary Dependencies**: Next.js, React, Tailwind CSS, Google OAuth, PostgreSQL, S3-compatible multipart uploads to Cloudflare R2  
**Storage**: PostgreSQL for users, roles, groups, events, submissions, scores, storage metadata, and audit metadata; Cloudflare R2 for media objects  
**Testing**: Unit and API integration tests; browser E2E on mobile-sized viewports and supported mobile browsers; isolated load test for 80 concurrent participants  
**Target Platform**: HTTPS web app, installable on supported mobile browsers; Railway API and managed PostgreSQL; Cloudflare R2 with `event.kamazhi.co.in` as the public-assets custom domain  
**Performance Goals**: Support at least 80 concurrent participants per event (NFR-03); media uploads bypass the application server  
**Constraints**: Phone-first admin UX; event closure enforced server-side; OAuth and R2 credentials protected; per-IP/device/event upload limits; no persistent media on application-server disk; private submission media must never be publicly addressable.

The SRD names Next.js API routes or Node/Express and S3 multipart or tus. This plan uses Next.js route handlers and S3-compatible multipart uploads to R2. User decisions supersede the SRD's Google Drive destination: R2 is the primary store, all audio/video media is retained for three months and then deleted, and the Google Drive API/transfer worker are out of scope. Use separate public-poster and private-submission buckets. The custom domain serves public event assets; submission media remains private and is played through short-lived signed URLs.

## Constitution Check

No project `constitution.md` was present in the workspace. The plan follows the constraints explicitly stated in the SRD:

| Principle / constraint | Check |
|---|---|
| Media bypasses the app server and is not stored on its filesystem | Pass: client uploads directly to R2 using short-lived signed authorization |
| Event expiry is enforced server-side | Pass: API checks event end time on every submission operation |
| OAuth and R2 credentials are kept secure | Pass: secrets stay server-side; HTTPS is required |
| Phone-first operations | Pass: admin and participant journeys are acceptance-tested at mobile viewport sizes |
| Cost-conscious operation | Pass: single-group MVP; R2 lifecycle deletion and small managed services |
| Protect participant media | Pass: submissions stay in a private bucket and use short-lived signed playback URLs |
| Preserve source requirements and traceability | Pass: every source requirement is mapped or explicitly superseded below |

Re-check these constraints after the foundation spike and before release.

## Applied Guidelines

- No matching migration/transformation guideline applies; this is a greenfield implementation based on the provided SRD.

## Agent Organization and Integration Rules

Use an integration coordinator plus four implementation agents. Work may be parallel only after shared contracts are agreed and the initial schema/API stubs exist. Agents must not concurrently edit shared schema, route contracts, dependency manifests, or deployment settings without coordinator approval.

| Workstream | Ownership | Deliverables | Depends on |
|---|---|---|---|
| Integration coordinator | Shared contracts, task assignment, integration branch, conflict resolution, final acceptance | Approved schema/API contracts, integration decisions, release checklist | Owns cross-agent coordination; does not duplicate agent implementation |
| Agent A — Platform & API | `src/server/**`, `src/app/api/**`, `db/**`, server-side tests | Auth/roles, event and submission APIs, authorization, rate limiting, R2 upload authorization/access, audit trail | Foundation and contract approval |
| Agent B — Participant & PWA | `src/app/(public)/**`, `src/components/recording/**`, `src/lib/uploads/**`, `public/**`, participant tests | Public event page, participant details, audio/video capture, resumable upload UX, installable PWA shell | API contract and upload protocol from Agent A |
| Agent C — Admin experience | `src/app/(admin)/**`, `src/components/admin/**`, admin browser tests | Phone-first event management, approvals, submission review, scoring/ranking, winners/prize details | Auth/event/review API contracts from Agent A |
| Agent D — Quality & release | `tests/e2e/**`, `tests/load/**`, `tests/fixtures/**`, deployment and runbook files | Scenario coverage, cross-agent E2E, 80-participant load test, R2 deployment verification and operating procedures | Stable contracts and integrated application |

**Integration sequence**

1. Coordinator and Agent A approve domain model, endpoint shapes, permission matrix, upload state machine, and error formats before UI work starts.
2. Agent A establishes API/schema stubs and test fixtures. Agent B and Agent C can then work in parallel in their owned paths.
3. Agent D prepares test harnesses and fixtures in parallel, then runs the full scenarios against the integrated build.
4. Coordinator integrates in small increments; changes to shared contracts require a brief contract update and notification to affected agents.
5. Release is blocked on all Must requirements, security checks, mobile browser checks, PWA installability, and NFR-03 load evidence.

No agent may use production OAuth/R2 credentials or real participant media in tests. Use isolated accounts, synthetic media, and seeded data.

## Implementation Steps

### Phase 1: Setup

#### 1.1 Scaffold and establish delivery checks
- **Requirements**: NFR-06, NFR-08
- **Description**: Create the application skeleton, environment-variable validation, lint/type-check/test commands, CI checks, and HTTPS/deployment baseline. Pin supported runtime and dependency versions. Keep secrets out of source control.

Tasks:
- [x] T001 [Plan:1.1] Scaffold the Next.js TypeScript application and scripts in `package.json`, `src/`, and `tsconfig.json` (Coordinator).
- [x] T002 [P] [Plan:1.1] Add lint, type-check, unit-test, and build checks to `.github/workflows/ci.yml` (Agent D).
- [x] T003 [P] [Plan:1.1] Add validated environment configuration and `.env.example` without credentials in `src/config/env.ts` and `.env.example` (Agent A).

### Phase 2: Foundational contracts and services

#### 2.1 Domain model, identity, and authorization foundation
- **Requirements**: FR-13, FR-14, FR-15, NFR-05 (overridden), NFR-06, NFR-07
- **Description**: Define PostgreSQL entities and migrations for groups, users, roles, events, submissions, media objects, scores, prizes, and audit events. Include `group_id` as low-cost future multi-group preparation while keeping v1 single-group. Store R2 object keys and lifecycle metadata, not media bytes or Drive file IDs. Implement Gmail OAuth identity mapping, exactly-one seeded super-admin provisioning, approval state, and server-side authorization.

Tasks:
- [x] T004 [Plan:2.1] Define and migrate the core PostgreSQL schema, including `group_id` scoping, in `db/schema/` and `db/migrations/` (Agent A).
- [x] T005 [Plan:2.1] Implement Gmail OAuth callbacks, server-side session handling, and role/approval guards in `src/server/auth/` and `src/app/api/auth/` (Agent A).
- [x] T006 [Plan:2.1] Implement idempotent single-super-admin bootstrap and admin-approval audit records in `src/server/admin/` and `src/server/audit/` (Agent A).
- [x] T007 [Plan:2.1] Publish the API, permission, error, and upload-state contracts in `docs/api-contracts.md` before participant/admin implementation begins (Coordinator).

#### 2.2 R2 primary media storage and lifecycle foundation
- **Requirements**: FR-09, FR-10 (overridden), FR-12, NFR-02, NFR-05 (overridden), NFR-09, NFR-10 (overridden)
- **Description**: Implement direct-to-R2 multipart/resumable upload authorization, durable object metadata, private signed playback access, public poster storage on the supplied R2 custom domain, and automatic deletion of submitted audio/video after three months. The application server must never proxy or persist media bytes. There is no Google Drive transfer or Drive API.

Tasks:
- [x] T008 [Plan:2.2] Implement server-side upload initiation/completion APIs with per-file limits and signed R2 multipart authorization in `src/server/uploads/` and `src/app/api/uploads/` (Agent A).
- [ ] T009 [P] [Plan:2.2] Document and verify the operator-managed 90-day lifecycle rule on the private submissions bucket, separate from public posters, in `docs/runbook.md` and staging (Agent A / Agent D).
- [ ] T010 [Plan:2.2] Add tests for multipart retry/idempotency, private signed playback, lifecycle policy, and public-poster/private-media separation in `src/server/uploads/__tests__/` (Agent A).

### Phase 3: User stories

#### 3.1 US1 — Gmail sign-in and administrator approval
- **Requirements**: FR-13, FR-14, FR-15
- **Description**: Allow Gmail-only sign-in and signup, enforce a single seeded super admin, and let that super admin approve or revoke admin access.

Tasks:
- [x] T011 [US1] [Plan:3.1] Implement the mobile-friendly admin approval and role-management pages in `src/app/(admin)/users/` (Agent C).
- [ ] T012 [US1] [Plan:3.1] Add tests for Gmail-only login, the single-super-admin invariant, and pending/approved/revoked admin permissions in `src/server/auth/__tests__/` and `tests/e2e/admin-approval.spec.ts` (Agents A and D).

#### 3.2 US2 — Event creation and shareable event links
- **Requirements**: FR-01, FR-02, FR-03, FR-04, FR-05, NFR-04
- **Description**: Admins create and edit events, upload posters, receive unique shareable links, and see WhatsApp preview metadata. Every submission operation checks event end time on the server. Event timestamps are stored consistently and displayed in the configured group timezone.

Tasks:
- [x] T013 [US2] [Plan:3.2] Implement event create/update, poster metadata, unique slug generation, and server-side expiry checks in `src/server/events/` and `src/app/api/events/` (Agent A).
- [x] T014 [P] [US2] [Plan:3.2] Implement phone-first event forms, poster upload UX, and share-link controls in `src/app/(admin)/events/` (Agent C).
- [x] T015 [P] [US2] [Plan:3.2] Implement public event landing metadata with unique `og:title`, `og:description`, and `og:image` in `src/app/(public)/events/[slug]/` (Agent B).
- [ ] T016 [US2] [Plan:3.2] Test event CRUD, unique links, poster validation, Open Graph output, and exact end-time rejection in `tests/e2e/events.spec.ts` (Agent D).

#### 3.3 US3 — Anonymous and logged-in participant recording
- **Requirements**: FR-06, FR-07, FR-08, FR-09, FR-10 (overridden), FR-11, FR-12, FR-17, NFR-01, NFR-02, NFR-07, NFR-09
- **Description**: Participants enter from an active event link without login, supply name and living place regardless of login state, and upload exactly one audio or video recording directly to R2. Signed-in submissions are associated with the account and limited to one per event; anonymous matching names and places are allowed subject to existing device limits. Enforce declared 20 MB audio and 200 MB video sizes, a 200-submission event cap, and per-IP/device limits. The client also enforces a 30-minute duration check; server-side duration inspection remains a release follow-up.

Tasks:
- [x] T017 [US3] [Plan:3.3] Implement participant validation and create one submission record with one audio or video asset; enforce event-open, account and device limits in `src/server/submissions.ts` and `src/app/api/` (Agent A).
- [x] T018 [P] [US3] [Plan:3.3] Implement the public participant form and MediaRecorder audio/video capture UX in `src/app/(public)/events/[slug]/submit/` and `src/components/recording/` (Agent B).
- [x] T019 [P] [US3] [Plan:3.3] Implement multipart upload progress, interruption recovery while the captured media remains available in the active browser session, and explicit upload failure states in `src/lib/uploads/` (Agent B).
- [ ] T020 [US3] [Plan:3.3] Test required participant fields, audio-only and video-only success, rejection of both, 20 MB/200 MB size caps, 30-minute video limit, account/device/event limits, permission denial, and network interruption/resume in `tests/e2e/submission.spec.ts` (Agents B and D).

#### 3.4 US4 — Review, scoring, rankings, and video viewing
- **Requirements**: FR-16, FR-18, FR-19, FR-20, FR-21, NFR-01
- **Description**: Approved admins view event submissions with participant details and media playback, score and rank submissions, and record admin-only winner/prize information. All registered users can view submitted event videos immediately after upload through short-lived signed playback URLs. Admin review workflows must be operable on a phone.

Tasks:
- [x] T021 [US4] [Plan:3.4] Implement authorized event submission list, short-lived signed R2 playback URLs, score/rank persistence, and admin-only winner/prize APIs in `src/server/review/` and `src/app/api/events/[eventId]/submissions/` (Agent A).
- [x] T022 [P] [US4] [Plan:3.4] Implement mobile-first submission review, playback, scoring, ranking, and winner/prize screens in `src/app/(admin)/events/[eventId]/review/` (Agent C).
- [x] T023 [P] [US4] [Plan:3.4] Implement authenticated registered-user event video listing and playback in `src/app/(public)/events/[slug]/videos/` (Agent B).
- [ ] T024 [US4] [Plan:3.4] Test submission visibility, media playback, score/rank ordering, prize recording, registered-user access, and phone viewport usability in `tests/e2e/review.spec.ts` (Agent D).

### Phase 4: PWA experience

#### 4.1 Installable PWA and safe offline behavior
- **Requirements**: PWA-01 (user-requested scope), NFR-01, NFR-02
- **Description**: Add a valid manifest, icons, installable app shell, HTTPS service worker, update notification/reload flow, and visible offline state. Cache only static shell assets; do not cache signed upload URLs, private submissions, admin data, or media. Online connectivity remains required for event validation, recording submission, and upload. No offline media queue.

Tasks:
- [x] T025 [Plan:4.1] Add the web app manifest, application icons, service-worker app-shell caching, and update handling in `public/manifest.webmanifest`, `public/icons/`, and `src/service-worker/` (Agent B).
- [x] T026 [P] [Plan:4.1] Add install guidance and accessible online/offline status UI in `src/components/pwa/` and `src/app/(public)/` (Agent B).
- [ ] T027 [Plan:4.1] Test installability, offline shell rendering, reconnect/update flow, and non-caching of authenticated/private data in `tests/e2e/pwa.spec.ts` (Agent D).

### Phase 5: Cross-cutting validation and release

#### 5.1 Security, scale, operational readiness, and acceptance
- **Requirements**: FR-04, FR-10 (overridden), NFR-03, NFR-04, NFR-05 (overridden), NFR-06, NFR-07, NFR-08, NFR-10 (overridden)
- **Description**: Run all acceptance scenarios, verify 80-participant concurrency, validate production configuration and HTTPS, inspect authorization/rate-limit behavior, confirm private R2 access and three-month lifecycle deletion, and document operating procedures and cost controls.

Tasks:
- [ ] T028 [Plan:5.1] Add isolated seeded test data, API/browser acceptance coverage, and a traceable test-to-requirement matrix in `tests/fixtures/` and `tests/README.md` (Agent D).
- [ ] T029 [P] [Plan:5.1] Implement an 80-participant event load scenario covering event lookup, submission creation, and upload authorization in `tests/load/` (Agent D).
- [ ] T030 [P] [Plan:5.1] Add deployment configuration and runbooks for Railway, PostgreSQL, R2 buckets/custom domain, OAuth/R2 secrets, 90-day retention, and recovery in `deploy/` and `docs/runbook.md` (Agent D and Coordinator).
- [ ] T031 [Plan:5.1] Execute the release checklist, resolve cross-agent defects, and record evidence for all acceptance scenarios in `docs/release-evidence.md` (Coordinator).

## Testing Strategy

**App type**: Server-rendered web app and API with direct object-storage uploads  
**Critical journeys**: Gmail admin approval; event creation/link sharing; anonymous audio or video submission with interrupted-network recovery; mobile admin review/ranking; registered-user video viewing; PWA install/offline shell.  
**Primary validation stack**: Project unit/API test runner plus browser E2E with Playwright; PostgreSQL/R2 integrations use isolated test resources or deterministic adapters where an external service is not appropriate. Target current iOS Safari and Android Chrome, plus a desktop Chromium browser.  
**Fallbacks**: If R2 credentials are unavailable, test signed-upload and lifecycle behavior against contract-faithful adapters, but keep at least one pre-release staging test against actual R2. A fallback does not count as evidence for production credential/quota behavior.  
**Test data**: Unique group/event/user identifiers per run; synthetic media with known size/type; isolated OAuth test accounts; remove only test-created data after each run. Never use real participant recordings.  
**Acceptance**: A scenario passes only when observed behavior matches the expected result below and corresponding FR/NFR traceability evidence is recorded.

| Scenario | Test setup/action | Expected result | Requirements |
|---|---|---|---|
| Gmail login and role gate | Sign in with an allowed Gmail identity; try an unapproved account on admin routes | OAuth login works; pending/revoked users cannot use admin APIs or pages; no password-based login path | FR-13, FR-15 |
| Single super-admin bootstrap | Start a clean database, bootstrap twice, attempt a second super-admin assignment | Exactly one seeded super admin exists; repeated bootstrap is idempotent and second assignment is rejected/audited | FR-14 |
| Admin approval | Super admin approves then revokes a user; user retries admin action | Access changes promptly and is enforced server-side; audit event records both actions | FR-15, NFR-06 |
| Event and poster | Create event with title/description/start/end and poster; open it as an admin on phone viewport | Event persists, poster validation works, layout is usable without horizontal scrolling | FR-01, FR-02, FR-21, NFR-01 |
| Share link and WhatsApp preview | Create two events; inspect public URLs and rendered OG tags | Links are unique; each public page has the matching poster/title/description metadata | FR-03, FR-05 |
| Exact expiry enforcement | Submit immediately before and at/after the event end time, including direct API calls | Active event accepts; expired event is rejected server-side at/after end time independent of cached page state | FR-04, NFR-04 |
| Anonymous audio-only submission | Open active event link without sign-in, omit name/place, then correct details and record audio | Missing required fields are blocked; corrected submission creates one participant submission with an audio asset and no video | FR-06, FR-07, FR-08, FR-11 |
| Signed-in participant details | Sign in as a regular user and submit without name/place | Submission still requires name and living place | FR-17 |
| Video and permissions | Submit video only; separately grant and deny camera/microphone permissions | Either audio-only or video-only is accepted; both together are rejected; denied/unsupported capture produces a clear recoverable error | FR-08, FR-11 |
| Resumable upload | Interrupt network during a multipart upload, restore connectivity in the same active session | Completed parts are not needlessly resent; upload resumes and finalization creates one submission/media record | FR-09, FR-12, NFR-02 |
| Upload validation and abuse limits | Exceed the declared 20 MB audio cap, 200 MB video cap, 30-minute video limit, per-IP rate, per-device event count, and 200-submission event cap | API rejects declared size/event/IP/device violations; the client rejects duration violations. Spoofed client duration/device identifiers remain a release gap until server-side validation is added | NFR-07 |
| R2 primary storage and expiry | Upload synthetic audio/video, request playback as registered and anonymous users, then evaluate the configured 90-day lifecycle policy | Objects are stored directly in R2; registered playback uses expiring signed URLs; anonymous playback is denied; all submission media is deleted after 90 days | FR-10 (overridden), NFR-05 (overridden), NFR-09, NFR-10 (overridden) |
| Admin review and ranking | Submit multiple records; open event review on mobile; score and rank; record winner/prize | Admin sees correct participant/media details; scores persist and ordering is deterministic; winner/prize record is visible to authorized admin | FR-18, FR-19, FR-20, FR-21 |
| Registered video access | Sign in as registered non-admin and open event video listing; repeat anonymously | Registered user can view event videos; anonymous users cannot access the listing or media | FR-16 |
| Install and offline shell | Install on supported mobile browser; load once online, then disconnect and open app shell | Browser offers install; shell and offline notice render; submission/upload correctly require connectivity; private data and signed URLs are not served from cache | PWA-01, NFR-01, NFR-02 |
| Update lifecycle | Publish a new app-shell version while an older install is open | User receives a clear update/reload path; active form state is not silently discarded | PWA-01 |
| Concurrency | Run 80 concurrent simulated participants against one active event, including upload authorization | Event lookup/submission initialization/upload authorization meet agreed latency/error thresholds without server-side media proxying | NFR-03, NFR-08, NFR-09 |
| Secret and transport checks | Inspect deployed endpoints, logs, browser storage, and server configuration | HTTPS enforced; secrets never appear in client bundle/logs; only minimal metadata and R2 object keys persist in DB | NFR-05 (overridden), NFR-06 |

## Confirmed Decisions and Execution Prerequisites

The user confirmed these product and technology decisions on 2026-12-17:

- Seed exactly one super admin from the deployment-only `SUPER_ADMIN_EMAIL` setting, configured with the supplied Gmail address. Never hard-code this address or any credentials in source.
- Use 200 MB maximum video size, 20 MB maximum audio size, a 30-minute maximum video duration, and a 200-participant-submission cap per event.
- Prize information is admin-only. Keep v1 single-group with a `group_id` field; do not implement participant editing/deletion.
- Resume interrupted upload only while the captured media remains available in the active browser session; do not persist media locally or queue offline uploads.
- Use Cloudflare R2 as the only media store; remove Google Drive API, transfer worker, and Drive credentials entirely. Retain all submitted audio/video for 90 days, then delete automatically. Posters are stored separately and do not inherit submission-media expiry.
- Use `event.kamazhi.co.in` as the R2 custom domain for public event assets. Keep submission media in a private bucket and issue short-lived signed playback URLs. Registered users can view submitted videos immediately; anonymous users cannot.
- Use Asia/Kolkata for event entry/display and server-side expiry. Keep Next.js route handlers, PostgreSQL, Railway, and Cloudflare R2.
- PWA remains installable with an app shell, update handling, and offline status; media capture submission and upload require connectivity.
- On 2026-12-18, the user changed the media decision: each submission must contain exactly one audio or video recording, not both. Signed-in participants may submit once per event; anonymous participants can share names and places and remain subject to the existing device limit. Tamil is the default UI language, with English (India) selectable. A live camera preview and audio waveform are desired on supported devices.

Before production deployment, configure (through secure provider consoles/environment settings) the Railway/PostgreSQL deployment, Cloudflare account/buckets/custom domain/CORS, OAuth provider registration, and the supplied super-admin email. No account passwords, API keys, or OAuth client secrets belong in this plan or repository.

## Project Structure

```text
src/
  app/
    (public)/
    (admin)/
    api/
  components/
    admin/
    recording/
    pwa/
  config/
  lib/
    uploads/
  server/
    auth/
    events/
    submissions/
    uploads/
    review/
    audit/
db/
  migrations/
  schema/
public/
  icons/
tests/
  e2e/
  fixtures/
  load/
deploy/
docs/
```

## Requirement Mapping

The source SRD uses `FR-*` and `NFR-*` identifiers rather than `REQ-*`; these source identifiers are preserved.

| Requirement ID | Description | Plan items | Implementation evidence |
|---|---|---|---|
| FR-01 | Create event with title, description, start/end time | 3.2 | `src/server/events/`, `src/app/(admin)/events/` |
| FR-02 | Upload event poster | 3.2 | Event poster API/UI; R2 object metadata |
| FR-03 | Unique shareable event link | 3.2 | Event slug generation and public route |
| FR-04 | Event link expires at event end | 3.2, 5.1 | Server-side event-open check and expiry E2E |
| FR-05 | WhatsApp event banner preview | 3.2 | Dynamic Open Graph metadata on public event page |
| FR-06 | Recording without login | 3.3 | Public submission route and anonymous E2E |
| FR-07 | Require name and living place | 3.3 | Submission validation and participant form |
| FR-08 | Video recording optional; audio recording supported | 3.3 | MediaRecorder UX and capture tests |
| FR-09 | Resumable/chunked upload | 2.2, 3.3 | R2 multipart APIs and upload client |
| FR-10 (superseded) | Source asked for Google Drive transfer; user chose R2 as the sole media store | 2.2, 5.1 | Direct-to-R2 storage and signed playback; no Drive API or transfer worker |
| FR-11 | Audio-only submission allowed | 3.3 | Audio-only submission E2E |
| FR-12 | Resume upload after network interruption | 2.2, 3.3 | Multipart resume state and interruption E2E |
| FR-13 | Gmail OAuth only | 2.1, 3.1 | Auth configuration and negative login test |
| FR-14 | Exactly one seeded super admin | 2.1, 3.1 | Idempotent bootstrap and uniqueness invariant |
| FR-15 | Super admin approves admins | 2.1, 3.1 | Approval UI/API, authorization tests, audit events |
| FR-16 | Registered users can view event videos | 3.4 | Authenticated event video list and playback |
| FR-17 | Logged-in participant still gives name and place | 3.3 | Shared participant validation |
| FR-18 | Admin views event submissions and details/media | 3.4 | Review API and mobile review screen |
| FR-19 | Admin scores/ranks submissions | 3.4 | Score persistence and deterministic ranking |
| FR-20 | Admin marks winners and records prizes | 3.4 | Winner/prize API and admin UI |
| FR-21 | Admin UI usable on mobile | 3.2, 3.4 | Responsive event/review E2E checks |
| NFR-01 | Mobile-first responsive design | 3.3, 3.4, 4.1 | Mobile viewport checks for public/admin/PWA |
| NFR-02 | Resilient resumable upload | 2.2, 3.3, 4.1 | Interrupted upload tests and online-state UX |
| NFR-03 | At least 80 concurrent participants | 5.1 | `tests/load/` results |
| NFR-04 | Server-side event-end enforcement | 3.2, 5.1 | Event API guards and expiry E2E |
| NFR-05 (superseded) | Source required Drive storage; user chose R2 metadata/object keys | 2.1, 2.2, 5.1 | Schema review, private bucket and signed playback evidence |
| NFR-06 | HTTPS and secure OAuth/R2 credentials | 1.1, 2.1, 5.1 | Environment validation, deployment checks, secret inspection |
| NFR-07 | Rate limits by IP/device/event | 2.1, 3.3, 5.1 | Server-side limiter tests |
| NFR-08 | Low operating cost | 1.1, 5.1 | Single-group architecture and deployment/cost runbook |
| NFR-09 | Object-storage buffer, not application filesystem | 2.2, 5.1 | Direct-to-R2 upload path and deployment verification |
| NFR-10 (superseded) | Source required asynchronous Drive transfer; user chose automatic 90-day R2 expiry | 2.2, 5.1 | R2 lifecycle configuration and 90-day deletion verification |
| PWA-01 | Installable PWA with safe app-shell offline behavior | 4.1 | Manifest/installability, offline shell, cache-safety E2E |

## Complexity Tracking

No constitution violations identified. No application worker is required for media transfer; use the object-store lifecycle policy for scheduled media expiry.
