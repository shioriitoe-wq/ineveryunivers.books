# InEveryUniverse – monitoring deployment

Monitoring adds no visible UI and does not change page design or user workflows.
It records backend HTTP 5xx responses and uncaught frontend runtime/rejection errors.
Ordinary warnings and HTTP 4xx responses are ignored.

## 1. Apply the database migration
Before deploying the code, execute `migrations/072_error_monitoring.sql` once
in the production Neon SQL Editor. This creates only the monitoring event table
and its indexes; it does not alter existing application tables or content.

## 2. Deploy the code
Deploy the backend and frontend source changes from the supplied archives.
Keep the existing production `VITE_API_URL` setting; the monitoring code follows
the same API base URL as the current application. No visible page component is added.

## 3. Render Cron Job
Create a separate Render Cron Job from the same repository:
- Runtime: Python
- Build command: `pip install -r backend/requirements.txt`
- Start command: `python backend/monitoring/cron_check.py`
- Schedule: `*/10 * * * *`
- Environment variables: `DATABASE_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`,
  `MONITORING_ALERT_EMAIL=ineveryuniverse.books@gmail.com`

Use the same production Neon DATABASE_URL and Resend values as the backend.
Do not add credentials to Git. The cron sends a fingerprint only once, so recurring
occurrences of an already-notified identical error do not create repeated emails.

## 4. External outage monitoring
Create an independent uptime check (for example Better Stack or UptimeRobot) for:
- `https://ineveryuniverse.cz/`
- `https://ineveryunivers-books-api.onrender.com/`

Use a 1-minute interval and alert to `ineveryuniverse.books@gmail.com`.
This check is intentionally external: it still works if Render or Neon is completely
unavailable. The external provider's own alert is the outage record; backend-side
persistence cannot be guaranteed when the backend or database is entirely down.

## 5. Limitation
Frontend monitoring can report only if the browser can still reach the backend.
A total backend/network outage is detected by the independent uptime provider,
not by the page itself.
