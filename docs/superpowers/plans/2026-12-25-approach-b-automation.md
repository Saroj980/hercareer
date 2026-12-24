# Approach B Automation & Dynamic CV Tailoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automate multi-source Nepal/remote job collection, native portal Gmail digest parsing, 1-click Facebook/portal bookmarklet clipping, and requirement-maximizing dynamic CV/cover-letter tailoring with factuality-checked Google Drive PDF export.

**Architecture:** Extend the existing Google-first Next.js App Router + TypeScript architecture without adding Supabase or paid APIs. `lib/agent.ts` and `app/api/agent/route.ts` already implement `scanAllPublicSources` and `extractJobFromText`; this plan wires those into the UI, adds HTML portal-digest parsing in `lib/google.ts` and `google/Automation.gs`, adds a hash-based `#clip=` bookmarklet preserved across OAuth login, upgrades `/api/ai/assist` + `/api/workspace` to tailor and export verified non-template CV/letter text, and surfaces a Ready-to-Review queue with ATS keyword coverage.

**Tech Stack:** Next.js 16, React 19, TypeScript 5.9, Zod 4, Google Drive/Sheets/Docs/Gmail REST APIs, Google Apps Script, Node.js 24 test runner (`node --import tsx --test`).

**Spec:** [docs/superpowers/specs/2026-12-25-approach-b-automation-design.md](file:///home/saroj-joshi/Desktop/HerCareer_Vercel/docs/superpowers/specs/2026-12-25-approach-b-automation-design.md)

## Global Constraints
- Keep recurring cost at `$0` (no Supabase, no paid search-index APIs, no mandatory billing APIs).
- Never bypass logins, CAPTCHAs, or anti-bot protections on Facebook, Merojob, or LinkedIn.
- Never fabricate skills, metrics, dates, employers, or unverified duties; `learningSkills` must never be claimed on exported CVs.
- Every application submission remains manual/candidate-approved; `customContent` document export requires `approved: true`, `caution(j) === "Reviewed"`, and matching SHA/hash `fingerprint`.
- Preserve `offline.mjs` bundling compatibility (no Node-only imports in `components/*`, `lib/model.ts`, `lib/match.ts`, `lib/local.ts`).

## Review Focus
- `customContent` exported via `POST /api/workspace` could smuggle an unverified `learningSkills` token or exceed Drive/Docs size limits unless validated on the server.
- Portal HTML digest emails frequently include unsubscribe, privacy, and login links on the same portal domain (`merojob.com`, `kumarijob.com`, `jobsnepal.com`, `linkedin.com`) that must be filtered out before creating `Job_Listings` rows.
- A `#clip=` URL hash triggered while unauthenticated or after the 4-hour `__Host-career` cookie expires would vanish during Google OAuth redirect unless stashed in `sessionStorage` on the login screen.
- Malformed `#clip=` base64url payloads (non-UTF-8, oversized >12KB, or invalid JSON) must fail gracefully without crashing `Workspace` on mount.
- Multi-job Gmail digests (`mail-<msgId>-<idx>`) must preserve message-level `gmail_message_id` idempotency so a second sync never re-imports already-processed digests or exceeds the 10-jobs-per-sync limit.

---

### Task 1: Trending Search Launchers, `customContent` Document Schema & Learning-Skills Guard

**Files:**
- Modify: `lib/model.ts:175-185,335-350,400-460`
- Modify: `app/api/workspace/route.ts:75-108`
- Test: `tests/core.test.ts`

**Interfaces:**
- Consumes: existing `actionSchema`, `validate(a, d)`, `profileSchema`, `fingerprint()`
- Produces:
  - `actionSchema` `document` variant accepting optional `customContent: z.string().trim().min(40).max(25000).optional()`
  - `claimsLearningSkill(content: string, learningSkills: string): string | null` in `lib/model.ts`
  - `trendingSearchLinks(): readonly { label: string; url: string; group: "portal" | "facebook" }[]` in `lib/model.ts`

- [ ] **Step 1: Write failing tests in `tests/core.test.ts`**

Add tests checking that:
1. `actionSchema` accepts `document` with `customContent` up to 25,000 chars and rejects empty/oversized `customContent`.
2. `validate()` rejects `document` with `customContent` containing any comma/semicolon-separated item from `d.profile.learningSkills` (case-insensitive), while permitting normal verified CV content.
3. `trendingSearchLinks()` returns HTTPS URLs for Merojob, Kumari Job, JobsNepal, JobAxle, LinkedIn, and `site:facebook.com` Kathmandu hiring search.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL (`trendingSearchLinks` / `claimsLearningSkill` not defined).

- [ ] **Step 3: Implement `customContent`, `claimsLearningSkill`, and `trendingSearchLinks` in `lib/model.ts` and `app/api/workspace/route.ts`**

1. In `lib/model.ts`, add `customContent: z.string().trim().min(40).max(25000).optional()` to the `document` branch of `actionSchema`.
2. In `lib/model.ts`, add `claimsLearningSkill(content: string, learningSkills: string)` splitting `learningSkills` on `[,;\n]`, skipping items shorter than 2 chars, and returning the first token found as a word-boundary case-insensitive match inside `content` (ignoring any `"SKILLS IN PROGRESS"` section in Master docs).
3. In `validate(a, d)` (`lib/model.ts`), when `a.type === "document"` and `a.customContent` is present for `kind === "CV" | "Letter"`, throw `Error("Remove learning skill \"" + hit + "\" before exporting.")` if `claimsLearningSkill` matches.
4. In `lib/model.ts`, add `trendingSearchLinks()` returning pre-built HTTPS URLs for Nepal boards and `site:facebook.com` Kathmandu customer-support/admin/CRM hiring queries.
5. In `app/api/workspace/route.ts`, for `a.type === "document"`, use `const content = a.customContent ?? generate(a.kind, d.profile, j, inferredTrack)` (for `CV` and `Letter` when `d.profile.verified && validProfile(d.profile)`), verify `fingerprint(content) === a.fingerprint`, and pass `content` into `extra`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run check && npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/model.ts app/api/workspace/route.ts tests/core.test.ts
git commit -m "feat: support reviewed customContent document export with learning-skill guard and search launchers"
```

---

### Task 2: Shortlist ATS Keyword Summary & Dynamic Gemini CV/Letter Tailoring Endpoint

**Files:**
- Modify: `lib/match.ts` (add `atsKeywordsSummary`)
- Modify: `app/api/ai/assist/route.ts`
- Test: `tests/core.test.ts`, `tests/google.test.ts`

**Interfaces:**
- Consumes: `assess(j, p)`, `evidence(p)`, `callGemini`, `extractJsonBlock`
- Produces:
  - `atsKeywordsSummary(j: Job, p: Profile): { matched: string[]; missing: string[]; coverageNote: string }` in `lib/match.ts`
  - `POST /api/ai/assist` supporting `{ jobId: string, mode?: "brief" | "tailor", track?: CVTrack }` returning `{ ok: true, text, tailored?: { cv: string; coverLetter: string; matchedKeywords: string[]; missingKeywords: string[]; factualityNotes: string[] } }`

- [ ] **Step 1: Write failing tests in `tests/core.test.ts` and `tests/google.test.ts`**

1. In `tests/core.test.ts`: test `atsKeywordsSummary(job, profile)` returns `matched` skills from verified evidence, puts unsupported skills into `missing`, and never lists `profile.learningSkills` inside `matched`.
2. In `tests/google.test.ts`: test `buildTailoredPrompt` / `POST /api/ai/assist` (`mode: "tailor"`) redacts email & phone before sending to Gemini, attaches verified header contact info cleanly onto returned `cv` and `coverLetter`, and falls back or fails clearly if Gemini returns invalid JSON.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL (`atsKeywordsSummary` not defined).

- [ ] **Step 3: Implement `atsKeywordsSummary` in `lib/match.ts` and `"tailor"` mode in `app/api/ai/assist/route.ts`**

1. In `lib/match.ts`, export `atsKeywordsSummary(j: Job, p: Profile)` built on `assess(j, p)` categorizing `strengths.map(s => s.name)` as `matched`, `gaps.map(g => g.name)` as `missing`, and a concise non-numeric `coverageNote` (never using pseudo-scientific percentage claims).
2. In `lib/match.ts`, export `tailorPrompt(j: Job, p: Profile, track: CVTrack = "auto")` building a strict untrusted-data prompt instructing Gemini to rewrite the `SUMMARY` and reorder/emphasize verified `EXPERIENCE` bullets and verified `SKILLS` to match maximum requirements of `j` **using only the provided verified facts**, returning JSON `{ summary, skillsOrder, experienceBullets, coverLetterParagraphs, matchedKeywords, missingKeywords, factualityNotes }` — with phone, email, and name redacted in the prompt and `learningSkills` explicitly listed as forbidden to claim.
3. In `app/api/ai/assist/route.ts`, accept `mode: z.enum(["brief", "tailor"]).default("brief")` and `track: z.enum(tracks).optional()`. When `mode === "tailor"`, call `callGemini(apiKey, tailorPrompt(job, data.profile, track), { jsonMode: true })`, parse with `extractJsonBlock`, assemble a clean 1-column ATS CV & Cover Letter using the verified contact header (`name`, `city | email | phone`), real employer names/titles/locations/dates from `data.profile.history`, and verified `education`/`training`/`languages` directly from `data.profile` (so Gemini can never alter dates, titles, degrees, or contacts!).

- [ ] **Step 4: Run check and tests**

Run: `npm run check && npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/match.ts app/api/ai/assist/route.ts tests/core.test.ts tests/google.test.ts
git commit -m "feat: add ATS keyword coverage summary and requirement-maximizing Gemini CV/letter tailoring"
```

---

### Task 3: Wire Multi-Source Batch Scan (`scan_all`) & Facebook/Portal AI Smart Paste in UI

**Files:**
- Modify: `components/panels.tsx:160-235,1800-2040`
- Test: `tests/google.test.ts`

**Interfaces:**
- Consumes: `POST /api/agent` `{ action: "scan_all" }` and `{ action: "extract_text", text }` (already implemented in `lib/agent.ts` and `app/api/agent/route.ts`)
- Produces:
  - `AgentPanel` section **1. Batch Scan All Public Sources** (`scan_all`) displaying `sourceReport` per source (`Remotive`, `Himalayas`, `Leapfrog`, `F1Soft`, `WorldLink`, `Vianet`, `Deerwalk`)
  - `AgentPanel` & `JobForm` **Extract with AI (Facebook / Portal text)** calling `POST /api/agent` (`action: "extract_text"`)

- [ ] **Step 1: Write failing tests in `tests/google.test.ts` for `scanAllPublicSources` and `extractJobFromText`**

Mock `fetch` for Remotive JSON API, Himalayas JSON API, one 200 career page, one 403 career page, and Gemini JSON response for a messy Facebook hiring post (`"Hiring Customer Support in Baneshwor! Salary 25k..."`). Verify `scanAllPublicSources` collects jobs from both remote APIs and the 200 page while gracefully recording the 403 note in `sourceReport`, and `extractJobFromText` extracts `title`, `company`, `location`, `salary`, and `description`.

- [ ] **Step 2: Run test to verify it fails (or verify existing implementation)**

Run: `npm test`

- [ ] **Step 3: Update `JobForm` and `AgentPanel` in `components/panels.tsx`**

1. In `JobForm` (`Quick paste from alert email or job text`), add a second button `"Fill with AI (Facebook / Portal post)"` when `!c.demo && !c.offline` that calls `POST /api/agent` `{ action: "extract_text", text: pasteText }` and populates all form fields.
2. In `AgentPanel`, add a top primary action card **Scan All Public Sources (Remote APIs + Kathmandu Careers)** calling `POST /api/agent` `{ action: "scan_all", autoSave: c.data.connections.Sheets }`, updating `c.applyData(json.data)`, and rendering `sourceReport` chips/counts.
3. In `AgentPanel`, add **Paste Facebook Hiring Post or Portal Text** calling `extract_text` and saving directly via `c.save({ type: "job", value })`.

- [ ] **Step 4: Run check and tests**

Run: `npm run check && npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/agent.ts app/api/agent/route.ts components/panels.tsx tests/google.test.ts
git commit -m "feat: wire multi-source Nepal/remote batch scan and AI smart paste for Facebook posts"
```

---

### Task 4: Native Portal HTML Digest & Multi-Job Gmail `JOB_ALERTS` Parser

**Files:**
- Modify: `lib/google.ts` (`extractEmailBodies`, `parsePortalDigest`, `sync_gmail`)
- Modify: `google/Automation.gs:67-166` (`parseAlert`, `plain`, `importMail`)
- Test: `tests/google.test.ts`, `tests/script.test.ts`

**Interfaces:**
- Consumes: Gmail message payload (`headers`, `payload.mimeType`, `payload.body.data`, `payload.parts`, `labelIds`)
- Produces:
  - `parseGmailAlertMessage(from: string, subject: string, plainText: string, htmlText: string, messageId: string, accountEmail: string): ParsedJobCandidate[]` exported from `lib/google.ts`
  - Matching deterministic `parseAlertEntries(from, subject, plainText, htmlText, messageId, account)` in `google/Automation.gs`

- [ ] **Step 1: Write failing tests in `tests/google.test.ts` and `tests/script.test.ts`**

Add tests with sample redacted HTML digests from:
- `merojob.com` (multi-job HTML table with 2 job links + 1 `/unsubscribe` link)
- `kumarijob.com` (HTML digest with `utm_source` tracking params)
- `jobsnepal.com` (HTML digest)
- `linkedin.com/jobs/view/` (HTML alert with tracking query params)
- `[HerCareer] Job` strict plain-text self-forward (must continue passing!)
Assert that multi-job digests yield `id: "mail-<messageId>-0"`, `"mail-<messageId>-1"`, strip tracking params via `canonical()`, ignore `/unsubscribe`/`/login`/`/settings` links, reject `http://` links, and deduplicate on re-run via `gmail_message_id` starting with `msg.id` (or `seen.has(msg.id)`).

- [ ] **Step 2: Run tests to verify failure**

Run: `npm test`
Expected: FAIL (`parseGmailAlertMessage` not defined; `Automation.gs` returns null for HTML portal alerts).

- [ ] **Step 3: Implement HTML + portal-link parsing in `lib/google.ts` and `google/Automation.gs`**

1. In `lib/google.ts`:
   - Extract both `plainText` and `htmlText` recursively from MIME parts.
   - Support `[HerCareer] Job` strict self-forward first.
   - Otherwise, check if `from` or `subject` or body anchors match supported portals (`merojob.com`, `kumarijob.com`, `jobsnepal.com`, `linkedin.com/jobs/view/`). Extract anchors `<a href="https://...">Anchor Text</a>`, filter out navigation/unsubscribe/login/settings/social/privacy URLs, canonicalize URLs, build clean summaries from surrounding HTML text, and return up to 10 entries with `id: "mail-" + messageId + "-" + idx` and `emailId: messageId`.
   - In `sync_gmail`, query `labelIds: [labelId]` with `q: "newer_than:14d"` (removing `from:me subject:"[HerCareer] Job"` so filtered portal alerts are included!), check `seen.has(msg.id)`, and cap total inserted jobs at 10 per sync.
2. Mirror the deterministic portal-anchor parser in `google/Automation.gs` (`plain`, `htmlBody`, `parseAlertEntries`, `importMail`), preserving `parseAlert(...)` compatibility for existing tests in `tests/script.test.ts`.

- [ ] **Step 4: Run check and tests**

Run: `npm run check && npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/google.ts google/Automation.gs tests/google.test.ts tests/script.test.ts
git commit -m "feat: parse multi-job HTML portal alerts from Merojob, Kumari Job, JobsNepal, and LinkedIn"
```

---

### Task 5: 1-Click Browser Bookmarklet Clipper with Login Stash Survival

**Files:**
- Modify: `lib/local.ts` (add `encodeClipPayload` / `decodeClipPayload` / `buildBookmarkletHref` helpers)
- Create: `components/clip-stash.tsx` (tiny `"use client"` component rendered on login page to preserve `#clip=` in `sessionStorage` across Google OAuth)
- Modify: `app/page.tsx`
- Modify: `components/workspace.tsx`
- Modify: `components/panels.tsx` (`AgentPanel`)
- Test: `tests/google.test.ts`

**Interfaces:**
- Consumes: `POST /api/agent` `{ action: "extract_text", text }`
- Produces:
  - `decodeClipPayload(hashOrRaw: string): { url: string; text: string } | null` and `buildBookmarkletHref(origin: string): string` in `lib/local.ts`
  - `<ClipStash />` in `components/clip-stash.tsx`

- [ ] **Step 1: Write failing tests in `tests/google.test.ts`**

Test `decodeClipPayload`:
1. Decodes valid UTF-8 base64url `#clip=<encoded>` JSON `{ url: "https://www.facebook.com/...", text: "Hiring..." }`.
2. Returns `null` cleanly for malformed base64, invalid JSON, non-HTTPS URLs, or payloads over 16,000 chars.
3. Verify `buildBookmarkletHref("https://hercareervercel.vercel.app")` starts with `javascript:` and encodes `#clip=` without embedding secrets.

- [ ] **Step 2: Run test to verify failure**

Run: `npm test`
Expected: FAIL (`decodeClipPayload` not defined).

- [ ] **Step 3: Implement `lib/local.ts`, `components/clip-stash.tsx`, `app/page.tsx`, `components/workspace.tsx`, and `components/panels.tsx`**

1. In `lib/local.ts`, add `decodeClipPayload` and `buildBookmarkletHref`.
2. Create `components/clip-stash.tsx`: on mount, if `window.location.hash.startsWith("#clip=")`, save `window.location.hash` to `sessionStorage.setItem("hercareer-pending-clip", window.location.hash)` and clear hash. Render `<ClipStash />` inside `app/page.tsx` when signed out.
3. In `components/workspace.tsx`: on mount (when `!demo && !offline`), read `window.location.hash.startsWith("#clip=")` or `sessionStorage.getItem("hercareer-pending-clip")`, clear both, decode with `decodeClipPayload`, call `POST /api/agent` (`action: "extract_text"`), store prefilled clip draft in state, and open `Add job` dialog pre-filled with the extracted fields (`JobForm` accepts optional `initial` partial fields or `prefill`!).
4. In `AgentPanel` (`components/panels.tsx`), add a **"1-Click Facebook & Portal Clipper (Bookmarklet)"** section showing the draggable `"Clip to HerCareer"` bookmarklet link (`href={buildBookmarkletHref(window.location.origin)}`) plus a Copy Bookmarklet Code button and 2-line instructions.

- [ ] **Step 4: Run check and tests**

Run: `npm run check && npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/local.ts components/clip-stash.tsx app/page.tsx components/workspace.tsx components/panels.tsx tests/google.test.ts
git commit -m "feat: add 1-click Facebook and portal bookmarklet clipper with OAuth login persistence"
```

---

### Task 6: Ready-to-Review Pre-Draft Queue, Dynamic CV Tailoring Studio UI, Search Launchers & Verification

**Files:**
- Modify: `components/workspace.tsx` (Pre-Draft Queue, `Find sources` trending search launchers)
- Modify: `components/panels.tsx` (`Studio`, `Details`, `AgentPanel`)
- Modify: `docs/Candidate.md`

**Interfaces:**
- Consumes: `atsKeywordsSummary`, `POST /api/ai/assist` (`mode: "tailor"`), `POST /api/workspace` (`customContent`), `trendingSearchLinks()`
- Produces:
  - Interactive **Tailor CV & Cover Letter with Gemini** flow inside `Studio` allowing reviewed tailored text to be edited/verified via the 3 checkboxes (plus inline listing-verification checkbox if the job was `Unverified`) and saved as Google Doc + PDF to Drive
  - **Ready-to-Review Pre-Draft Queue** card in `Discover jobs` surfacing top `Strong match` & `Transferable` unapplied jobs lacking saved CVs

- [ ] **Step 1: Update `Studio`, `Details`, and `AgentPanel` in `components/panels.tsx` and `components/workspace.tsx`**

1. In `Details` and `Studio`, display `atsKeywordsSummary(j, p)` (`Matched keywords` and `Missing keywords`) clearly.
2. In `Studio`, when `c.data.aiReady && !c.demo && !c.offline && j`:
   - Add **"Tailor CV & Cover Letter with Gemini (Maximize Requirements)"** button calling `POST /api/ai/assist` `{ jobId: j.id, mode: "tailor", track: activeTrack }`.
   - Store returned `tailored.cv` / `tailored.coverLetter` in state (editable textarea/toggle or reset to deterministic template button), display `factualityNotes` + `matchedKeywords`/`missingKeywords`.
   - If `caution(j) === "Unverified"`, show an inline `"Mark original link & dates reviewed"` button (`c.save({ type: "job", value: { ...j, checked: true } })`) right inside Studio so queued jobs don't dead-end.
   - When saving to Drive (`Save Doc and PDF to Drive`), pass `customContent: activeText` when using AI-tailored text, computing `fingerprint(activeText)`.
3. In `Discover jobs` (`components/workspace.tsx`), render a compact **Ready-to-Tailor Queue** card above the list showing up to 5 unapplied `Strong match` / `Transferable` jobs without a saved CV in `c.data.files`, with 1-click **Tailor CV** buttons, and render `trendingSearchLinks()` inside **Find sources** and `AgentPanel`.
4. Update `docs/Candidate.md` to document the 1-click Bookmarklet Clipper, Batch Scan, and Dynamic CV Tailoring flow.

- [ ] **Step 2: Run full verification suite**

Run: `npm run check && npm test && npm run build && npm run offline && rm -f HerCareer_Local.html`
Expected: TypeScript 0 errors, all tests PASS, Next.js production build PASS, offline HTML build PASS.

- [ ] **Step 3: Commit and push**

```bash
git add components/workspace.tsx components/panels.tsx docs/Candidate.md
git commit -m "feat: add ready-to-tailor queue, dynamic Gemini CV studio export, and Nepal/Facebook search launchers"
git push origin main
```

---

## Plan Self-Review

1. **Spec coverage:** Multi-source batch scan (Task 3), native portal HTML Gmail alerts (Task 4), 1-click Facebook/portal bookmarklet + login stash (Task 5), dynamic requirement-maximizing CV tailoring + Drive PDF export + ATS keyword summary + Ready-to-Review queue (Tasks 1, 2, 6), and Facebook/Nepal search launchers (Tasks 1, 6) are all covered.
2. **Step scan:** Every task has explicit files, exact function/route signatures, failing test steps, verification commands, and commit messages.
3. **Type consistency:** `customContent` (`actionSchema` in Task 1) matches Task 6's Drive export; `atsKeywordsSummary` (Task 2) matches Task 6's UI; `decodeClipPayload` / `buildBookmarkletHref` (Task 5) match `ClipStash` and `Workspace`.
4. **Review Focus:** Every failure mode listed in Review Focus (`learningSkills` smuggling in `customContent`, portal footer/unsubscribe URL filtering, `#clip=` OAuth session loss, malformed `#clip=` decode, and multi-job Gmail digest idempotency) has explicit test steps in Tasks 1, 4, and 5.
5. **Proportion:** Concise task steps with zero transcript code dumps.

