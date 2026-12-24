import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  prepareDraft,
  buildBookmarkletHref,
  attachBookmarkletHref,
} from "../lib/local";
import { Button } from "./ui/button";
import {
  day,
  dateLabel,
  caution,
  type Job,
  type Task,
  type Profile,
  type CVTrack,
  tracks,
  newJob,
  sourceFor,
  modes,
  states,
  submitted,
  blank,
  parseQuickJobImport,
  freeLearningResources,
  prioritySkillsGuide,
  trendingSearchLinks,
} from "../lib/model";
import {
  assess,
  questions,
  generate,
  manual,
  fingerprint,
  trackMeta,
  factualityChecklist,
  atsKeywordsSummary,
  prepareDocumentExport,
} from "../lib/match";
import type { Controls } from "./workspace";
import {
  Pencil,
  Plus,
  Copy,
  Printer,
  Check,
  FileText,
  Mail,
} from "lucide-react";
export function Outside({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  return /^https:\/\/[^\s]+$/i.test(url) ? (
    <a className="link" target="_blank" rel="noopener noreferrer" href={url}>
      {children}
    </a>
  ) : null;
}
const field = (
  label: string,
  value: string,
  set: (s: string) => void,
  type = "text",
  required = false,
  placeholder = "",
) => (
  <label key={label}>
    {label}
    {required ? " *" : ""}
    {type === "area" ? (
      <textarea
        required={required}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
      />
    ) : (
      <input
        required={required}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
      />
    )}
  </label>
);
function choose<T extends string>(
  label: string,
  items: readonly T[],
  value: T,
  set: (s: T) => void,
) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value as T)}>
        {items.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}
