# Reminder emails without a credit card (GitHub Actions + Brevo)

Firebase Cloud Functions need the Blaze plan (card). This setup keeps **Firebase Auth + Firestore on the free Spark plan**
and runs the reminder job on **GitHub Actions** instead. `functions/index.js` (the Cloud Function) is simply not deployed.

What runs: `.github/workflows/reminders.yml` -> `functions/run-reminders.js` -> the same `lib/process.js` logic as before
(exactly-once claims, retries), plus: one digest email per user per run, and a daily email cap.

## 1. Host the frontend (Cloudflare Pages, free, no card)
1. Push this project to a GitHub repo (**public** = unlimited free Actions minutes; private = only 2,000 min/month).
2. Cloudflare dashboard -> Workers & Pages -> Create -> Pages -> connect the repo.
3. Build command `npm run build`, output directory `dist`.
4. Add your custom domain under the project's "Custom domains".
5. Firebase console -> Authentication -> Settings -> **Authorized domains** -> add your domain (otherwise login fails).
6. Deploy Firestore rules (works on Spark): `firebase deploy --only firestore:rules`

## 2. SMTP Provider (Free, No Card)

You can use any standard SMTP provider. **Gmail** is the easiest because it requires no approval, no phone verification wait, and allows up to 500 emails/day.

### Option A: Gmail (Recommended & Easiest)
1. Go to your [Google Account](https://myaccount.google.com/) -> **Security**.
2. Ensure **2-Step Verification** is turned on.
3. Open [App Passwords](https://myaccount.google.com/apppasswords) (search "App passwords" in settings if needed).
4. Enter an app name (e.g. `Gradacus`) and click **Create**.
5. Copy the generated 16-letter password (e.g. `xxxx xxxx xxxx xxxx`).

Settings for Gmail:
- `SMTP_HOST`: `smtp.gmail.com`
- `SMTP_PORT`: `465` (or `587`)
- `SMTP_USER`: your Gmail address (e.g. `example@gmail.com`)
- `SMTP_PASS`: the 16-letter app password (without spaces)
- `MAIL_FROM`: `Gradacus <example@gmail.com>`
- `DAILY_EMAIL_CAP`: `480`

### Option B: Brevo (if verification works for you)
1. Account at brevo.com.
2. SMTP & API -> generate an SMTP key.
3. `SMTP_HOST`: `smtp-relay.brevo.com`, `SMTP_PORT`: `587`.
4. `DAILY_EMAIL_CAP`: `280`.

### Option C: Resend / Mailjet
- Resend (`smtp.resend.com`, port `465`, user `resend`, API key as pass). Requires verified domain.
- Mailjet (`in-v3.mailjet.com`, port `587`, free 200/day).

## 3. GitHub secrets and variables
Firebase console -> Project settings -> Service accounts -> **Generate new private key** (works on Spark).
Never commit that file.

Repo -> Settings -> Secrets and variables -> Actions:

| Type | Name | Value (for Gmail) | Value (for Brevo) |
|---|---|---|---|
| Secret | `FIREBASE_SERVICE_ACCOUNT` | Firebase service account key JSON | Firebase service account key JSON |
| Secret | `SMTP_PASS` | 16-character Google App Password | Brevo SMTP key |
| Variable | `SMTP_HOST` | `smtp.gmail.com` | `smtp-relay.brevo.com` |
| Variable | `SMTP_PORT` | `465` (or `587`) | `587` |
| Variable | `SMTP_USER` | `yourname@gmail.com` | Brevo SMTP login |
| Variable | `MAIL_FROM` | `Gradacus <yourname@gmail.com>` | `Gradacus <reminders@yourdomain.com>` |
| Variable | `APP_URL` | `https://yourdomain.com` | `https://yourdomain.com` |
| Variable | `DEFAULT_TIMEZONE` | e.g. `Asia/Dhaka` | e.g. `Asia/Dhaka` |
| Variable | `DAILY_EMAIL_CAP` | `480` | `280` |

Then Actions tab -> "Send deadline reminders" -> Run workflow, and read the log line starting `deadline reminders {...}`.

## 4. Reliable timing (no external scheduler needed)
The workflow now keeps itself running: each run stays alive ~5 hours and checks Firestore every 60 seconds, and it
queues its own successor at the start (GitHub holds it until the current run finishes, so there is no gap).
The `*/15` schedule is only a safety net that restarts the chain if it ever breaks. **cron-job.org and the personal
token are no longer needed - delete that job and revoke the token.**

* Needs `Settings -> Actions -> General -> Workflow permissions` to allow the workflow's own `actions: write` (the
  workflow declares it; "Read repository contents" default is fine).
* Start it once: Actions -> "Send deadline reminders" -> Run workflow (leave test email empty).
* Optional variables: `LOOP_MINUTES` (default 320), `POLL_SECONDS` (default 60).
* **Public repo recommended:** a continuously running job uses ~43,000 Actions minutes/month, free only on public repos.
* To send a test email while the loop is running, cancel the running run first, otherwise the test waits in the queue.

## Limits to know
* **Daily cap:** when `DAILY_EMAIL_CAP` is reached, remaining reminders wait; any that fall outside the 45-minute
  grace window are skipped, not sent late. The counter resets on the **UTC** day; check when Brevo's own limit resets
  and adjust the cap if needed.
* **Spark quotas are hard caps:** 20K Firestore writes/day (about 3 per reminder email, plus normal app saves).
* If you later add a card: switch SMTP to Amazon SES (about $0.10 per 1,000 emails) and raise `DAILY_EMAIL_CAP`.
