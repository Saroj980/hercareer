import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import vm from "node:vm";
import { sample } from "../lib/sample";
import { nonce, signature } from "../lib/security";
const src = ["Code", "Automation"]
  .map((n) => readFileSync("google/" + n + ".gs", "utf8"))
  .join("\n");
function script() {
  const properties: Record<string, string> = {
    SCRIPT_SECRET: nonce(),
    OWNER_EMAIL: "owner@example.org",
    REV: "0",
  };
  const memory: Record<string, any[]> = {};
  const ctx: any = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => properties[k],
        setProperty: (k: string, v: string) => (properties[k] = v),
        setProperties: (v: any) => Object.assign(properties, v),
      }),
    },
    SpreadsheetApp: { flush() {} },
    Utilities: {
      getUuid: randomUUID,
      Charset: { UTF_8: "utf8" },
      computeHmacSha256Signature: (s: string, key: string) =>
        createHmac("sha256", key).update(s).digest(),
      base64Encode: (b: Buffer) => b.toString("base64"),
      formatDate: (d: Date) => d.toISOString().slice(0, 10),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(
    src + "\nthis.tables=Object.keys(HEADERS);this.safeValue=safe;",
    ctx,
  );
  for (const t of ctx.tables) memory[t] = [];
  ctx.tab = (t: string) => ({
    getLastRow: () => memory[t].length + 1,
    getRange: (i: number, col: number, len: number, n: number) => ({
      getDisplayValues: () => structuredClone(memory[t]),
      clearContent: () => memory[t].splice(i - 2, len),
      setNumberFormat: () => ({
        setValues: (values: string[][]) => {
          for (const row of values) assert.equal(row.length, n);
          memory[t].splice(
            i - 2,
            len,
            ...values.map((r) => r.map((s) => s.replace(/^'/, ""))),
          );
        },
      }),
    }),
  });
  return { ctx, properties, memory };
}
test("Apps Script verifies signed payload, owner, freshness and tampering", () => {
  const { ctx, properties } = script();
  const payload = {
    at: Date.now(),
    nonce: nonce(),
    owner: properties.OWNER_EMAIL,
    command: { type: "read" },
  };
  const sign = (p: any) => ({
    packet: JSON.stringify(p),
    mac: signature(JSON.stringify(p), properties.SCRIPT_SECRET),
  });
  assert.equal(ctx.authenticate(sign(payload)).owner, payload.owner);
  assert.throws(() =>
    ctx.authenticate(sign({ ...payload, owner: "another@example.org" })),
  );
  assert.throws(() => ctx.authenticate(sign({ ...payload, at: 1 })));
  assert.throws(() => ctx.authenticate({ ...sign(payload), mac: "bad" }));
});
test("Forwarded format fails closed and deduplicates", () => {
  const { ctx } = script(),
    email = "owner@example.org";
  const parse = (s: string, who = email) =>
    ctx.parseAlert(who, "[HerCareer] Job", s, "id", email);
  const text =
    "Title: CRM Executive\nCompany: Sample Inc\nLocation: Kathmandu\nURL: https://example.org/job?utm_id=q\nCRM updates";
  assert.equal(parse(text).urlKey, "example.org/job");
  assert.equal(parse(text).pairKey, "sample inc|crm executive");
  assert.ok(!parse(text, "another@example.org"));
  assert.ok(!parse("unknown layout"));
  assert.ok(!parse(text.replace("https:", "http:")));
});
test("Apps Script parses multi-job HTML portal digests and filters unsubscribe/tracking links", () => {
  const { ctx } = script();
  const html = `
    <a href="https://merojob.com/crm-executive-11/?utm_source=digest">CRM Executive - Merojob</a>
    <a href="https://www.kumarijob.com/co/222-admin-assistant?ref=mail">Admin Assistant</a>
    <a href="https://merojob.com/login">Sign in</a>
  `;
  const entries = ctx.parseAlertEntries(
    "jobs@kumarijob.com",
    "Daily Job Alert",
    "",
    html,
    "gmsg1",
    "owner@example.org",
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].value.id, "mail-gmsg1-0");
  assert.equal(entries[0].urlKey, "merojob.com/crm-executive-11");
  assert.equal(entries[1].urlKey, "kumarijob.com/co/222-admin-assistant");

  const filterHtml = `
    <a href="https://merojob.com/privacy-policy">Privacy Policy</a>
    <a href="https://merojob.com/action?type=unsubscribe">Unsubscribe</a>
    <a href="https://blog.merojob.com/tips">Blog</a>
    <a href="https://user:pass@merojob.com/secret-1">Creds</a>
    <a href="https://merojob.com/long-1?x=${"a".repeat(1650)}">Too Long</a>
    <a href="https://merojob.com/customer-support-101">Apply Now</a>
    <a href="https://merojob.com/admin-assistant-202">Apply Now</a>
    <a href="https://www.jobsnepal.com/lead-303">Support &#39;Lead&#39; &ndash; Orbit</a>
  `;
  const filtered = ctx.parseAlertEntries(
    "alerts@merojob.com",
    "Daily Alert",
    "",
    filterHtml,
    "gmsg2",
    "owner@example.org",
  );
  assert.equal(filtered.length, 3);
  assert.notEqual(filtered[0].pairKey, filtered[1].pairKey);
  assert.equal(filtered[0].value.source, "Merojob");
  assert.ok(filtered[2].value.title.includes("'Lead'"));

  const plainEntries = ctx.parseAlertEntries(
    "alerts@merojob.com",
    "CRM Opening",
    "Check https://merojob.com/crm-role-99?utm_source=mail",
    "",
    "gmsg3",
    "owner@example.org",
  );
  assert.equal(plainEntries.length, 1);
});
test("Spreadsheet formula guard and private connections", () => {
  const { ctx } = script();
  assert.equal(ctx.tables.length, 14);
  for (const s of ["=1+1", " +2", "@start", "-3"])
    assert.equal(ctx.safeValue(s)[0], "'");
  assert.throws(() =>
    ctx.execute({
      type: "profile",
      value: sample().profile,
      requestId: "x",
      revision: "0",
    }),
  );
  assert.throws(() => ctx.connect("Drive", true));
  assert.throws(() => ctx.connect("Gmail", true));
  ctx.connect("Sheets", true);
  ctx.connect("Drive", true);
  ctx.connect("Sheets", false);
  assert.equal(ctx.state().connections.Drive, false);
  assert.equal(ctx.state().profile, null);
});
test("In-memory Sheet round trip, stale writes and retry safety", () => {
  const { ctx, memory } = script(),
    d = sample();
  const send = (type: string, value: any, extra = {}) =>
    ctx.execute({
      type,
      value,
      revision: ctx.state().revision,
      requestId: randomUUID(),
      ...extra,
    });
  send("connect", null, { service: "Sheets", on: true });
  const state = send("profile", d.profile);
  assert.equal(state.profile.name, d.profile.name);
  assert.equal(state.profile.skills, d.profile.skills);
  assert.equal(state.profile.history[0].facts, d.profile.history[0].facts);
  assert.throws(() => send("profile", d.profile, { revision: "stale" }));
  send("task", d.tasks[0]);
  assert.equal(ctx.state().tasks[0].name, d.tasks[0].name);
  const job = d.jobs[7],
    opts = {
      requestId: randomUUID(),
      pairKey: "company|title",
      urlKey: "example.org/123",
    };
  const next = send("job", job, opts);
  assert.equal(next.jobs[0].interview, job.interview);
  assert.equal(next.jobs[0].stage, "Interview");
  assert.equal(send("job", job, opts).revision, next.revision);
  assert.equal(memory.Applications.length, 1);
  assert.throws(() =>
    send(
      "job",
      { ...job, id: "different" },
      { ...opts, requestId: randomUUID() },
    ),
  );
  send("connect", null, { service: "Sheets", on: false });
  assert.equal(ctx.state().jobs.length, 0);
});
