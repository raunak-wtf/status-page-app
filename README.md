# Open-Source Status Page App

A clean, self-hostable open-source status page platform inspired by **incident.io** and **Atlassian Statuspage**. Built with **Next.js 15**, **Neon PostgreSQL (Drizzle ORM)**, **Cloudflare R2 / S3**, **Resend**, and **Cloudflare Workers / Pages** (`@opennextjs/cloudflare`).

## Features

- **Multi-Status-Page Admin Portal (`/admin`)**: Create, configure, and manage multiple independent status pages from one admin workspace.
- **Strict Single-Admin Auth (`/setup` & `/login`)**: First-run setup creates the single administrator account in PostgreSQL and permanently locks public sign-up. Sessions are server-side (`sessions` table), HMAC-signed HTTP-only cookies, PBKDF2-SHA256 password hashing, plus Postgres-backed login rate limiting (`429` after 10 failed attempts / 15 min).
- **Private Cloudflare R2 / S3 Proxy (`/api/assets/*`)**: Leave `S3_PUBLIC_URL` blank to keep your R2 bucket 100% private — uploaded logos and favicons are served through `/api/assets/*` using SigV4 signing with 1-year edge caching (no `r2.dev` or R2 CORS setup needed).
- **Automated Uptime Monitors (`/api/cron/monitors`)**: Configure HTTP/HTTPS endpoint pings linked to components, auto-update component statuses, and optionally auto-create incidents on consecutive failures.
- **Custom Domain Routing**: Attach a custom hostname (e.g. `status.yourdomain.com`) per status page in Settings -> Custom domain and route via Next.js middleware.
- **Components & Groups**: Add/reorder components, group components, toggle public visibility and uptime display, configure historical display mode (`Coloured bars and uptime percentage`, `Coloured bars only`, `Nothing`), and uptime decimal places with a live preview.
- **Incidents, Scheduled Maintenance & Notices**: Full lifecycle updates (`investigating` -> `identified` -> `monitoring` -> `resolved`, `scheduled` -> `in_progress` -> `completed`), automatic component status updates, and reusable templates.
- **Public Status Pages (`/s/[slug]`)**:
  - 90-day interactive uptime bars with per-day hover tooltips and date-range pagination
  - Dark & Light theming, custom logos & favicons uploaded to Cloudflare R2 / S3
  - Subscribe to updates via **Email (Resend)**, **RSS (`/s/[slug]/rss.xml`)**, or **Webhook** (all components or specific components)
  - **Report a problem** modal that saves reports to the admin inbox and notifies your support email
  - **History timeline (`/s/[slug]/history`)** with type tabs (`All`, `Incidents`, `Maintenance`, `Notices`) and component filters
  - **Widget API (`/api/public/[slug]/widget`)** with CORS enabled for embedding live status anywhere

## Quick Start (Local)

1. Fill in `.env` (already created from `.env.example`) with your **Neon**, **Resend**, and **Cloudflare R2 / S3** credentials.
2. Push the Drizzle schema to Neon PostgreSQL:
   ```bash
   npm run db:push
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Visit `http://localhost:3000/setup` to create your one-time Admin account.

## Deploy to Cloudflare Workers / Pages via GitHub

1. Push this repository to GitHub.
2. In the **Cloudflare Dashboard** -> **Workers & Pages** -> **Create** -> **Import a repository** (select `status-page-app`).
3. Configure build settings:
   - **Build command**: `npx opennextjs-cloudflare build`
   - **Deploy command**: `npx opennextjs-cloudflare deploy`
4. Add the environment variables from `.env.example` in **Settings -> Variables and Secrets** (`DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL`).
5. Run `npm run db:push` once against your production Neon database, then open `/setup` on your deployed URL to claim your Admin account.
