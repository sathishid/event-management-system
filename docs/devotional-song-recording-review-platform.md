Software Requirements Document (SRD)

Devotional Song Recording & Review Platform

Version: 2.0 (Quality Architecture)
Date: December 2026
Status: Draft for Review

1. Document Overview

1.1 Purpose

This document defines the requirements for a web application serving a devotional group. The application replaces the current WhatsApp-based recording collection workflow, addressing phone storage consumption, difficult review/ranking, manual Google Drive transfers, and the constraint that admins only have phones (no PC).

1.2 Scope

User side: Record audio/video via a shared link without login; provide name and living place.
Admin side: Create events, upload posters, review submissions, award prizes.
Storage: All media automatically uploaded to the super admin's Google Drive via an object-storage buffer.
Auth: Gmail OAuth only for login/signup.
1.3 Target Users

Super Admin: 1 person, highest privileges, approves other admins.
Admin: Approved by super admin; creates events and reviews submissions.
Registered User: Signs up via Gmail; can view all event videos.
Anonymous Participant: Records via event link without login.
2. Current State & Problem Analysis

2.1 Current Workflow

Admin posts a poster with event details in the WhatsApp group.
Participants record video/audio and share in WhatsApp.
Admin reviews, ranks, and evaluates on a phone.
Files are manually moved to Google Drive.
2.2 Core Pain Points

Pain Point	Impact
Phone memory occupied	Large media files consume device storage
Review & ranking difficult	Chat stream makes systematic comparison hard
Manual Google Drive transfer	Extra time cost for admin
Admin has no PC	All operations must work on mobile
No link expiry control	Cannot auto-close submissions after event ends
3. Functional Requirements

3.1 Event Management (Admin)

ID	Requirement	Priority
FR-01	Admin can create an event with title, description, start/end time	Must
FR-02	Admin can upload an event poster image	Must
FR-03	System generates a unique shareable link per event	Must
FR-04	Link automatically stops working once the event ends	Must
FR-05	Shared link shows event banner preview in WhatsApp (if possible)	Should
Note: WhatsApp link previews rely on Open Graph meta tags (og:image, og:title, og:description). Each event page must output a unique og:image pointing to the poster, sized per WhatsApp preview conventions.

3.2 Participant Recording (User)

ID	Requirement	Priority
FR-06	User enters via event link and can record without login	Must
FR-07	Before recording, user must provide name and living place (city/town/village)	Must
FR-08	Support video recording (optional) and audio recording	Must
FR-09	Recording auto-uploads via resumable/chunked upload	Must
FR-10	Uploaded media auto-transfers to super admin's Google Drive	Must
FR-11	User may submit audio only; video is optional	Must
FR-12	Upload resumes from breakpoint after network interruption	Must
3.3 Authentication & Roles

ID	Requirement	Priority
FR-13	Gmail OAuth only for login and signup	Must
FR-14	System has exactly 1 super admin (seeded)	Must
FR-15	Super admin can approve other users as admins	Must
FR-16	Registered users can view all event videos	Should
FR-17	Logged-in users recording via event link still provide name and place	Must
3.4 Review & Rewards (Admin)

ID	Requirement	Priority
FR-18	Admin can view all submissions for an event (name, place, media)	Must
FR-19	Admin can score/rank submissions	Must
FR-20	Admin can mark winners and record prize info	Should
FR-21	Admin UI is fully usable on mobile (phone-first design)	Must
4. Non-Functional Requirements

ID	Requirement
NFR-01	Mobile-first responsive design (admin operates from phone)
NFR-02	Resumable/chunked upload resilient to unstable mobile networks
NFR-03	Support at least 80 concurrent participants per event
NFR-04	Event link access enforced server-side by event end time
NFR-05	Media stored in Google Drive under super admin's account; app keeps only metadata + Drive file ID
NFR-06	HTTPS only; OAuth tokens and Drive credentials stored securely
NFR-07	Application-layer rate limiting on anonymous uploads (per IP, per device, per event)
NFR-08	Low operating cost suitable for a 50–80 person group
NFR-09	Upload buffer stored in object storage, not on application server filesystem
NFR-10	Google Drive transfer runs asynchronously in batches with retry on failure
5. Recommended Technology Stack

