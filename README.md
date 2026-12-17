# HerCareer AI

A single-candidate, free-first job search and application workspace for Kathmandu and Nepal-eligible remote searches. This package contains source code, self-service Google Drive/Sheets/Docs/Gmail provisioning, optional Google Apps Script triggers, and maintenance guides. It contains no candidate CV, contact list, credentials or service account key.

## Start with a working copy

Use Node 24 and npm. From this directory run:

```sh
npm ci
npm run check
npm test
npm run build
```

For practice, copy `.env.example` to `.env.local` with `DEMO_MODE=true` and run `npm run dev`. Visit `http://localhost:3000`. The practice workspace keeps fictional examples and edits in session storage only.

For a local version, run `npm run offline` and open `HerCareer_Local.html` in a modern browser.

## Hosted installation (Self-Service Google Setup)

1. Follow [Google and Vercel setup](docs/Setup.md). Only `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, and `DEMO_MODE=false` are needed on Vercel (`CANDIDATE_EMAIL` is optional).
2. Once signed in with Google, the user clicks **Connect & Auto-Setup Drive & Sheets** on the Dashboard or **Settings** — HerCareer AI automatically creates `HerCareer_AI/` (7 subfolders), `HerCareer_AI_Database` (14 tabs), 4 Google Docs templates, and (optionally) the Gmail `JOB_ALERTS` label directly in the user's own Google account.
3. Optional: deploy `google/Code.gs` and `google/Automation.gs` only if unattended 8am daily / Sunday weekly background triggers are desired.
4. Review [schema and formulas](docs/Schema.md), [source policy](docs/Sources.md), [operations, costs and recovery](docs/Operations.md), and [the candidate guide](docs/Candidate.md).

## Code map

| Location | Purpose |
| --- | --- |
| `app/page.tsx` and `components/` | Sign-in, onboarding, dashboard, discovery, profile, match, CV/cover letter studios, tracking, learning, interview coach, and self-service settings |
| `app/api/auth/` and `lib/security.ts` | Server OAuth code exchange, incremental workspace/Gmail authorization, token revocation, and AES-256-GCM encrypted cookies |
| `lib/google.ts`, `app/api/workspace/`, `lib/server.ts` | Direct Google Drive v3, Sheets v4, Docs v1, and Gmail v1 provisioning and storage adapter, plus optional Apps Script bridge |
| `app/api/ai/` and `app/api/integrations/aux/` | Optional server-side Gemini API adapter and encrypted optional Telegram/Gemini configuration |
| `lib/model.ts` and `lib/match.ts` | Structured schemas, quick paste import, deduplication, vacancy caution flags, 4-tier evidence matching, 3 Base CV tracks, and Section 8 prompt |
| `lib/local.ts` and `offline.mjs` | Private browser-only workspace and backup files |
| `google/` | Optional Apps Script provisioning, scheduler, manifests, and exact 14-tab `schema.json` |
| `tests/` | Node test suite covering model/matching/security, Apps Script VM simulation, and Google Drive/Sheets provisioning |
