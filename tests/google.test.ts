import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { sample } from "../lib/sample";
import {
  parseQuickJobImport,
  sources,
  roleSearches,
  profileSchema,
  profileIssue,
  jobSchema,
} from "../lib/model";
import {
  isSafePublicHttpsUrl,
  extractJsonBlock,
  extractJobPostingJsonLd,
  fetchPublicJobPage,
  searchJobsWithGemini,
  scanPublicFeedOrCareerPage,
  scanAllPublicSources,
  extractJobFromText,
  fetchRemotiveJobs,
} from "../lib/agent";
import {
  assess,
  generate,
  manual,
  trackMeta,
  tailorPrompt,
  assembleTailoredDocuments,
} from "../lib/match";
import { account, nonce, seal, unpack } from "../lib/security";
import { oauthConfigured, sealTokenState } from "../lib/server";
import {
  decodeClipPayload,
  buildBookmarkletHref,
  attachBookmarkletHref,
} from "../lib/local";
import { AgentPanel, Studio } from "../components/panels";
import {
  hasDriveScope,
  hasGmailScope,
  provisionWorkspace,
  readGoogleWorkspace,
  executeGoogleCommand,
  parseGmailAlertMessage,
  type GoogleTokenState,
} from "../lib/google";
import schema from "../google/schema.json";

test("Self-service OAuth mode works without SCRIPT_URL or locked CANDIDATE_EMAIL", () => {
  const prev = { ...process.env };
  try {
    process.env.DEMO_MODE = "false";
    process.env.GOOGLE_CLIENT_ID = "client-123";
    process.env.GOOGLE_CLIENT_SECRET = "secret-456";
    process.env.SESSION_SECRET = nonce();
    delete process.env.SCRIPT_URL;
    delete process.env.SCRIPT_SECRET;
    delete process.env.CANDIDATE_EMAIL;

    assert.ok(oauthConfigured());
    assert.ok(account("anisha@example.org", true));
    assert.ok(!account("anisha@example.org", false));
  } finally {
    process.env = prev;
  }
});

test("Quick job paste extracts structured [HerCareer] Job fields and URLs", () => {
  const parsed = parseQuickJobImport(
    "Title: Customer Success Associate\nCompany: eSewa\nLocation: Pulchowk, Lalitpur\nMode: Hybrid\nURL: https://esewa.com.np/careers/cs-1\nHandle customer tickets and CRM updates.",
  );
  assert.equal(parsed.title, "Customer Success Associate");
  assert.equal(parsed.company, "eSewa");
  assert.equal(parsed.location, "Pulchowk, Lalitpur");
  assert.equal(parsed.mode, "Hybrid");
  assert.equal(parsed.source, "eSewa");
  assert.equal(parsed.description, "Handle customer tickets and CRM updates.");
});

test("All PDF Section 9 sources and Section 13 role keywords are present", () => {
  const names = sources.map(([n]) => n);
  for (const required of [
    "Merojob",
    "Kumari Job",
    "JobsNepal",
    "JobAxle",
    "Rolling Nexus",
    "LinkedIn Jobs",
    "WorldLink",
    "Vianet",
    "DishHome",
    "Subisu",
    "Leapfrog",
    "F1Soft Group",
    "Deerwalk",
    "Cotiviti",
    "CloudFactory",
    "Verisk",
    "LogPoint",
    "Daraz",
    "eSewa",
    "Khalti",
    "Public Service Commission",
  ]) {
    assert.ok(names.includes(required), `Missing source: ${required}`);
  }
  assert.ok(roleSearches.includes("HR/Admin Assistant"));
  assert.ok(roleSearches.includes("Service Desk Associate"));
  assert.ok(roleSearches.includes("E-commerce Operations Executive"));
});

