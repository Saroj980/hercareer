// Single owner. Set OWNER_EMAIL and SCRIPT_SECRET in Script Properties before setup().
const HEADERS = {
  Candidates:
    "candidate_id full_name location phone_private email_private preferred_locations work_modes salary_text profile_verified languages training weekly_goal original_drive_file_id master_doc_file_id",
  Education:
    "education_id candidate_id qualification institution years verification_status",
  Experience:
    "experience_id candidate_id employer job_title location dates responsibilities_verified verification_status position",
  Skills:
    "skill_id candidate_id skill_name proficiency evidence status position",
  Job_Listings:
    "job_id source_name source_url company title location work_mode salary_text description posted_date closing_date collected_at status duplicate_key url_key authenticity_status gmail_message_id",
  Job_Matches:
    "match_id job_id candidate_id evidence_summary strengths gaps suitability_band reviewed_at",
  Applications:
    "application_id job_id candidate_id cv_drive_file_id cover_letter_drive_file_id application_date status follow_up_date notes channel recruiter",
  CV_Versions:
    "cv_version_id candidate_id job_id drive_file_id doc_file_id version_date factuality_reviewed kind",
  Cover_Letters:
    "cover_letter_id candidate_id job_id drive_file_id doc_file_id version_date approved kind",
  Learning_Plan:
    "learning_id candidate_id skill reason resource_url progress_status target_date evidence",
  Interviews:
    "interview_id application_id job_id interview_date interview_time format questions preparation_notes outcome doc_file_id",
  Search_Settings:
    "setting_id candidate_id keyword_group locations work_modes frequency enabled",
  Integrations:
    "integration_id candidate_id provider connection_status scopes_summary connected_at last_sync_at",
  Automation_Logs:
    "log_id task_name started_at completed_at status records_processed error_summary",
};
const FOLDERS = [
  "Master_Profile",
  "Original_CV",
  "Generated_CVs",
  "Cover_Letters",
  "Certificates",
  "Interview_Preparation",
  "Reports",
];
const TEMPLATES = {
  CV: "Generated_CVs",
  Letter: "Cover_Letters",
  Master: "Master_Profile",
  Interview: "Interview_Preparation",
};
const STAGES = [
  "New",
  "Saved",
  "Preparing",
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];
const RULES = {
  "Job_Listings.status": STAGES,
  "Job_Listings.work_mode": ["On-site", "Hybrid", "Remote", "Unspecified"],
  "Job_Listings.authenticity_status": ["reviewed", "unverified"],
  "Applications.status": STAGES.slice(2),
  "Education.verification_status": ["verified", "to_verify"],
  "Experience.verification_status": ["verified", "to_verify"],
  "Skills.status": ["verified", "learning", "to_verify"],
  "Learning_Plan.progress_status": ["To do", "Learning", "Complete"],
  "Integrations.connection_status": ["connected", "disconnected"],
  "Automation_Logs.status": ["ok", "failed", "skipped"],
};
const prop = () => PropertiesService.getScriptProperties();
const get = (k) => prop().getProperty(k) || "";
const set = (k, v) => prop().setProperty(k, String(v));
const now = () => new Date().toISOString();
const today = () =>
  Utilities.formatDate(new Date(), "Asia/Kathmandu", "yyyy-MM-dd");
