<div align="center">
  <img src="./public/readme-banner.svg" alt="Open-Source Status Page Banner" width="100%" />

  <br />
  <br />

  <h1>Status Page App</h1>
  <p>
    <strong>A modern, self-hostable open-source status page platform inspired by incident.io &amp; Atlassian Statuspage.</strong><br />
    Crafted with a pure-dark <strong>Vercel Geist</strong> aesthetic &amp; <strong>Cognix AI</strong> design tokens.
  </p>

  <p>
    <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" /></a>
    <a href="https://workers.cloudflare.com"><img src="https://img.shields.io/badge/Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" /></a>
    <a href="https://developers.cloudflare.com/r2/"><img src="https://img.shields.io/badge/Cloudflare_R2-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare R2" /></a>
    <a href="https://neon.tech"><img src="https://img.shields.io/badge/Neon_Postgres-00E599?style=for-the-badge&logo=postgresql&logoColor=000000" alt="Neon Postgres" /></a>
    <a href="https://resend.com"><img src="https://img.shields.io/badge/Resend-000000?style=for-the-badge&logo=resend&logoColor=white" alt="Resend" /></a>
    <a href="https://orm.drizzle.team"><img src="https://img.shields.io/badge/Drizzle_ORM-C5F74F?style=for-the-badge&logo=drizzle&logoColor=000000" alt="Drizzle ORM" /></a>
    <a href="https://tailwindcss.com"><img src="https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  </p>
</div>

---

## Powered By