test("Learning skills remain separated from CV claims while appearing in Master profile", () => {
  const d = sample();
  const p = profileSchema.parse({
    ...d.profile,
    learningSkills: "Jira Service Management, Power BI basics",
  });
  const baseCv = generate("CV", p, undefined, "customer_success");
  assert.ok(baseCv.includes("TARGET TRACK"));
  assert.ok(!baseCv.includes("Power BI"));
  assert.ok(!baseCv.includes("Jira Service Management"));

  const opsCv = generate("CV", p, undefined, "operations_admin");
  assert.ok(opsCv.includes(trackMeta.operations_admin.title));

  const itCv = generate("CV", p, undefined, "junior_it");
  assert.ok(itCv.includes(trackMeta.junior_it.title));

  const master = generate("Master", p);
  assert.ok(master.includes("SKILLS IN PROGRESS"));
  assert.ok(master.includes("Power BI basics"));

  const job = {
    ...d.jobs[0],
    description: "Customer service required. Jira preferred. SQL required.",
  };
  const a = assess(job, p);
  assert.equal(a.items.find((x) => x.name === "Customer service")?.category, "Demonstrated");
  assert.equal(a.items.find((x) => x.name === "Jira")?.category, "Transferable");
  assert.equal(a.items.find((x) => x.name === "SQL")?.category, "Missing essential");

  const prompt = manual.prepare(job, p);
  assert.ok(prompt.includes("A. Vacancy analysis"));
  assert.ok(!prompt.includes("@"));
});

test("Encrypted Google token state preserves scopes and rejects tampering", async () => {
  process.env.SESSION_SECRET = nonce();
  const st: GoogleTokenState = {
    email: "candidate@example.org",
    accessToken: "ya29.test",
    refreshToken: "1//refresh",
    expiresAt: Date.now() + 3600000,
    scopes: "openid email https://www.googleapis.com/auth/drive.file",
    sheetsOn: true,
    driveOn: true,
    gmailOn: false,
    rootId: "folder-root",
    sheetId: "sheet-1",
  };
  assert.ok(hasDriveScope(st.scopes));
  assert.ok(!hasGmailScope(st.scopes));
  const token = await sealTokenState(st);
  const unpacked = await unpack(token, "gtokens");
  assert.equal(unpacked?.rootId, "folder-root");
  assert.equal(await unpack(token + "x", "gtokens"), null);
  assert.equal(await unpack(await seal({ email: "x" }, "other", 60), "gtokens"), null);
});

