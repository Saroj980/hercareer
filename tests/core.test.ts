import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../lib/sample";
import {
  day,
  canonical,
  duplicate,
  validate,
  caution,
  jobSchema,
  actionSchema,
} from "../lib/model";
import {
  assess,
  generate,
  manual,
  atsKeywordsSummary,
  fingerprint,
  prepareDocumentExport,
} from "../lib/match";
import {
  account,
  seal,
  unpack,
  sameOrigin,
  nonce,
  signature,
} from "../lib/security";
const d = sample(),
  j = d.jobs[0],
  p = d.profile;
test("Canonical URL drops tracking while retaining IDs", () => {
  assert.equal(
    canonical("https://www.sample.org/jobs/?utm_x=a&id=5#share"),
    "sample.org/jobs?id=5",
  );
  assert.notEqual(
    canonical("https://x.org/?id=2"),
    canonical("https://x.org/?id=1"),
  );
});
test("Deduplicate company and title, permit updates", () => {
  assert.ok(
    duplicate(j, {
      ...j,
      id: "new",
      company: " LUMA---Digital ",
      title: j.title.toUpperCase(),
      url: "https://different.org/other",
    }),
  );
  assert.ok(!duplicate(j, j));
  assert.throws(() =>
    validate({ type: "job", value: { ...j, id: "copy" } }, d),
  );
});
test("Reject non-HTTPS and credentials", () => {
  for (const url of [
    "http://example.org",
    "javascript:alert(1)",
    "https://user:secret@example.org",
  ])
    assert.ok(!jobSchema.safeParse({ ...j, url }).success);
});
test("NPT midnight", () => {
  assert.equal(day(0, new Date("2026-12-15T18:15:00Z")), "2026-12-16");
});
test("Flags override match", () => {
  assert.equal(
    caution({ ...j, description: "Pay a registration fee" }),
    "Suspicious",
  );
  assert.equal(caution({ ...j, closes: day(-1) }), "Expired");
  assert.equal(caution({ ...j, posted: day(-31), closes: "" }), "Recheck date");
});
test("No draft or evidence with unverified profile or conflicting degree", () => {
  for (const profile of [
    { ...p, verified: false },
    { ...p, education: "BIM / BCA" },
  ]) {
    assert.equal(generate("CV", profile, j), "");
    assert.equal(generate("Letter", profile, j), "");
    assert.equal(assess(j, profile).strengths.length, 0);
  }
});
test("Required gaps and unsupported tool never added", () => {
  const job = {
    ...j,
    description: "CRM. Salesforce required. Excel preferred.",
  };
  const a = assess(job, p);
  assert.equal(a.band, "Check requirements");
  assert.equal(a.gaps.find((x) => x.name === "Excel")?.priority, "Preferred");
  const cv = generate("CV", p, job);
  assert.ok(!cv.includes("Salesforce"));
  assert.ok(!cv.includes("Excel"));
  assert.ok(cv.includes(p.history[0].dates));
  assert.ok(generate("Letter", p, job).includes(job.company));
});
test("Manual prompt omits contact details and learning tasks", () => {
  const prompt = manual.prepare(
    { ...j, description: "email jobs@example.org" },
    p,
  );
  assert.ok(!prompt.includes("@"));
  assert.ok(!prompt.includes(p.phone));
  assert.ok(!prompt.includes(p.name));
  assert.ok(!prompt.includes(d.tasks[0].name));
});
test("Interview and application dates checked", () => {
  assert.throws(() =>
    validate(
      { type: "job", value: { ...j, stage: "Applied", applied: day(2) } },
      d,
    ),
  );
  assert.throws(() =>
    validate(
      { type: "job", value: { ...j, stage: "Interview", applied: day() } },
      d,
    ),
  );
});
test("No arbitrary sending or unapproved document commands", () => {
  assert.ok(!actionSchema.safeParse({ type: "send" }).success);
  assert.ok(
    !actionSchema.safeParse({
      type: "document",
      kind: "CV",
      jobId: j.id,
      approved: false,
      fingerprint: "aa",
    }).success,
  );
});
test("Session expiry, purpose, tamper and key rotation", async () => {
  process.env.SESSION_SECRET = nonce();
  const s = await seal({ sub: "example" }, "app", 300);
  assert.equal((await unpack(s, "app"))?.sub, "example");
  assert.ok(!(await unpack(s + "x", "app")));
  assert.ok(!(await unpack(s, "login")));
  assert.ok(!(await unpack(await seal({}, "app", -60), "app")));
  process.env.SESSION_SECRET = nonce();
  assert.ok(!(await unpack(s, "app")));
});
test("Only allow the verified owner, reject mismatched origin", () => {
  process.env.CANDIDATE_EMAIL = "owner@example.org";
  process.env.APP_ORIGIN = "https://careers.example.org";
  assert.ok(account("owner@example.org", true));
  assert.ok(!account("owner@example.org", false));
  assert.ok(!account("other@example.org", true));
  assert.ok(
    !sameOrigin(
      new Request("https://careers.example.org", {
        headers: { origin: "https://elsewhere.example.org" },
      }),
    ),
  );
});