const box = (label: string, value: boolean, set: (b: boolean) => void) => (
  <label key={label} className="check">
    <input
      type="checkbox"
      checked={value}
      onChange={(e) => set(e.target.checked)}
    />
    {label}
  </label>
);
const copy = async (text: string, c: Controls) => {
  try {
    await navigator.clipboard.writeText(text);
    c.report("Copied. Review the text before sharing.");
  } catch {
    c.report("Select the text and use your device’s Copy command.");
  }
};
function pickJob(c: Controls, id: string, set: (s: string) => void) {
  return c.data.jobs.length ? (
    <label>
      Choose a vacancy
      <select value={id} onChange={(e) => set(e.target.value)}>
        {c.data.jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.title} · {j.company}
          </option>
        ))}
      </select>
    </label>
  ) : (
    <p>Add a vacancy to prepare a tailored document or interview.</p>
  );
}
export function JobForm({
  c,
  initial,
  prefill,
  done,
}: {
  c: Controls;
  initial?: Job;
  prefill?: Partial<Job>;
  done: (j: Job) => void;
}) {
  const [j, set] = useState<Job>(() => {
    if (initial) return initial;
    if (prefill) {
      const base = newJob();
      return {
        ...base,
        ...prefill,
        source: prefill.source || (prefill.url ? sourceFor(prefill.url) : base.source),
        checked: false,
      };
    }
    return newJob();
  });
  const [pasteText, setPasteText] = useState("");
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractNote, setExtractNote] = useState("");
  const f = (label: string, k: keyof Job, t = "text", req = false, ph = "") =>
    field(
      label,
      String(j[k]),
      (v) => set({ ...j, [k]: v, checked: false }),
      t,
      req,
      ph,
    );
  async function fetchFromUrl() {
    if (!j.url || extractBusy) return;
    setExtractBusy(true);
    setExtractNote("");
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract_url", url: j.url }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setExtractNote(json.message || "Could not fetch URL.");
      } else if (json.blockedReason) {
        setExtractNote(json.blockedReason);
      } else if (json.fields) {
        set({
          ...j,
          ...json.fields,
          title: json.fields.title || j.title,
          company: json.fields.company || j.company,
          location: json.fields.location || j.location,
          description: json.fields.description || j.description,
          source: json.fields.source || j.source || sourceFor(j.url),
          checked: false,
        });
        c.report(
          `Extracted fields (${json.method}). Verify dates, salary, and details before saving.`,
        );
      }
    } catch {
      setExtractNote("Could not reach URL extractor.");
    } finally {
      setExtractBusy(false);
    }
  }
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const value = { ...j, source: j.source || sourceFor(j.url) };
        if (await c.save({ type: "job", value })) done(value);
      }}
    >
      <p className="muted">
        {c.demo ? "Practice only. Use fictional details. " : ""}Paste the
        original link and the full description. Leave unknown dates and salary
        blank.
      </p>
      {!initial && (
        <details>
          <summary>Quick paste from alert email or job text</summary>
          <div className="stack">
            <textarea
              aria-label="Paste vacancy text"
              rows={4}
              placeholder={
                "Title: Customer Support Executive\nCompany: ...\nLocation: Kathmandu\nURL: https://...\nDescription..."
              }
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="wrap">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const parsed = parseQuickJobImport(pasteText);
                  set({ ...j, ...parsed, checked: false });
                  c.report(
                    "Fields pre-filled. Review link, dates, and description.",
                  );
                }}
              >
                Fill fields from text
              </Button>
              {!c.demo && !c.offline && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={extractBusy || pasteText.trim().length < 10}
                  onClick={async () => {
                    setExtractBusy(true);
                    setExtractNote("");
                    try {
                      const r = await fetch("/api/agent", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "extract_text",
                          text: pasteText.trim(),
                        }),
                      });
                      const json = await r.json().catch(() => ({}));
                      if (!r.ok || !json.fields) {
                        setExtractNote(
                          json.message || "Could not extract from text.",
                        );
                      } else {
                        set({
                          ...j,
                          ...json.fields,
                          title: json.fields.title || j.title,
                          company: json.fields.company || j.company,
                          location: json.fields.location || j.location,
                          url: json.fields.url || j.url,
                          description: json.fields.description || j.description,
                          checked: false,
                        });
                        c.report(
                          `Extracted fields (${json.method}). Verify link, dates, and description before saving.`,
                        );
                      }
                    } catch {
                      setExtractNote("Could not reach AI text extractor.");
                    } finally {
                      setExtractBusy(false);
                    }
                  }}
                >
                  {extractBusy
                    ? "Extracting…"
                    : "Fill with AI (Facebook / Portal post)"}
                </Button>
              )}
            </div>
          </div>
        </details>
      )}
      {f("Original link", "url", "url", true, "https://…")}
      {!c.demo && !c.offline && (
        <div className="wrap">
          <Button
            type="button"
            variant="outline"
            disabled={extractBusy || !/^https:\/\//i.test(j.url)}
            onClick={fetchFromUrl}
          >
            {extractBusy ? "Reading public link…" : "Fetch details from URL"}
          </Button>
          {extractNote && <small className="notice">{extractNote}</small>}
        </div>
      )}
      <div className="pair">
        {f("Job title", "title", "text", true)}
        {f("Company", "company", "text", true)}
        {f("Location", "location")}
        {choose("Work mode", modes, j.mode, (v) =>
          set({ ...j, mode: v, checked: false }),
        )}
        {f("Salary as listed", "salary")}
        {f("Source", "source")}
        {f("Posted", "posted", "date")}
        {f("Closing date", "closes", "date")}
      </div>
      {f("Job description", "description", "area", true)}
      {box(
        "I checked the employer, dates and official application route.",
        j.checked,
        (v) => set({ ...j, checked: v }),
      )}
      <Button type="submit">{initial ? "Save changes" : "Add to jobs"}</Button>
    </form>
  );
}
export function Details({
  c,
  j,
  edit,
  track,
}: {
  c: Controls;
  j: Job;
  edit: () => void;
  track: () => void;
}) {
  const a = assess(j, c.data.profile),
    kw = atsKeywordsSummary(j, c.data.profile),
    flag = caution(j);
  return (
    <div className="stack">
      <div>
        <h2>{j.title}</h2>
        <p>
          {j.company} · {j.location} · {j.mode}
        </p>
        <p>
          {j.salary || "Pay undisclosed"} ·{" "}
          {j.closes ? "Closes " + dateLabel(j.closes) : "Deadline unknown"}
        </p>
      </div>
      <div className="between">
        <span className="chip sand">{flag}</span>
        <button className="link" onClick={edit}>
          <Pencil />
          Edit job
        </button>
        {!j.id.startsWith("example-") ? (
          <Outside url={j.url}>Original vacancy</Outside>
        ) : (
          <small>Fictional vacancy</small>
        )}
      </div>
      <small>
        {j.source} · Added {j.collected} {j.posted && " · Posted " + j.posted}
      </small>
      {flag !== "Reviewed" && (
        <div className="notice">
          Confirm the vacancy independently before sharing details. Never pay a
          recruitment fee or send a verification code.
        </div>
      )}
      <details>
        <summary>Job description</summary>
        <p className="pre">{j.description}</p>
      </details>
      <div className="between">
        <h3>How you match</h3>
        <span className="chip">{a.band}</span>
      </div>
      <small>
        Evidence-based comparison against your confirmed profile (demonstrated,
        transferable, learnable, or missing essential). Check every requirement
        against the original.
      </small>
      <div className="inset stack">
        <small>
          <strong>ATS keyword coverage:</strong> {kw.coverageNote}
        </small>
        {kw.matched.length > 0 && (
          <small>
            <strong>Matched keywords:</strong> {kw.matched.join(", ")}
          </small>
        )}
        {kw.missing.length > 0 && (
          <small>
            <strong>Missing keywords (keep off CV unless genuine):</strong>{" "}
            {kw.missing.join(", ")}
          </small>
        )}
      </div>
      {!a.items.length && (
        <p>No recognized criteria. Review the full description manually.</p>
      )}
      {a.items.map((i) => (
        <div className="evidence" key={i.name}>
          <div>
            <b>{i.name}</b> · {i.priority} ·{" "}
            <span className="chip">{i.category}</span>
            <small>{i.evidence || "No confirmed evidence"}</small>
          </div>
          {i.evidence ? (
            <Check />
          ) : (
            <button
              className="link"
              onClick={async () => {
                if (
                  !c.data.tasks.some((t) => t.name === i.name) &&
                  !(await c.save({
                    type: "task",
                    value: {
                      id: crypto.randomUUID(),
                      name: i.name,
                      why:
                        "Check the requirement for " +
                        j.company +
                        " before applying.",
                      resource: "",
                      due: day(3),
                      progress: "To do",
                      evidence: "",
                    },
                  }))
                )
                  return;
                c.go("Learning plan");
              }}
            >
              Add to plan
            </button>
          )}
        </div>
      ))}
      <h3>Check before applying</h3>
      <ul>
        {[...a.checks, ...a.preferences].map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      <div className="wrap">
        <Button onClick={() => c.go("CV studio", j)}>
          <FileText />
          Tailor CV
        </Button>
        <Button variant="outline" onClick={() => c.go("Cover letters", j)}>
          <Mail />
          Cover letter
        </Button>
        <Button variant="outline" onClick={track}>
          Track application
        </Button>
      </div>
    </div>
  );
}
export function Track({
  c,
  j,
  detail,
}: {
  c: Controls;
  j: Job;
  detail: () => void;
}) {
  const [v, set] = useState<Job>({
    ...j,
    stage: ["New", "Saved"].includes(j.stage) ? "Preparing" : j.stage,
  });
  const f = (label: string, k: keyof Job, type = "text") =>
    field(label, String(v[k]), (s) => set({ ...v, [k]: s }), type);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await c.save({ type: "job", value: v })) c.go("Applications");
      }}
    >
      <button type="button" className="link" onClick={detail}>
        {j.title} · {j.company}
      </button>
      <p>
        This only updates your records. Review and submit the application
        yourself on the official site.
      </p>
      {choose("Status", states.slice(2), v.stage, (s) =>
        set({
          ...v,
          stage: s,
          applied: s === "Preparing" ? "" : v.applied || day(),
        }),
      )}
      <div className="pair">
        {submitted(v) && f("Date submitted", "applied", "date")}
        {f("Follow-up", "follow", "date")}
        {f("Application channel", "channel")}
        {f("Recruiter", "contact")}
        {f("Interview date", "interview", "date")}
        {f("Kathmandu time", "time", "time")}
        {f("Interview format", "format")}
        {f("Outcome", "outcome")}
      </div>
      {f("Notes and document versions used", "notes", "area")}
      <Files c={c} id={j.id} />
      <Button>Save status</Button>
      <button
        type="button"
        className="link"
        onClick={() => c.go("Interview coach", j)}
      >
        Prepare for interview
      </button>
    </form>
  );
}
function Files({ c, id }: { c: Controls; id: string }) {
  return (
    <>
      {c.data.files
        .filter((f) => f.jobId === id)
        .map((f) => (
          <div key={f.id} className="wrap">
            <small>
              {f.kind} · {f.date.slice(0, 16).replace("T", " ")} UTC
            </small>
            {f.doc && (
              <Outside
                url={"https://docs.google.com/document/d/" + f.doc + "/edit"}
              >
                Edit document
              </Outside>
            )}
            {f.pdf && (
              <Outside
                url={"https://drive.google.com/file/d/" + f.pdf + "/view"}
              >
                View PDF
              </Outside>
            )}
          </div>
        ))}
    </>
  );
}
export function ProfileForm({ c }: { c: Controls }) {
  const [p, set] = useState(c.data.profile);
  const [showPreview, setShowPreview] = useState(false);
  function change(x: Partial<Profile>) {
    set({ ...p, ...x, verified: false });
  }
  const f = (label: string, k: keyof Profile, t = "text") =>
    field(label, String(p[k] ?? ""), (v) => change({ [k]: v }), t);
  const degreeAmbiguous =
    /(?:bim\s*[\/?]\s*bca|bca\s*[\/?]\s*bim|unconfirmed|verify|\?)/i.test(
      p.education,
    );
  function downloadTemplate() {
    const template = JSON.stringify(
      {
        ...blank,
        education: "Bachelor of Information Management (BIM)",
        languages: "Nepali - Native; English - Professional Working Proficiency",
        places: "Kathmandu, Nepal",
        modes: "On-site, Hybrid, Remote",
        salary: "NPR 20,000 - 30,000",
        history: [
          {
            employer: "",
            title: "",
            place: "",
            dates: "",
            facts: "",
          },
        ],
      },
      null,
      2,
    );
    const blob = new Blob([template], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "HerCareer_Master_Profile_Template.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <>
      <div className="between">
        <h1>My profile</h1>
        <span className="chip">
          {p.verified ? "Confirmed" : "Needs review"}
        </span>
      </div>
      <p>
        {c.demo ? "Practice with fictional details only. " : ""}Only confirm
        facts you can stand behind. Keep skills you’re learning in the separate
        Learning Skills box or Learning Plan — never claim them as completed on
        your CV.
      </p>
      <div className="notice">
        <strong>Factuality check before confirming:</strong> Verify exact degree
        name (e.g., BIM vs BCA), English spoken/written comfort, post-Nov 2025
        employment updates, salary/hybrid flexibility, and any genuine
        measurable outcomes (without guessing figures).
      </div>
      {degreeAmbiguous && (
        <div className="notice" role="alert">
          Please confirm your exact degree title (for example, Bachelor of
          Information Management (BIM) vs BCA) before marking your profile
          confirmed.
        </div>
      )}
      <form
        className="card pad stack"
        onSubmit={async (e) => {
          e.preventDefault();
          await c.save({ type: "profile", value: p });
        }}
      >
        {!c.demo && (
          <div className="inset stack">
            <label>
              Load a prepared profile (optional)
              <small>
                Choose your profile JSON file. This fills the form. Review before
                saving.
              </small>
              <input
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    if (f.size > 250000) throw Error();
                    set(prepareDraft(await f.text()));
                    c.report(
                      "Profile loaded for review. Check the details and save below.",
                    );
                  } catch {
                    c.report(
                      "Select a valid HerCareer profile file. Use Open backup for a whole workspace.",
                    );
                  }
                }}
              />
            </label>
            <div className="wrap">
              <Button type="button" variant="outline" onClick={downloadTemplate}>
                Download Master Profile template
              </Button>
            </div>
          </div>
        )}
        <h2>Personal details</h2>
        <div className="pair">
          {f("Full name", "name")}
          {f("City and country", "city")}
          {f("Email", "email", "email")}
          {f("Phone", "phone", "tel")}
        </div>
        <h2>Education and skills</h2>
        <div className="pair">
          {f("Exact degree on certificate", "education")}
          {f("Institution and location", "school")}
          {f("Years attended", "years")}
          {f("Training and certificates", "training")}
          {f("Languages and proficiency", "languages")}
        </div>
        {f("Verified skills and tools, separated by commas", "skills", "area")}
        {f(
          "Skills currently learning (kept off CVs until verified)",
          "learningSkills",
          "area",
        )}
        <h2>Work experience</h2>
        {p.history.map((w, i) => (
          <div className="stack inset" key={i}>
            <div className="pair">
              {(["employer", "title", "place", "dates", "facts"] as const).map(
                (k, n) =>
                  field(
                    [
                      "Employer",
                      "Official title",
                      "Location",
                      "Month and year range",
                      "Responsibilities, tools and genuine results, one per line",
                    ][n],
                    w[k],
                    (v) =>
                      change({
                        history: p.history.map((r, m) =>
                          m === i ? { ...w, [k]: v } : r,
                        ),
                      }),
                    n === 4 ? "area" : "text",
                  ),
              )}
            </div>
            <button
              type="button"
              className="link"
              onClick={() =>
                change({ history: p.history.filter((_, m) => m !== i) })
              }
            >
              Remove this role
            </button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            change({
              history: [
                ...p.history,
                { title: "", employer: "", dates: "", place: "", facts: "" },
              ],
            })
          }
        >
          <Plus />
          Add role
        </Button>
        <h2>Search preferences</h2>
        <div className="pair">
          {f("Locations", "places")}
          {f("Work modes", "modes")}
          {f("Preferred monthly salary", "salary")}
          {field(
            "Weekly application goal",
            String(p.goal),
            (s) => set({ ...p, goal: +s }),
            "number",
          )}
        </div>
        {box(
          "I have checked my exact degree, contacts, dates, titles, responsibilities and verified skills.",
          p.verified,
          (verified) => set({ ...p, verified }),
        )}
        <div className="wrap">
          <Button>Save profile</Button>
          {c.data.profile.verified && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPreview(!showPreview)}
            >
              {showPreview ? "Hide Master Profile preview" : "Preview Master Profile"}
            </Button>
          )}
        </div>
      </form>
      {showPreview && c.data.profile.verified && (
        <article className="card pad stack">
          <h2>Master Candidate Profile (Source of Truth)</h2>
          <div className="paper approved">{generate("Master", c.data.profile)}</div>
        </article>
      )}
      {!c.demo && !c.offline && (
        <article className="card pad stack">
          <h2>Private documents in Google Drive</h2>
          <div className="pair">
            <label>
              Original CV in PDF format, up to 2.5 MB
              <input
                type="file"
                accept="application/pdf"
                disabled={!c.data.connections.Drive}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2500000 || file.type !== "application/pdf")
                    return c.report("Choose a PDF under 2.5 MB.");
                  const reader = new FileReader();
                  reader.onload = () =>
                    c.save({
                      type: "upload",
                      kind: "Original",
                      filename: file.name,
                      bytes: String(reader.result).split(",")[1],
                    });
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <label>
              Upload Certificate (PDF, up to 2.5 MB)
              <input
                type="file"
                accept="application/pdf"
                disabled={!c.data.connections.Drive}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2500000 || file.type !== "application/pdf")
                    return c.report("Choose a PDF under 2.5 MB.");
                  const reader = new FileReader();
                  reader.onload = () =>
                    c.save({
                      type: "upload",
                      kind: "Certificate",
                      filename: file.name,
                      bytes: String(reader.result).split(",")[1],
                    });
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          </div>
          <Button
            disabled={
              !c.data.profile.verified ||
              !c.data.connections.Drive ||
              JSON.stringify(p) !== JSON.stringify(c.data.profile)
            }
            onClick={() =>
              c.save({
                type: "document",
                kind: "Master",
                jobId: "master",
                approved: true,
                fingerprint: fingerprint(generate("Master", p)),
              })
            }
          >
            Create confirmed master document
          </Button>
          <Files c={c} id="master" />
          <Files c={c} id="certificate" />
        </article>
      )}
    </>
  );
}
export function Studio({
  c,
  kind,
  initial,
}: {
  c: Controls;
  kind: "CV" | "Letter";
  initial?: Job;
}) {
  const [mode, setMode] = useState<"job" | "base">("job");
  const [id, set] = useState(initial?.id || c.data.jobs[0]?.id || "");
  const [track, setTrack] = useState<CVTrack>("auto");
  const [baseTrack, setBaseTrack] = useState<Exclude<CVTrack, "auto">>(
    "customer_success",
  );
  const [checks, mark] = useState([false, false, false]);
  const [show, toggle] = useState(false);
  const [aiDraft, setAiDraft] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [localTailored, setLocalTailored] = useState<
    Record<
      string,
      {
        cv: string;
        coverLetter: string;
        factualityNotes: string[];
        track: string;
      }
    >
  >({});
  const [tailorBusy, setTailorBusy] = useState(false);

  const isBase = kind === "CV" && mode === "base";
  const j = isBase ? undefined : c.data.jobs.find((x) => x.id === id);
  const p = c.data.profile;
  const entry =
    j && !isBase ? (c.tailoredByJob?.[j.id] ?? localTailored[j.id]) : undefined;
  const activeTrack: CVTrack = isBase
    ? baseTrack
    : kind === "Letter" && entry?.track && tracks.includes(entry.track as CVTrack)
      ? (entry.track as CVTrack)
      : track;
  const docJobId = isBase ? "base-" + baseTrack : id;
  const baseText = generate(kind, p, j, activeTrack);
  const tailoredCv = entry?.cv || "";
  const tailoredLetter = entry?.coverLetter || "";
  const tailorNotes = entry?.factualityNotes || [];
  const aiCustom = kind === "CV" ? tailoredCv : tailoredLetter;
  const isCustom = !isBase && aiCustom.trim().length > 0;
  const text = prepareDocumentExport(isCustom ? aiCustom : baseText, isCustom);
  const ok =
    checks.every(Boolean) &&
    !!text &&
    (isBase || (!!j && caution(j) === "Reviewed"));
  const brief = j ? assess(j, p) : null;
  const kw = j ? atsKeywordsSummary(j, p) : null;
  const factChecks = factualityChecklist(p, j);

  function updateTailored(
    next: {
      cv: string;
      coverLetter: string;
      factualityNotes: string[];
      track: string;
    } | null,
  ) {
    if (!j) return;
    if (c.setTailored) {
      c.setTailored(j.id, next);
    } else {
      setLocalTailored((prev) => {
        if (!next) {
          const copyMap = { ...prev };
          delete copyMap[j.id];
          return copyMap;
        }
        return { ...prev, [j.id]: next };
      });
    }
  }

  async function tailorWithGemini() {
    if (!j || tailorBusy) return;
    setTailorBusy(true);
    try {
      const r = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: j.id,
          mode: "tailor",
          track: activeTrack,
        }),
      });
      const json = await r.json();
      if (!r.ok || !json.tailored) {
        c.report(json.message || "Could not tailor CV with Gemini.");
      } else {
        updateTailored({
          cv: json.tailored.cv || "",
          coverLetter: json.tailored.coverLetter || "",
          factualityNotes: Array.isArray(json.tailored.factualityNotes)
            ? json.tailored.factualityNotes
            : [],
          track: activeTrack,
        });
        mark([false, false, false]);
        c.report(
          "Tailored CV & cover letter ready. Review edits and checkboxes before saving to Drive.",
        );
      }
    } catch {
      c.report("Could not reach AI tailoring endpoint.");
    } finally {
      setTailorBusy(false);
    }
  }

  async function draftWithGemini() {
    if (!j || aiBusy) return;
    setAiBusy(true);
    try {
      const r = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: j.id }),
      });
      const json = await r.json();
      if (!r.ok || !json.text) {
        c.report(json.message || "Could not generate AI draft.");
      } else {
        setAiDraft(json.text);
        c.report("AI draft ready below. Verify every fact before using.");
      }
    } catch {
      c.report("Could not reach AI adapter.");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <>
      <h1>{kind === "CV" ? "CV studio" : "Cover letters"}</h1>
      <div className="card pad stack">
        {kind === "CV" && (
          <div className="wrap">
            <Button
              type="button"
              variant={mode === "job" ? "default" : "outline"}
              onClick={() => {
                setMode("job");
                mark([false, false, false]);
              }}
            >
              Tailor to vacancy
            </Button>
            <Button
              type="button"
              variant={mode === "base" ? "default" : "outline"}
              onClick={() => {
                setMode("base");
                mark([false, false, false]);
              }}
            >
              3 Base CV directions
            </Button>
          </div>
        )}
        {isBase ? (
          <label>
            Select Base CV Direction
            <select
              value={baseTrack}
              onChange={(e) => {
                setBaseTrack(e.target.value as Exclude<CVTrack, "auto">);
                mark([false, false, false]);
              }}
            >
              {(
                ["customer_success", "operations_admin", "junior_it"] as const
              ).map((t) => (
                <option key={t} value={t}>
                  {trackMeta[t].label}
                </option>
              ))}
            </select>
            <small>{trackMeta[baseTrack].note}</small>
          </label>
        ) : (
          <div className="pair">
            {pickJob(c, id, (s) => {
              set(s);
              mark([false, false, false]);
              toggle(false);
              setAiDraft("");
            })}
            {kind === "CV" && (
              <label>
                CV emphasis
                <select
                  value={track}
                  onChange={(e) => {
                    const nextTrack = e.target.value as CVTrack;
                    setTrack(nextTrack);
                    mark([false, false, false]);
                    if (entry && entry.track !== nextTrack) {
                      updateTailored(null);
                    }
                  }}
                >
                  {tracks.map((t) => (
                    <option key={t} value={t}>
                      {trackMeta[t].label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {!text && (
          <p>
            Confirm your education, employment and skills in{" "}
            <button className="link" onClick={() => c.go("My profile")}>
              My profile
            </button>{" "}
            to generate a draft.
          </p>
        )}
        {text && (
          <>
            <div className="between">
              <h2>
                {isBase
                  ? trackMeta[baseTrack].title
                  : kind === "CV"
                    ? "Tailored CV"
                    : "Cover letter"}
              </h2>
              <span className="chip">
                {c.demo
                  ? "Sample draft"
                  : ok
                    ? "Reviewed"
                    : isCustom
                      ? "AI tailored"
                      : "Draft"}
              </span>
            </div>
            {j && !isBase && c.data.aiReady && !c.demo && !c.offline && (
              <div className="wrap">
                <Button
                  type="button"
                  disabled={tailorBusy}
                  onClick={tailorWithGemini}
                >
                  {tailorBusy
                    ? "Tailoring CV & Cover Letter…"
                    : "Tailor CV & Cover Letter with Gemini (Maximize Requirements)"}
                </Button>
                {isCustom && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      updateTailored(null);
                      mark([false, false, false]);
                    }}
                  >
                    Reset to deterministic template
                  </Button>
                )}
              </div>
            )}
            {j && kw && (
              <div className="inset stack">
                <small>
                  <strong>ATS keyword coverage:</strong> {kw.coverageNote}
                </small>
                {kw.matched.length > 0 && (
                  <small>
                    <strong>Matched keywords:</strong> {kw.matched.join(", ")}
                  </small>
                )}
                {kw.missing.length > 0 && (
                  <small>
                    <strong>Missing keywords:</strong> {kw.missing.join(", ")}
                  </small>
                )}
              </div>
            )}
            {tailorNotes.length > 0 && isCustom && (
              <div className="notice stack">
                <strong>Factuality & gap notes from Gemini</strong>
                <ul>
                  {tailorNotes.map((n, idx) => (
                    <li key={idx}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
            {j && brief && (
              <details>
                <summary>
                  Vacancy analysis, match evidence & factuality checklist
                </summary>
                <div className="stack">
                  <p>
                    <strong>Suitability:</strong> {brief.band} ·{" "}
                    <Outside url={j.url}>Original vacancy</Outside>
                  </p>
                  <p>
                    <strong>Demonstrated / Transferable / Gaps:</strong>
                  </p>
                  <ul>
                    {brief.items.map((item) => (
                      <li key={item.name}>
                        <b>{item.name}</b> ({item.priority}) —{" "}
                        <strong>{item.category}</strong>
                        {item.evidence ? ` · ${item.evidence}` : ""}
                      </li>
                    ))}
                  </ul>
                  <p>
                    <strong>Factuality checklist:</strong>
                  </p>
                  <ul>
                    {factChecks.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
            {isCustom && (
              <details open className="inset">
                <summary>
                  Edit tailored {kind === "CV" ? "CV" : "cover letter"} (verified
                  Master Profile facts only)
                </summary>
                <div className="stack">
                  <textarea
                    aria-label={`Edit tailored ${kind === "CV" ? "CV" : "cover letter"}`}
                    rows={14}
                    value={aiCustom}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (entry) {
                        updateTailored({
                          ...entry,
                          ...(kind === "CV"
                            ? { cv: val }
                            : { coverLetter: val }),
                        });
                      }
                      mark([false, false, false]);
                    }}
                  />
                </div>
              </details>
            )}
            <div className={ok ? "paper approved" : "paper"}>
              {c.demo && (
                <div>
                  FICTIONAL SAMPLE · PRACTICE ONLY
                  <br />
                  <br />
                </div>
              )}
              {text}
            </div>
            <h3>Review before export</h3>
            {[
              "The degree, contact details, dates and job titles are correct.",
              "The wording, skills and results are truthful. I checked the layout.",
              isBase
                ? "No unverified tools or learning skills are claimed. I approve this base CV."
                : "I checked the employer, closing date and application route. I approve this version.",
            ].map((s, i) =>
              box(s, checks[i], (v) =>
                mark(checks.map((b, k) => (i === k ? v : b))),
              ),
            )}
            {j && caution(j) !== "Reviewed" && (
              <div className="notice stack">
                <p>
                  Recheck this listing and its dates against the{" "}
                  <Outside url={j.url}>original vacancy</Outside> before
                  export.
                </p>
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      c.save({ type: "job", value: { ...j, checked: true } })
                    }
                  >
                    Mark original link & dates reviewed
                  </Button>
                </div>
              </div>
            )}
            <div className="wrap">
              <Button disabled={!ok} onClick={() => window.print()}>
                <Printer />
                Print or save PDF
              </Button>
              {!c.demo && !c.offline && (
                <Button
                  disabled={!ok || !c.data.connections.Drive}
                  onClick={() =>
                    c.save({
                      type: "document",
                      kind,
                      jobId: docJobId,
                      track: activeTrack,
                      approved: true,
                      fingerprint: fingerprint(text),
                      customContent: isCustom ? text : undefined,
                    })
                  }
                >
                  Save Doc and PDF to Drive
                </Button>
              )}
              <Button
                variant="outline"
                disabled={!ok}
                onClick={() =>
                  copy((c.demo ? "FICTIONAL SAMPLE\n" : "") + text, c)
                }
              >
                <Copy />
                Copy
              </Button>
              {j && (
                <button
                  className="link"
                  onClick={() =>
                    c.go(kind === "CV" ? "Cover letters" : "CV studio", j)
                  }
                >
                  {kind === "CV" ? "Prepare cover letter" : "Prepare CV"}
                </button>
              )}
            </div>
            <Files c={c} id={docJobId} />
            {j && (
              <details
                open={show}
                onToggle={(e) => toggle(e.currentTarget.open)}
              >
                <summary>AI tailoring assistant (manual or optional API)</summary>
                <p>
                  No paid AI API is required. Copy this redacted prompt into free
                  ChatGPT or Gemini web chat, or use the optional Gemini API
                  button if configured in Settings. Verify every word against
                  your Master Profile.
                </p>
                {c.data.aiReady && !c.demo && !c.offline && (
                  <div className="wrap">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={aiBusy}
                      onClick={draftWithGemini}
                    >
                      {aiBusy ? "Drafting…" : "Draft A–H brief with Gemini"}
                    </Button>
                  </div>
                )}
                {aiDraft && (
                  <div className="inset stack">
                    <strong>AI draft (review carefully before use)</strong>
                    <p className="pre">{aiDraft}</p>
                  </div>
                )}
                <textarea
                  aria-label="Prompt"
                  rows={10}
                  readOnly
                  value={manual.prepare(j, p)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => copy(manual.prepare(j, p), c)}
                >
                  Copy prompt
                </Button>
              </details>
            )}
          </>
        )}
      </div>
      {c.data.files.length > 0 && (
        <article className="card pad stack">
          <h2>Saved Document Library</h2>
          {c.data.files.map((f) => {
            const job = c.data.jobs.find((x) => x.id === f.jobId);
            const label = job
              ? `${job.title} · ${job.company}`
              : f.jobId.startsWith("base-")
                ? `Base CV · ${f.jobId.slice(5).replace("_", " ")}`
                : f.jobId;
            return (
              <div className="evidence" key={f.id}>
                <div>
                  <b>{f.kind}</b> · {label}
                  <small>{f.date.slice(0, 16).replace("T", " ")} UTC</small>
                </div>
                <div className="wrap">
                  {f.doc && (
                    <Outside
                      url={`https://docs.google.com/document/d/${f.doc}/edit`}
                    >
                      Google Doc
                    </Outside>
                  )}
                  {f.pdf && (
                    <Outside
                      url={`https://drive.google.com/file/d/${f.pdf}/view`}
                    >
                      PDF
                    </Outside>
                  )}
                </div>
              </div>
            );
          })}
        </article>
      )}
    </>
  );
}
export function Coach({ c, initial }: { c: Controls; initial?: Job }) {
  const [id, set] = useState(initial?.id || c.data.jobs[0]?.id || ""),
    [notes, edit] = useState((initial || c.data.jobs[0])?.practice || "");
  const j = c.data.jobs.find((x) => x.id === id);
  return (
    <>
      <h1>Interview coach</h1>
      <article className="card pad stack">
        {pickJob(c, id, (v) => {
          set(v);
          edit(c.data.jobs.find((t) => t.id === v)?.practice || "");
        })}
        {j && (
          <>
            {questions(j, c.data.profile).map(([q, a]) => (
              <div className="inset" key={q}>
                <h3>{q}</h3>
                <p>{a}</p>
              </div>
            ))}
            {field("Practice notes and feedback", notes, edit, "area")}
            <Button
              onClick={() =>
                c.save({ type: "job", value: { ...j, practice: notes } })
              }
            >
              Save practice notes
            </Button>
            {!c.demo && !c.offline && (
              <Button
                disabled={!c.data.connections.Drive || j.practice !== notes}
                onClick={() =>
                  c.save({
                    type: "document",
                    kind: "Interview",
                    jobId: id,
                    approved: true,
                    fingerprint: fingerprint(
                      generate("Interview", c.data.profile, j),
                    ),
                  })
                }
              >
                Save preparation document
              </Button>
            )}
            <Files c={c} id={id} />
          </>
        )}
      </article>
    </>
  );
}
export function Learning({ c }: { c: Controls }) {
  const [v, set] = useState<Task | null>(null);
  return (
    <>
      <div className="between">
        <h1>Learning plan</h1>
        <Button
          variant="outline"
          onClick={() =>
            set({
              id: crypto.randomUUID(),
              name: "",
              why: "",
              resource: "",
              due: "",
              progress: "To do",
              evidence: "",
            })
          }
        >
          <Plus />
          Add task
        </Button>
      </div>
      <p>
        Practice alongside applications. Completion here never adds a skill to
        your CV.
      </p>
      {v && (
        <form
          className="card pad stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await c.save({ type: "task", value: v })) set(null);
          }}
        >
          {field(
            "Skill or task",
            v.name,
            (s) => set({ ...v, name: s }),
            "text",
            true,
          )}
          {field("Reason", v.why, (s) => set({ ...v, why: s }))}
          {field(
            "Resource link",
            v.resource,
            (s) => set({ ...v, resource: s }),
            "url",
          )}
          <div className="pair">
            {field("Target date", v.due, (s) => set({ ...v, due: s }), "date")}
            {choose(
              "Progress",
              ["To do", "Learning", "Complete"] as const,
              v.progress,
              (s) => set({ ...v, progress: s }),
            )}
          </div>
          {field(
            "What you practiced",
            v.evidence,
            (s) => set({ ...v, evidence: s }),
            "area",
          )}
          <div className="row">
            <Button>Save task</Button>
            <button type="button" onClick={() => set(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {c.data.tasks.map((t) => (
        <article className="card pad stack" key={t.id}>
          <div className="between">
            <h2>{t.name}</h2>
            <span className="chip">{t.progress}</span>
          </div>
          <p>{t.why}</p>
          {t.evidence && <p>{t.evidence}</p>}
          <div className="between">
            <small>{dateLabel(t.due)}</small>
            {t.resource && <Outside url={t.resource}>Open resource</Outside>}
            <button className="link" onClick={() => set(t)}>
              Update
            </button>
          </div>
        </article>
      ))}
      <div className="card pad stack">
        <h3>Practice project (IT / Customer Support Ticket Log)</h3>
        <p>
          Create a simulated support ticket log with 15–20 fictional sample
          cases recording priority, customer issue, troubleshooting steps,
          resolution and status. Clearly label it as practice work, not paid
          employment.
        </p>
        <div className="wrap">
          {freeLearningResources.map((res) => (
            <Outside key={res.url} url={res.url}>
              {res.name}
            </Outside>
          ))}
        </div>
      </div>
      <article className="card pad stack">
        <h3>Recommended Nepal-market priority skills</h3>
        <p className="muted">
          Add any missing priority skill to your Learning Plan with one click.
        </p>
        {prioritySkillsGuide.map((item) => {
          const exists = c.data.tasks.some((t) => t.name === item.skill);
          return (
            <div className="evidence" key={item.skill}>
              <div>
                <b>{item.skill}</b> · {item.priority}
                <small>{item.why}</small>
              </div>
              {exists ? (
                <Check />
              ) : (
                <button
                  className="link"
                  onClick={() =>
                    c.save({
                      type: "task",
                      value: {
                        id: crypto.randomUUID(),
                        name: item.skill,
                        why: item.why,
                        resource: item.url,
                        due: day(7),
                        progress: "To do",
                        evidence: "",
                      },
                    })
                  }
                >
                  Add to plan
                </button>
              )}
            </div>
          );
        })}
      </article>
    </>
  );
}
export function Connections({ c, reset }: { c: Controls; reset: () => void }) {
  const d = c.data;
  const [tgToken, setTgToken] = useState("");
  const [tgChat, setTgChat] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [auxBusy, setAuxBusy] = useState(false);

  if (c.offline)
    return (
      <>
        <h1>Settings</h1>
        <article className="card pad stack">
          <h2>Local workspace</h2>
          <p>
            Personal details and job records stay in memory. Save a private
            backup before closing the page. Use Open backup next time and
            reconfirm your details.
          </p>
          <p>
            Google connections, file uploads and email reminders are unavailable
            in this copy. Use Print or save PDF after reviewing a CV or letter.
            External job links open in your browser.
          </p>
          <button className="link" onClick={() => c.go("My profile")}>
            Review profile and preferences
          </button>
        </article>
      </>
    );

  const oauthMode = !c.demo && d.setupMode !== "script";
  const hasWorkspaceAuth =
    oauthMode && (d.connections.Sheets || d.connections.Drive || !!d.driveLinks?.sheet);

  async function saveAux(payload: Record<string, unknown>, okMsg: string) {
    setAuxBusy(true);
    try {
      const r = await fetch("/api/integrations/aux", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        c.report(json.message || "Could not update optional setting.");
      } else {
        setTgToken("");
        setTgChat("");
        setGeminiKey("");
        c.applyData({
          ...d,
          aiReady:
            typeof json.aiReady === "boolean" ? json.aiReady : d.aiReady,
          telegramReady:
            typeof json.telegramReady === "boolean"
              ? json.telegramReady
              : d.telegramReady,
        });
        c.report(okMsg);
      }
    } catch {
      c.report("Network error while saving optional setting.");
    } finally {
      setAuxBusy(false);
    }
  }

  async function revokeAll() {
    setAuxBusy(true);
    try {
      await fetch("/api/auth/revoke", { method: "POST" });
      location.reload();
    } catch {
      c.report("Could not revoke token. Manage permissions in Google Account.");
      setAuxBusy(false);
    }
  }

  return (
    <>
      <h1>Settings</h1>
      <p>
        {c.demo
          ? "Connections are off in practice mode. Changes stay in this tab."
          : "Your files, spreadsheet, and folders live in your own Google account. You control access, sync, and revocation directly from here."}
      </p>

      {oauthMode && (
        <article className="card pad stack">
          <div className="between">
            <h2>One-click Google Drive & Sheets Setup</h2>
            <span className={"chip " + (d.driveLinks?.sheet ? "mint" : "")}>
              {d.driveLinks?.sheet ? "Workspace Ready" : "Not Set Up"}
            </span>
          </div>
          <p>
            Automatically creates your private <strong>HerCareer_AI</strong>{" "}
            Drive folder (7 subfolders), 4 Google Docs templates, and{" "}
            <strong>HerCareer_AI_Database</strong> Google Sheet (14 tabs) in
            your Google account using least-privilege <code>drive.file</code>{" "}
            access (only files created by HerCareer AI).
          </p>
          <div className="wrap">
            {!hasWorkspaceAuth ? (
              <a className="primary" href="/api/auth/connect?service=workspace">
                Connect & Auto-Setup Drive & Sheets
              </a>
            ) : (
              <Button
                type="button"
                onClick={() => c.save({ type: "setup_workspace" })}
              >
                Verify / Repair Folders & Sheet
              </Button>
            )}
            {d.driveLinks?.root && (
              <Outside url={d.driveLinks.root}>Open HerCareer_AI Drive Folder</Outside>
            )}
            {d.driveLinks?.sheet && (
              <Outside url={d.driveLinks.sheet}>Open HerCareer_AI_Database Sheet</Outside>
            )}
          </div>
        </article>
      )}

      {(["Sheets", "Drive", "Gmail"] as const).map((k, i) => {
        const on = d.connections[k];
        const ready =
          !c.demo &&
          !c.offline &&
          (k === "Sheets"
            ? d.setupMode === "script" || hasWorkspaceAuth
            : d.connections.Sheets && (k !== "Gmail" || d.mailReady));
        return (
          <article className="card pad stack" key={k}>
            <div className="between">
              <h2>
                {i < 2 ? "Google " : ""}
                {k}
              </h2>
              <span className={"chip " + (on ? "mint" : "")}>
                {on ? "Connected" : "Disconnected"}
              </span>
            </div>
            <p>
              {
                [
                  "Read and update your private job, match, application, and profile records in HerCareer_AI_Database. Disconnecting pauses all services.",
                  "Upload original CVs & certificates, create editable Google Docs, export PDFs, and save Drive snapshots.",
                  "Read [HerCareer] Job emails under the JOB_ALERTS label and send review reminders only to your own address. Google grants broad mailbox read access.",
                ][i]
              }
            </p>
            <div className="between">
              <small>
                Last sync ·{" "}
                {d.last[k]
                  ? new Date(d.last[k]).toLocaleString("en-GB", {
                      timeZone: "Asia/Kathmandu",
                    })
                  : "Never"}
              </small>
              <div className="wrap">
                {k === "Gmail" && oauthMode && !d.mailReady && (
                  <a
                    className="outlinebtn"
                    href="/api/auth/connect?service=gmail"
                  >
                    Authorize Gmail & JOB_ALERTS
                  </a>
                )}
                {k === "Gmail" && on && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => c.save({ type: "sync_gmail" })}
                    >
                      Sync JOB_ALERTS now
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        c.save({ type: "send_reminder", kind: "daily" })
                      }
                    >
                      Send daily reminder
                    </Button>
                  </>
                )}
                {k === "Drive" && on && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => c.save({ type: "backup_drive" })}
                  >
                    Backup snapshot to Reports/
                  </Button>
                )}
                {ready && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      c.save({ type: "connect", service: k, on: !on })
                    }
                  >
                    {on ? "Disconnect" : d.last[k] ? "Reconnect" : "Connect"}
                  </Button>
                )}
              </div>
            </div>
            {!ready && !c.demo && !c.offline && (
              <small>
                {k === "Sheets"
                  ? "Use One-click Google Drive & Sheets Setup above first."
                  : !d.connections.Sheets
                    ? "Connect Sheets first."
                    : "Authorize Gmail above to create the JOB_ALERTS label."}
              </small>
            )}
          </article>
        );
      })}

      {!c.demo && (
        <article className="card pad stack">
          <div className="between">
            <h2>Google AI Studio (Gemini Free Tier)</h2>
            <span className={"chip " + (d.aiReady ? "mint" : "")}>
              {d.aiReady ? "Configured" : "Not Configured"}
            </span>
          </div>
          <p className="muted">
            Create a free API key at{" "}
            <Outside url="https://aistudio.google.com/apikey">
              Google AI Studio
            </Outside>{" "}
            and paste it below (stored encrypted server-side only, never in
            browser storage or Google Sheets). Enables real-time Gemini job
            discovery, public URL extraction, and A–H CV/cover letter drafting.
            Manual prompts always work without a key.
          </p>
          <div className="pair">
            <label>
              Gemini API Key
              <input
                type="password"
                placeholder={
                  d.aiReady ? "Stored encrypted (enter to replace)" : "AIza..."
                }
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
              />
            </label>
          </div>
          <div className="wrap">
            <Button
              type="button"
              variant="outline"
              disabled={auxBusy || !geminiKey.trim()}
              onClick={() =>
                saveAux(
                  { action: "save", geminiKey },
                  "Gemini API key saved encrypted server-side.",
                )
              }
            >
              Save Gemini Key
            </Button>
            {d.aiReady && (
              <Button
                type="button"
                variant="outline"
                disabled={auxBusy}
                onClick={async () => {
                  setAuxBusy(true);
                  try {
                    const r = await fetch("/api/agent", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "test_gemini" }),
                    });
                    const json = await r.json().catch(() => ({}));
                    c.report(
                      r.ok
                        ? "Gemini API Studio key verified and working!"
                        : json.message || "Gemini key test failed.",
                    );
                  } catch {
                    c.report("Could not reach Gemini test endpoint.");
                  } finally {
                    setAuxBusy(false);
                  }
                }}
              >
                Test Gemini Key
              </Button>
            )}
          </div>
        </article>
      )}

      {!c.demo && (
        <article className="card pad stack">
          <div className="between">
            <h2>Telegram Notifications (Optional)</h2>
            <span className={"chip " + (d.telegramReady ? "mint" : "")}>
              {d.telegramReady ? "Configured" : "Off"}
            </span>
          </div>
          <p className="muted">
            Optional reminder alerts via your own free Telegram Bot. Stored
            encrypted server-side, never in Google Sheets.
          </p>
          <div className="pair">
            <label>
              Telegram Bot Token
              <input
                type="password"
                placeholder="123456:ABC..."
                value={tgToken}
                onChange={(e) => setTgToken(e.target.value)}
              />
            </label>
            <label>
              Telegram Chat ID
              <input
                type="text"
                placeholder="Your chat ID"
                value={tgChat}
                onChange={(e) => setTgChat(e.target.value)}
              />
            </label>
          </div>
          <div className="wrap">
            <Button
              type="button"
              variant="outline"
              disabled={auxBusy || !tgToken.trim() || !tgChat.trim()}
              onClick={() =>
                saveAux(
                  {
                    action: "save",
                    telegramToken: tgToken,
                    telegramChatId: tgChat,
                  },
                  "Telegram settings saved.",
                )
              }
            >
              Save Telegram
            </Button>
            {d.telegramReady && (
              <Button
                type="button"
                variant="outline"
                disabled={auxBusy}
                onClick={() =>
                  saveAux(
                    { action: "test_telegram" },
                    "Test Telegram message sent!",
                  )
                }
              >
                Send test message
              </Button>
            )}
            {(d.telegramReady || d.aiReady) && (
              <Button
                type="button"
                variant="outline"
                disabled={auxBusy}
                onClick={() =>
                  saveAux(
                    { action: "clear" },
                    "Cleared optional server-side keys.",
                  )
                }
              >
                Clear optional keys
              </Button>
            )}
          </div>
        </article>
      )}

      {d.logs && d.logs.length > 0 && (
        <details>
          <summary>Recent sync & automation logs ({d.logs.length})</summary>
          <div className="stack">
            {d.logs.map((l) => (
              <small key={l.id}>
                {l.at.slice(0, 16).replace("T", " ")} · <b>{l.task}</b> ·{" "}
                {l.status} ({l.count} records) {l.error ? `· ${l.error}` : ""}
              </small>
            ))}
          </div>
        </details>
      )}

      {c.demo ? (
        <Button variant="outline" onClick={reset}>
          Reset practice workspace
        </Button>
      ) : (
        <div className="wrap">
          {hasWorkspaceAuth && (
            <Button
              type="button"
              variant="outline"
              disabled={auxBusy}
              onClick={revokeAll}
            >
              Disconnect & Revoke Google Token
            </Button>
          )}
          <Outside url="https://myaccount.google.com/connections">
            Manage Google permissions
          </Outside>
        </div>
      )}
    </>
  );
}

export function AgentPanel({ c }: { c: Controls }) {
  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    if (typeof window !== "undefined") {
      attachBookmarkletHref(bookmarkletRef.current, window.location.origin);
    }
  }, []);
  const [query, setQuery] = useState(
    "Customer Support Executive, CRM Executive, Operations Assistant Kathmandu",
  );
  const [publicUrl, setPublicUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [sourcesList, setSourcesList] = useState<
    { title: string; url: string }[]
  >([]);

  async function runSearch() {
    if (busy) return;
    setBusy(true);
    setStatusNote("");
    setSourcesList([]);
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "search_jobs",
          query,
          autoSave: c.data.connections.Sheets,
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatusNote(json.message || "Gemini job scan failed.");
      } else {
        if (json.data) c.applyData(json.data);
        if (Array.isArray(json.groundingSources)) {
          setSourcesList(json.groundingSources);
        }
        const msg = c.data.connections.Sheets
          ? `Added ${json.added || 0} new job leads to your dashboard (${json.skipped || 0} duplicates/invalid skipped). Open each job to verify its original link and deadline before generating CVs.`
          : `Found ${json.discovered?.length || 0} leads. Connect Google Sheets in Settings to auto-save them.`;
        setStatusNote(msg);
        c.report(msg);
      }
    } catch {
      setStatusNote("Could not reach Gemini AI Agent.");
    } finally {
      setBusy(false);
    }
  }

  const [feedUrl, setFeedUrl] = useState("https://www.lftechnology.com/careers");
  const [postText, setPostText] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [sourceReport, setSourceReport] = useState<
    { name: string; count: number; note?: string }[]
  >([]);

  async function scanAllSources() {
    if (busy) return;
    setBusy(true);
    setStatusNote("");
    setSourceReport([]);
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan_all",
          autoSave: c.data.connections.Sheets,
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatusNote(json.message || "Batch scan failed.");
      } else {
        if (json.data) c.applyData(json.data);
        if (Array.isArray(json.sourceReport)) setSourceReport(json.sourceReport);
        const msg = c.data.connections.Sheets
          ? `Batch scan added ${json.added || 0} new top-ranked jobs (${json.skipped || 0} duplicates skipped). Review before exporting CVs.`
          : `Found ${json.discovered?.length || 0} matching jobs. Connect Sheets in Settings to save them.`;
        setStatusNote(msg);
        c.report(msg);
      }
    } catch {
      setStatusNote("Could not reach batch scanner.");
    } finally {
      setBusy(false);
    }
  }

  async function extractAndAddPost() {
    if (busy || postText.trim().length < 10) return;
    setBusy(true);
    setStatusNote("");
    try {
      const combined = postUrl.trim()
        ? `${postText.trim()}\nURL: ${postUrl.trim()}`
        : postText.trim();
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract_text", text: combined }),
      });
      const json = await r.json().catch(() => ({}));
      const f = json.fields;
      if (!r.ok || !f) {
        setStatusNote(json.message || "Could not extract from pasted text.");
      } else if (f.title && f.company && f.description && (f.url || postUrl.trim())) {
        const job: Job = {
          ...newJob(),
          ...f,
          url: f.url || postUrl.trim(),
          checked: false,
          stage: "New",
        };
        if (await c.save({ type: "job", value: job })) {
          setPostText("");
          setPostUrl("");
          setStatusNote(
            `Added "${job.title}" at ${job.company}. Open it to review details and tailor your CV.`,
          );
        }
      } else {
        setStatusNote(
          "Extracted text, but a valid https:// post/job URL, title, and company are required. Add the post link or use Add job.",
        );
      }
    } catch {
      setStatusNote("Could not reach AI text extractor.");
    } finally {
      setBusy(false);
    }
  }

  async function scanCareerFeed() {
    if (busy || !feedUrl.trim()) return;
    setBusy(true);
    setStatusNote("");
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan_feed",
          url: feedUrl.trim(),
          autoSave: c.data.connections.Sheets,
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatusNote(json.message || "Could not scan career page.");
      } else if (json.blockedReason) {
        setStatusNote(json.blockedReason);
      } else {
        if (json.data) c.applyData(json.data);
        const msg = c.data.connections.Sheets
          ? `Added ${json.added || 0} new jobs from that page (${json.skipped || 0} duplicates skipped). Review each listing before exporting CVs.`
          : `Found ${json.discovered?.length || 0} jobs. Connect Sheets in Settings to save them.`;
        setStatusNote(msg);
        c.report(msg);
      }
    } catch {
      setStatusNote("Could not reach feed scanner.");
    } finally {
      setBusy(false);
    }
  }

  async function importPublicUrl() {
    if (busy || !publicUrl.trim()) return;
    setBusy(true);
    setStatusNote("");
    try {
      const r = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract_url", url: publicUrl.trim() }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatusNote(json.message || "Could not extract URL.");
      } else if (json.blockedReason) {
        setStatusNote(json.blockedReason);
      } else if (json.fields?.title && json.fields?.company && json.fields?.description) {
        const job: Job = {
          ...newJob(),
          ...json.fields,
          url: publicUrl.trim(),
          checked: false,
          stage: "New",
        };
        if (await c.save({ type: "job", value: job })) {
          setPublicUrl("");
          setStatusNote(
            `Imported "${job.title}" at ${job.company}. Open it to review the original link and dates.`,
          );
        }
      } else {
        setStatusNote(
          "Could not extract full title/company/description from that page. Use Add job → Quick paste instead.",
        );
      }
    } catch {
      setStatusNote("Could not reach URL extractor.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card pad stack">
      <div className="between">
        <h2>Gemini AI Discovery Agent</h2>
        <span className={"chip " + (c.data.aiReady ? "mint" : "sand")}>
          {c.data.aiReady ? "AI Studio Ready" : "Needs Gemini Key"}
        </span>
      </div>
      <p className="muted">
        Extracts publicly accessible Nepal job listings using free-tier Gemini
        or RSS/JSON-LD. Every imported listing starts <strong>Unverified</strong>{" "}
        so you can check the original link and deadline before tailoring a CV.
      </p>

      {!c.data.aiReady && (
        <div className="notice">
          Add your free{" "}
          <Outside url="https://aistudio.google.com/apikey">
            Google AI Studio
          </Outside>{" "}
          key in{" "}
          <button onClick={() => c.go("Settings")}>Settings</button> to enable
          Gemini HTML extraction and CV drafting (RSS & JSON-LD work without a
          key).
        </div>
      )}

      <div className="stack inset">
        <h3>1-Click Facebook & Portal Clipper (Bookmarklet)</h3>
        <p className="muted">
          Drag this button to your browser bookmarks bar. When viewing any
          Facebook group/company post, Merojob, or LinkedIn vacancy, click it to
          extract and pre-fill the job here (survives Google sign-in if your
          session expired).
        </p>
        <div className="wrap">
          <Button asChild>
            <a
              ref={bookmarkletRef}
              href="#clip-bookmarklet"
              onClick={(e) => {
                e.preventDefault();
                c.report(
                  "Drag this link to your bookmarks bar, or use Copy Bookmarklet Code.",
                );
              }}
            >
              Clip to HerCareer
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (typeof window !== "undefined") {
                void copy(buildBookmarkletHref(window.location.origin), c);
              }
            }}
          >
            Copy Bookmarklet Code
          </Button>
        </div>
      </div>

      <div className="stack inset">
        <h3>1. Scan All Public Sources at Once (Free Tier)</h3>
        <p className="muted">
          Scans Nepal-eligible remote boards (Remotive, Himalayas) plus public
          Kathmandu career pages (Leapfrog, F1Soft, WorldLink, Vianet,
          Deerwalk) in one click.
        </p>
        <div className="wrap">
          <Button type="button" disabled={busy} onClick={scanAllSources}>
            {busy
              ? "Scanning all public sources…"
              : "Scan All Public Sources"}
          </Button>
        </div>
        {sourceReport.length > 0 && (
          <div className="wrap">
            {sourceReport.map((s) => (
              <span
                key={s.name}
                className={"chip " + (s.count > 0 ? "mint" : "")}
                title={s.note || ""}
              >
                {s.name}: {s.count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="stack inset">
        <h3>2. Paste Facebook Hiring Post or Portal Text (Free Tier AI)</h3>
        <label>
          Post or job URL (https://...)
          <input
            type="url"
            placeholder="https://www.facebook.com/... or https://merojob.com/..."
            value={postUrl}
            onChange={(e) => setPostUrl(e.target.value)}
          />
        </label>
        <label>
          Paste messy Facebook post or portal text
          <textarea
            rows={4}
            placeholder="Paste the hiring post text here..."
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
          />
        </label>
        <div className="wrap">
          <Button
            type="button"
            variant="outline"
            disabled={busy || postText.trim().length < 10}
            onClick={extractAndAddPost}
          >
            {busy ? "Extracting…" : "Extract & Add Job"}
          </Button>
        </div>
      </div>

      <div className="stack inset">
        <h3>3. Scan a single public career page or RSS feed</h3>
        <div className="wrap">
          {[
            ["Leapfrog", "https://www.lftechnology.com/careers"],
            ["F1Soft", "https://career.f1soft.com/"],
            ["WorldLink", "https://worldlink.com.np/career/"],
            ["Vianet", "https://www.vianet.com.np/vacancy/"],
            ["Deerwalk", "https://deerwalk.com/careers"],
          ].map(([label, u]) => (
            <Button
              key={label}
              type="button"
              variant="outline"
              onClick={() => setFeedUrl(u)}
            >
              {label}
            </Button>
          ))}
        </div>
        <label>
          Public career page or RSS URL
          <input
            type="url"
            placeholder="https://..."
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
          />
        </label>
        <div className="wrap">
          <Button
            type="button"
            disabled={busy || !/^https:\/\//i.test(feedUrl.trim())}
            onClick={scanCareerFeed}
          >
            {busy ? "Scanning public page…" : "Scan Career Page / RSS"}
          </Button>
        </div>
      </div>

      <div className="stack inset">
        <h3>4. Auto-import a single public job URL (Free Tier)</h3>
        <div className="pair">
          <label>
            Public vacancy URL
            <input
              type="url"
              placeholder="https://..."
              value={publicUrl}
              onChange={(e) => setPublicUrl(e.target.value)}
            />
          </label>
        </div>
        <div className="wrap">
          <Button
            type="button"
            variant="outline"
            disabled={busy || !/^https:\/\//i.test(publicUrl.trim())}
            onClick={importPublicUrl}
          >
            {busy ? "Reading link…" : "Fetch & Add Job"}
          </Button>
        </div>
      </div>

      <div className="stack inset">
        <h3>5. Google Search Grounding (Requires Billing-Enabled AI Studio Key)</h3>
        <small className="muted">
          Google often restricts programmatic Google Search grounding on $0 free
          API keys (HTTP 429). Use options 1–4 above for $0 free-tier scanning.
        </small>
        <div className="wrap">
          {[
            [
              "Customer Support & CRM",
              "Customer Support Executive, Customer Service Representative, CRM Executive Kathmandu Nepal",
            ],
            [
              "Operations & Admin",
              "Operations Assistant, Administrative Assistant, Back Office Executive Kathmandu Nepal",
            ],
            [
              "Junior IT & App Support",
              "Junior IT Support, Helpdesk Support, Application Support Associate Kathmandu Nepal",
            ],
          ].map(([label, q]) => (
            <Button
              key={label}
              type="button"
              variant="outline"
              onClick={() => setQuery(q)}
            >
              {label}
            </Button>
          ))}
        </div>
        <label>
          Search roles & locations
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="wrap">
          <Button
            type="button"
            variant="outline"
            disabled={busy || !c.data.aiReady || !query.trim()}
            onClick={runSearch}
          >
            {busy ? "Scanning live listings…" : "Search Web with Gemini"}
          </Button>
        </div>
      </div>

      <div className="stack inset">
        <h3>6. Quick Search Launchers (Nepal Portals & Facebook Hiring)</h3>
        <p className="muted">
          Open targeted Nepal job boards or public Facebook hiring searches in
          Kathmandu, then click your <strong>Clip to HerCareer</strong>{" "}
          bookmarklet or paste any post into option 2 above.
        </p>
        <div className="wrap">
          {trendingSearchLinks().map((item) => (
            <Outside key={item.url} url={item.url}>
              {item.label}
            </Outside>
          ))}
        </div>
      </div>

      {statusNote && (
        <p className="notice" role="status">
          {statusNote}
        </p>
      )}
      {sourcesList.length > 0 && (
        <details>
          <summary>Search grounding sources ({sourcesList.length})</summary>
          <div className="wrap">
            {sourcesList.map((s, idx) => (
              <Outside key={idx} url={s.url}>
                {s.title || s.url}
              </Outside>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
