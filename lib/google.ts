import { randomUUID } from "node:crypto";
import schema from "../google/schema.json";
import {
  empty,
  canonical,
  norm,
  day,
  sourceFor,
  jobSchema,
  type Data,
  type Job,
  type Profile,
  type Task,
  type FileRef,
  type LogEntry,
} from "./model";

export type GoogleTokenState = {
  email: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scopes: string;
  sheetsOn: boolean;
  driveOn: boolean;
  gmailOn: boolean;
  rootId?: string;
  sheetId?: string;
  labelId?: string;
};

type TabName = keyof typeof schema.tables;
const TAB_NAMES = Object.keys(schema.tables) as TabName[];
const STAGES = schema.rules["Job_Listings.status"];
const TEMPLATES: Record<"CV" | "Letter" | "Master" | "Interview", string> = {
  CV: "Generated_CVs",
  Letter: "Cover_Letters",
  Master: "Master_Profile",
  Interview: "Interview_Preparation",
};

const now = () => new Date().toISOString();
const safe = (s: unknown) =>
  /^[\s]*[=+\-@']/.test(String(s ?? "")) ? "'" + String(s) : String(s ?? "");
const unquote = (s: string) => (s.startsWith("'") ? s.slice(1) : s);

export function hasDriveScope(scopes: string) {
  return (
    scopes.includes("https://www.googleapis.com/auth/drive.file") ||
    scopes.includes("https://www.googleapis.com/auth/drive")
  );
}

export function hasGmailScope(scopes: string) {
  return (
    scopes.includes("https://www.googleapis.com/auth/gmail.readonly") &&
    scopes.includes("https://www.googleapis.com/auth/gmail.labels")
  );
}

async function gFetch(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init?.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(url, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(22000),
  });
}

async function gJson<T = any>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const r = await gFetch(url, token, init);
  if (!r.ok) {
    const msg = await r.text().catch(() => "");
    throw new Error(`Google API ${r.status}: ${msg.slice(0, 200)}`);
  }
  if (r.status === 204) return {} as T;
  return r.json() as Promise<T>;
}

export async function ensureFreshToken(
  state: GoogleTokenState,
): Promise<{ state: GoogleTokenState; refreshed: boolean }> {
  if (Date.now() < state.expiresAt - 60000) {
    return { state, refreshed: false };
  }
  if (!state.refreshToken) {
    throw new Error("Google authorization expired. Reconnect in Settings.");
  }
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    cache: "no-store",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: state.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!r.ok) {
    throw new Error("Could not refresh Google token. Reconnect in Settings.");
  }
  const data = await r.json();
  const next: GoogleTokenState = {
    ...state,
    accessToken: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    scopes: data.scope || state.scopes,
  };
  return { state: next, refreshed: true };
}

export async function revokeGoogleToken(token?: string) {
  if (!token) return;
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    cache: "no-store",
  }).catch(() => null);
}

async function listDriveFiles(token: string, q: string) {
  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType,parents,appProperties,webViewLink)",
    pageSize: "100",
    spaces: "drive",
  });
  const res = await gJson<{ files?: any[] }>(
    `https://www.googleapis.com/drive/v3/files?${params}`,
    token,
  );
  return res.files || [];
}

async function createFolder(
  token: string,
  name: string,
  parentId?: string,
  tag?: string,
): Promise<string> {
  const body: Record<string, any> = {
    name,
    mimeType: "application/vnd.google-apps.folder",
  };
  if (parentId) body.parents = [parentId];
  if (tag) body.appProperties = { hercareer: tag };
  const f = await gJson<{ id: string }>(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    token,
    { method: "POST", body: JSON.stringify(body) },
  );
  return f.id;
}

async function createTemplateDoc(
  token: string,
  name: string,
  parentId: string,
  kind: string,
): Promise<string> {
  const created = await gJson<{ id: string }>(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    token,
    {
      method: "POST",
      body: JSON.stringify({
        name,
        mimeType: "application/vnd.google-apps.document",
        parents: [parentId],
        appProperties: { hercareer: "tpl_" + kind },
      }),
    },
  );
  await gJson(
    `https://docs.googleapis.com/v1/documents/${created.id}:batchUpdate`,
    token,
    {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: "{{CONTENT}}",
            },
          },
        ],
      }),
    },
  );
  return created.id;
}

