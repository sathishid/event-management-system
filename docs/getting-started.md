# Beginner's setup guide

This guide helps you run the app on your Mac using Docker for PostgreSQL, Google for sign-in, and Cloudflare R2 for file storage. You do not need Google Drive.

## What each service does

| Service | Purpose |
|---|---|
| Docker + PostgreSQL | Runs a local database for events, users, and submission details. Docker itself is not a database; it runs the PostgreSQL container. |
| Google Cloud OAuth | Lets registered users sign in with Gmail. Anonymous participants do not need to sign in to submit. |
| Cloudflare R2 | Stores submitted recordings in a private bucket and event posters in a separate public bucket. |
| This Next.js app | Runs locally at `http://localhost:3000` and connects the other services. |

You need internet access, Node.js 22 or newer, Docker Desktop, a Google account, and a Cloudflare account. Cloudflare R2 activation may require a payment method; check [R2 pricing](https://developers.cloudflare.com/r2/pricing/) before creating resources. Dashboard wording may change.

> **Keep secrets private.** Do not paste passwords, `.env` contents, Google client secrets, R2 keys, signed URLs, or screenshots containing them into chat or GitHub. Put them only in your local `.env` file or a secure password manager. The `.env` file is ignored by this project's `.gitignore`.

## 1. Prepare the local app configuration

Open Terminal in the project folder. Before copying, check whether you already have a `.env` file:

```sh
ls -la .env
```

If the file does not exist, create it from the example:

```sh
cp .env.example .env
```

If it already exists, **do not overwrite it**; edit the existing file instead. Open `.env` in VS Code. Leave the other defaults in place and fill in the values described below. Restart `npm run dev` after changing the file.

Create a separate random session secret by running:

```sh
openssl rand -hex 32
```

Copy the result into `AUTH_SECRET` in `.env`, without quotes or spaces. Do not share the output. This is separate from the PostgreSQL password.

## 2. Run PostgreSQL in Docker

### 2.1 Check Docker and existing containers

Open Docker Desktop and wait for it to finish starting. Then run:

```sh
docker ps -a
docker volume ls
```

Check the `IMAGE`, `NAMES`, and `PORTS` columns. As of the initial check for this guide, Docker was running but there was no PostgreSQL container. If you have created one since then and want to reuse it, use its existing container name, database, username, password, and published host port in the commands below. Do not change or remove an unrelated container or volume. If a volume named `devotional-postgres-data` already exists and is not your app's database, choose a different volume name in the creation command.

### 2.2 Create a dedicated container

Only follow this section if you do not already have a PostgreSQL container for this app. Choose and securely save a new **local development password** containing only letters and numbers; this keeps the connection URL below simple. Do not reuse an important password.

In Terminal, enter these commands. The password input is hidden; type the password and press Enter. The Docker command downloads the official PostgreSQL 16 image if needed, creates a container named `devotional-postgres`, and saves its data in a named Docker volume:

```sh
printf 'New local PostgreSQL password: '
read -rs POSTGRES_PASSWORD
printf '\n'
export POSTGRES_PASSWORD
docker run -d --name devotional-postgres \
  -e POSTGRES_USER=app \
  -e POSTGRES_DB=devotional_review \
  -e POSTGRES_PASSWORD \
  -p 127.0.0.1:5432:5432 \
  -v devotional-postgres-data:/var/lib/postgresql/data \
  postgres:16
unset POSTGRES_PASSWORD
```

Docker stores container configuration locally, including the database password. Anyone with sufficient access to Docker can inspect it; this setup is for local development only.

If port `5432` is already in use, use another host port, for example change `127.0.0.1:5432:5432` to `127.0.0.1:5433:5432` and use `5433` in `DATABASE_URL` below. If the container name is already in use, inspect `docker ps -a` and choose a different name rather than deleting an existing container. The password and database initialization variables apply only when the data volume is first initialized; changing them later does not reset an existing database.

### 2.3 Connect the app

In `.env`, use a reference to an operating-system environment variable, not the password itself:

```dotenv
DATABASE_URL=postgresql://app:$PGPASSWORD@127.0.0.1:5432/devotional_review
```

Before starting the app, enter the database password in the same Terminal session:

```sh
printf 'PostgreSQL password: '
read -rs PGPASSWORD
printf '\n'
export PGPASSWORD
npm run dev
```

The password is not displayed while typing and is not written to `.env`. Environment variables are inherited by child processes and are not a secure vault; use your operating system's credential manager for persistent secret storage. A new Terminal session needs the variable set again. Use your actual host port, database name, and username if you chose different values. Passwords containing URL-reserved characters need URL encoding; the alphanumeric password recommended above avoids this. An already-exported `DATABASE_URL` takes precedence over `.env`, so unset it if you want to use the reference shown above.

For secrets supplied directly by the OS environment, omit their lines from `.env` rather than writing a self-reference such as `AUTH_SECRET=$AUTH_SECRET`: if that variable is missing from the shell, Next.js can fail while expanding the file. Export all required variables before running the app.

Check that PostgreSQL is accepting connections:

```sh
docker exec devotional-postgres pg_isready -U app -d devotional_review
```

`accepting connections` means the server is ready; this does not by itself prove the app password is correct. If the container has just started, wait a few seconds and try again. For   a different container, replace `devotional-postgres`.

### 2.4 Create the app's tables

From the project folder, run the migration through PostgreSQL inside the container (no separate `psql` installation needed):

```sh
docker exec -i devotional-postgres psql -U app -d devotional_review -v ON_ERROR_STOP=1 < db/migrations/001_initial.sql
docker exec -i devotional-postgres psql -U app -d devotional_review -v ON_ERROR_STOP=1 < db/migrations/002_account_submissions.sql
```

Replace the container, username, or database if you used different names. `CREATE TABLE` and `CREATE INDEX` messages are expected. Check that the default group exists:

```sh
docker exec -i devotional-postgres psql -U app -d devotional_review -c "SELECT name FROM groups;"
```

You should see `Default group`. This migration modifies the selected database, so check the names carefully before running it. The default group is not the super-admin account; that account is created on first successful sign-in in section 5.

### 2.5 Starting and stopping later

```sh
docker start devotional-postgres
docker stop devotional-postgres
```

Stopping the container keeps the database in its Docker volume. Do not remove the volume if you want to keep your data. A local Docker database is not a production backup.

## 3. Set up Google sign-in

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Open **Google Auth Platform**. Set up the app's branding and support contact if prompted.
3. Under **Audience**, choose **External** so other Gmail users can eventually sign in. Do not choose Personal mode if other users need access. For testing, add the Gmail addresses you intend to use under **Test users** if the console offers it. Google describes a sign-in-only exception to test-user restrictions; see its [audience documentation](https://support.google.com/cloud/answer/15549945?hl=en).
4. Open [Clients](https://console.cloud.google.com/auth/clients) and select **Create client**. Choose **Web application**.
5. Add this exact **Authorized redirect URI**:

   ```text
   http://localhost:3000/api/auth/callback/google
   ```

   If the form asks for an authorized JavaScript origin, use `http://localhost:3000` without a path. Save the client.
6. Copy the client ID and client secret into your local `.env`:

   ```dotenv
   AUTH_GOOGLE_ID=your-google-client-id
   AUTH_GOOGLE_SECRET=your-google-client-secret
   SUPER_ADMIN_EMAIL=your-own-gmail-address@gmail.com
   ```

   Replace all example values. Use the actual Gmail account you will use as the single super admin. The app currently accepts `@gmail.com` accounts, not arbitrary Google Workspace addresses.
7. Leave `APP_BASE_URL=http://localhost:3000` for local use. Keep the consent screen in testing while setting up; review Google's publishing and verification requirements before inviting real users.

The client secret is sensitive and may only be shown when created; save it securely. This app uses Google for identity, not to access Google Drive; do not enable Drive access just for this app.

## 4. Set up Cloudflare R2

### 4.1 Create two buckets

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/). Open **R2 object storage** and activate R2 if prompted.
2. Create two distinct buckets, for example:
   - `devotional-private-media`: participant audio and video. **Keep this bucket private.**
   - `devotional-public-posters`: event posters only. Objects in this bucket will be public when its public domain is enabled.
3. Use the actual bucket names in `.env`:

   ```dotenv
   R2_PRIVATE_BUCKET=devotional-private-media
   R2_PUBLIC_BUCKET=devotional-public-posters
   ```

Do not enable the private bucket's public development URL or connect it to a public custom domain. Anyone with a valid signed media URL can use it until it expires, so do not share those URLs.

### 4.2 Create R2 credentials

1. In R2 **Overview**, find **Account Details** and select **Manage** beside **API Tokens**.
2. Create an account or user R2 API token with **Object Read & Write**, scoped to the two buckets above. The app currently uses one credential for both buckets.
3. Copy the **Access Key ID** and **Secret Access Key** securely when shown. These are S3-compatible credentials, not your Cloudflare login password or an unrelated API token.
4. Find your Cloudflare **Account ID** in the dashboard and set:

   ```dotenv
   R2_ACCOUNT_ID=your-cloudflare-account-id
   R2_ACCESS_KEY_ID=your-r2-access-key-id
   R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
   R2_REGION=auto
   ```

The app constructs `https://<account-id>.r2.cloudflarestorage.com` automatically when `R2_ENDPOINT` is empty. If you use jurisdiction-specific buckets, follow [Cloudflare's endpoint guidance](https://developers.cloudflare.com/r2/api/tokens/) and set `R2_ENDPOINT` explicitly. Both buckets must be reachable through the app's single configured endpoint.

### 4.3 Allow your browser to upload

For **each** bucket, open **Settings → CORS Policy → Add CORS policy → JSON** and save:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

The app needs `ETag` exposed to finish multipart uploads. CORS allows browser requests from the listed origin; it does **not** make a private bucket public. If you use a different local port, add its exact origin. Before deployment, add the actual HTTPS app origin too, without a trailing slash. See [Cloudflare's CORS guide](https://developers.cloudflare.com/r2/buckets/cors/).

### 4.4 Connect the public poster domain

For the planned production domain, the `kamazhi.co.in` zone must be present in the same Cloudflare account as the R2 bucket. In the **public posters bucket** only, open **Settings → Custom Domains → Add**, enter `event.kamazhi.co.in`, connect it, and wait until it is active. Cloudflare may create a DNS record, so review any existing use of that hostname before confirming. See [Cloudflare's custom-domain instructions](https://developers.cloudflare.com/r2/buckets/public-buckets/).

In `.env`, use only the hostname, not `https://`:

```dotenv
R2_PUBLIC_ASSETS_DOMAIN=event.kamazhi.co.in
```

For local development only, you can instead enable the public bucket's **Public Development URL**, copy its `...r2.dev` hostname into `R2_PUBLIC_ASSETS_DOMAIN`, and leave the private bucket private. Cloudflare rate-limits this development URL; use the custom domain for production. Creating events without a poster does not require the public domain, but poster links will not display until the configured hostname works.

### 4.5 Configure automatic deletion

In the **private media bucket**, open **Settings → Object Lifecycle Rules → Add rule**. Create and enable a rule:

- Object prefix: `submissions/`
- Action: delete/expire objects
- Age: **90 days after creation**

Save and verify the rule. Do not apply it to the poster bucket. Cloudflare documents that physical deletion typically occurs within 24 hours of expiration and can take longer. The app also stops issuing playback URLs after its recorded expiry. Existing signed URLs may remain usable until they expire. Keep or configure a separate rule to abort incomplete multipart uploads; R2 documents a default seven-day rule.

The lifecycle rule is configured by the operator; it is **not** created by this app automatically. See [Cloudflare's lifecycle guide](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

## 5. Start and check the app

From the project folder:

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. If you change `.env`, stop the server with Ctrl+C and run `npm run dev` again.

1. Open `http://localhost:3000/admin` and sign in with the Gmail address in `SUPER_ADMIN_EMAIL`. Its first successful sign-in creates and approves the single super-admin account.
2. Create a test event ending in the future. If it saves, the app has connected to PostgreSQL using its configured credentials.
3. Upload a test poster and open the event link. The poster should be visible using the public poster domain.
4. Use **synthetic test media**, not a real participant's recording. Open the event link, submit the required details and either an audio recording or a video recording, and check the admin review screen.
5. Sign in with a different registered Gmail account and check video access if you uploaded a test video. In a private browser window, confirm anonymous playback is denied. A participant who wants their submission associated with their account must sign in before submitting.
6. If a browser offers installation, install the app and check its offline notice. Uploading requires an internet connection.

These are manual checks, not proof that the app is production-ready. Real PostgreSQL/OAuth/R2 integration, mobile browser behavior, the 80-person load test, and release acceptance still need staging verification. Video duration and the client-provided device ID are not tamper-proof server-side checks.

## 6. Common problems

| Symptom | What to check |
|---|---|
| `docker: command not found` or cannot connect to Docker | Install/open Docker Desktop and wait until it reports running. |
| Port already allocated | Use a free host port as described in section 2.2 and update `DATABASE_URL`. |
| Database connection or authentication fails | Check the container is running, host port, username, password, and database name. `pg_isready` alone does not verify the app password. |
| `relation ... does not exist` or default group missing | Confirm you ran the migration against the right database and that it completed without errors. |
| Google `redirect_uri_mismatch` | Ensure the Google client has the exact callback URI, including `localhost`, port, path, and scheme. |
| Google sign-in denied or no Google button | Check OAuth values, `AUTH_SECRET`, audience settings, and that the account ends in `@gmail.com`; restart the app. |
| Signed in but admin access denied | Confirm the signed-in Gmail exactly matches `SUPER_ADMIN_EMAIL`, the migration succeeded, and you restarted after changing `.env`. |
| Upload fails or ETag is unavailable | Check R2 credentials, private bucket, its CORS origin/methods, and `ExposeHeaders: ["ETag"]`; inspect browser network errors without sharing signed URLs. |
| Poster upload succeeds but image is missing | Check the **public** bucket's CORS and `R2_PUBLIC_ASSETS_DOMAIN`, DNS/custom-domain status, and that the hostname has no `https://` or trailing slash. Open the public poster URL in a private browser window; verify the hostname is connected to the same bucket where the poster was uploaded. Configure the custom domain or use the public bucket's development hostname locally, then restart the app. |
| Configuration error / 503 | Check `.env` has the required values for the feature and a session secret of at least 32 characters. Do not share the file while seeking help. |

## Before deploying

Use a separate managed PostgreSQL database and preferably separate Google/R2 resources for production. Set secrets in the hosting provider's secure environment settings, not in source control. Use an HTTPS app URL and add its exact Google OAuth callback and R2 CORS origin. Apply the migration to the correct production database, set and verify the private bucket lifecycle rule, and follow the [operations runbook](runbook.md) and [implementation plan](../plan.md) for staging and release checks.