test("Self-service Google provisioner creates 7 folders, 4 templates, 14-tab sheet and syncs profile/jobs", async () => {
  const realFetch = globalThis.fetch;
  const driveFiles: Record<string, any> = {};
  const sheetTabs: Record<string, string[][]> = {};
  for (const t of Object.keys(schema.tables)) sheetTabs[t] = [];
  let seq = 1;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;

    // Drive list
    if (url.startsWith("https://www.googleapis.com/drive/v3/files?") && method === "GET") {
      const q = new URL(url).searchParams.get("q") || "";
      const list = Object.values(driveFiles).filter((f) => {
        if (q.includes("in parents")) {
          const parentMatch = /'([^']+)' in parents/.exec(q);
          return parentMatch && (f.parents || []).includes(parentMatch[1]);
        }
        if (q.includes("hercareer' and value='root'")) {
          return f.appProperties?.hercareer === "root";
        }
        return false;
      });
      return Response.json({ files: list });
    }

    // Drive create folder / template doc
    if (url.startsWith("https://www.googleapis.com/drive/v3/files?fields=id") && method === "POST") {
      const id = "id-" + seq++;
      driveFiles[id] = { id, ...body };
      return Response.json({ id });
    }

    // Drive patch metadata
    if (url.startsWith("https://www.googleapis.com/drive/v3/files/") && method === "PATCH") {
      const id = url.split("/files/")[1].split("?")[0];
      if (driveFiles[id]) {
        driveFiles[id].parents = [new URL(url).searchParams.get("addParents")];
      }
      return Response.json({ id });
    }

    // Docs batchUpdate
    if (url.startsWith("https://docs.googleapis.com/v1/documents/")) {
      return Response.json({});
    }

    // Get spreadsheet metadata
    if (url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/") && method === "GET" && url.includes("fields=sheets.properties")) {
      return Response.json({
        sheets: Object.keys(schema.tables).map((t, idx) => ({
          properties: { title: t, sheetId: idx + 1 },
        })),
      });
    }

    // Create spreadsheet
    if (url === "https://sheets.googleapis.com/v4/spreadsheets" && method === "POST") {
      const id = "sheet-" + seq++;
      driveFiles[id] = {
        id,
        name: body.properties.title,
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [],
      };
      return Response.json({
        spreadsheetId: id,
        sheets: body.sheets.map((s: any, idx: number) => ({
          properties: { title: s.properties.title, sheetId: idx + 1 },
        })),
      });
    }

    // Sheets batchUpdate (formatting/validation)
    if (url.includes(":batchUpdate") && url.includes("sheets.googleapis.com")) {
      return Response.json({ replies: [] });
    }

    // Sheets values:batchGet
    if (url.includes("/values:batchGet")) {
      const ranges = new URL(url).searchParams.getAll("ranges");
      return Response.json({
        valueRanges: ranges.map((r) => {
          const tab = r.split("!")[0];
          return { values: sheetTabs[tab] || [] };
        }),
      });
    }

    // Sheets values:batchUpdate (headers)
    if (url.includes("/values:batchUpdate")) {
      return Response.json({});
    }

    // Sheets clear
    if (url.includes(":clear") && method === "POST") {
      const tab = decodeURIComponent(url.split("/values/")[1].split("!")[0]);
      sheetTabs[tab] = [];
      return Response.json({});
    }

    // Sheets PUT range
    if (url.includes("sheets.googleapis.com") && method === "PUT") {
      const part = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
      const tab = part.split("!")[0];
      const rowMatch = /!A(\d+):/.exec(part);
      const startRow = rowMatch ? Number(rowMatch[1]) - 2 : 0;
      const vals: string[][] = body.values || [];
      vals.forEach((row, i) => {
        sheetTabs[tab][startRow + i] = row;
      });
      return Response.json({});
    }

    throw new Error("Unexpected fetch: " + method + " " + url);
  }) as typeof fetch;

  try {
    const baseState: GoogleTokenState = {
      email: "anisha@example.org",
      accessToken: "ya29.mock",
      refreshToken: "1//mock",
      expiresAt: Date.now() + 3600000,
      scopes: "openid email https://www.googleapis.com/auth/drive.file",
      sheetsOn: false,
      driveOn: false,
      gmailOn: false,
    };

    const prov = await provisionWorkspace(baseState);
    assert.ok(prov.state.rootId);
    assert.ok(prov.state.sheetId);
    assert.equal(Object.keys(prov.folders).length, 7);
    assert.equal(Object.keys(prov.templates).length, 4);

    const initialRead = await readGoogleWorkspace(prov.state, {});
    assert.equal(initialRead.data.connections.Sheets, true);
    assert.equal(initialRead.data.connections.Drive, true);
    assert.ok(initialRead.data.driveLinks?.sheet?.includes(prov.state.sheetId!));

    const d = sample();
    const profileWithLearning = {
      ...d.profile,
      learningSkills: "Basic networking",
    };
    const afterProfile = await executeGoogleCommand(
      prov.state,
      {
        type: "profile",
        value: profileWithLearning,
        revision: initialRead.data.revision,
        requestId: "req-1",
      },
      {},
    );
    assert.equal(afterProfile.data.profile.name, d.profile.name);
    assert.equal(afterProfile.data.profile.learningSkills, "Basic networking");
    assert.ok(
      sheetTabs.Skills.some((r) => r[2] === "Basic networking" && r[5] === "learning"),
    );

    const afterJob = await executeGoogleCommand(
      afterProfile.state,
      {
        type: "job",
        value: d.jobs[0],
        urlKey: "example.org/jobs/0",
        pairKey: "luma digital|customer success associate",
        revision: afterProfile.data.revision,
        requestId: "req-2",
      },
      {},
    );
    assert.equal(afterJob.data.jobs.length, 1);
    assert.equal(afterJob.data.jobs[0].title, d.jobs[0].title);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Profile issue reports exact missing role field", () => {
  const d = sample();
  const bad = {
    ...d.profile,
    history: [
      {
        employer: "CrestandCore",
        title: "Counsellor",
        place: "",
        dates: "Feb 2026 - May 2026",
        facts: "",
      },
    ],
  };
  const msg = profileIssue(bad);
  assert.ok(msg.includes("CrestandCore"));
  assert.ok(msg.includes("Responsibilities"));
});

