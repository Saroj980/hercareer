# Approach B Design: Automated Discovery, Portal Email Parsing, Facebook Bookmarklet Clipper & Auto-Tailoring CV Pipeline

**Date:** 2026-12-25
**Status:** Ready for user approval
**Project:** HerCareer AI (Google-first MVP on Next.js + Vercel + Google Drive/Sheets/Docs/Gmail + optional Apps Script)

## 1. Intent and Why

The candidate (Anisha Bhatta, Kathmandu) needs to eliminate repetitive manual steps across job hunting—discovering matching roles from Nepal job portals, Kathmandu company career pages, and company Facebook hiring posts, dynamically tailoring her CV and cover letter to match maximum job requirements (without fabricating facts), and tracking everything cleanly to improve shortlisting odds—at `$0` recurring cost.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Batch Multi-Source Discovery:** Run a single click (`Scan All Public Sources`) to collect Nepal-eligible remote jobs from free public JSON APIs (`Remotive`, `Himalayas`) and public Kathmandu employer career pages (`Leapfrog`, `F1Soft`, `WorldLink`, `Vianet`, `Deerwalk`), deduplicating and ranking by match fit.
- **Native Portal Email Alert Parsing (Gmail `JOB_ALERTS`):** Extend both the web app Gmail sync (`lib/google.ts`) and optional scheduled Apps Script (`google/Automation.gs`) to parse HTML & plain-text job alert emails from **Merojob**, **Kumari Job**, **JobsNepal**, and **LinkedIn** alongside the `[HerCareer] Job` plain-text format.
- **1-Click Browser Bookmarklet Clipper (Facebook & Any Portal):** Provide a draggable Chrome bookmarklet that captures the visible text and URL of an open Facebook hiring post or portal listing from Anisha's own logged-in browser, preserves the clipped payload across Google Sign-In if her 4-hour session expired, and auto-extracts structured job fields via free-tier Gemini (`extractJobFromText`).
- **Dynamic Requirement-Maximizing CV & Cover Letter Tailoring + Drive Export:** Allow `CV studio`, `Cover letters`, and the **Ready-to-Review Approval Queue** to dynamically tailor CVs and cover letters using free-tier Gemini (rewriting summary and reordering/reframing verified experience bullets and verified skills to maximize requirement coverage from the vacancy—strictly grounded in her verified Master Profile), run an automated factuality guard before export, and allow **Save Doc and PDF to Drive** to save that reviewed tailored text to Google Docs & PDF.
- **1-Click Facebook & Nepal Portal Search Launchers:** Add pre-built search links in `Find sources` and `AgentPanel` for Merojob, Kumari Job, JobsNepal, JobAxle, LinkedIn, recent 7-day Nepal portal Google results, and Google-indexed Kathmandu Facebook hiring posts (`site:facebook.com`).

### Non-Goals
- No paid search-index APIs (e.g., Serper, Tavily, or billing-only Gemini Google Search grounding as a required path).
- No Supabase or external database.
- No automated submission on external portals or automated Gmail sending without candidate approval.

### Anti-Goals
- Never scrape login-gated Facebook pages or bypass CAPTCHAs, logins, or anti-bot protections from the server.
- Never fabricate skills, metrics, dates, employers, or unverified duties (`learningSkills` stay strictly excluded from CVs).

## 3. Approaches Considered

1. **Approach A — Free Scheduled Pipeline + Email Alert Parsers + Auto-Tailoring (`$0`)**: Uses public remote APIs, public Kathmandu career pages, Gmail portal-alert parsing, AI Smart Paste, and tailored CV export. Tradeoff: Facebook posts still require manual copy-paste.
2. **Approach B — Approach A + 1-Click Browser Bookmarklet Clipper (`$0`, Chosen)**: Adds a one-click Chrome bookmarklet so Anisha captures any open Facebook post or portal page without copy-pasting, while respecting logins and terms. Tradeoff: requires dragging one bookmarklet to Chrome's bookmarks bar once.
3. **Approach C — Paid Search-Index API (`Serper` / `Tavily` / Billing Gemini Search)**: Queries indexed `site:facebook.com` and `site:merojob.com` results on a schedule. Tradeoff: requires paid/trial API keys and misses posts not publicly indexed without login.

## 4. Architecture & Decisions

### 4.1 Multi-Source Batch Scanner (`lib/agent.ts`, `app/api/agent/route.ts`)
- Wire `scanAllPublicSources(profile, apiKey)` (`Remotive`, `Himalayas`, `Leapfrog`, `F1Soft`, `WorldLink`, `Vianet`, `Deerwalk`) into `POST /api/agent` (`action: "scan_all"`).
- Deduplicate against existing `Job_Listings` by canonical URL (`canonical()`) and normalized `company|title` (`norm()`), rank with `assess(j, profile).rank`, and save up to 12 top-ranked new leads per run (`status = "New"`, `authenticity_status = "unverified"`).
- Return `sourceReport` and updated `Data`.