import { prepareDraft, starter, backup, restore } from "../lib/local";
test("Restored profiles require review and no Google connections survive", () => {
  const restored = restore(backup(d));
  assert.ok(!restored.profile.verified);
  assert.equal(restored.jobs.length, d.jobs.length);
  assert.ok(!restored.connections.Drive);
  assert.ok(!prepareDraft(JSON.stringify(p)).verified);
  assert.throws(() =>
    restore(JSON.stringify({ ...JSON.parse(backup(d)), jobs: [j, j] })),
  );
  assert.throws(() => restore("not json"));
});
test("Starter job leads are valid and remain unverified", () => {
  const leads = starter().jobs;
  assert.equal(leads.length, 2);
  for (const lead of leads) {
    assert.ok(jobSchema.safeParse(lead).success);
    assert.equal(lead.checked, false);
  }
});
test("A learning label cannot be turned into a skill by confirming the profile", () => {
  assert.equal(generate("CV", { ...p, skills: "Learning Zendesk" }, j), "");
});
import { sourceFor, claimsLearningSkill, trendingSearchLinks } from "../lib/model";
test("Source adapter identifies exact host, supports external employers", () => {
  assert.equal(sourceFor("https://www.kumarijob.com/job"), "Kumari Job");
  assert.equal(
    sourceFor("https://merojob.com.example.org/job"),
    "merojob.com.example.org",
  );
  assert.equal(sourceFor("bad"), "");
});
test("Low pay is a reason to check, not an exclusion", () => {
  const below = assess({ ...j, salary: "NPR 12,000–16,000 monthly" }, p);
  assert.ok(below.preferences.some((x) => x.includes("below")));
  assert.equal(below.band, assess(j, p).band);
});
test("Custom CV export rejects learningSkills leakage and accepts verified tailored text", () => {
  const customCv =
    "Maya Shah\nKathmandu | maya@example.org | Sample phone\nSUMMARY\nCustomer service and CRM operations specialist.";
  assert.ok(
    actionSchema.safeParse({
      type: "document",
      kind: "CV",
      jobId: j.id,
      approved: true,
      fingerprint: "fp1",
      customContent: customCv,
    }).success,
  );
  assert.ok(
    !actionSchema.safeParse({
      type: "document",
      kind: "CV",
      jobId: j.id,
      approved: true,
      fingerprint: "fp1",
      customContent: "too short",
    }).success,
  );
  const withLearning = {
    ...d,
    profile: { ...p, learningSkills: "Power BI, Jira Service Management" },
  };
  assert.equal(claimsLearningSkill(customCv, "Power BI, Jira"), null);
  assert.equal(
    claimsLearningSkill(customCv + "\nSKILLS: CRM, Power BI", "Power BI, Jira"),
    "Power BI",
  );
  assert.throws(() =>
    validate(
      {
        type: "document",
        kind: "CV",
        jobId: j.id,
        approved: true,
        fingerprint: "fp1",
        customContent: customCv + "\nExperienced in Power BI reporting.",
      },
      withLearning,
    ),
  );
  assert.doesNotThrow(() =>
    validate(
      {
        type: "document",
        kind: "CV",
        jobId: j.id,
        approved: true,
        fingerprint: "fp1",
        customContent: customCv,
      },
      withLearning,
    ),
  );
});
test("Trending search launchers cover Nepal portals and Facebook Kathmandu hiring queries", () => {
  const links = trendingSearchLinks();
  assert.ok(links.some((l) => l.group === "portal" && l.url.includes("merojob.com")));
  assert.ok(links.some((l) => l.group === "portal" && l.url.includes("kumarijob.com")));
  assert.ok(links.some((l) => l.group === "portal" && l.url.includes("jobsnepal.com")));
  assert.ok(links.some((l) => l.group === "facebook" && l.url.includes("facebook.com")));
  for (const item of links) {
    assert.ok(item.url.startsWith("https://"));
  }
});
test("ATS keyword summary lists matched verified skills and missing gaps without learningSkills", () => {
  const prof = {
    ...p,
    learningSkills: "Jira, Power BI",
  };
  const job = {
    ...j,
    description:
      "Customer service and CRM updates required. Jira and Power BI preferred.",
  };
  const summary = atsKeywordsSummary(job, prof);
  assert.ok(summary.matched.includes("Customer service"));
  assert.ok(summary.matched.includes("CRM"));
  assert.ok(summary.missing.includes("Jira"));
  assert.ok(!summary.matched.includes("Jira"));
  assert.ok(summary.coverageNote.length > 0);
});
test("claimsLearningSkill blocks SKILLS IN PROGRESS bypass on CV and avoids false positive on Target role title", () => {
  const customCv =
    "Maya Shah\nKathmandu | maya@example.org | Sample phone\nSUMMARY\nCustomer service specialist.";
  const jiraJob = {
    ...j,
    id: "jira-job-1",
    title: "Jira Support Specialist",
    company: "Orbit Nepal",
  };
  const dJira = {
    ...d,
    jobs: [jiraJob, ...d.jobs],
    profile: { ...p, learningSkills: "Power BI, Jira" },
  };
  // Bypass attempt via SKILLS IN PROGRESS header in CV customContent must throw
  assert.throws(() =>
    validate(
      {
        type: "document",
        kind: "CV",
        jobId: jiraJob.id,
        approved: true,
        fingerprint: "fp1",
        customContent: customCv + "\nSKILLS IN PROGRESS\nProficient in Power BI",
      },
      dJira,
    ),
  );
  // Target role header matching job.title containing a learning skill must NOT false-positive
  assert.doesNotThrow(() =>
    validate(
      {
        type: "document",
        kind: "CV",
        jobId: jiraJob.id,
        approved: true,
        fingerprint: "fp1",
        customContent: `Target role • Jira Support Specialist at Orbit Nepal\n${customCv}`,
      },
      dJira,
    ),
  );
  // Unrelated claim of Jira elsewhere in CV must still throw
  assert.throws(() =>
    validate(
      {
        type: "document",
        kind: "CV",
        jobId: jiraJob.id,
        approved: true,
        fingerprint: "fp1",
        customContent: `Target role • Jira Support Specialist at Orbit Nepal\nSKILLS\nJira, CRM\n${customCv}`,
      },
      dJira,
    ),
  );
});
test("prepareDocumentExport trims customContent before computing fingerprint to match server validation", () => {
  const raw = "  \nMaya Shah\nCustomer support CV text for export verification.\n\n ";
  const prepared = prepareDocumentExport(raw, true);
  const parsed = actionSchema.parse({
    type: "document",
    kind: "CV",
    jobId: j.id,
    approved: true,
    fingerprint: fingerprint(prepared),
    customContent: prepared,
  });
  assert.equal(parsed.type, "document");
  if (parsed.type === "document") {
    assert.equal(
      fingerprint(parsed.customContent || ""),
      fingerprint(prepared),
    );
  }
});
