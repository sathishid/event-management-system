# Railway deployment guide

This guide helps you check or complete a **test deployment** of the app on Railway. Skip steps you have already completed. Do not accept real participant recordings until the checks at the end pass.

Railway hosts the app and PostgreSQL; Google provides sign-in; Cloudflare R2 stores recordings and posters. Railway and Cloudflare may charge for usage.

> **Keep secrets private.** Do not share passwords, database URLs, `.env` files, API keys, signed URLs, or screenshots containing them. Enter secrets in Railway's app service variables. Do not commit environment files to GitHub.

## 1. Create the Railway services

1. Sign in to [Railway](https://railway.com/) and create or open a project.
2. Add **PostgreSQL** from **+ New**. Wait for it to start.
3. Add a separate app service from your GitHub repository, or use the Railway CLI as described below.
4. Work in a test environment first. Check the selected project, environment and service before making changes.

Railway's [Railpack](https://docs.railway.com/builds/railpack) can build the app without a Dockerfile. The existing app uses `npm run build` and `npm start`; a Railway-specific configuration file has not been created, and a deployment has not yet been verified.

Your Mac's Docker database is separate. Its users, events and submissions are **not** automatically copied to Railway. Do not transfer existing data without planning a secure migration.

### Deploy from this computer with the CLI

If you already connected the app to GitHub and deployed it, skip this section. Otherwise, install the [Railway CLI](https://docs.railway.com/cli) and run these commands from the project folder:

```sh
railway login
railway link
railway up
```

Select the existing project, environment and **app service**, not the database service. `railway up` uploads local files; review the files and ignore rules before running it. It respects `.gitignore` by default, which excludes `.env`, `.env.production`, other `.env.*` files except `.env.example`, and `node_modules`. Never use `--no-gitignore` for this project. Check that no secrets are stored in other files that would be uploaded.

## 2. Add the app variables

Open the **app service**, not PostgreSQL, and select **Variables → Raw Editor**. Paste the following JSON, then replace the placeholder values. You can also add variables individually.

```json
{
  "NODE_ENV": "production",
  "RAILPACK_NODE_VERSION": "22",
  "APP_BASE_URL": "https://YOUR-APP.up.railway.app",
  "DATABASE_URL": "${{Postgres.DATABASE_URL}}",
  "AUTH_SECRET": "GENERATE_A_RANDOM_SECRET",
  "AUTH_TRUST_HOST": "true",
  "AUTH_GOOGLE_ID": "YOUR_GOOGLE_CLIENT_ID",
  "AUTH_GOOGLE_SECRET": "YOUR_GOOGLE_CLIENT_SECRET",
  "SUPER_ADMIN_EMAIL": "YOUR_GMAIL_ADDRESS",
  "R2_ACCOUNT_ID": "YOUR_CLOUDFLARE_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID": "YOUR_R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY": "YOUR_R2_SECRET_ACCESS_KEY",
  "R2_PRIVATE_BUCKET": "YOUR_PRIVATE_BUCKET_NAME",
  "R2_PUBLIC_BUCKET": "YOUR_PUBLIC_BUCKET_NAME",
  "R2_PUBLIC_ASSETS_DOMAIN": "YOUR_POSTER_HOSTNAME",
  "R2_REGION": "auto",
  "R2_SIGNED_URL_TTL_SECONDS": "300",
  "UPLOAD_PART_SIZE_BYTES": "8388608",
  "MAX_AUDIO_BYTES": "20971520",
  "MAX_VIDEO_BYTES": "209715200",
  "MAX_VIDEO_DURATION_SECONDS": "1800",
  "MAX_SUBMISSIONS_PER_EVENT": "200",
  "RATE_LIMIT_UPLOADS_PER_IP_PER_MINUTE": "5",
  "MAX_SUBMISSIONS_PER_DEVICE_PER_EVENT": "2",
  "EVENT_TIME_ZONE": "Asia/Kolkata"
}
```

- `DATABASE_URL` references the database service's private connection URL. If its Railway service name is not `Postgres`, replace `Postgres` in the reference with the actual name. You do not need to put the database password in a local environment file.
- For `AUTH_SECRET`, generate a new secret with `openssl rand -base64 32`. Keep it private and different from the local secret. Changing it later invalidates existing sessions.
- `SUPER_ADMIN_EMAIL` must be the Gmail address you will use as administrator.
- `R2_PUBLIC_ASSETS_DOMAIN` is a hostname only, without `https://` or a path.
- `R2_ENDPOINT` is optional and is omitted above. Normally the app constructs it from `R2_ACCOUNT_ID`; set it explicitly only if your bucket requires a different endpoint.

Save and deploy Railway's staged variable changes. If you have not generated the public app domain yet, update `APP_BASE_URL` after the next step.

## 3. Generate an app domain

1. Open the **app service → Settings → Networking**.
2. Select **Generate Domain**.
3. Copy the HTTPS address and set `APP_BASE_URL` to that exact origin, without a trailing path.
4. Deploy the variable change.

For example, the address may look like `https://your-app.up.railway.app`. Use your actual domain in all following steps.

## 4. Configure Google sign-in

1. Open [Google Cloud Console](https://console.cloud.google.com/) → **Google Auth Platform → Clients**.
2. Open your web application client.
3. Add the Railway origin as an **Authorized JavaScript origin**:

   ```text
   https://your-app.up.railway.app
   ```

4. Add this exact **Authorized redirect URI**:

   ```text
   https://your-app.up.railway.app/api/auth/callback/google
   ```

5. Replace the example hostname with your actual Railway hostname and save. Keep the existing localhost entries if you still need local development.
6. Confirm the Railway `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` match this client. Configure the Google audience and test users as needed; review Google's publishing requirements before inviting users.

## 5. Configure Cloudflare R2

1. Use separate buckets for private recordings and public posters. **Never make the recordings bucket public.**
2. On each bucket, add your Railway HTTPS app origin to its CORS policy. Keep the existing local origin if needed. The required methods, headers and `ETag` setting are in the [beginner's setup guide](getting-started.md#43-allow-your-browser-to-upload).
3. Connect the public poster bucket to its public hostname. Set that hostname in `R2_PUBLIC_ASSETS_DOMAIN`; confirm that the domain is active and points to this bucket.
4. Add a lifecycle rule to the **private** bucket to expire objects under `submissions/` after 90 days. Keep an incomplete-multipart-upload cleanup rule as well.
5. Check that the R2 credentials in Railway have the required access to both buckets.

## 6. Apply database migrations

The database needs its tables before Google sign-in and event operations can work. These commands modify the selected database. For an existing database with important data, take a backup and confirm the migration plan before proceeding.

Install the [Railway CLI](https://docs.railway.com/cli) and the PostgreSQL `psql` client on your Mac. Open Terminal **in this project's folder** and run:

```sh
railway login
railway link
railway connect Postgres --ssh
```

Choose the correct project and environment when prompted. Replace `Postgres` with your database service name. The SSH option avoids exposing the database with a public TCP proxy. The first SSH connection may prompt you to register an SSH key.

At the `psql` prompt, run the following lines:

```sql
\set ON_ERROR_STOP on
\i db/migrations/001_initial.sql
\i db/migrations/002_account_submissions.sql
\q
```

The `\i` paths refer to files on your Mac, relative to the project folder where you started `railway connect`. If a command fails, stop and investigate rather than continuing. Do not paste connection details into chat.

## 7. Check the database TLS connection

Railway's private network is encrypted, but this app also requires PostgreSQL TLS certificate verification in production. Railway's PostgreSQL image uses its own certificate authority, so compatibility must be checked on the actual deployment.

Once the app service is running, connect to it from the linked project:

```sh
railway ssh --service YOUR_APP_SERVICE
```

Replace `YOUR_APP_SERVICE` with the app service name. Inside the app container, from its application directory, run:

```sh
node -e '
const { Client } = require("pg");
const url = new URL(process.env.DATABASE_URL);
if (["sslmode", "sslcert", "sslkey", "sslrootcert"].some(k => url.searchParams.has(k))) {
  throw new Error("Remove SSL parameters from DATABASE_URL before this test.");
}
if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
  throw new Error("TLS certificate verification must not be disabled.");
}
const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  connectionTimeoutMillis: 5000
});
client.connect()
  .then(() => client.query("SELECT ssl, version, cipher FROM pg_stat_ssl WHERE pid = pg_backend_pid()"))
  .then(result => console.log(result.rows))
  .catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => client.end());
'
```

**Pass:** the result shows `ssl: true` and a TLS version. Type `exit` to leave the app container.

**Certificate error:** the app may need to trust the database's CA certificate. See [Railway's PostgreSQL certificate instructions](https://github.com/railwayapp-templates/postgres-ssl#verifying-the-server). The certificate must be available to the app process, and its hostname must match the database URL. Do not disable certificate verification. If asking for help, redact passwords and connection URLs from errors.

## 8. Test before production

Use synthetic test data only:

1. Open the Railway URL. Sign in with `SUPER_ADMIN_EMAIL`; its first successful sign-in provisions the super-admin account.
2. Create a test event, upload a poster and confirm the poster displays.
3. Submit an audio recording and, in another permitted submission, a video recording. Check admin playback and that anonymous visitors cannot play private recordings.
4. Verify a signed-in participant cannot submit twice to the same event. Check anonymous name/place duplicates are accepted within the device limit.
5. Try the app on a phone, including camera preview, microphone waveform, language switching and PWA installation. Recording and uploading require connectivity.
6. Check Railway deployment logs, database connectivity, R2 privacy and lifecycle settings. Run the planned 80-participant staging test before a production release.

If sign-in fails, check the exact Google callback, migrations, environment variables and Railway logs. If a poster is missing, check the public bucket hostname and CORS. If uploading fails, check the private bucket's CORS and exposed `ETag`. See the [operations runbook](runbook.md) for further checks.