const uid = () => Utilities.getUuid();
const cols = (t) => (HEADERS[t] + " created_at updated_at").split(" ");
const owner = () => get("OWNER_EMAIL").trim().toLowerCase();
const allowed = (k) => get("ON_" + k) === "yes";
const mailReady = () => get("MAIL_ENABLED") === "yes";
const safe = (s) => (/^[\s]*[=+\-@']/.test(String(s)) ? "'" + s : String(s));
const folder = (k) => DriveApp.getFolderById(get("DIR_" + k));
let sheetCache = null;
function db() {
  if (!sheetCache) sheetCache = SpreadsheetApp.openById(get("DB"));
  return sheetCache;
}
function tab(t) {
  return db().getSheetByName(t);
}
function guarded(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}
function setup() {
  return guarded(function () {
    if (
      !owner() ||
      owner() !== Session.getEffectiveUser().getEmail().toLowerCase() ||
      get("SCRIPT_SECRET").length < 32
    )
      throw Error("Use the designated owner account and configure properties.");
    if (!get("DIR_root"))
      set("DIR_root", DriveApp.createFolder("HerCareer_AI").getId());
    for (const n of FOLDERS)
      if (!get("DIR_" + n))
        set("DIR_" + n, folder("root").createFolder(n).getId());
    if (!get("DB")) {
      const ss = SpreadsheetApp.create("HerCareer_AI_Database");
      set("DB", ss.getId());
      DriveApp.getFileById(ss.getId()).moveTo(folder("root"));
      ss.getSheets()[0].setName("Candidates");
    }
    db().setSpreadsheetTimeZone("Asia/Kathmandu");
    for (const t of Object.keys(HEADERS)) {
      const s = tab(t) || db().insertSheet(t),
        h = cols(t);
      if (
        s.getLastRow() &&
        s.getRange(1, 1, 1, h.length).getDisplayValues()[0].join("|") !==
          h.join("|")
      )
        throw Error("Header mismatch in " + t);
      s.getRange(1, 1, 1, h.length)
        .setValues([h])
        .setBackground("#503e9e")
        .setFontColor("#ffffff")
        .setFontWeight("bold");
      s.setFrozenRows(1);
      s.setColumnWidths(1, h.length, 165);
      s.getRange(2, 1, s.getMaxRows() - 1, h.length).setNumberFormat("@");
      h.forEach((key, i) => {
        const v = RULES[t + "." + key];
        if (v)
          s.getRange(2, i + 1, s.getMaxRows() - 1).setDataValidation(
            SpreadsheetApp.newDataValidation()
              .requireValueInList(v, true)
              .setAllowInvalid(false)
              .build(),
          );
      });
    }
    for (const kind of Object.keys(TEMPLATES)) {
      if (get("TPL_" + kind)) continue;
      const doc = DocumentApp.create("Template " + kind);
      doc.getBody().setText("{{CONTENT}}");
      doc.saveAndClose();
      DriveApp.getFileById(doc.getId()).moveTo(folder("Master_Profile"));
      set("TPL_" + kind, doc.getId());
    }
    if (!get("REV")) set("REV", "0");
    const root = folder("root");
    if (
      root.getSharingAccess() !== DriveApp.Access.PRIVATE ||
      root.getEditors().length ||
      root.getViewers().length
    )
      throw Error("Check root privacy");
    if (!rows("Search_Settings").length)
      put("Search_Settings", [
        "search",
        "owner",
        "Customer support, CRM, operations, administration, helpdesk",
        "Kathmandu, Nepal",
        "On-site, Remote",
        "daily",
        "no",
      ]);
    for (const key of ["Sheets", "Drive", "Gmail"]) syncConnection(key);
  });
}
function rows(t) {
  const s = tab(t),
    n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, cols(t).length).getDisplayValues() : [];
}
function put(t, values, all) {
  const s = tab(t),
    list = all || rows(t),
    i = list.findIndex((r) => r[0] === values[0]),
    time = now();
  if (values.length !== cols(t).length - 2) throw Error("Column mismatch " + t);
  const full = values
    .concat([i < 0 ? time : list[i][values.length], time])
    .map(safe);
  s.getRange(i < 0 ? list.length + 2 : i + 2, 1, 1, full.length)
    .setNumberFormat("@")
    .setValues([full]);
}
function replaceRows(t, values) {
  const s = tab(t),
    old = rows(t),
    times = new Map(old.map((r) => [r[0], r[r.length - 2]])),
    time = now();
  if (values.length)
    s.getRange(2, 1, values.length, cols(t).length)
      .setNumberFormat("@")
      .setValues(
        values.map((r) => r.concat([times.get(r[0]) || time, time]).map(safe)),
      );
  if (old.length > values.length)
    s.getRange(
      values.length + 2,
      1,
      old.length - values.length,
      cols(t).length,
    ).clearContent();
}
function logRun(task, start, status, count, err) {
  tab("Automation_Logs").appendRow([
    uid(),
    task,
    start,
    now(),
    status,
    count,
    err || "",
    start,
    now(),
  ]);
}
function syncConnection(k) {
  const scopes = {
    Sheets: "Private workspace records",
    Drive: "Documents, PDF and backups",
    Gmail: "Labelled alerts and owner reminders",
  };
  put("Integrations", [
    k,
    "owner",
    k,
    allowed(k) ? "connected" : "disconnected",
    scopes[k],
    get("CONNECTED_" + k),
    get("LAST_" + k),
  ]);
}
function connect(k, on) {
  if (
    !["Drive", "Sheets", "Gmail"].includes(k) ||
    (on &&
      ((k !== "Sheets" && !allowed("Sheets")) ||
        (k === "Gmail" && !mailReady())))
  )
    throw Error("Disabled");
  if (k === "Sheets" && !on) {
    connect("Drive", false);
    connect("Gmail", false);
  }
  set("ON_" + k, on ? "yes" : "no");
  if (on) set("CONNECTED_" + k, now());
  syncConnection(k);
  if (k === "Gmail") {
    const search = rows("Search_Settings")[0];
    if (search) {
      search[6] = on ? "yes" : "no";
      put("Search_Settings", search.slice(0, 7));
    }
  }
}
function readProfile() {
  const r = rows("Candidates")[0];
  if (!r) return null;
  const e = rows("Education")[0] || [];
  return {
    name: r[1],
    city: r[2],
    phone: r[3],
    email: r[4],
    places: r[5],
    modes: r[6],
    salary: r[7],
    verified: r[8] === "yes",
    languages: r[9],
    training: r[10],
    goal: Number(r[11]) || 5,
    education: e[2] || "",
    school: e[3] || "",
    years: e[4] || "",
    history: rows("Experience")
      .sort((a, b) => a[8] - b[8])
      .map((x) => ({
        employer: x[2],
        title: x[3],
        place: x[4],
        dates: x[5],
        facts: x[6],
      })),
    skills: rows("Skills")
      .filter((x) => x[5] !== "learning")
      .sort((a, b) => a[6] - b[6])
      .map((x) => x[2])
      .join(", "),
  };
}
function writeProfile(p) {
  const flag = p.verified ? "verified" : "to_verify",
    old = rows("Candidates")[0] || [],
    candidate = [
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
      p.goal,
      old[12] || "",
      old[13] || "",
    ];
  put("Candidates", candidate);
  put("Education", ["degree", "owner", p.education, p.school, p.years, flag]);
  const exp = rows("Experience"),
    skills = rows("Skills");
  replaceRows(
    "Experience",
    p.history.map((h, i) => [
      (exp.find(
        (x) => x[2] === h.employer && x[3] === h.title && x[8] === String(i),
      ) || [])[0] || uid(),
      "owner",
      h.employer,
      h.title,
      h.place,
      h.dates,
      h.facts,
      flag,
      i,
    ]),
  );
  replaceRows(
    "Skills",
    [
      ...new Set(
        p.skills
          .split(/[,;\n]/)
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ].map((s, i) => [
      (skills.find((x) => x[2] === s) || [])[0] || uid(),
      "owner",
      s,
      "",
      "Profile",
      flag,
      i,
    ]),
  );
  const search = rows("Search_Settings")[0];
  if (search)
    put("Search_Settings", [
      search[0],
      "owner",
      search[2],
      p.places,
      p.modes,
      search[5],
      search[6],
    ]);
  if (p.verified) {
    candidate[8] = "yes";
    put("Candidates", candidate);
  }
  // A profile change invalidates cached assessments. The UI always recomputes them.
  replaceRows("Job_Matches", []);
}
function readJobs() {
  const apps = new Map(rows("Applications").map((x) => [x[1], x])),
    prep = new Map(rows("Interviews").map((x) => [x[2], x]));
  return rows("Job_Listings")
    .reverse()
    .map((x) => {
      const a = apps.get(x[0]) || [],
        i = prep.get(x[0]) || [];
      return {
        id: x[0],
        source: x[1],
        url: x[2],
        company: x[3],
        title: x[4],
        location: x[5],
        mode: x[6],
        salary: x[7],
        description: x[8],
        posted: x[9],
        closes: x[10],
        collected: x[11].slice(0, 10),
        stage: x[12],
        checked: x[15] === "reviewed",
        emailId: x[16],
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
}
function versions() {
  return ["CV_Versions", "Cover_Letters"]
    .flatMap((t) =>
      rows(t).map((x) => ({
        id: x[0],
        jobId: x[2],
        pdf: x[3],
        doc: x[4],
        date: x[5],
        kind: x[7],
      })),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}
function writeJob(cmd) {
  const j = cmd.value,
    existing = rows("Job_Listings"),
    old = existing.find((x) => x[0] === j.id);
  if (
    existing.some(
      (x) => x[0] !== j.id && (x[13] === cmd.pairKey || x[14] === cmd.urlKey),
    )
  )
    throw Error("duplicate");
  const application = "app-" + j.id;
  if (STAGES.indexOf(j.stage) >= 2) {
    const prior = rows("Applications").find((x) => x[1] === j.id) || [],
      files = versions().filter((f) => f.jobId === j.id);
    const ref = (n, k) =>
      prior[n] || (files.find((f) => f.kind === k) || {}).pdf || "";
    put("Applications", [
      application,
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
  const entry = rows("Interviews").find((x) => x[2] === j.id) || [];
  if (entry.length || j.interview || j.practice || j.outcome)
    put("Interviews", [
      "prep-" + j.id,
      STAGES.indexOf(j.stage) >= 2 ? application : "",
      j.id,
      j.interview,
      j.time,
      j.format,
      "Role, difficult request, skills gap",
      j.practice,
      j.outcome,
      entry[9] || "",
    ]);
  if (cmd.match) {
    const m = cmd.match;
    put("Job_Matches", [
      "fit-" + j.id,
      j.id,
      "owner",
      m.evidence,
      m.strengths.join(", "),
      m.gaps.join(", "),
      m.band,
      now(),
    ]);
  }
  put(
    "Job_Listings",
    [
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
      old ? old[11] : today(),
      j.stage,
      cmd.pairKey,
      cmd.urlKey,
      j.checked ? "reviewed" : "unverified",
      old ? old[16] : j.emailId,
    ],
    existing,
  );
}
function state() {
  const out = {
    revision: get("REV"),
    connections: {},
    last: {},
    mailReady: mailReady(),
    profile: null,
    jobs: [],
    tasks: [],
    files: [],
  };
  for (const key of ["Drive", "Sheets", "Gmail"]) {
    out.connections[key] = allowed(key);
    out.last[key] = get("LAST_" + key);
  }
  if (!allowed("Sheets")) return out;
  out.profile = readProfile();
  out.jobs = readJobs();
  out.files = versions();
  out.tasks = rows("Learning_Plan").map((r) => ({
    id: r[0],
    name: r[2],
    why: r[3],
    resource: r[4],
    progress: r[5],
    due: r[6],
    evidence: r[7],
  }));
  out.last.Sheets = now();
  set("LAST_Sheets", out.last.Sheets);
  return out;
}
function createDocument(a) {
  if (!allowed("Drive")) throw Error("Drive disabled");
  const kind = a.type === "upload" ? "Original" : a.kind,
    name = kind + " " + a.requestId;
  let docId = "",
    pdfId = "";
  const dest = folder(kind === "Original" ? "Original_CV" : TEMPLATES[kind]);
  const find = (n) => {
    const it = dest.getFilesByName(n);
    return it.hasNext() ? it.next() : null;
  };
  if (kind !== "Original") {
    const file =
      find(name) ||
      DriveApp.getFileById(get("TPL_" + kind)).makeCopy(name, dest);
    const doc = DocumentApp.openById(file.getId()),
      body = doc.getBody();
    body
      .setMarginTop(42)
      .setMarginBottom(42)
      .setMarginLeft(48)
      .setMarginRight(48);
    const paras = body.getParagraphs(),
      idx = paras.findIndex((p) => p.getText() === "{{CONTENT}}");
    if (idx >= 0) {
      const lines = a.content.split("\n");
      lines.forEach((line, n) => {
        const p =
          n === 0
            ? paras[idx].setText(line)
            : body.insertParagraph(idx + n, line);
        p.setSpacingAfter(3).setLineSpacing(1.05);
        if (line) {
          const heading =
            /^(SUMMARY|EXPERIENCE|EDUCATION|TRAINING|SKILLS|LANGUAGES|MASTER PROFILE)$/.test(
              line,
            );
          p.editAsText()
            .setFontFamily("Arial")
            .setFontSize(n === 0 ? 16 : 11)
            .setBold(!n || heading);
        }
      });
    } else if (!body.getText().includes(a.content.split("\n")[0]))
      throw Error("Template missing content marker");
    doc.saveAndClose();
    docId = file.getId();
    pdfId = (
      find(name + ".pdf") ||
      dest.createFile(file.getAs(MimeType.PDF).setName(name + ".pdf"))
    ).getId();
  } else {
    pdfId = (
      find(name + ".pdf") ||
      dest.createFile(
        Utilities.newBlob(
          Utilities.base64Decode(a.bytes),
          MimeType.PDF,
          name + ".pdf",
        ),
      )
    ).getId();
  }
  const jobId = a.jobId || "master";
  put(kind === "Letter" ? "Cover_Letters" : "CV_Versions", [
    a.requestId,
    "owner",
    jobId,
    pdfId,
    docId,
    now(),
    kind === "Original" ? "no" : "yes",
    kind,
  ]);
  if (kind === "Master" || kind === "Original") {
    const row = rows("Candidates")[0] || [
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
      5,
      "",
      "",
    ];
    row[kind === "Master" ? 13 : 12] = docId || pdfId;
    put("Candidates", row.slice(0, 14));
  }
  if (kind === "Interview") {
    const r = rows("Interviews").find((x) => x[2] === jobId);
    if (r) {
      r[9] = docId;
      put("Interviews", r.slice(0, 10));
    }
  }
  set("LAST_Drive", now());
  syncConnection("Drive");
}
function execute(a) {
  if (a.type === "read") return state();
  if (a.type === "status")
    return {
      tables: db().getSheets().length,
      activeTriggers: ScriptApp.getProjectTriggers().map((x) =>
        x.getHandlerFunction(),
      ),
      lastRuns: rows("Automation_Logs")
        .slice(-8)
        .map((r) => [r[1], r[3], r[4], r[5]]),
    };
  if (a.requestId === get("DONE")) return state();
  if (a.revision !== get("REV")) throw Error("conflict");
  if (a.type === "connect") connect(a.service, a.on);
  else {
    if (!allowed("Sheets")) throw Error("Disabled");
    switch (a.type) {
      case "profile":
        writeProfile(a.value);
        break;
      case "job":
        writeJob(a);
        break;
      case "task": {
        const t = a.value;
        put("Learning_Plan", [
          t.id,
          "owner",
          t.name,
          t.why,
          t.resource,
          t.progress,
          t.due,
          t.evidence,
        ]);
        break;
      }
      case "document":
      case "upload":
        createDocument(a);
        break;
      default:
        throw Error("Unknown operation");
    }
  }
  SpreadsheetApp.flush();
  prop().setProperties({ REV: uid(), DONE: a.requestId });
  return state();
}
function authenticate(body) {
  const secret = get("SCRIPT_SECRET");
  if (
    secret.length < 32 ||
    typeof body.packet !== "string" ||
    typeof body.mac !== "string"
  )
    throw Error("Invalid");
  const sig = Utilities.base64Encode(
    Utilities.computeHmacSha256Signature(
      body.packet,
      secret,
      Utilities.Charset.UTF_8,
    ),
  );
  let diff = sig.length ^ body.mac.length;
  for (let i = 0; i < sig.length; i++)
    diff |= sig.charCodeAt(i) ^ body.mac.charCodeAt(i);
  if (diff) throw Error("Invalid");
  const p = JSON.parse(body.packet);
  if (
    !owner() ||
    p.owner !== owner() ||
    !Number.isFinite(p.at) ||
    Math.abs(Date.now() - p.at) > 90000 ||
    !/^[\w-]{42,45}$/.test(p.nonce)
  )
    throw Error("Invalid");
  return p;
}
function doPost(e) {
  const json = (o) =>
    ContentService.createTextOutput(JSON.stringify(o)).setMimeType(
      ContentService.MimeType.JSON,
    );
  try {
    const p = authenticate(JSON.parse(e.postData.contents));
    return guarded(function () {
      const cache = CacheService.getScriptCache();
      if (cache.get(p.nonce)) throw Error("Replay");
      cache.put(p.nonce, "1", 200);
      return json({ ok: true, data: execute(p.command) });
    });
  } catch (e) {
    return json({
      ok: false,
      error: e.message === "conflict" ? "conflict" : "unavailable",
    });
  }
}