function colLetter(n: number) {
  let s = "";
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

async function ensureSheetStructure(
  token: string,
  sheetId: string,
  existingTabs: Map<string, number>,
) {
  const requests: any[] = [];
  const missingTabs: TabName[] = [];
  for (const t of TAB_NAMES) {
    if (!existingTabs.has(t)) {
      missingTabs.push(t);
      requests.push({
        addSheet: {
          properties: {
            title: t,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      });
    }
  }
  if (requests.length) {
    const res = await gJson<{ replies: any[] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`,
      token,
      { method: "POST", body: JSON.stringify({ requests }) },
    );
    res.replies.forEach((rep, i) => {
      if (rep?.addSheet?.properties?.sheetId !== undefined) {
        existingTabs.set(missingTabs[i], rep.addSheet.properties.sheetId);
      }
    });
  }

  const formatRequests: any[] = [];
  const valueUpdates: { range: string; values: string[][] }[] = [];
  for (const t of TAB_NAMES) {
    const sid = existingTabs.get(t);
    const headers = schema.tables[t];
    if (missingTabs.includes(t) || missingTabs.length === TAB_NAMES.length) {
      valueUpdates.push({
        range: `${t}!A1:${colLetter(headers.length)}1`,
        values: [headers],
      });
    }
    if (sid !== undefined && missingTabs.includes(t)) {
      formatRequests.push(
        {
          updateSheetProperties: {
            properties: { sheetId: sid, gridProperties: { frozenRowCount: 1 } },
            fields: "gridProperties.frozenRowCount",
          },
        },
        {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: headers.length },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.31, green: 0.24, blue: 0.62 },
                textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true },
              },
            },
            fields: "userEnteredFormat(backgroundColor,textFormat)",
          },
        },
        {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 1, endRowIndex: 1000, startColumnIndex: 0, endColumnIndex: headers.length },
            cell: { userEnteredFormat: { numberFormat: { type: "TEXT" } } },
            fields: "userEnteredFormat.numberFormat",
          },
        },
        {
          updateDimensionProperties: {
            range: { sheetId: sid, dimension: "COLUMNS", startIndex: 0, endIndex: headers.length },
            properties: { pixelSize: 165 },
            fields: "pixelSize",
          },
        },
      );
      headers.forEach((h, idx) => {
        const list = (schema.rules as Record<string, string[]>)[`${t}.${h}`];
        if (list) {
          formatRequests.push({
            setDataValidation: {
              range: {
                sheetId: sid,
                startRowIndex: 1,
                endRowIndex: 1000,
                startColumnIndex: idx,
                endColumnIndex: idx + 1,
              },
              rule: {
                condition: {
                  type: "ONE_OF_LIST",
                  values: list.map((v) => ({ userEnteredValue: v })),
                },
                showCustomUi: true,
                strict: true,
              },
            },
          });
        }
      });
    }
  }
  if (valueUpdates.length) {
    await gJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values:batchUpdate`,
      token,
      {
        method: "POST",
        body: JSON.stringify({
          valueInputOption: "RAW",
          data: valueUpdates,
        }),
      },
    );
  }
  if (formatRequests.length) {
    await gJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`,
      token,
      { method: "POST", body: JSON.stringify({ requests: formatRequests }) },
    );
  }
}

export async function ensureGmailLabel(token: string, existingId?: string) {
  if (existingId) return existingId;
  const list = await gJson<{ labels?: { id: string; name: string }[] }>(
    "https://gmail.googleapis.com/gmail/v1/users/me/labels",
    token,
  );
  const found = (list.labels || []).find((l) => l.name === "JOB_ALERTS");
  if (found) return found.id;
  const created = await gJson<{ id: string }>(
    "https://gmail.googleapis.com/gmail/v1/users/me/labels",
    token,
    {
      method: "POST",
      body: JSON.stringify({
        name: "JOB_ALERTS",
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      }),
    },
  );
  return created.id;
}

export async function provisionWorkspace(state: GoogleTokenState): Promise<{
  state: GoogleTokenState;
  folders: Record<string, string>;
  templates: Record<string, string>;
}> {
  const token = state.accessToken;
  let rootId = state.rootId;
  if (!rootId) {
    const tagged = await listDriveFiles(
      token,
      "mimeType='application/vnd.google-apps.folder' and trashed=false and appProperties has { key='hercareer' and value='root' }",
    );
    const named = tagged.length
      ? tagged
      : await listDriveFiles(
          token,
          `name='${schema.root}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
        );
    rootId = named[0]?.id || (await createFolder(token, schema.root, undefined, "root"));
  }

  const children = await listDriveFiles(
    token,
    `'${rootId}' in parents and trashed=false`,
  );
  const folders: Record<string, string> = {};
  for (const name of schema.folders) {
    const existing = children.find(
      (f) =>
        f.mimeType === "application/vnd.google-apps.folder" && f.name === name,
    );
    folders[name] =
      existing?.id || (await createFolder(token, name, rootId, "dir_" + name));
  }

  let sheetId = state.sheetId;
  if (!sheetId) {
    const existingSheet = children.find(
      (f) =>
        f.mimeType === "application/vnd.google-apps.spreadsheet" &&
        f.name === schema.workbook,
    );
    sheetId = existingSheet?.id;
  }

  const existingTabs = new Map<string, number>();
  if (!sheetId) {
    const created = await gJson<{
      spreadsheetId: string;
      sheets: { properties: { title: string; sheetId: number } }[];
    }>("https://sheets.googleapis.com/v4/spreadsheets", token, {
      method: "POST",
      body: JSON.stringify({
        properties: {
          title: schema.workbook,
          timeZone: "Asia/Kathmandu",
        },
        sheets: TAB_NAMES.map((t) => ({
          properties: { title: t, gridProperties: { frozenRowCount: 1 } },
        })),
      }),
    });
    sheetId = created.spreadsheetId;
    for (const s of created.sheets || []) {
      existingTabs.set(s.properties.title, s.properties.sheetId);
    }
    await gJson(
      `https://www.googleapis.com/drive/v3/files/${sheetId}?addParents=${rootId}&removeParents=root&fields=id`,
      token,
      {
        method: "PATCH",
        body: JSON.stringify({ appProperties: { hercareer: "db" } }),
      },
    ).catch(() => null);
    // Mark all tabs as newly created so formatting/headers/validation apply
    await ensureSheetStructure(token, sheetId, new Map());
  } else {
    const meta = await gJson<{
      sheets: { properties: { title: string; sheetId: number } }[];
    }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=sheets.properties(title,sheetId)`,
      token,
    );
    for (const s of meta.sheets || []) {
      existingTabs.set(s.properties.title, s.properties.sheetId);
    }
    await ensureSheetStructure(token, sheetId, existingTabs);
  }

  const masterChildren = await listDriveFiles(
    token,
    `'${folders.Master_Profile}' in parents and trashed=false`,
  );
  const templates: Record<string, string> = {};
  for (const kind of Object.keys(TEMPLATES) as Array<keyof typeof TEMPLATES>) {
    const title = "Template " + kind;
    const found = masterChildren.find(
      (f) =>
        f.mimeType === "application/vnd.google-apps.document" &&
        (f.appProperties?.hercareer === "tpl_" + kind || f.name === title),
    );
    templates[kind] =
      found?.id ||
      (await createTemplateDoc(token, title, folders.Master_Profile, kind));
  }

  let labelId = state.labelId;
  if (hasGmailScope(state.scopes)) {
    labelId = await ensureGmailLabel(token, labelId).catch(() => labelId);
  }

  const isInitialSetup = !state.sheetId;
  const nextState: GoogleTokenState = {
    ...state,
    rootId,
    sheetId,
    labelId,
    sheetsOn: isInitialSetup ? true : state.sheetsOn,
    driveOn: isInitialSetup ? true : state.driveOn,
    gmailOn: hasGmailScope(state.scopes) ? state.gmailOn : false,
  };

  // Seed Search_Settings & Integrations if empty
  const tabs = await readAllTabs(token, sheetId);
  if (!tabs.Search_Settings.length) {
    await writeTabRows(token, sheetId, "Search_Settings", [
      [
        "search",
        "owner",
        "Customer support, CRM, operations, administration, helpdesk",
        "Kathmandu, Nepal",
        "On-site, Remote",
        "daily",
        nextState.gmailOn ? "yes" : "no",
        now(),
        now(),
      ],
    ]);
  }
  if (!tabs.Integrations.length) {
    await syncIntegrationsTab(token, sheetId, tabs.Integrations, nextState);
  }

  return { state: nextState, folders, templates };
}

async function readAllTabs(
  token: string,
  sheetId: string,
): Promise<Record<TabName, string[][]>> {
  const ranges = TAB_NAMES.map((t) => `ranges=${encodeURIComponent(t + "!A2:Z")}`).join("&");
  const res = await gJson<{ valueRanges?: { values?: string[][] }[] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values:batchGet?${ranges}`,
    token,
  );
  const out = {} as Record<TabName, string[][]>;
  TAB_NAMES.forEach((t, idx) => {
    const raw = res.valueRanges?.[idx]?.values || [];
    const width = schema.tables[t].length;
    out[t] = raw
      .filter((r) => r.some((cell) => String(cell || "").trim() !== ""))
      .map((r) => {
        const padded = new Array<string>(width).fill("");
        for (let i = 0; i < width; i++) {
          padded[i] = unquote(String(r[i] ?? ""));
        }
        return padded;
      });
  });
  return out;
}

async function writeTabRows(
  token: string,
  sheetId: string,
  tab: TabName,
  rows: string[][],
) {
  const width = schema.tables[tab].length;
  const endCol = colLetter(width);
  await gJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(
      `${tab}!A2:${endCol}`,
    )}:clear`,
    token,
    { method: "POST", body: "{}" },
  );
  if (!rows.length) return;
  await gJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(
      `${tab}!A2:${endCol}${rows.length + 1}`,
    )}?valueInputOption=RAW`,
    token,
    {
      method: "PUT",
      body: JSON.stringify({
        values: rows.map((r) => r.slice(0, width).map(safe)),
      }),
    },
  );
}