### 4.2 Native Portal Gmail Alert Parsers (`lib/google.ts`, `google/Automation.gs`) — *Builder Call: Generic HTML + Portal-Link Extraction*
- Support both `text/plain` and `text/html` MIME parts in Gmail `JOB_ALERTS` messages.
- Remove the `SENT`-only requirement for portal alerts while still keeping strict `[HerCareer] Job` self-forward support.
- Extract multiple vacancies per digest email using indexed IDs (`mail-<messageId>-<index>`), keeping message-level `gmail_message_id` deduplication (`seen.has(msg.id)` or prefix `mail-${msg.id}`) and enforcing the 10-new-jobs-per-sync cap across extracted items.
- Filter links to valid `https://` listing URLs on `merojob.com`, `kumarijob.com`, `jobsnepal.com`, and `linkedin.com/jobs/view/` (excluding unsubscribe/preferences/privacy/login links and stripping tracking parameters via `canonical()`).
- In `lib/google.ts`, optionally clean/structure extracted digest text via free-tier Gemini (`apiKey`) when configured, with deterministic HTML anchor fallback; keep `google/Automation.gs` 100% deterministic. Mark every imported job `unverified`.

### 4.3 1-Click Browser Bookmarklet Clipper (`components/panels.tsx`, `components/workspace.tsx`, `app/page.tsx`, `app/api/agent/route.ts`) — *Builder Call: Preserve `#clip=` Across OAuth Login*
- Provide a draggable `javascript:` bookmarklet in `AgentPanel` targeting `window.location.origin`.
- Bookmarklet reads `(window.getSelection()?.toString() || document.body.innerText || "").slice(0, 6000)` + `location.href`, UTF-8 base64url-encodes JSON into `/#clip=<payload>`, and opens it in a new tab.
- On the sign-in page (`app/page.tsx`, via a tiny client wrapper), if `location.hash.startsWith("#clip=")` while unauthenticated, stash the payload in `sessionStorage` (`hercareer-pending-clip`) before redirecting to `/api/auth/login`.
- Inside `Workspace` on mount, check `location.hash` (`#clip=`) OR `sessionStorage.getItem("hercareer-pending-clip")`, clear both immediately, call `POST /api/agent` (`action: "extract_text"`), and open `Add job` pre-filled with the extracted fields.

### 4.4 Dynamic CV & Cover Letter Auto-Tailoring + Drive Export (`lib/agent.ts`, `lib/match.ts`, `app/api/ai/assist/route.ts`, `app/api/workspace/route.ts`, `components/panels.tsx`)
- **Approval Queue (`Discover jobs`):** Show top unapplied `Strong match` and `Transferable` jobs (including `Unverified` leads, excluding `Expired`/`Suspicious`) with a **Ready to Tailor** queue card. *(Builder call: include `Unverified` leads with an inline verification checkbox in Studio so newly scanned jobs appear immediately instead of being hidden.)*
- **Dynamic Gemini Tailoring (`POST /api/ai/assist`):** Add a tailored generation mode returning structured JSON `{ cv, coverLetter, matchedKeywords, missingKeywords, factualityNotes }` using **only** verified Master Profile facts (contact info redacted in the prompt and re-attached cleanly on the server/client, never inventing skills/metrics or including `learningSkills`). Falls back cleanly to deterministic `generate()` if no Gemini key is configured.
- **Factuality & Drive Export (`actionSchema` & `POST /api/workspace`):**
  - Extend `document` action with optional `customContent: z.string().max(25000).optional()` (verified against `fingerprint(customContent) === a.fingerprint`).
  - Also verify no `learningSkills` tokens are falsely claimed inside `customContent` and require `approved: true` + `caution(j) === "Reviewed"` (allowing `Studio` to verify `checked: true` first or alongside review).
  - Store tailored Docs/PDFs in `Generated_CVs` / `Cover_Letters` via existing `lib/google.ts` & `Code.gs` paths.
- **Shortlist Keyword Guidance (`lib/match.ts`):** Add `atsKeywordsSummary(j, p)` displaying matched vs. missing keywords so Anisha sees exact ATS alignment before exporting.

### 4.5 Facebook & Nepal Portal Search Launchers (`lib/model.ts`, `components/workspace.tsx`, `components/panels.tsx`)
- Add `trendingSearchLinks()` in `lib/model.ts` for Merojob, Kumari Job, JobsNepal, JobAxle, LinkedIn, past-7-day Nepal portal Google search, and Google-indexed Kathmandu Facebook hiring posts (`site:facebook.com "Kathmandu" ("hiring" OR "vacancy")`).

## 5. Security, Privacy & Error Handling
- Bookmarklet uses `#clip=` hash (stays client-side, never logged by Vercel HTTP servers, no CORS/CSRF weakening).
- Candidate phone/email/name remain redacted when calling Gemini for CV/cover letter tailoring and are re-attached locally/server-side when rendering the final document.
- Gemini tailoring runs per selected/queued job on demand (not blindly across all unranked jobs) with automatic `gemini-2.5-flash` → `gemini-2.5-flash-lite` fallback on `429`.

## 6. Testing & Verification Plan
- Unit tests (`tests/google.test.ts`, `tests/script.test.ts`, `tests/core.test.ts`):
  - `scanAllPublicSources` with mocked `Remotive`, `Himalayas`, and career pages.
  - `extractJobFromText` on Facebook post text.
  - Portal HTML digest parsing in both `lib/google.ts` and `google/Automation.gs` (`Merojob`, `Kumari Job`, `JobsNepal`, `LinkedIn`), multi-job `mail-<id>-<idx>`, tracking parameter stripping, and bad URL rejection.
  - Dynamic tailored `customContent` validation + `learningSkills` leakage guard in `POST /api/workspace` / `validate`.
  - `atsKeywordsSummary` and `#clip=` payload decode/stash round-trip.
- Full verification: `npm run check`, `npm test`, `npm run build`, and `npm run offline`.