test("Gemini agent SSRF guard, JSON extraction, JSON-LD and search grounding", async () => {
  assert.ok(isSafePublicHttpsUrl("https://merojob.com/customer-support/"));
  assert.ok(!isSafePublicHttpsUrl("http://merojob.com/job"));
  assert.ok(!isSafePublicHttpsUrl("https://localhost:3000/test"));
  assert.ok(!isSafePublicHttpsUrl("https://127.0.0.1/secret"));
  assert.ok(!isSafePublicHttpsUrl("https://192.168.1.1/admin"));
  assert.ok(!isSafePublicHttpsUrl("https://10.0.0.5/internal"));

  const parsedArr = extractJsonBlock('```json\n[{"title":"CRM"}]\n```') as any[];
  assert.equal(parsedArr[0].title, "CRM");

  const ldHtml = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@type": "JobPosting",
    title: "Customer Support Executive",
    hiringOrganization: { name: "Vianet" },
    jobLocation: { address: { addressLocality: "Kathmandu", addressCountry: "NP" } },
    datePosted: "2026-12-15",
    validThrough: "2026-12-30",
    description: "<p>Handle customer inquiries and CRM updates.</p>",
  })}</script></head><body></body></html>`;
  const ld = extractJobPostingJsonLd(ldHtml);
  assert.equal(ld?.title, "Customer Support Executive");
  assert.equal(ld?.company, "Vianet");
  assert.equal(ld?.closes, "2026-12-30");

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u === "https://example.org/blocked") {
      return new Response("Forbidden", { status: 403 });
    }
    if (u === "https://example.org/public-job") {
      return new Response(ldHtml, { status: 200 });
    }
    if (u.includes("generativelanguage.googleapis.com")) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    {
                      title: "Customer Service Representative",
                      company: "Khalti",
                      location: "Kathmandu",
                      mode: "On-site",
                      salary: "NPR 25,000",
                      url: "https://khalti.com/career/csr-1",
                      posted: "2026-12-15",
                      closes: "2026-12-29",
                      description: "Respond to customer inquiries and update CRM records.",
                    },
                    {
                      title: "Bad HTTP Job",
                      company: "Test",
                      url: "http://insecure.example.org/job",
                      description: "Should be dropped",
                    },
                  ]),
                },
              ],
            },
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: "https://khalti.com/career/", title: "Khalti Careers" } },
              ],
            },
          },
        ],
      });
    }
    throw new Error("Unexpected URL " + u);
  }) as typeof fetch;

  try {
    const blocked = await fetchPublicJobPage("https://example.org/blocked");
    assert.ok(blocked.blockedReason?.includes("403"));

    const extracted = await fetchPublicJobPage("https://example.org/public-job");
    assert.equal(extracted.method, "jsonld");
    assert.equal(extracted.fields.company, "Vianet");

    const searched = await searchJobsWithGemini("AIzaMockKey", sample().profile);
    assert.equal(searched.jobs.length, 1);
    assert.equal(searched.jobs[0].company, "Khalti");
    assert.equal(searched.jobs[0].checked, false);
    assert.equal(searched.groundingSources.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Public RSS and career page scan works on free tier with flash-lite fallback", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u === "https://example.org/jobs.rss") {
      return new Response(
        `<rss><channel><item><title>Support Associate</title><link>https://example.org/jobs/1</link><description>Handle customer inquiries in Kathmandu.</description></item></channel></rss>`,
        { status: 200 },
      );
    }
    if (u === "https://example.org/careers") {
      return new Response(
        `<html><body><h1>Openings</h1><a href="/careers/crm-1">CRM Executive</a><p>Kathmandu customer operations.</p></body></html>`,
        { status: 200 },
      );
    }
    if (u.includes("gemini-2.5-flash:generateContent")) {
      return Response.json({ error: { message: "Free quota exceeded" } }, { status: 429 });
    }
    if (u.includes("gemini-2.5-flash-lite:generateContent")) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    {
                      title: "CRM Executive",
                      company: "Example Co",
                      location: "Kathmandu",
                      mode: "On-site",
                      url: "https://example.org/careers/crm-1",
                      description: "Customer operations and CRM updates.",
                    },
                  ]),
                },
              ],
            },
          },
        ],
      });
    }
    throw new Error("Unexpected URL " + u);
  }) as typeof fetch;

  try {
    const rssRes = await scanPublicFeedOrCareerPage(
      "https://example.org/jobs.rss",
      sample().profile,
    );
    assert.equal(rssRes.jobs.length, 1);
    assert.equal(rssRes.jobs[0].title, "Support Associate");

    const htmlRes = await scanPublicFeedOrCareerPage(
      "https://example.org/careers",
      sample().profile,
      "AIzaMockKey",
    );
    assert.equal(htmlRes.jobs.length, 1);
    assert.equal(htmlRes.jobs[0].title, "CRM Executive");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Dynamic CV tailoring prompt redacts PII and assembles verified employer facts cleanly", () => {
  const d = sample();
  const prof = { ...d.profile, learningSkills: "Power BI, Jira" };
  const job = d.jobs[0];
  const prompt = tailorPrompt(job, prof, "customer_success");
  assert.ok(!prompt.includes(prof.email));
  assert.ok(!prompt.includes(prof.phone));
  assert.ok(!prompt.includes(prof.name));
  assert.ok(prompt.includes("Customer Success & CRM Executive"));

  const assembled = assembleTailoredDocuments(
    {
      summary: "Customer service and CRM specialist focused on online order resolution.",
      skillsOrder: ["CRM", "Customer service", "Power BI"],
      experienceBullets: [
        [
          "Resolved customer inquiries and updated CRM records.",
          "Coordinated order fulfillment and daily reporting.",
        ],
      ],
      coverLetterParagraphs: [
        "I am applying for Customer Success Associate at Luma Digital.",
        "In my role at Sample Store, I handled customer inquiries and CRM updates.",
      ],
      matchedKeywords: ["CRM", "Customer service"],
      missingKeywords: ["Power BI"],
      factualityNotes: ["Confirm daily inquiry volume before sending."],
    },
    job,
    prof,
    "customer_success",
  );
  assert.ok(assembled.cv.includes(prof.name));
  assert.ok(assembled.cv.includes(prof.email));
  assert.ok(assembled.cv.includes(prof.history[0].dates));
  assert.ok(!assembled.cv.includes("Power BI"));
  assert.ok(assembled.coverLetter.includes(prof.name));
  assert.ok(assembled.coverLetter.includes("Luma Digital"));
});