5.1 Core Stack

Layer	Recommendation	Rationale
Frontend	Next.js (React) + Tailwind CSS	Mobile-first, easy OG meta tags for WhatsApp previews
Media Recording	Browser MediaRecorder API (getUserMedia)	Native, no app install, works on mobile browsers
Upload	Presigned URL + S3 multipart / tus resumable upload	Bypasses app server, handles flaky networks
Backend	Next.js API routes (or Node/Express) on Railway	Simple, single deployable
Auth	Google OAuth 2.0 (NextAuth.js)	Gmail-only login/signup as required
Upload Buffer	Cloudflare R2 (custom domain bound)	Zero egress fees, S3-compatible
Final Storage	Google Drive API	Meets "upload to super admin's Drive" requirement
Database	PostgreSQL (Railway managed)	Events, submissions metadata, roles, scores
Hosting	Railway (Hobby plan)	Cheap, simple, good for small scale
5.2 Quality Architecture

text
User phone → presigned URL → Cloudflare R2 (custom domain, buffer)
                                      ↓
                            Railway Worker (async transfer, batched)
                                      ↓
                            Google Drive (final storage)
                                      ↓
                            Railway PostgreSQL (metadata + Drive file ID)
Key architectural decisions:

R2 replaces Railway local storage as upload buffer — zero egress, lower cost.
Custom domain bound to R2 — avoids r2.dev public bucket rate limiting.
Frontend uploads directly to R2 via presigned URL — Railway never relays media.
Railway runs only API + Worker — no media files stored or forwarded through it.
Rate limiting at Railway API layer — per IP, per device, per event.
Google Drive transfer is asynchronous and batched — with retry queue.
6. Rate Limiting Strategy

6.1 Cloudflare R2 Built-in Limits

Limit Type	Rule	Relevance
r2.dev public bucket	Variable throttling (~hundreds req/s), returns 429	Avoid in production — bind custom domain
Bucket management ops	50 req/s per bucket	Far above needs
Same-object concurrent writes	1 req/s	Irrelevant (each user writes distinct file)
Cloudflare REST API	1200 req/5 min	Management only
6.2 Application-Layer Rate Limiting (Railway API)

Dimension	Suggested Limit	Purpose
Per IP	5 uploads / minute	Prevent anonymous abuse
Per device	2 submissions / event	Prevent duplicate submissions
Per event	Configurable cap (e.g., 200 submissions)	Cost control
File size	Single video ≤ 200 MB; audio ≤ 20 MB	Drive quota protection
These run on Railway API and incur no additional R2 cost — in fact they reduce unnecessary uploads.

7. Cost Estimate (in INR)

7.1 Assumptions

Group size: 50–80 people
Event frequency: once every 3–5 months (conservatively 4 events/year)
Per event: 40 participants submit
Average per submission: video 100 MB + audio 10 MB ≈ 110 MB
Data per event: 40 × 110 MB ≈ 4.4 GB
R2 retention: transferred to Drive then deleted (or kept 7 days)
Exchange rate used: 1 USD ≈ ₹85
7.2 Monthly Cost Breakdown

Item	Calculation	Monthly Cost (INR)
Railway Hobby Plan	$5/month × ₹85	₹425
Railway Compute Usage	API + Worker, light load, within $5 credit	₹0 (covered)
R2 Storage	~1.5 GB-month average (free tier 10 GB)	₹0
R2 Class A Writes	~13/month (free tier 1 million)	₹0
R2 Class B Reads	~13/month (free tier 10 million)	₹0
R2 Egress	Transfer to Google Drive	₹0 (R2 egress free)
Google Drive	4.4 GB/event, far below 750 GB/day limit	₹0
Database	Railway PostgreSQL, small volume	₹0 (within Hobby credit)
7.3 Total Cost

Scenario	Monthly (INR)	Annual (INR)
Base estimate	≈ ₹425	≈ ₹5,100
With peak overage (Railway compute slightly exceeds credit)	₹425–680	₹5,100–8,160
Realistic range	₹425–680/month	₹5,100–8,160/year
7.4 Scaling to Multiple Groups

If expanded to 5 similar groups (250–400 people total), events staggered:

Item	Monthly Cost (INR)
R2 storage (~22 GB, 12 GB over free tier)	≈ ₹19
Railway (Pro plan $20 or usage overage)	≈ ₹1,700–2,100
Total	≈ ₹1,700–2,100/month
Architecture needs no change — only Railway compute and R2 storage scale. R2's zero egress becomes more advantageous at scale.

8. Answers to Open Questions

8.1 Can we start on Railway for cheaper?

Yes. Railway Hobby plan (₹425/month) is suitable for v1. Caveats:

Railway's ephemeral filesystem is not for permanent media — transfer to Google Drive promptly.
Confirm outbound bandwidth/egress limits; this is why the architecture bypasses Railway for media.
If upload volume grows, R2 buffer absorbs it at near-zero cost.
8.2 Do we need a database for v1?

Recommendation: start WITH a minimal database. Reasons:

Event link expiry (FR-04) requires persistent event records with end times.
Admin approval (FR-15) requires persistent roles.
Review/ranking (FR-18/FR-19) requires persistent submission metadata.
Google Drive file IDs must map to submissions.
A DB-less v1 would force state into signed URLs or config files, breaking down for review/ranking and roles. A minimal Postgres schema (events, submissions, users, roles) is low effort and avoids costly rewrite. Google Sheets as stopgap is not recommended beyond a single test event.

8.3 Does this app help improve the group and serve other similar groups?

Yes, with conditions.

For your group (50–80 people): Directly solves storage, review, ranking, and Drive-transfer pain; keeps admin mobile-only. Clear improvement over WhatsApp.
For other groups: Core is reusable, but design for multi-tenancy from day one:

Add organizations/groups entity.
Each group has its own super admin, events, Drive destination.
Event links scoped per group.
Adding a group_id column early is cheap insurance against later migration.
9. Suggested v1 Scope (MVP)

In scope:

Gmail OAuth login/signup; 1 seeded super admin; admin approval flow.
Event CRUD with poster upload and shareable link.
OG meta tags for WhatsApp banner preview.
Anonymous and logged-in recording (audio required, video optional) with name + place.
Resumable upload via presigned URL → R2 buffer → async Google Drive transfer.
Link expiry by event end time (server-enforced).
Application-layer rate limiting.
Mobile-first admin review/ranking screen.
Deferred to v2:

Multi-group/multi-tenant support.
Winner notifications and prize tracking automation.
Advanced analytics.
Public gallery browsing beyond event video list.
10. Key Risks & Mitigations

Risk	Mitigation
Large video uploads fail on mobile networks	Resumable/chunked upload + retry queue
Google Drive 750 GB/day upload limit	Batch async transfers; monitor daily volume; queue on approach
Google Drive 1 TiB/day egress limit	Retain R2 buffer copy; Drive is final archive, not primary playback source
WhatsApp OG preview not rendering	Validate OG tags; cache-bust poster URLs; test with WhatsApp debugger
Anonymous abuse	App-layer rate limiting (IP/device/event), file size caps, optional captcha
Railway egress fees	Architecture bypasses Railway for all media; R2 egress free
R2 free tier exceeded	Still cheap: $0.0185/GB-month beyond 10 GB (≈ ₹1.57/GB/month)
r2.dev rate limiting	Bind custom domain to R2 bucket (mandatory for production)
Admin roles misused	Super admin approval gate; audit log of admin actions
Super admin changes / Drive ownership	Document Drive ownership transfer procedure; use Shared Drive if possible
11. Open Questions for Stakeholder Confirmation

Maximum video length and file size per submission? (Affects upload design and Drive quotas.)
Should prize/reward info be visible to participants, or admin-only?
Is multi-group support a near-term goal (v1) or later (v2)?
Who owns the Google Drive account, and what happens if the super admin changes?
Do you need submission editing/deletion by participants before event end?
Is a custom domain available for R2 bucket binding? (Required to avoid r2.dev throttling.)
12. Document Change Log

Version	Date	Changes
1.0	Dec 2026	Initial SRD
2.0	Dec 2026	Added quality architecture (R2 buffer, resumable upload, async Drive transfer), rate limiting strategy, INR cost estimates, updated risks and open questions