async function upsertRow(
  token: string,
  sheetId: string,
  tab: TabName,
  existing: string[][],
  valuesWithoutTimestamps: (string | number)[],
) {
  const width = schema.tables[tab].length;
  const time = now();
  const key = String(valuesWithoutTimestamps[0]);
  const idx = existing.findIndex((r) => r[0] === key);
  const created = idx >= 0 ? existing[idx][width - 2] || time : time;
  const full = valuesWithoutTimestamps
    .map((v) => String(v ?? ""))
    .concat([created, time]);
  const rowIndex = idx >= 0 ? idx + 2 : existing.length + 2;
  const endCol = colLetter(width);
  await gJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(
      `${tab}!A${rowIndex}:${endCol}${rowIndex}`,
    )}?valueInputOption=RAW`,
    token,
    { method: "PUT", body: JSON.stringify({ values: [full.map(safe)] }) },
  );
  if (idx >= 0) existing[idx] = full;
  else existing.push(full);
}

async function appendLog(
  token: string,
  sheetId: string,
  task: string,
  start: string,
  status: "ok" | "failed" | "skipped",
  count: number,
  err = "",
) {
  const time = now();
  await gJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(
      "Automation_Logs!A:I",
    )}:append?valueInputOption=RAW`,
    token,
    {
      method: "POST",
      body: JSON.stringify({
        values: [
          [
            randomUUID(),
            task,
            start,
            time,
            status,
            String(count),
            err.slice(0, 300),
            start,
            time,
          ].map(safe),
        ],
      }),
    },
  ).catch(() => null);
}

async function syncIntegrationsTab(
  token: string,
  sheetId: string,
  existing: string[][],
  state: GoogleTokenState,
  touchService?: "Sheets" | "Drive" | "Gmail",
  revToken?: string,
) {
  const time = now();
  const scopes: Record<"Sheets" | "Drive" | "Gmail", string> = {
    Sheets: "Private workspace records (drive.file)",
    Drive: "Documents, PDFs, certificates and backups (drive.file)",
    Gmail: "JOB_ALERTS reading and owner reminders",
  };
  const copy = existing.map((r) => [...r]);
  for (const k of ["Sheets", "Drive", "Gmail"] as const) {
    const prev = copy.find((r) => r[0] === k);
    const on =
      k === "Sheets"
        ? state.sheetsOn
        : k === "Drive"
          ? state.driveOn
          : state.gmailOn && hasGmailScope(state.scopes);
    const connectedAt = prev?.[5] || (on ? time : "");
    const lastSync =
      touchService === k ? time : prev?.[6] || (on ? time : "");
    const rowUpdated =
      k === "Sheets" ? revToken || prev?.[8] || time : time;
    const width = schema.tables.Integrations.length;
    const idx = copy.findIndex((r) => r[0] === k);
    const created = prev?.[width - 2] || time;
    const full = [
      k,
      "owner",
      k,
      on ? "connected" : "disconnected",
      scopes[k],
      connectedAt,
      lastSync,
      created,
      rowUpdated,
    ];
    if (idx >= 0) copy[idx] = full;
    else copy.push(full);
  }
  await writeTabRows(token, sheetId, "Integrations", copy);
  return copy;
}