test("Multi-source batch scanner aggregates remote APIs & career pages and handles 403 gracefully", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.startsWith("https://remotive.com/api/remote-jobs")) {
      return Response.json({
        jobs: [
          {
            id: 101,
            url: "https://remotive.com/remote-jobs/customer-support-101",
            title: "Customer Support Specialist",
            company_name: "GlobalDesk",
            candidate_required_location: "Worldwide",
            salary: "$1,000/mo",
            publication_date: "2026-12-20",
            description: "<p>Respond to customer tickets via CRM.</p>",
          },
          {
            id: 102,
            url: "https://remotive.com/remote-jobs/us-only-102",
            title: "Customer Support US",
            company_name: "USOnly",
            candidate_required_location: "USA Only",
            description: "<p>US residents only.</p>",
          },
        ],
      });
    }
    if (u.startsWith("https://himalayas.app/jobs/api")) {
      return Response.json({
        jobs: [
          {
            title: "Operations Assistant",
            companyName: "CloudTeam",
            locationRestrictions: [],
            applicationLink: "https://himalayas.app/jobs/ops-1",
            description: "<p>Daily documentation and CRM updates.</p>",
          },
        ],
      });
    }
    if (u.includes("lftechnology.com")) {
      return new Response(
        `<html><head><script type="application/ld+json">${JSON.stringify({
          "@type": "JobPosting",
          title: "Junior IT Support",
          hiringOrganization: { name: "Leapfrog" },
          description: "<p>Helpdesk and troubleshooting.</p>",
        })}</script></head><body></body></html>`,
        { status: 200 },
      );
    }
    if (u.includes("worldlink.com.np")) {
      return new Response("Forbidden", { status: 403 });
    }
    if (u.includes("generativelanguage.googleapis.com")) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: "Customer Service Representative",
                    company: "Baneshwor Mart",
                    location: "New Baneshwor, Kathmandu",
                    mode: "On-site",
                    salary: "NPR 25,000",
                    url: "https://www.facebook.com/baneshwormart/posts/12345",
                    description: "Hiring Customer Support in Baneshwor! Send CV to hr@baneshwormart.example.",
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    return new Response("<html><body>No openings</body></html>", { status: 200 });
  }) as typeof fetch;

  try {
    const batch = await scanAllPublicSources(sample().profile);
    assert.ok(batch.jobs.some((j) => j.source === "Remotive"));
    assert.ok(batch.jobs.some((j) => j.source === "Himalayas"));
    assert.ok(!batch.jobs.some((j) => j.company === "USOnly"));
    assert.ok(batch.sourceReport.some((r) => r.name === "WorldLink" && r.note?.includes("403")));

    const fb = await extractJobFromText(
      "Hiring Customer Support in Baneshwor! Salary 25k. https://www.facebook.com/baneshwormart/posts/12345",
      "AIzaMockKey",
    );
    assert.equal(fb.method, "gemini");
    assert.equal(fb.fields.company, "Baneshwor Mart");
    assert.equal(fb.fields.salary, "NPR 25,000");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Gmail portal HTML digest parser extracts multiple portal jobs, strips tracking, and skips unsubscribe links", () => {
  const html = `
    <html><body>
      <table>
        <tr><td><a href="https://merojob.com/customer-support-officer-123/?utm_source=email">Customer Support Officer - WorldLink</a></td></tr>
        <tr><td><a href="https://www.kumarijob.com/orbit-nepal/99102-crm-executive?fbclid=abc">CRM Executive</a> at Orbit Nepal</td></tr>
        <tr><td><a href="https://www.jobsnepal.com/admin-assistant-555">Admin Assistant - CloudTech</a></td></tr>
        <tr><td><a href="https://www.linkedin.com/jobs/view/4123456789/?trk=email_job">Service Desk Associate</a></td></tr>
        <tr><td><a href="https://merojob.com/unsubscribe?token=xyz">Unsubscribe</a></td></tr>
        <tr><td><a href="http://merojob.com/insecure-job">Insecure Link</a></td></tr>
      </table>
    </body></html>
  `;
  const parsed = parseGmailAlertMessage(
    "alerts@merojob.com",
    "New Jobs Matching Your Profile",
    "",
    html,
    "msg-99",
    "anisha@example.org",
  );
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].value.id, "mail-msg-99-0");
  assert.equal(parsed[0].urlKey, "merojob.com/customer-support-officer-123");
  assert.equal(parsed[1].urlKey, "kumarijob.com/orbit-nepal/99102-crm-executive");
  assert.equal(parsed[2].urlKey, "jobsnepal.com/admin-assistant-555");
  assert.equal(parsed[3].urlKey, "linkedin.com/jobs/view/4123456789");
  assert.ok(!parsed.some((p) => p.value.url.includes("unsubscribe")));
  assert.ok(!parsed.some((p) => p.value.url.startsWith("http:")));

  // Strict [HerCareer] Job still works identically
  const strict = parseGmailAlertMessage(
    "anisha@example.org",
    "[HerCareer] Job",
    "Title: Support Lead\nCompany: Acme\nLocation: Kathmandu\nURL: https://example.org/j1?utm_medium=mail\nHandle inquiries.",
    "",
    "msg-100",
    "anisha@example.org",
  );
  assert.equal(strict.length, 1);
  assert.equal(strict[0].value.id, "mail-msg-100");
});

