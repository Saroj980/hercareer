"use client";
import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  LayoutDashboard,
  Compass,
  Bookmark,
  BriefcaseBusiness,
  FileText,
  Mail,
  GraduationCap,
  MessagesSquare,
  Settings,
  UserRound,
  Menu,
  X,
  Plus,
  CalendarDays,
  Bell,
  Building2,
  Search,
  ChevronRight,
  CalendarCheck2,
  Send,
  FlaskConical,
  LogOut,
  Layers,
  Flower2,
  AudioLines,
  Hexagon,
  Sun,
  RefreshCw,
  BookOpen,
  Sparkles,
} from "lucide-react";
import { Button } from "./ui/button";
import { assess } from "../lib/match";
import {
  day,
  empty,
  type Job,
  type Data,
  type Action,
  actionSchema,
  submitted,
  kathmanduWeek,
  dateLabel,
  validate,
  caution,
  sources,
  modes,
  roleSearches,
  trendingSearchLinks,
} from "../lib/model";
import {
  backup,
  restore,
  starter,
  decodeClipPayload,
} from "../lib/local";
import { CLIP_STORAGE_KEY } from "./clip-stash";
import { sample } from "../lib/sample";
import {
  JobForm,
  Details,
  ProfileForm,
  Studio,
  Coach,
  Connections,
  Learning,
  Track,
  Outside,
  AgentPanel,
} from "./panels";
const pages = [
  "Dashboard",
  "Discover jobs",
  "Saved jobs",
  "Applications",
  "CV studio",
  "Cover letters",
  "Learning plan",
  "Interview coach",
  "My profile",
  "Settings",
] as const;
const icons = [
  LayoutDashboard,
  Compass,
  Bookmark,
  BriefcaseBusiness,
  FileText,
  Mail,
  GraduationCap,
  MessagesSquare,
  UserRound,
  Settings,
];
const brandIcons = [Layers, Hexagon, AudioLines, Flower2, Sun, Building2];
export type Page = (typeof pages)[number];
export type TailoredDraft = {
  cv: string;
  coverLetter: string;
  factualityNotes: string[];
  track: string;
};
export type Controls = {
  data: Data;
  demo: boolean;
  offline: boolean;
  save: (a: Action) => Promise<boolean>;
  go: (p: Page, j?: Job) => void;
  report: (s: string) => void;
  refresh: () => Promise<void>;
  applyData: (d: Data) => void;
  tailoredByJob?: Record<string, TailoredDraft>;
  setTailored?: (jobId: string, entry: TailoredDraft | null) => void;
};
const localKey = "hercareer-demo-2";
const upsert = <T extends { id: string }>(items: T[], value: T) =>
  items.some((t) => t.id === value.id)
    ? items.map((t) => (t.id === value.id ? value : t))
    : [value, ...items];