function buildDataFromTabs(
  tabs: Record<TabName, string[][]>,
  state: GoogleTokenState,
  flags: { aiReady?: boolean; telegramReady?: boolean },
): Data {
  const mailReady = hasGmailScope(state.scopes);
  const integrations = new Map(tabs.Integrations.map((r) => [r[0], r]));
  const sheetsRow = integrations.get("Sheets");
  const revision = sheetsRow?.[8] || "0";
  const last = {
    Sheets: integrations.get("Sheets")?.[6] || "",
    Drive: integrations.get("Drive")?.[6] || "",
    Gmail: integrations.get("Gmail")?.[6] || "",
  };
  const connections = {
    Sheets: state.sheetsOn,
    Drive: state.sheetsOn && state.driveOn,
    Gmail: state.sheetsOn && state.gmailOn && mailReady,
  };
  const driveLinks =
    state.rootId && state.sheetId
      ? {
          root: `https://drive.google.com/drive/folders/${state.rootId}`,
          sheet: `https://docs.google.com/spreadsheets/d/${state.sheetId}/edit`,
        }
      : undefined;

  if (!connections.Sheets) {
    return {
      ...empty,
      revision,
      connections,
      last,
      mailReady,
      driveLinks,
      setupMode: "oauth",
      ...flags,
    };
  }

  const cand = tabs.Candidates[0];
  const edu = tabs.Education[0] || [];
  const profile: Profile = cand
    ? {
        name: cand[1] || "",
        city: cand[2] || "",
        phone: cand[3] || "",
        email: cand[4] || "",
        places: cand[5] || "Kathmandu, Nepal",
        modes: cand[6] || "On-site, Remote",
        salary: cand[7] || "",
        verified: cand[8] === "yes",
        languages: cand[9] || "",
        training: cand[10] || "",
        goal: Number(cand[11]) || 5,
        education: edu[2] || "",
        school: edu[3] || "",
        years: edu[4] || "",
        history: [...tabs.Experience]
          .sort((a, b) => Number(a[8] || 0) - Number(b[8] || 0))
          .map((x) => ({
            employer: x[2] || "",
            title: x[3] || "",
            place: x[4] || "",
            dates: x[5] || "",
            facts: x[6] || "",
          })),
        skills: tabs.Skills.filter((x) => x[5] !== "learning")
          .sort((a, b) => Number(a[6] || 0) - Number(b[6] || 0))
          .map((x) => x[2])
          .filter(Boolean)
          .join(", "),
        learningSkills: tabs.Skills.filter((x) => x[5] === "learning")
          .sort((a, b) => Number(a[6] || 0) - Number(b[6] || 0))
          .map((x) => x[2])
          .filter(Boolean)
          .join(", "),
      }
    : empty.profile;

  const apps = new Map(tabs.Applications.map((x) => [x[1], x]));
  const prep = new Map(tabs.Interviews.map((x) => [x[2], x]));
  const jobs: Job[] = [...tabs.Job_Listings].reverse().map((x) => {
    const a = apps.get(x[0]) || [];
    const i = prep.get(x[0]) || [];
    return {
      id: x[0],
      source: x[1] || "",
      url: x[2],
      company: x[3],
      title: x[4],
      location: x[5] || "",
      mode: (x[6] as Job["mode"]) || "Unspecified",
      salary: x[7] || "",
      description: x[8] || "",
      posted: x[9] || "",
      closes: x[10] || "",
      collected: (x[11] || day()).slice(0, 10),
      stage: (x[12] as Job["stage"]) || "New",
      checked: x[15] === "reviewed",
      emailId: x[16] || "",
      applied: a[5] || "",
      follow: a[7] || "",
      notes: a[8] || "",
      channel: a[9] || "",
      contact: a[10] || "",
      interview: i[3] || "",
      time: i[4] || "",
      format: i[5] || "Video",
      practice: i[7] || "",
      outcome: i[8] || "",
    };
  });

  const files: FileRef[] = [
    ...tabs.CV_Versions.map((x) => ({
      id: x[0],
      jobId: x[2],
      pdf: x[3] || "",
      doc: x[4] || "",
      date: x[5] || "",
      kind: x[7] || "CV",
    })),
    ...tabs.Cover_Letters.map((x) => ({
      id: x[0],
      jobId: x[2],
      pdf: x[3] || "",
      doc: x[4] || "",
      date: x[5] || "",
      kind: x[7] || "Letter",
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const tasks: Task[] = tabs.Learning_Plan.map((r) => ({
    id: r[0],
    name: r[2] || "",
    why: r[3] || "",
    resource: r[4] || "",
    progress: (r[5] as Task["progress"]) || "To do",
    due: r[6] || "",
    evidence: r[7] || "",
  }));

  const logs: LogEntry[] = tabs.Automation_Logs.slice(-10)
    .reverse()
    .map((r) => ({
      id: r[0],
      task: r[1],
      at: r[3] || r[2],
      status: r[4],
      count: r[5],
      error: r[6] || "",
    }));

  return {
    profile,
    jobs,
    tasks,
    files,
    revision,
    connections,
    last,
    mailReady,
    driveLinks,
    setupMode: "oauth",
    logs,
    ...flags,
  };
}

export async function readGoogleWorkspace(
  rawState: GoogleTokenState,
  flags: { aiReady?: boolean; telegramReady?: boolean },
): Promise<{ data: Data; state: GoogleTokenState; changed: boolean }> {
  const { state: s1, refreshed } = await ensureFreshToken(rawState);
  let state = s1;
  let changed = refreshed;

  if (!state.rootId || !state.sheetId) {
    if (hasDriveScope(state.scopes)) {
      const prov = await provisionWorkspace(state);
      state = prov.state;
      changed = true;
    } else {
      return {
        data: { ...empty, setupMode: "oauth", ...flags },
        state,
        changed,
      };
    }
  }

  const tabs = await readAllTabs(state.accessToken, state.sheetId!);
  return {
    data: buildDataFromTabs(tabs, state, flags),
    state,
    changed,
  };
}

function parseAlert(
  from: string,
  subject: string,
  text: string,
  messageId: string,
  accountEmail: string,
) {
  const address = (/<([^<>]+)>$/.exec(from) || [])[1] || from;
  if (
    address.trim().toLowerCase() !== accountEmail.toLowerCase() ||
    subject.trim() !== "[HerCareer] Job"
  )
    return null;
  const lines = text.trim().split(/\r?\n/);
  const fields: Record<string, string> = {};
  for (const k of ["Title", "Company", "Location", "URL"]) {
    const line = lines.shift() || "";
    if (!line.startsWith(k + ": ")) return null;
    fields[k] = line.substring(k.length + 2).trim();
    if (!fields[k] || fields[k].length > (k === "URL" ? 1500 : 160)) return null;
  }
  const description = lines.join("\n").trim();
  let urlKey = "";
  try {
    const u = new URL(fields.URL);
    if (u.protocol !== "https:") return null;
    urlKey = canonical(fields.URL);
  } catch {
    return null;
  }
  if (!description || !urlKey || description.length > 9900) return null;
  return {
    value: {
      id: "mail-" + messageId,
      source: "Gmail",
      url: fields.URL,
      company: fields.Company,
      title: fields.Title,
      location: fields.Location,
      mode: "Unspecified" as const,
      salary: "",
      description,
      posted: "",
      closes: "",
      collected: day(),
      stage: "New" as const,
      checked: false,
      applied: "",
      follow: "",
      channel: "",
      contact: "",
      notes: "",
      interview: "",
      time: "",
      format: "Video",
      practice: "",
      outcome: "",
      emailId: messageId,
    },
    urlKey,
    pairKey: norm(fields.Company) + "|" + norm(fields.Title),
  };
}

const PORTAL_SKIP_PATH_RE =
  /\/(?:unsubscribe[^/]*|opt-?out[^/]*|preferences|manage-preferences|settings|login|sign-?in|register|sign-?up|privacy[^/]*|terms[^/]*|contact[^/]*|faq|frequently-asked[^/]*|blog|about[^/]*|help[^/]*|search|categor(?:y|ies)|employer(?:s)?|compan(?:y|ies)|my-?profile|profile|dashboard|applications?|saved-?jobs?|notifications?|job-?alerts?|alerts?|forgot-?password|reset-?password)(?:\/|$)/i;

const PORTAL_SKIP_QUERY_RE =
  /[?&](?:action|type|mode|page)=(?:unsubscribe|optout|opt-out|manage_preferences|login|signin|privacy|terms)\b|[?&]unsubscribe=/i;

const PORTAL_DOMAINS = [
  "merojob.com",
  "kumarijob.com",
  "jobsnepal.com",
  "jobaxle.com",
  "rollingnexus.com",
] as const;

const GENERIC_CTA_RE =
  /^(?:apply|view|click|here|job|jobs|details|see|read|open|learn)(?:\s+(?:now|job|more|details|here|listing|opening|position|role))*$/i;

function safePortalUrl(rawUrl: string): string | null {
  try {
    if (!rawUrl || /\s/.test(rawUrl)) return null;
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    const path = u.pathname.replace(/\/+$/, "");
    if (!path || PORTAL_SKIP_PATH_RE.test(path) || PORTAL_SKIP_QUERY_RE.test(u.search)) {
      return null;
    }
    const isLinkedIn = host === "linkedin.com" || host === "www.linkedin.com";
    const isNepalPortal = PORTAL_DOMAINS.some(
      (d) => host === d || host === "www." + d,
    );
    if (!isLinkedIn && !isNepalPortal) return null;
    if (isLinkedIn && !/^\/jobs\/view\/\d+/i.test(path)) return null;

    if (jobSchema.shape.url.safeParse(rawUrl).success) return rawUrl;
    const trimmed = `https://${canonical(rawUrl)}`;
    return jobSchema.shape.url.safeParse(trimmed).success ? trimmed : null;
  } catch {
    return null;
  }
}

function isSupportedPortalListingUrl(rawUrl: string): boolean {
  return safePortalUrl(rawUrl) !== null;
}

function slugTitleFromUrl(rawUrl: string): string {
  try {
    const segs = new URL(rawUrl).pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    const last = segs[segs.length - 1] || "";
    if (!last) return "";
    if (/^\d+$/.test(last)) return `#${last}`;
    const words = last
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return words
      ? words.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 140)
      : "";
  } catch {
    return "";
  }
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "—")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code >= 32 && code <= 8212 ? String.fromCharCode(code) : " ";
    });
}