| Technology | Role in Architecture |
| :--- | :--- |
| ![Next.js](https://img.shields.io/badge/-Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white) | App Router, Server Components, API routes & Edge Proxy |
| ![Cloudflare](https://img.shields.io/badge/-Cloudflare_Workers_&_Pages-F38020?style=flat-square&logo=cloudflare&logoColor=white) | Global edge deployment via `@opennextjs/cloudflare` & GitHub Builds |
| ![Cloudflare R2](https://img.shields.io/badge/-Cloudflare_R2_/_S3-F38020?style=flat-square&logo=cloudflare&logoColor=white) | Private object storage for logos & favicons, proxied securely via `/api/assets/*` |
| ![Neon](https://img.shields.io/badge/-Neon_Serverless_Postgres-00E599?style=flat-square&logo=postgresql&logoColor=000000) | Serverless PostgreSQL database with Drizzle ORM (`@neondatabase/serverless`) |
| ![Resend](https://img.shields.io/badge/-Resend-000000?style=flat-square&logo=resend&logoColor=white) | Transactional emails for subscriber verification, incident alerts & problem reports |
| ![Cognix AI](https://img.shields.io/badge/-Cognix_AI_Brand_Tokens-1CD86A?style=flat-square&logoColor=000000) | Pure-dark `#000000` canvas, `#1CD86A` Cognix Green pulse beacons, dither dot-grid & Geist typography |

---

## Key Features

### Multi-Status-Page Admin Portal (`/admin`)
- **Multiple Status Pages**: Create, manage, and switch between unlimited status pages from one unified dark-mode dashboard.
- **Strict First-Run Single-Admin Auth (`/setup` & `/login`)**:
  - Public sign-up is disabled by design — the very first user creates the Admin account at `/setup`, which permanently locks registration (`403 Forbidden`).
  - WebCrypto **PBKDF2-SHA256** password hashing, server-side PostgreSQL sessions, HMAC-signed `HttpOnly` cookies, same-origin CSRF protection, and Postgres-backed **login rate limiting** (`429 Too Many Requests` after 10 failed attempts / 15 min).
- **Components & Groups**: Reorder components, organize into collapsible groups, toggle visibility and uptime charts, choose historical display mode (`Coloured bars and uptime percentage`, `Coloured bars only`, `Nothing`), and configure uptime decimal places with a live preview.
- **Incidents, Scheduled Maintenance & Notices**: Full lifecycle updates (`investigating` → `identified` → `monitoring` → `resolved`; `scheduled` → `in_progress` → `completed`), automatic component status transitions, and reusable incident templates.
- **Automated HTTP/HTTPS Uptime Monitors (`/api/cron/monitors`)**: Ping endpoints on a schedule, track latency & status codes, auto-update linked components, and optionally auto-open incidents after 2 consecutive failures.
- **Telegram & Slack Updates**: Connect a Telegram chat or channel and a Slack channel per status page (**Settings > Integrations**). Incident, maintenance and notice updates are posted when "notify subscribers" is on. Credentials are stored encrypted with a key derived from `AUTH_SECRET`, so changing it means connecting them again.
- **Site Error Monitoring**: Per status page projects with API keys, a drop-in browser/Node client, and an **Errors** tab with failure rates, issue details and incident drafts.
- **Private Cloudflare R2 / S3 Asset Proxy (`/api/assets/*`)**: Upload logos & favicons directly from the Branding tab — works with a **100% private R2 bucket** (no `r2.dev` or R2 CORS setup required).
- **Custom Domain Routing**: Map any subdomain (e.g. `status.yourdomain.com`) per status page via **Settings → Custom domain** and automatic Next.js middleware rewriting.

### Public Status Pages (`/s/[slug]`)
- **90-Day Interactive Uptime Bars**: Hover any day for date, status, and incident details; paginate across historical 90-day windows.
- **Multi-Channel Subscriptions**: Email (with Resend confirmation & one-click unsubscribe), **RSS feed** (`/s/[slug]/rss.xml`), and **Webhooks** (all components or specific components).
- **Report a Problem**: Visitor-facing modal that logs issues in the admin Overview inbox and emails your `supportEmail`.
- **History Timeline (`/s/[slug]/history`)**: Monthly grouped archive with `All | Incidents | Maintenance | Notices` tabs and component filtering.
- **CORS-Enabled Widget API (`/api/public/[slug]/widget`)**: Embed live status indicators on any external website or app.

---

## Integrations and Site Monitoring

**Upgrading an existing install:** these features add new tables. Run `npx drizzle-kit push --strict --verbose` against your database before deploying. It lists the statements and asks before applying them; approve only if they just create tables and indexes.

### Telegram and Slack

Open a status page, then **Settings > Integrations**. Updates are posted when "notify subscribers" is on.

- **Telegram**: create a bot with @BotFather, add it to your group (or to your channel as an administrator), then save the bot token and the chat ID or `@channelname`.
- **Slack**: create an app with Incoming Webhooks turned on, add a webhook for a channel, then save the `https://hooks.slack.com/services/...` URL.

Use **Send test** to check the connection.

### Errors and failed requests from your site

Open the **Errors** tab, create a project (optionally linked to a component) and copy its key. The full key is shown once. It can only send events, so it is safe to put in browser code.

Browser:

```html
<script src="https://status.example.com/sp-monitor.js" data-key="spm_..."></script>
```

Optional attributes: `data-environment`, `data-release`, `data-include-4xx="true"`, `data-endpoint`.

Node 18+ (download `sp-monitor.js` from your status page first):

```js
const monitor = require("./sp-monitor.js");
monitor.init({ key: process.env.SPM_KEY, endpoint: "https://status.example.com/api/ingest" });
monitor.captureError(new Error("payment failed"));
```

The client records uncaught errors, unhandled rejections, and `fetch` (and in browsers `XMLHttpRequest`) calls that fail on the network or return 500 or higher. It counts all requests it sees so the tab can show a failure rate. In Node it also records requests made with the `http` and `https` modules, including libraries built on them. Call `init` before other code: a copy taken earlier, such as `const { get } = require("http")`, is not watched (`import { get } from "node:http"` is). Requests your app cancels (`abort()`, `destroy()` or an `AbortSignal`) are skipped unless they timed out. `destroy(error)` counts as a failure.

To remove data before it leaves the browser or server, pass `beforeSend` to `init`. Change the event and return it, or return `null` to drop it. In the browser, load the script without `data-key` and call `init` yourself:

```html
<script src="https://status.example.com/sp-monitor.js"></script>
<script>
  StatusMonitor.init({
    key: "spm_...",
    beforeSend: function (event) {
      if (event.url.indexOf("/account/") !== -1) return null;
      delete event.stack;
      return event;
    }
  });
</script>
```

The hook gets each error and failed request with `message`, `url` and, for errors, `stack`. It must be synchronous. If it throws or does not return an object, the event is dropped.

Any other stack can call the API directly:

```bash
curl -X POST https://status.example.com/api/ingest \
  -H "Authorization: Bearer spm_..." -H "Content-Type: application/json" \
  -d '{"events":[{"type":"request","method":"GET","url":"/api/cart","statusCode":502}],"requests":{"total":100}}'
```

Limits: 64 KB and 30 events per call, 300 calls per minute per key, 120 per minute per IP address (a Workers rate limit binding in `wrangler.jsonc`), 500 distinct issues per project. Beyond that, up to 400 ignored and repeated issues are protected: those first received more than a day ago come first, so a new flood cannot push them out, and newer ones are limited to 100 per sender. Of the remaining issues, the 50 most recently seen are always kept, so a new error is not dropped as it arrives. The rest of the room is shared between senders (grouped by a short hash of the IP address, or IPv6 /64; no address is stored), so a flood from one address mostly displaces its own issues. Someone sending from many addresses can still push out newer and one-off issues once they are no longer among those 50. The last 100 occurrences of an issue are kept. Data older than 30 days is deleted (ignored issues are kept). Anyone can copy a browser key and send junk with it; revoke the key if that happens, and clear the junk with **Delete one-off** (keeps repeated issues) or **Delete all** on the Errors tab. Query strings are removed from URLs, and the server redacts common secrets, email addresses and random-looking path segments. This is pattern matching on a best-effort basis and some secrets will get through, so do not put secrets or personal data in error messages or URL paths, and use `beforeSend` for anything that must never be sent.

From an issue, **Create incident** opens a draft for you to edit. Nothing is published automatically.

---

## Architecture

```mermaid
flowchart LR
  Visitor["Public Visitor / Custom Domain"] --> MW["Next.js Edge Middleware"]
  MW --> Public["Public Status Page (/s/[slug])"]
  Admin["Admin (/admin)"] --> Auth["Server Auth + Rate Limiter"]
  Auth --> API["Admin REST APIs"]
  Cron["Cloudflare Cron Trigger"] --> Monitors["/api/cron/monitors"]
  Public --> Neon[("Neon PostgreSQL")]
  API --> Neon
  Monitors --> Neon
  API --> R2[("Cloudflare R2 (Private)")]
  Public --> Proxy["/api/assets/* (SigV4 Proxy)"] --> R2
  API --> Resend["Resend Email + Webhooks"]
  Monitors --> Resend
```

---

## Quick Start (Local)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```

   | Variable | Required | Description |
   | :--- | :---: | :--- |
   | `DATABASE_URL` | Yes | Neon PostgreSQL pooled connection string |
   | `AUTH_SECRET` | Yes | Random 64-char hex secret for signing session cookies |
   | `NEXT_PUBLIC_APP_URL` | Yes | Public app URL (e.g. `http://localhost:3000` or your Cloudflare URL) |
   | `RESEND_API_KEY` | Optional | Resend API key for subscriber & problem report emails |
   | `RESEND_FROM_EMAIL` | Optional | Verified sender address in Resend |
   | `S3_ENDPOINT` | Optional | Cloudflare R2 / S3 endpoint (`https://<account_id>.r2.cloudflarestorage.com`) |
   | `S3_REGION` | Optional | `auto` for Cloudflare R2 |
   | `S3_BUCKET` | Optional | R2 / S3 bucket name |
   | `S3_ACCESS_KEY_ID` | Optional | R2 / S3 access key ID |
   | `S3_SECRET_ACCESS_KEY` | Optional | R2 / S3 secret access key |
   | `S3_PUBLIC_URL` | Optional | Leave blank to serve private R2 objects via `/api/assets/*` |
   | `CRON_SECRET` | Optional | Bearer token to authorize `/api/cron/monitors` |

3. **Push the schema to Neon**
   ```bash
   npm run db:push
   ```

4. **Start the dev server & claim your Admin account**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000/setup` to create your single Admin account.

---

## Deploy to Cloudflare Workers via GitHub

1. Connect this repository in **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**.
2. Set the build & deploy commands:
   - **Build command**: `npx opennextjs-cloudflare build`
   - **Deploy command**: `npx opennextjs-cloudflare deploy`
3. Add your environment variables under **Settings → Variables and Secrets**.
4. *(Optional)* Trigger automated uptime checks every 5 minutes by calling:
   ```bash
   curl -X POST "https://your-app.workers.dev/api/cron/monitors" \
     -H "Authorization: Bearer $CRON_SECRET"
   ```

---

<div align="center">
  <sub>Built with Next.js, Neon, Cloudflare Workers &amp; R2, and Resend · Design tokens inspired by Vercel Geist &amp; Cognix AI</sub>
</div>