test("decodeClipPayload decodes UTF-8 base64url clip hash and rejects malformed or oversized payloads", () => {
  const payload = JSON.stringify({
    url: "https://www.facebook.com/baneshwormart/posts/12345",
    text: "Hiring Customer Support Executive — Kathmandu (25k)",
  });
  const encoded = Buffer.from(payload, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const decoded = decodeClipPayload(`#clip=${encoded}`);
  assert.deepEqual(decoded, {
    url: "https://www.facebook.com/baneshwormart/posts/12345",
    text: "Hiring Customer Support Executive — Kathmandu (25k)",
  });

  // Malformed base64 / invalid JSON
  assert.equal(decodeClipPayload("#clip=!!!notbase64!!!"), null);
  assert.equal(
    decodeClipPayload(
      `#clip=${Buffer.from("{bad json", "utf8").toString("base64url")}`,
    ),
    null,
  );
  // Non-HTTPS URL rejected
  assert.equal(
    decodeClipPayload(
      `#clip=${Buffer.from(
        JSON.stringify({ url: "http://merojob.com/j/1", text: "Support" }),
        "utf8",
      ).toString("base64url")}`,
    ),
    null,
  );
  // Oversized payload > 16000 chars rejected
  assert.equal(decodeClipPayload(`#clip=${"A".repeat(16001)}`), null);

  const href = buildBookmarkletHref("https://hercareervercel.vercel.app");
  assert.ok(href.startsWith("javascript:"));
  assert.ok(
    decodeURIComponent(href).includes(
      "https://hercareervercel.vercel.app/#clip=",
    ),
  );
  assert.ok(!href.includes("AIza"));
  assert.ok(!href.includes("SESSION_SECRET"));
});

test("AgentPanel avoids React 19 javascript: URL sanitization block and attaches bookmarklet via DOM ref helper", () => {
  const d = sample();
  const mockControls: any = {
    data: d,
    demo: false,
    offline: false,
    save: async () => true,
    go: () => {},
    report: () => {},
    refresh: async () => {},
    applyData: () => {},
  };
  const html = renderToStaticMarkup(
    React.createElement(AgentPanel, { c: mockControls }),
  );
  assert.ok(!html.includes("React has blocked a javascript: URL"));
  assert.ok(html.includes('href="#clip-bookmarklet"'));

  let attachedName = "";
  let attachedVal = "";
  attachBookmarkletHref(
    {
      setAttribute(name: string, val: string) {
        attachedName = name;
        attachedVal = val;
      },
    },
    "https://hercareervercel.vercel.app",
  );
  assert.equal(attachedName, "href");
  assert.ok(attachedVal.startsWith("javascript:"));
});

test("Studio renders printable .paper div for tailored CV and preserves tailored cover letter across switches", () => {
  const d = sample();
  const job = d.jobs[0];
  const mockControls: any = {
    data: d,
    demo: false,
    offline: false,
    save: async () => true,
    go: () => {},
    report: () => {},
    refresh: async () => {},
    applyData: () => {},
    tailoredByJob: {
      [job.id]: {
        cv: "TAILORED_CV_DIRECT_PAPER_CONTENT",
        coverLetter: "TAILORED_LETTER_PERSISTED_ACROSS_NAV",
        factualityNotes: ["Verified CRM facts only"],
        track: "auto",
      },
    },
    setTailored: () => {},
  };
  const cvHtml = renderToStaticMarkup(
    React.createElement(Studio, { c: mockControls, kind: "CV", initial: job }),
  );
  assert.ok(
    cvHtml.includes('<div class="paper">TAILORED_CV_DIRECT_PAPER_CONTENT</div>') ||
      cvHtml.includes('class="paper approved">TAILORED_CV_DIRECT_PAPER_CONTENT</div>'),
  );
  const letterHtml = renderToStaticMarkup(
    React.createElement(Studio, { c: mockControls, kind: "Letter", initial: job }),
  );
  assert.ok(letterHtml.includes("TAILORED_LETTER_PERSISTED_ACROSS_NAV"));
});

test("Gmail portal parser rejects oversized, credentialed, footer, auth, category, and arbitrary subdomain links while disambiguating generic CTAs", () => {
  const longQuery = "x".repeat(1650);
  const html = `
    <html><body>
      <a href="https://merojob.com/privacy-policy">Privacy</a>
      <a href="https://merojob.com/terms-of-service">Terms</a>
      <a href="https://merojob.com/unsubscribe-all">Unsubscribe All</a>
      <a href="https://merojob.com/action?type=unsubscribe">Opt out</a>
      <a href="https://merojob.com/search?q=support">Search</a>
      <a href="https://merojob.com/employer/worldlink">Employer</a>
      <a href="https://blog.merojob.com/career-tips">Blog</a>
      <a href="https://www.kumarijob.com/forgot-password">Forgot</a>
      <a href="https://user:secret@merojob.com/secret-role-1">Creds</a>
      <a href="https://merojob.com/long-role-1?extra=${longQuery}">Long URL Role</a>
      <a href="https://merojob.com/customer-support-101">Apply Now</a>
      <a href="https://merojob.com/admin-assistant-202">Apply Now</a>
      <a href="https://www.jobsnepal.com/lead-303">Support &amp; Ops &#39;Lead&#39; &ndash; Orbit</a>
    </body></html>
  `;
  const parsed = parseGmailAlertMessage(
    "alerts@merojob.com",
    "Daily Alert",
    "",
    html,
    "msg-filter",
    "anisha@example.org",
  );
  assert.equal(parsed.length, 3);
  assert.notEqual(parsed[0].pairKey, parsed[1].pairKey);
  assert.ok(parsed[2].value.title.includes("'Lead'"));
  for (const item of parsed) {
    assert.ok(jobSchema.shape.url.safeParse(item.value.url).success);
  }
});

test("fetchRemotiveJobs rejects country-restricted Remote locations like Remote - US Only", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        jobs: [
          {
            id: 1,
            title: "Customer Support US",
            company_name: "USCorp",
            candidate_required_location: "Remote - US Only",
            url: "https://remotive.com/remote-jobs/us-only-1",
            description: "US shifts only.",
          },
          {
            id: 2,
            title: "Customer Support Global",
            company_name: "GlobalCorp",
            candidate_required_location: "Worldwide",
            url: "https://remotive.com/remote-jobs/global-2",
            description: "Worldwide remote role.",
          },
        ],
      }),
      { status: 200 },
    )) as typeof fetch;
  try {
    const jobs = await fetchRemotiveJobs();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].company, "GlobalCorp");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("scanAllPublicSources runs career targets concurrently instead of sequentially", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("remotive.com") || url.includes("himalayas.app")) {
      return new Response(JSON.stringify({ jobs: [] }), { status: 200 });
    }
    await new Promise((r) => setTimeout(r, 120));
    return new Response("<html><body>No openings</body></html>", { status: 200 });
  }) as typeof fetch;
  try {
    const started = Date.now();
    const res = await scanAllPublicSources(sample().profile);
    const elapsed = Date.now() - started;
    assert.equal(res.sourceReport.length, 7);
    assert.ok(elapsed < 400, `Expected concurrent scan < 400ms, got ${elapsed}ms`);
  } finally {
    globalThis.fetch = realFetch;
  }
});
