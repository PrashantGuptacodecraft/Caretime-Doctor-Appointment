# Caretime — Online Doctor Appointment System

Local & Vercel-ready clinic appointment booking app built with **Express 5**, **React 18 + HTM**, **Bootstrap 5**, and **SQLite (`node:sqlite`) / MySQL (`mysql2`)**.

## Features

- **Patient**: Browse doctors, filter by specialty/city, book 30-minute slots across a 7-day calendar, reschedule, cancel (with configurable notice cutoff), view Inbox updates, and run the built-in **Set 5** test suite.
- **Doctor**: View assigned appointments, block/unblock schedule slots, mark started visits completed.
- **Admin**: Overview metrics, manage users/roles/doctors/deactivation, resolve appointments, configure cancellation cutoff & reminder lead time, date-filtered reports with CSV export & print.
- **Set 5 Testing Page**: Built-in runner executing `TC01`–`TC05` (isolated unit tests) and `TC06`–`TC08` (integration tests) on `checkAvailability()` and `bookAppointment()`.

## Demo Accounts (First Run)

All seeded accounts use password `Demo@123` (override via `SEED_PASSWORD`):

| Role | Email |
| --- | --- |
| Patient | `patient@demo.test` |
| Doctor (Dr. Meera Kapoor) | `doctor@demo.test` |
| Doctor (Dr. Arjun Verma) | `doctor1@demo.test` |
| Doctor (Dr. Riya Sen) | `doctor2@demo.test` |
| Admin | `admin@demo.test` |

> Academic demo only — use fictional data.

## Local Setup

Requires **Node.js 24 LTS**.

```bash
npm install
npm run build
npm start
```

Open `http://127.0.0.1:3000`.

### Run Tests

```bash
npm test          # Runs Set 5 unit/integration tests (tests.js) + API verification (verify.js)
npm run test:csv  # Runs tests.js and exports Set-5-Results.csv
```

## Deploy on Vercel

This repository is pre-configured with `vercel.json`, `api/index.js`, and `scripts/copy-assets.js` so static frontend assets are served directly from Vercel's CDN and `/api/*` requests run as a Node.js Serverless Function.

1. Push this folder to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new), import the GitHub repository, and click **Deploy** (no Root Directory or Build Command changes needed).
3. **Recommended Environment Variables** in Vercel Project Settings:
   - `JWT_SECRET` — long random string so logins stay valid across cold starts.
   - `MYSQL_URL` — optional MySQL 8 connection string (e.g. `mysql://user:pass@host:3306/caretime`). Without `MYSQL_URL`, Vercel uses ephemeral `/tmp/clinic.sqlite` (resets on serverless cold starts, great for quick demos).
   - `SEED_PASSWORD` — optional custom password for seeded demo users (defaults to `Demo@123`).
   - `SMTP_URL`, `MAIL_FROM`, `BASE_URL` — optional for outgoing emails and password reset links.

### Health Check

After deploying, visit `https://<your-app>.vercel.app/api/health` to confirm `{ "ok": true, "db": "sqlite" | "mysql" }`.