function localSave(d: Data, a: Action): Data {
  if (a.type === "job") return { ...d, jobs: upsert(d.jobs, a.value) };
  if (a.type === "profile") return { ...d, profile: a.value };
  if (a.type === "task") return { ...d, tasks: upsert(d.tasks, a.value) };
  throw Error("Google services are off in practice mode.");
}
export default function Workspace({
  demo,
  offline = false,
}: {
  demo: boolean;
  offline?: boolean;
}) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!offline || !dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, offline]);
  function download() {
    const blob = new Blob([backup(data)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "HerCareer_Backup_" + day() + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 9000);
    setDirty(false);
    report("Check your Downloads folder. Keep your backup private.");
  }
  const [data, setData] = useState<Data>(empty),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, report] = useState(""),
    [error, setError] = useState(""),
    [page, setPage] = useState<Page>("Dashboard"),
    [mobile, setMobile] = useState(false),
    [dialog, setDialog] = useState(""),
    [clipPrefill, setClipPrefill] = useState<Partial<Job> | undefined>(
      undefined,
    ),
    [tailoredByJob, setTailoredByJob] = useState<Record<string, TailoredDraft>>(
      {},
    ),
    [selected, select] = useState(""),
    [search, setSearch] = useState(""),
    [mode, setMode] = useState("All modes"),
    [sourceOpen, sourcesOpen] = useState(false),
    [agentOpen, setAgentOpen] = useState(false),
    [filter, filterBy] = useState("All"),
    [showPicks, pick] = useState(false);
  async function load() {
    setError("");
    setBusy(true);
    try {
      let next: Data;
      if (offline) next = starter();
      else if (demo) {
        try {
          next =
            JSON.parse(sessionStorage.getItem(localKey) || "null") || sample();
        } catch {
          next = sample();
        }
      } else {
        const r = await fetch("/api/workspace", { cache: "no-store" });
        if (!r.ok) throw Error();
        next = await r.json();
      }
      setData(next);
      setLoaded(true);
    } catch {
      setError(
        "Could not load your private workspace. Check the connection or sign in again.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    if (!demo && !offline && typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("connected");
      if (q) {
        report(
          q === "gmail"
            ? "Gmail connected and JOB_ALERTS label ready."
            : "Google Drive, Sheets & Docs workspace created and connected.",
        );
        window.history.replaceState({}, "", window.location.pathname);
      }
      const rawHash = window.location.hash || "";
      let stashed = "";
      try {
        stashed = sessionStorage.getItem(CLIP_STORAGE_KEY) || "";
      } catch {
        stashed = "";
      }
      const rawClip = rawHash.startsWith("#clip=")
        ? rawHash
        : stashed.startsWith("#clip=")
          ? stashed
          : "";
      if (rawClip) {
        try {
          sessionStorage.removeItem(CLIP_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        if (rawHash.startsWith("#clip=")) {
          window.history.replaceState(
            {},
            "",
            window.location.pathname + window.location.search,
          );
        }
        const clip = decodeClipPayload(rawClip);
        if (clip) {
          report("Extracting clipped job post…");
          void (async () => {
            let prefill: Partial<Job> = {
              url: clip.url,
              description: clip.text,
              stage: "New",
            };
            try {
              const r = await fetch("/api/agent", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "extract_text",
                  text: clip.text
                    ? `${clip.text}\nURL: ${clip.url}`
                    : clip.url,
                }),
              });
              const json = await r.json().catch(() => ({}));
              if (r.ok && json.fields) {
                prefill = {
                  ...prefill,
                  ...json.fields,
                  url: json.fields.url || clip.url,
                  description: json.fields.description || clip.text,
                };
              }
            } catch {
              // Fallback to raw clipped URL and text
            }
            select("");
            setClipPrefill(prefill);
            setDialog("Add job");
          })();
        }
      }
    }
  }, []);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => report(""), 5500);
      return () => clearTimeout(t);
    }
  }, [msg]);
  async function save(input: Action) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const parsed = actionSchema.safeParse(input);
      if (!parsed.success) {
        const e = parsed.error.issues[0];
        throw Error(String(e.path.at(-1)) + " · " + e.message);
      }
      const a = parsed.data;
      validate(a, data);
      let next: Data;
      if (offline) next = localSave(data, a);
      else if (demo) {
        next = localSave(data, a);
        sessionStorage.setItem(localKey, JSON.stringify(next));
      } else {
        const r = await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: a,
            revision: data.revision,
            requestId: crypto.randomUUID(),
          }),
        });
        if (!r.ok) {
          const body = await r.json().catch(() => null);
          throw Error(
            r.status === 409
              ? "Data changed. Refresh and review your changes before saving again."
              : body?.message ||
                  "Could not save. Check your connections, then refresh before retrying.",
          );
        }
        next = await r.json();
      }
      setData(next);
      if (offline) setDirty(true);
      report(
        offline
          ? "Updated in memory. Save a backup before closing."
          : demo
            ? "Saved in this practice tab."
            : a.type === "setup_workspace"
              ? "Google Drive folders, Sheet & templates verified."
              : a.type === "sync_gmail"
                ? "Gmail JOB_ALERTS synced."
                : a.type === "backup_drive"
                  ? "Snapshot saved to Drive Reports/."
                  : a.type === "send_reminder"
                    ? "Reminder email sent to your account."
                    : "Saved to your workspace.",
      );
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
      requestAnimationFrame(() =>
        document
          .querySelector("[role=alert]")
          ?.scrollIntoView({ block: "center" }),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  function go(p: Page, j?: Job) {
    setPage(p);
    select(j?.id || "");
    setSearch("");
    filterBy("All");
    pick(false);
    setMode("All modes");
    setMobile(false);
    setAgentOpen(false);
    setDialog("");
    setError("");
    window.scrollTo(0, 0);
  }
  function setTailored(jobId: string, entry: TailoredDraft | null) {
    setTailoredByJob((prev) => {
      if (!entry) {
        const next = { ...prev };
        delete next[jobId];
        return next;
      }
      return { ...prev, [jobId]: entry };
    });
  }
  const c: Controls = {
    data,
    demo,
    offline,
    save,
    go,
    report,
    refresh: load,
    applyData: setData,
    tailoredByJob,
    setTailored,
  };
  const { jobs, profile, tasks } = data;
  const name = profile.name || "Your profile",
    initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join("");
  const title = (j: Job) => j.title + " · " + j.company;
  const current = jobs.find((j) => j.id === selected);
  const saved = jobs.filter((j) => j.stage === "Saved");
  const active = jobs.filter((j) => !submitted(j) && j.stage !== "Preparing");
  const recommended = active
    .filter((j) => !["Expired", "Suspicious"].includes(caution(j)))
    .sort((a, b) => assess(a, profile).rank - assess(b, profile).rank);
  const apps = jobs.filter((j) => submitted(j) || j.stage === "Preparing"),
    applied = apps.filter(submitted);
  const week = applied.filter((j) => j.applied >= kathmanduWeek()),
    interviews = apps.filter(
      (j) => j.stage === "Interview" && j.interview >= day(),
    );
  const events = [
    ...interviews.map((j) => ({
      date: j.interview,
      label: "Interview",
      info: j.company,
      time: j.time,
      j,
      icon: CalendarCheck2,
    })),
    ...apps
      .filter(
        (j) =>
          j.follow && !["Offer", "Withdrawn", "Rejected"].includes(j.stage),
      )
      .map((j) => ({
        date: j.follow,
        label: "Follow up",
        info: j.company,
        time: "",
        j,
        icon: Send,
      })),
    ...tasks
      .filter((t) => t.progress !== "Complete" && t.due)
      .map((t) => ({
        date: t.due,
        label: "Learning",
        info: t.name,
        time: "",
        j: null,
        icon: BookOpen,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  function open(j: Job, type = "Job details") {
    select(j.id);
    setDialog(type);
    setError("");
  }
  function add() {
    select("");
    setDialog("Add job");
    setError("");
  }
  function head(n: string, content?: ReactNode) {
    return (
      <div className="between pagehead">
        <h1>{n}</h1>
        {content}
      </div>
    );
  }
  function nav() {
    return (
      <>
        <button className="brand" onClick={() => go("Dashboard")}>
          <svg viewBox="0 0 40 40" width="37" height="37" aria-hidden="true">
            <rect width="40" height="40" rx="13" fill="#6a4cd9" />
            <path
              fill="#fff"
              d="M8 12Q19 12 19 25Q9 25 8 12M21 21Q20 8 33 7Q32 20 21 21M21 32Q20 22 31 22Q30 32 21 32M18 32Q10 32 10 26Q18 26 18 32"
            />
          </svg>
          HerCareer <span>AI</span>
        </button>
        <nav>
          {pages.map((p, i) => {
            const Icon = icons[i];
            return (
              <div key={p}>
                {[0, 4, 8].includes(i) && (
                  <p className="navtitle">
                    {i === 0
                      ? "Job search"
                      : i === 4
                        ? "Career tools"
                        : "Account"}
                  </p>
                )}
                <button
                  aria-current={page === p ? "page" : undefined}
                  onClick={() => go(p)}
                >
                  <Icon />
                  {p}
                  {p === "Saved jobs" && saved.length > 0 && (
                    <span className="count">{saved.length}</span>
                  )}
                </button>
              </div>
            );
          })}
        </nav>
        <div className="sidebarfoot">
          <button className="row" onClick={() => go("My profile")}>
            <span className="avatar">{initials}</span>
            <span>
              <strong>{name}</strong>
              <small>{profile.city || "Set up profile"}</small>
            </span>
          </button>
          {!demo && !offline && (
            <button
              aria-label="Sign out"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                location.replace("/");
              }}
            >
              <LogOut />
            </button>
          )}
        </div>
      </>
    );
  }
  function jobList(list: Job[], tracker = false) {
    return list.length ? (
      <div>
        {list.map((j) => {
          const v = assess(j, profile),
            brand = Number(j.id.split("-")[1]) % 6 || 0,
            Logo =
              demo && j.id.startsWith("example-")
                ? brandIcons[brand]
                : Building2;
          const isSaved = j.stage === "Saved";
          return (
            <div className="jobrow" key={j.id}>
              <button
                className="jobmain"
                onClick={() =>
                  open(j, tracker ? "Update application" : "Job details")
                }
              >
                <span className={"logo b" + brand}>
                  <Logo />
                </span>
                <span className="jobcopy">
                  <strong>{j.title}</strong>
                  <span className="meta">
                    {j.company} <i /> {j.location || "Location unknown"} <i />{" "}
                    {j.mode}
                  </span>
                  {page !== "Dashboard" && (
                    <small>
                      {tracker
                        ? j.applied
                          ? "Applied " + dateLabel(j.applied)
                          : "In preparation"
                        : (j.salary || "Pay undisclosed") +
                          " · " +
                          caution(j) +
                          (j.closes ? " · Closes " + dateLabel(j.closes) : "")}
                    </small>
                  )}
                </span>
                <span
                  className={
                    "chip " +
                    (!tracker && v.band === "Strong match"
                      ? "mint"
                      : !tracker && v.rank >= 2
                        ? "sand"
                        : "")
                  }
                >
                  {tracker ? j.stage : v.band}
                </span>
              </button>
              {tracker ? (
                <button
                  aria-label={"Update " + j.title}
                  className="icon"
                  onClick={() => open(j, "Update application")}
                >
                  <ChevronRight />
                </button>
              ) : (
                <button
                  className={"icon " + (isSaved ? "purple" : "")}
                  aria-label={(isSaved ? "Unsave " : "Save ") + j.title}
                  aria-pressed={isSaved}
                  onClick={() =>
                    save({
                      type: "job",
                      value: { ...j, stage: isSaved ? "New" : "Saved" },
                    })
                  }
                >
                  <Bookmark fill={isSaved ? "currentColor" : "none"} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    ) : (
      <div className="empty">
        <BriefcaseBusiness />
        <h3>{tracker ? "No applications here yet" : "No jobs to show"}</h3>
        <p>
          {tracker
            ? "Open a job and choose Track application."
            : page === "Saved jobs"
              ? "Use the bookmark beside a job to keep it here."
              : "Adjust the filters or add a vacancy link."}
        </p>
        <Button variant="outline" onClick={() => go("Discover jobs")}>
          Explore jobs
        </Button>
      </div>
    );
  }
  function agenda(full = false) {
    return events.length ? (
      <div className="events">
        {events.slice(0, full ? undefined : 3).map((e, i) => {
          const Icon = e.icon;
          return (
            <button
              key={i}
              onClick={() =>
                e.j ? open(e.j, "Update application") : go("Learning plan")
              }
              className="event"
            >
              <span
                className={
                  "tint " +
                  (e.label === "Interview"
                    ? "lilac"
                    : e.label === "Learning"
                      ? "blue"
                      : "peach")
                }
              >
                <Icon />
              </span>
              <span>
                <strong>{e.label}</strong>
                <small>{e.info}</small>
              </span>
              <span className="when">
                {e.date < day()
                  ? "Overdue"
                  : e.date === day()
                    ? "Today"
                    : e.date === day(1)
                      ? "Tomorrow"
                      : dateLabel(e.date)}
                {e.time && <small>{e.time}</small>}
              </span>
            </button>
          );
        })}
      </div>
    ) : (
      <p className="muted pad">
        No reminders yet. Add a follow-up date to an application.
      </p>
    );
  }
  if (!loaded)
    return (
      <div className="login">
        <div className="stack card pad">
          <h2>HerCareer AI</h2>
          {error ? (
            <>
              <p>{error}</p>
              <Button onClick={load}>Try again</Button>
              <a href="/">Return to sign-in</a>
            </>
          ) : (
            <p role="status">Opening your workspace…</p>
          )}
        </div>
      </div>
    );
  const metrics = [
    [
      "New jobs",
      active.length - saved.length,
      BriefcaseBusiness,
      "lilac",
      "Discover jobs",
    ],
    ["Saved jobs", saved.length, Bookmark, "peach", "Saved jobs"],
    ["Applications", applied.length, Send, "blue", "Applications"],
    [
      "Interviews",
      interviews.length,
      CalendarCheck2,
      "green",
      "Interview coach",
    ],
  ] as const;
  return (
    <div className="shell">
      <aside>{nav()}</aside>
      <Dialog.Root open={mobile} onOpenChange={setMobile}>
        <Dialog.Portal>
          <Dialog.Overlay className="shade" />
          <Dialog.Content className="drawer" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            {nav()}
            <Dialog.Close className="dismiss">
              <X />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="content">
        <header>
          <div className="row">
            <button
              className="icon hamburger"
              aria-label="Menu"
              onClick={() => setMobile(true)}
            >
              <Menu />
            </button>
            <strong className="pagelabel">{page}</strong>
            {demo && (
              <button
                onClick={() => setDialog("Practice mode")}
                className="demo"
              >
                <FlaskConical />
                Sample data
              </button>
            )}
          </div>
          <div className="row actions">
            {!demo && !offline && (
              <button
                aria-label="Refresh"
                className="icon"
                onClick={() => load()}
              >
                <RefreshCw />
              </button>
            )}
            <button
              className="icon bell"
              aria-label="Reminders"
              onClick={() => setDialog("Reminders")}
            >
              <Bell />
              {events.length > 0 && <i />}
            </button>
            <Button onClick={add}>
              <Plus />
              Add job
            </Button>
          </div>
        </header>
        {error && !dialog && (
          <div className="notice" role="alert">
            {error} <button onClick={load}>Refresh</button>
          </div>
        )}
        <main className="main">
          {offline && (
            <div className="localbar">
              <div>
                <strong>Local workspace</strong>
                <small>
                  {dirty
                    ? "Unsaved changes. Download a backup before closing."
                    : "Changes stay in memory until you save a backup."}
                </small>
              </div>
              <div className="wrap">
                <button
                  className="link"
                  onClick={() => setDialog("Open backup")}
                >
                  Open backup
                </button>
                <Button variant="outline" onClick={download}>
                  Save backup
                </Button>
              </div>
            </div>
          )}
          {offline && page === "Dashboard" && !profile.verified && (
            <div className="notice">
              Use My profile to load or confirm your details. The two initial
              job leads were checked on 16 December 2026. Recheck deadlines
              before use.
            </div>
          )}
          {!demo &&
            !offline &&
            !data.connections.Sheets &&
            page !== "Settings" &&
            page !== "Dashboard" && (
              <div className="notice">
                Connect your Google Drive & Sheets workspace to start.{" "}
                <button onClick={() => go("Settings")}>Open Settings</button>
              </div>
            )}
          {page === "Dashboard" && (
            <>
              {!demo &&
                !offline &&
                (!data.connections.Sheets || !data.connections.Drive) && (
                  <article className="card pad stack">
                    <div className="between">
                      <h2>Quick Self-Service Setup</h2>
                      <span className="chip sand">Action needed</span>
                    </div>
                    <p>
                      Set up your own private <strong>HerCareer_AI</strong>{" "}
                      Google Drive folders, 14-tab{" "}
                      <strong>HerCareer_AI_Database</strong> spreadsheet, and
                      Google Docs CV templates automatically in one click:
                    </p>
                    <div className="wrap">
                      {data.setupMode !== "script" && !data.driveLinks?.sheet ? (
                        <a
                          className="primary"
                          href="/api/auth/connect?service=workspace"
                        >
                          Connect & Auto-Setup Google Drive + Sheets
                        </a>
                      ) : (
                        <Button onClick={() => go("Settings")}>
                          Open Settings to Connect
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        onClick={() => go("My profile")}
                      >
                        2. Confirm Master Profile
                      </Button>
                    </div>
                  </article>
                )}
              <div className="banner">
                <div className="row">
                  <CalendarDays />
                  {dateLabel(day(), true)}
                </div>
                <h1>
                  {profile.name
                    ? "Welcome back, " + profile.name.split(" ")[0] + "!"
                    : "Welcome to HerCareer!"}
                </h1>
                <p>
                  {!profile.verified
                    ? "Confirm your profile to start matching jobs."
                    : recommended.length
                      ? "You have " +
                        recommended.length +
                        " " +
                        (recommended.length === 1 ? "job" : "jobs") +
                        " to review today."
                      : "Add a vacancy to get started."}
                </p>
                <Button
                  onClick={() => {
                    go(profile.verified ? "Discover jobs" : "My profile");
                    pick(true);
                  }}
                >
                  {profile.verified ? (
                    <>
                      <Compass />
                      Explore jobs
                    </>
                  ) : (
                    <>
                      <UserRound />
                      Complete profile
                    </>
                  )}
                </Button>
              </div>
              <section className="stats">
                {metrics.map(([label, n, I, color, dest]) => (
                  <button
                    className="card metric"
                    key={label}
                    onClick={() => {
                      go(dest);
                      if (label === "New jobs") filterBy("New");
                      if (label === "Applications") filterBy("Submitted");
                    }}
                  >
                    <span className={"tint " + color}>
                      <I />
                    </span>
                    <span>
                      <small>{label}</small>
                      <b>{n}</b>
                    </span>
                  </button>
                ))}
              </section>
              <div className="dash">
                <article className="card">
                  <div className="sectionhead">
                    <h2>Recommended jobs</h2>
                    <button
                      className="link"
                      onClick={() => {
                        go("Discover jobs");
                        pick(true);
                      }}
                    >
                      View all
                    </button>
                  </div>
                  {jobList(recommended.slice(0, 5))}
                </article>
                <div className="stack">
                  <article className="card">
                    <div className="sectionhead">
                      <h2>Up next</h2>
                      <button
                        className="link"
                        onClick={() => setDialog("Reminders")}
                      >
                        View all
                      </button>
                    </div>
                    {agenda()}
                  </article>
                  <article className="card pad goal">
                    <div className="between">
                      <h2>Weekly goal</h2>
                      <button className="link" onClick={() => go("My profile")}>
                        Edit goal
                      </button>
                    </div>
                    <div className="row">
                      <div
                        className="ring"
                        style={{
                          background:
                            "conic-gradient(#7156dc " +
                            Math.min(100, (week.length * 100) / profile.goal) +
                            "%,#eeeafc 0)",
                        }}
                      >
                        <b>
                          {week.length}/{profile.goal}
                        </b>
                      </div>
                      <div>
                        <strong>Applications sent</strong>
                        <small>
                          {week.length >= profile.goal
                            ? "Goal reached this week"
                            : profile.goal - week.length + " to go this week"}
                        </small>
                      </div>
                    </div>
                  </article>
                </div>
              </div>
            </>
          )}
          {["Discover jobs", "Saved jobs"].includes(page) && (
            <>
              {head(
                page,
                page === "Discover jobs" && (
                  <div className="wrap">
                    {!demo && !offline && (
                      <Button
                        variant={agentOpen ? "default" : "outline"}
                        onClick={() => setAgentOpen(!agentOpen)}
                      >
                        <Sparkles />
                        AI Agent Scan
                      </Button>
                    )}
                    {!demo && !offline && data.connections.Gmail && (
                      <Button
                        variant="outline"
                        onClick={() => save({ type: "sync_gmail" })}
                      >
                        <Mail />
                        Sync Gmail Alerts
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => sourcesOpen(!sourceOpen)}
                    >
                      <Compass />
                      Find sources
                    </Button>
                  </div>
                ),
              )}
              {page === "Discover jobs" && agentOpen && <AgentPanel c={c} />}
              {page === "Discover jobs" && sourceOpen && (
                <section className="card pad stack">
                  <h2>Search at the source</h2>
                  <p>
                    Choose a verified Nepal job portal or target Kathmandu
                    employer. Open a listing, check its closing date, and bring
                    its link back with Add job.
                  </p>
                  <h3>Nepal job portals</h3>
                  <div className="wrap">
                    {sources
                      .filter(([, , cat]) => cat === "portal")
                      .map(([label, url]) => (
                        <Outside key={url} url={url}>
                          {label}
                        </Outside>
                      ))}
                  </div>
                  <h3>Kathmandu & Nepal target employers to watch</h3>
                  <div className="wrap">
                    {sources
                      .filter(([, , cat]) => cat === "employer")
                      .map(([label, url]) => (
                        <Outside key={url} url={url}>
                          {label}
                        </Outside>
                      ))}
                  </div>
                  <h3>Optional government track</h3>
                  <div className="wrap">
                    {sources
                      .filter(([, , cat]) => cat === "government")
                      .map(([label, url]) => (
                        <Outside key={url} url={url}>
                          {label}
                        </Outside>
                      ))}
                  </div>
                  <h3>Search by target role in Kathmandu</h3>
                  <div className="wrap">
                    {roleSearches.map((s) => (
                      <Outside
                        key={s}
                        url={
                          "https://www.linkedin.com/jobs/search/?keywords=" +
                          encodeURIComponent(s) +
                          "&location=Kathmandu%2C%20Nepal"
                        }
                      >
                        {s}
                      </Outside>
                    ))}
                  </div>
                  <h3>Trending Nepal portals & Facebook Kathmandu hiring</h3>
                  <div className="wrap">
                    {trendingSearchLinks().map((item) => (
                      <Outside key={item.url} url={item.url}>
                        {item.label}
                      </Outside>
                    ))}
                  </div>
                </section>
              )}
              {page === "Discover jobs" &&
                (() => {
                  const readyQueue = active
                    .filter((j) => {
                      const b = assess(j, profile).band;
                      return (
                        (b === "Strong match" || b === "Transferable") &&
                        !data.files.some(
                          (f) => f.jobId === j.id && f.kind === "CV",
                        )
                      );
                    })
                    .slice(0, 5);
                  return readyQueue.length > 0 ? (
                    <section className="card pad stack">
                      <div className="between">
                        <h2>Ready-to-Tailor Queue ({readyQueue.length})</h2>
                        <span className="chip mint">No CV drafted yet</span>
                      </div>
                      <p className="muted">
                        Strong match and transferable unapplied roles waiting for
                        a tailored CV. Review dates on unverified listings
                        before saving to Drive.
                      </p>
                      <div className="stack">
                        {readyQueue.map((j) => (
                          <div key={j.id} className="between inset">
                            <div>
                              <strong>{j.title}</strong> · {j.company}{" "}
                              <span className="chip">
                                {assess(j, profile).band}
                              </span>{" "}
                              <span className="chip sand">{caution(j)}</span>
                            </div>
                            <div className="wrap">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => open(j)}
                              >
                                Review
                              </Button>
                              <Button
                                type="button"
                                onClick={() => go("CV studio", j)}
                              >
                                Tailor CV
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null;
                })()}
              <section className="card">
                <div className="toolbar">
                  <label className="search">
                    <Search />
                    <input
                      placeholder="Search jobs or companies"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Work mode"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    {["All modes", ...modes].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  {page === "Discover jobs" && (
                    <select
                      aria-label="Show jobs"
                      value={showPicks ? "Recommended" : filter}
                      onChange={(e) => {
                        pick(e.target.value === "Recommended");
                        filterBy(e.target.value);
                      }}
                    >
                      <option>All</option>
                      <option>New</option>
                      <option>Recommended</option>
                    </select>
                  )}
                </div>
                {jobList(
                  (page === "Saved jobs"
                    ? saved
                    : showPicks
                      ? recommended
                      : active
                  ).filter(
                    (j) =>
                      (mode === "All modes" || j.mode === mode) &&
                      (filter !== "New" || j.stage === "New") &&
                      (title(j) + " " + j.location)
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                  ),
                )}
              </section>
            </>
          )}
          {page === "Applications" && (
            <>
              {head(page)}
              <section className="card">
                <div className="toolbar">
                  {["All", "Preparing", "Submitted", "Interview", "Offer"].map(
                    (k) => (
                      <button
                        key={k}
                        className={filter === k ? "chip" : "muted"}
                        onClick={() => filterBy(k)}
                      >
                        {k}
                      </button>
                    ),
                  )}
                </div>
                {jobList(
                  apps.filter(
                    (j) =>
                      filter === "All" ||
                      (filter === "Submitted"
                        ? submitted(j)
                        : j.stage === filter),
                  ),
                  true,
                )}
              </section>
              <section className="card pad stack">
                <h2>Weekly review & conversion check</h2>
                <p>
                  {week.length} submitted this week (target {profile.goal}) ·{" "}
                  {
                    applied.filter((j) =>
                      ["Screening", "Interview", "Offer"].includes(j.stage),
                    ).length
                  }{" "}
                  of {applied.length} total applications at screening, interview
                  or offer ·{" "}
                  {applied.filter((j) => j.stage === "Rejected").length} rejected
                </p>
                {(() => {
                  const counts = new Map<string, number>();
                  for (const j of jobs) {
                    for (const g of assess(j, profile).gaps) {
                      counts.set(g.name, (counts.get(g.name) || 0) + 1);
                    }
                  }
                  const top = [...counts.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4);
                  return top.length ? (
                    <p>
                      <strong>Top recurring skill gaps:</strong>{" "}
                      {top.map(([k, v]) => `${k} (${v})`).join(" · ")}
                    </p>
                  ) : null;
                })()}
                <p className="muted">
                  Prioritize quality over volume (e.g. 3–5 tailored applications
                  per working day when suitable vacancies exist). Review CV
                  versions and recurring gaps weekly.
                </p>
              </section>
            </>
          )}
          {page === "My profile" && <ProfileForm key={data.revision} c={c} />}
          {page === "Settings" && (
            <Connections c={c} reset={() => setDialog("Practice mode")} />
          )}
          {page === "Learning plan" && <Learning c={c} />}
          {page === "Interview coach" && (
            <Coach c={c} initial={current || interviews[0]} />
          )}
          {(page === "CV studio" || page === "Cover letters") && (
            <Studio
              key={page + selected}
              c={c}
              initial={current}
              kind={page === "CV studio" ? "CV" : "Letter"}
            />
          )}
        </main>
      </div>
      <Dialog.Root
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v) {
            setDialog("");
            setClipPrefill(undefined);
            setError("");
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="shade" />
          <Dialog.Content className="modal" aria-describedby={undefined}>
            <div className="between modalhead">
              <Dialog.Title asChild>
                <h2>{dialog}</h2>
              </Dialog.Title>
              <Dialog.Close aria-label="Close" className="icon">
                <X />
              </Dialog.Close>
            </div>
            {error && (
              <p role="alert" className="notice">
                {error}
              </p>
            )}
            {dialog === "Practice mode" && (
              <div className="stack">
                <p>
                  This workspace uses fictional jobs and a fictional profile.
                  Changes last in this browser tab only. Use made-up details.
                  Google services are off and no applications or messages are
                  sent.
                </p>
                <Button
                  onClick={() => {
                    sessionStorage.removeItem(localKey);
                    setData(sample());
                    go("Dashboard");
                  }}
                >
                  Reset sample data
                </Button>
              </div>
            )}
            {dialog === "Open backup" && (
              <div className="stack">
                <p>
                  Open a saved workspace on this device. This replaces the
                  records in memory. Save a backup first if you wish to keep
                  your current changes. Reconfirm your profile after opening.
                </p>
                <label>
                  Choose a HerCareer backup
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (file.size > 15000000) throw Error();
                        const next = restore(await file.text());
                        setData(next);
                        setDirty(false);
                        go("Dashboard");
                        report("Backup loaded. Review your profile.");
                      } catch {
                        setError(
                          "Cannot open this file. Use a saved workspace backup. Import a profile in My profile.",
                        );
                      }
                    }}
                  />
                </label>
              </div>
            )}
            {dialog === "Reminders" && agenda(true)}
            {(dialog === "Add job" || dialog === "Edit job") && (
              <JobForm
                key={
                  dialog === "Edit job"
                    ? current?.id || "edit"
                    : clipPrefill?.url || "new"
                }
                c={c}
                initial={dialog === "Edit job" ? current : undefined}
                prefill={dialog === "Add job" ? clipPrefill : undefined}
                done={(j) => {
                  setClipPrefill(undefined);
                  open(j);
                }}
              />
            )}
            {current && dialog === "Job details" && (
              <Details
                c={c}
                j={current}
                edit={() => setDialog("Edit job")}
                track={() => setDialog("Update application")}
              />
            )}
            {current && dialog === "Update application" && (
              <Track c={c} j={current} detail={() => open(current)} />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {busy && (
        <div className="busy" role="status">
          Syncing…
        </div>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