function stripEmailHtml(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function parseGmailAlertMessage(
  from: string,
  subject: string,
  plainText: string,
  htmlText: string,
  messageId: string,
  accountEmail: string,
) {
  const strict = parseAlert(from, subject, plainText, messageId, accountEmail);
  if (strict) return [strict];

  const results: NonNullable<ReturnType<typeof parseAlert>>[] = [];
  const seenUrls = new Set<string>();
  const combinedSource = htmlText || plainText;
  if (!combinedSource) return results;

  const candidates: { url: string; label: string }[] = [];
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of htmlText.matchAll(anchorRe)) {
    const url = decodeHtmlEntities(m[1]).trim();
    const label = stripEmailHtml(m[2]).slice(0, 160);
    candidates.push({ url, label });
  }
  if (!candidates.length && plainText) {
    for (const m of plainText.matchAll(/https:\/\/[^\s<>")]+/gi)) {
      candidates.push({ url: m[0].trim(), label: subject.slice(0, 120) });
    }
  }

  const plainSummary = stripEmailHtml(htmlText || plainText).slice(0, 1200);
  const cleanSubject = subject.replace(/^fwd:\s*/i, "").trim().slice(0, 140);
  let idx = 0;
  for (const c of candidates) {
    const safeUrl = safePortalUrl(c.url);
    if (!safeUrl) continue;
    const urlKey = canonical(safeUrl);
    if (!urlKey || seenUrls.has(urlKey)) continue;
    seenUrls.add(urlKey);

    const src = sourceFor(safeUrl) || "Gmail";
    let title = c.label;
    let company = src;
    const dashParts = c.label.split(/\s+[-–—|]\s+/);
    if (dashParts.length >= 2 && dashParts[0].trim().length >= 3) {
      title = dashParts[0].trim().slice(0, 160);
      company = dashParts[1].trim().slice(0, 120);
    }
    if (!title || GENERIC_CTA_RE.test(title)) {
      const slug = slugTitleFromUrl(safeUrl);
      if (slug && !slug.startsWith("#")) {
        title = slug;
      } else {
        title = `${cleanSubject || src + " vacancy"}${slug ? " " + slug : ""}`.slice(
          0,
          160,
        );
      }
    }

    results.push({
      value: {
        id: `mail-${messageId}-${idx++}`,
        source: src,
        url: safeUrl,
        company,
        title,
        location: "Kathmandu, Nepal",
        mode: "Unspecified" as const,
        salary: "",
        description: `${title} (${src})\n\n${plainSummary}`.slice(0, 9900),
        posted: "",
        closes: "",
        collected: day(),
        stage: "New" as const,
        checked: false,
        applied: "",
        follow: "",
        channel: "",
        contact: "",
        notes: "",
        interview: "",
        time: "",
        format: "Video",
        practice: "",
        outcome: "",
        emailId: messageId,
      },
      urlKey,
      pairKey: norm(company) + "|" + norm(title),
    });
    if (results.length >= 10) break;
  }
  return results;
}

function extractMimeBodies(part: any): { plain: string; html: string } {
  if (!part) return { plain: "", html: "" };
  let plain = "";
  let html = "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    plain = Buffer.from(part.body.data, "base64url").toString("utf8");
  } else if (part.mimeType === "text/html" && part.body?.data) {
    html = Buffer.from(part.body.data, "base64url").toString("utf8");
  }
  for (const child of part.parts || []) {
    const sub = extractMimeBodies(child);
    if (!plain && sub.plain) plain = sub.plain;
    if (!html && sub.html) html = sub.html;
  }
  return { plain, html };
}

async function uploadMultipart(
  token: string,
  metadata: Record<string, any>,
  mimeType: string,
  bytes: Buffer,
): Promise<string> {
  const boundary = "hercareer_" + randomUUID().replace(/-/g, "");
  const head =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata) +
    `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
  const tail = `\r\n--${boundary}--`;
  const body = Buffer.concat([
    Buffer.from(head, "utf8"),
    bytes,
    Buffer.from(tail, "utf8"),
  ]);
  const r = await gJson<{ id: string }>(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    token,
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  return r.id;
}

export async function executeGoogleCommand(
  rawState: GoogleTokenState,
  cmd: any,
  flags: { aiReady?: boolean; telegramReady?: boolean },
): Promise<{ data: Data; state: GoogleTokenState; changed: boolean }> {
  const { state: s1 } = await ensureFreshToken(rawState);
  let state = s1;
  const prov = await provisionWorkspace(state);
  state = prov.state;
  const token = state.accessToken;
  const sheetId = state.sheetId!;
  const tabs = await readAllTabs(token, sheetId);

  const integrations = new Map(tabs.Integrations.map((r) => [r[0], r]));
  const currentRev = integrations.get("Sheets")?.[8] || "0";
  if (
    cmd.type !== "setup_workspace" &&
    cmd.revision !== undefined &&
    cmd.revision !== currentRev
  ) {
    throw new Error("conflict");
  }

  let touched: "Sheets" | "Drive" | "Gmail" | undefined;
  const nextRev = randomUUID();

  if (cmd.type === "setup_workspace") {
    state = { ...state, sheetsOn: true, driveOn: true };
    touched = "Sheets";
  } else if (cmd.type === "connect") {
    const svc = cmd.service as "Sheets" | "Drive" | "Gmail";
    if (svc === "Gmail" && cmd.on && !hasGmailScope(state.scopes)) {
      throw new Error("Gmail permission not granted");
    }
    if (svc === "Sheets" && !cmd.on) {
      state = { ...state, sheetsOn: false, driveOn: false, gmailOn: false };
    } else if (svc === "Sheets") {
      state = { ...state, sheetsOn: Boolean(cmd.on) };
    } else if (svc === "Drive") {
      state = { ...state, driveOn: Boolean(cmd.on) };
    } else if (svc === "Gmail") {
      state = { ...state, gmailOn: Boolean(cmd.on) };
      const search = tabs.Search_Settings[0];
      if (search) {
        const updated = [...search];
        updated[6] = cmd.on ? "yes" : "no";
        await upsertRow(token, sheetId, "Search_Settings", tabs.Search_Settings, updated.slice(0, 7));
      }
    }
    touched = svc;
  } else {
    if (!state.sheetsOn) throw new Error("Sheets disabled");

    switch (cmd.type) {
      case "profile": {
        const p: Profile = cmd.value;
        const flag = p.verified ? "verified" : "to_verify";
        const old = tabs.Candidates[0] || [];
        const candRow = [
          "owner",
          p.name,
          p.city,
          p.phone,
          p.email,
          p.places,
          p.modes,
          p.salary,
          "no",
          p.languages,
          p.training,
          String(p.goal),
          old[12] || "",
          old[13] || "",
        ];
        await upsertRow(token, sheetId, "Candidates", tabs.Candidates, candRow);
        await upsertRow(token, sheetId, "Education", tabs.Education, [
          "degree",
          "owner",
          p.education,
          p.school,
          p.years,
          flag,
        ]);
        const oldExp = tabs.Experience;
        const expRows = p.history.map((h, i) => {
          const match = oldExp.find(
            (x) => x[2] === h.employer && x[3] === h.title && x[8] === String(i),
          );
          const id = match?.[0] || randomUUID();
          const created = match?.[9] || now();
          return [
            id,
            "owner",
            h.employer,
            h.title,
            h.place,
            h.dates,
            h.facts,
            flag,
            String(i),
            created,
            now(),
          ];
        });
        await writeTabRows(token, sheetId, "Experience", expRows);

        const oldSkills = tabs.Skills;
        const splitList = (raw: string) => [
          ...new Set(
            raw
              .split(/[,;\n]/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        ];
        const verifiedList = splitList(p.skills);
        const learningList = splitList(p.learningSkills || "");
        const skillRows = [
          ...verifiedList.map((s, i) => {
            const match = oldSkills.find((x) => x[2] === s && x[5] !== "learning");
            return [
              match?.[0] || randomUUID(),
              "owner",
              s,
              "",
              "Profile",
              flag,
              String(i),
              match?.[7] || now(),
              now(),
            ];
          }),
          ...learningList.map((s, i) => {
            const match = oldSkills.find((x) => x[2] === s && x[5] === "learning");
            return [
              match?.[0] || randomUUID(),
              "owner",
              s,
              "",
              "Learning plan",
              "learning",
              String(verifiedList.length + i),
              match?.[7] || now(),
              now(),
            ];
          }),
        ];
        await writeTabRows(token, sheetId, "Skills", skillRows);

        const search = tabs.Search_Settings[0];
        if (search) {
          await upsertRow(token, sheetId, "Search_Settings", tabs.Search_Settings, [
            search[0],
            "owner",
            search[2],
            p.places,
            p.modes,
            search[5],
            search[6],
          ]);
        }
        if (p.verified) {
          candRow[8] = "yes";
          await upsertRow(token, sheetId, "Candidates", tabs.Candidates, candRow);
        }
        await writeTabRows(token, sheetId, "Job_Matches", []);
        touched = "Sheets";
        break;
      }

      case "job": {
        const j: Job = cmd.value;
        const existing = tabs.Job_Listings;
        const old = existing.find((x) => x[0] === j.id);
        if (
          existing.some(
            (x) =>
              x[0] !== j.id &&
              (x[13] === cmd.pairKey || x[14] === cmd.urlKey),
          )
        ) {
          throw new Error("duplicate");
        }
        const appId = "app-" + j.id;
        if (STAGES.indexOf(j.stage) >= 2) {
          const prior = tabs.Applications.find((x) => x[1] === j.id) || [];
          const jobFiles = [
            ...tabs.CV_Versions.map((x) => ({ jobId: x[2], pdf: x[3], kind: x[7] })),
            ...tabs.Cover_Letters.map((x) => ({ jobId: x[2], pdf: x[3], kind: x[7] })),
          ].filter((f) => f.jobId === j.id);
          const ref = (col: number, k: string) =>
            prior[col] || jobFiles.find((f) => f.kind === k)?.pdf || "";
          await upsertRow(token, sheetId, "Applications", tabs.Applications, [
            appId,
            j.id,
            "owner",
            ref(3, "CV"),
            ref(4, "Letter"),
            j.applied,
            j.stage,
            j.follow,
            j.notes,
            j.channel,
            j.contact,
          ]);
        }
        const entry = tabs.Interviews.find((x) => x[2] === j.id) || [];
        if (entry.length || j.interview || j.practice || j.outcome) {
          await upsertRow(token, sheetId, "Interviews", tabs.Interviews, [
            "prep-" + j.id,
            STAGES.indexOf(j.stage) >= 2 ? appId : "",
            j.id,
            j.interview,
            j.time,
            j.format,
            "Role, difficult request, skills gap",
            j.practice,
            j.outcome,
            entry[9] || "",
          ]);
        }
        if (cmd.match) {
          await upsertRow(token, sheetId, "Job_Matches", tabs.Job_Matches, [
            "fit-" + j.id,
            j.id,
            "owner",
            cmd.match.evidence,
            cmd.match.strengths.join(", "),
            cmd.match.gaps.join(", "),
            cmd.match.band,
            now(),
          ]);
        }
        await upsertRow(token, sheetId, "Job_Listings", tabs.Job_Listings, [
          j.id,
          j.source,
          j.url,
          j.company,
          j.title,
          j.location,
          j.mode,
          j.salary,
          j.description,
          j.posted,
          j.closes,
          old ? old[11] : day(),
          j.stage,
          cmd.pairKey,
          cmd.urlKey,
          j.checked ? "reviewed" : "unverified",
          old ? old[16] : j.emailId,
        ]);
        touched = "Sheets";
        break;
      }

      case "task": {
        const t: Task = cmd.value;
        await upsertRow(token, sheetId, "Learning_Plan", tabs.Learning_Plan, [
          t.id,
          "owner",
          t.name,
          t.why,
          t.resource,
          t.progress,
          t.due,
          t.evidence,
        ]);
        touched = "Sheets";
        break;
      }

      case "upload": {
        if (!state.driveOn) throw new Error("Drive disabled");
        const isCert = cmd.kind === "Certificate";
        const folderId = isCert
          ? prov.folders.Certificates
          : prov.folders.Original_CV;
        const cleanName = (cmd.filename || "").replace(/[^\w.-]+/g, "_");
        const name = isCert
          ? cleanName || `Certificate_${day()}_${cmd.requestId.slice(0, 6)}.pdf`
          : `Original_${cmd.requestId}.pdf`;
        const pdfId = await uploadMultipart(
          token,
          { name, parents: [folderId] },
          "application/pdf",
          Buffer.from(cmd.bytes, "base64"),
        );
        await upsertRow(token, sheetId, "CV_Versions", tabs.CV_Versions, [
          cmd.requestId,
          "owner",
          isCert ? "certificate" : "master",
          pdfId,
          "",
          now(),
          isCert ? "yes" : "no",
          isCert ? "Certificate" : "Original",
        ]);
        if (!isCert) {
          const row = tabs.Candidates[0] || [
            "owner",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "no",
            "",
            "",
            "5",
            "",
            "",
          ];
          row[12] = pdfId;
          await upsertRow(token, sheetId, "Candidates", tabs.Candidates, row.slice(0, 14));
        }
        touched = "Drive";
        break;
      }

      case "document": {
        if (!state.driveOn) throw new Error("Drive disabled");
        const kind = cmd.kind as keyof typeof TEMPLATES;
        const folderId = prov.folders[TEMPLATES[kind]];
        const tplId = prov.templates[kind];
        const title = `${kind} ${cmd.jobId} ${day()} ${cmd.requestId.slice(0, 6)}`;

        const copied = await gJson<{ id: string }>(
          `https://www.googleapis.com/drive/v3/files/${tplId}/copy?fields=id`,
          token,
          {
            method: "POST",
            body: JSON.stringify({ name: title, parents: [folderId] }),
          },
        );
        const docId = copied.id;

        const docObj = await gJson<{ body?: { content?: any[] } }>(
          `https://docs.googleapis.com/v1/documents/${docId}`,
          token,
        );
        const contentArr = docObj.body?.content || [];
        let markerStart = 1;
        let markerEnd = 1;
        for (const el of contentArr) {
          for (const pe of el.paragraph?.elements || []) {
            const txt: string = pe.textRun?.content || "";
            const idx = txt.indexOf("{{CONTENT}}");
            if (idx >= 0) {
              markerStart = pe.startIndex + idx;
              markerEnd = markerStart + "{{CONTENT}}".length;
              break;
            }
          }
        }
        const requests: any[] = [];
        if (markerEnd > markerStart) {
          requests.push({
            deleteContentRange: {
              range: { startIndex: markerStart, endIndex: markerEnd },
            },
          });
        }
        const cleanText = String(cmd.content || "");
        requests.push({
          insertText: {
            location: { index: markerStart },
            text: cleanText,
          },
        });
        // Apply clean ATS styling (Arial 11pt, bold first line & section headings)
        const lines = cleanText.split("\n");
        let offset = markerStart;
        lines.forEach((line, n) => {
          const len = line.length;
          if (len > 0) {
            const isHeading =
              n === 0 ||
              /^(SUMMARY|EXPERIENCE|EDUCATION|TRAINING|SKILLS|SKILLS IN PROGRESS|LANGUAGES|MASTER PROFILE|TARGET TRACK|FACTUALITY CHECKLIST)$/.test(
                line.trim(),
              );
            requests.push({
              updateTextStyle: {
                range: { startIndex: offset, endIndex: offset + len },
                textStyle: {
                  weightedFontFamily: { fontFamily: "Arial" },
                  fontSize: { magnitude: n === 0 ? 15 : 10.5, unit: "PT" },
                  bold: isHeading,
                },
                fields: "weightedFontFamily,fontSize,bold",
              },
            });
          }
          offset += len + 1;
        });

        await gJson(
          `https://docs.googleapis.com/v1/documents/${docId}:batchUpdate`,
          token,
          { method: "POST", body: JSON.stringify({ requests }) },
        );

        const pdfResp = await gFetch(
          `https://www.googleapis.com/drive/v3/files/${docId}/export?mimeType=application/pdf`,
          token,
        );
        if (!pdfResp.ok) throw new Error("Failed to export PDF from Google Docs");
        const pdfBytes = Buffer.from(await pdfResp.arrayBuffer());
        const pdfId = await uploadMultipart(
          token,
          { name: `${title}.pdf`, parents: [folderId] },
          "application/pdf",
          pdfBytes,
        );

        const jobId = cmd.jobId || "master";
        await upsertRow(
          token,
          sheetId,
          kind === "Letter" ? "Cover_Letters" : "CV_Versions",
          kind === "Letter" ? tabs.Cover_Letters : tabs.CV_Versions,
          [cmd.requestId, "owner", jobId, pdfId, docId, now(), "yes", kind],
        );
        if (kind === "Master") {
          const row = tabs.Candidates[0] || [
            "owner",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "no",
            "",
            "",
            "5",
            "",
            "",
          ];
          row[13] = docId;
          await upsertRow(token, sheetId, "Candidates", tabs.Candidates, row.slice(0, 14));
        }
        if (kind === "Interview") {
          const r = tabs.Interviews.find((x) => x[2] === jobId);
          if (r) {
            r[9] = docId;
            await upsertRow(token, sheetId, "Interviews", tabs.Interviews, r.slice(0, 10));
          }
        }
        touched = "Drive";
        break;
      }

      case "sync_gmail": {
        if (!state.gmailOn || !hasGmailScope(state.scopes)) {
          throw new Error("Gmail not connected");
        }
        const start = now();
        const labelId = await ensureGmailLabel(token, state.labelId);
        state = { ...state, labelId };
        const q = encodeURIComponent("newer_than:14d");
        const list = await gJson<{ messages?: { id: string }[] }>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=${encodeURIComponent(
            labelId,
          )}&q=${q}&maxResults=30`,
          token,
        );
        const known = tabs.Job_Listings;
        const seen = new Set(known.map((x) => x[16]).filter(Boolean));
        const urls = new Set(known.map((x) => x[14]).filter(Boolean));
        const pairs = new Set(known.map((x) => x[13]).filter(Boolean));
        let added = 0;
        let skipped = 0;

        for (const msg of list.messages || []) {
          if (seen.has(msg.id)) continue;
          const m = await gJson<any>(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`,
            token,
          );
          const hdr = (k: string) =>
            (m.payload?.headers || []).find(
              (h: any) => String(h.name).toLowerCase() === k,
            )?.value || "";
          const bodies = extractMimeBodies(m.payload);
          const entries = parseGmailAlertMessage(
            hdr("from"),
            hdr("subject"),
            bodies.plain,
            bodies.html,
            msg.id,
            state.email,
          );
          if (!entries.length) {
            skipped++;
            continue;
          }
          for (const parsed of entries) {
            if (urls.has(parsed.urlKey) || pairs.has(parsed.pairKey)) continue;
            await upsertRow(token, sheetId, "Job_Listings", tabs.Job_Listings, [
              parsed.value.id,
              parsed.value.source,
              parsed.value.url,
              parsed.value.company,
              parsed.value.title,
              parsed.value.location,
              parsed.value.mode,
              parsed.value.salary,
              parsed.value.description,
              parsed.value.posted,
              parsed.value.closes,
              day(),
              parsed.value.stage,
              parsed.pairKey,
              parsed.urlKey,
              "unverified",
              msg.id,
            ]);
            urls.add(parsed.urlKey);
            pairs.add(parsed.pairKey);
            added++;
            if (added >= 10) break;
          }
          if (added >= 10) break;
        }
        await appendLog(
          token,
          sheetId,
          "sync_gmail",
          start,
          "ok",
          added,
          skipped ? `${skipped} unsupported format skipped` : "",
        );
        touched = "Gmail";
        break;
      }

      case "backup_drive": {
        if (!state.driveOn) throw new Error("Drive disabled");
        const start = now();
        const snapName = `Database snapshot ${day()}`;
        const reports = await listDriveFiles(
          token,
          `'${prov.folders.Reports}' in parents and trashed=false`,
        );
        if (!reports.some((f) => f.name === snapName)) {
          await gJson(
            `https://www.googleapis.com/drive/v3/files/${sheetId}/copy?fields=id`,
            token,
            {
              method: "POST",
              body: JSON.stringify({
                name: snapName,
                parents: [prov.folders.Reports],
              }),
            },
          );
        }
        const startDay = day(-6);
        const appliedWeek = tabs.Applications.filter(
          (a) => a[5] && a[5] >= startDay && a[5] <= day(),
        );
        const summary = [
          `HerCareer AI Weekly Snapshot (${startDay} to ${day()})`,
          `Total listings tracked: ${tabs.Job_Listings.length}`,
          `Applications submitted in last 7 days: ${appliedWeek.length}`,
          ...["Screening", "Interview", "Offer", "Rejected"].map(
            (st) => `${appliedWeek.filter((a) => a[6] === st).length} currently ${st}`,
          ),
        ].join("\n");
        const reportName = `Weekly ${day()}.txt`;
        if (!reports.some((f) => f.name === reportName)) {
          await uploadMultipart(
            token,
            { name: reportName, parents: [prov.folders.Reports] },
            "text/plain",
            Buffer.from(summary, "utf8"),
          );
        }
        await appendLog(token, sheetId, "backup_drive", start, "ok", 1);
        touched = "Drive";
        break;
      }

      case "send_reminder": {
        if (!state.gmailOn || !hasGmailScope(state.scopes)) {
          throw new Error("Gmail not connected");
        }
        const start = now();
        const todayStr = day();
        const dueCount = tabs.Applications.filter(
          (a) =>
            a[7] &&
            a[7] <= todayStr &&
            !["Withdrawn", "Rejected", "Offer"].includes(a[6]),
        ).length;
        const interviewsToday = tabs.Interviews.filter(
          (i) => i[3] === todayStr,
        ).length;
        const newJobs = tabs.Job_Listings.filter((j) => j[12] === "New").length;
        const subject =
          cmd.kind === "weekly"
            ? "HerCareer | Weekly review"
            : "HerCareer | Daily review";
        const body =
          cmd.kind === "weekly"
            ? [
                `Weekly summary ending ${todayStr}`,
                `Tracked jobs: ${tabs.Job_Listings.length}`,
                `Applications recorded: ${tabs.Applications.length}`,
                `Open follow-ups due: ${dueCount}`,
                "Review your dashboard before updating next week's target.",
              ].join("\n")
            : [
                `${newJobs} new jobs to review`,
                `${dueCount} follow-ups due`,
                `${interviewsToday} interviews scheduled today`,
                "Open HerCareer AI to review details before applying.",
              ].join("\n");
        const rawMime = [
          `To: ${state.email}`,
          `From: ${state.email}`,
          `Subject: ${subject}`,
          "Content-Type: text/plain; charset=utf-8",
          "",
          body,
        ].join("\r\n");
        await gJson(
          "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
          token,
          {
            method: "POST",
            body: JSON.stringify({
              raw: Buffer.from(rawMime, "utf8").toString("base64url"),
            }),
          },
        );
        await appendLog(token, sheetId, "send_reminder_" + cmd.kind, start, "ok", 1);
        touched = "Gmail";
        break;
      }

      default:
        throw new Error("Unknown operation");
    }
  }

  const nextIntegrations = await syncIntegrationsTab(
    token,
    sheetId,
    tabs.Integrations,
    state,
    touched,
    nextRev,
  );
  tabs.Integrations = nextIntegrations;
  const freshTabs = await readAllTabs(token, sheetId);
  return {
    data: buildDataFromTabs(freshTabs, state, flags),
    state,
    changed: true,
  };
}
